import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { config, paths } from './config.js';
import { decrypt } from './crypto.js';

/**
 * One ffmpeg process per camera converts RTSP/HTTP/MJPEG into HLS that every
 * browser plays (Android Chrome, iOS Safari, desktop). Processes start on
 * demand, are supervised with exponential backoff, and reaped on shutdown.
 */
const LIVE = new Map();
const RECORDERS = new Map();

export function sourceUrl(camera) {
  if (camera.source === 'demo') return null;
  let url = String(camera.url || '').trim();
  if (!url) return null;
  if (camera.username) {
    const password = decrypt(camera.password, config.appSecret);
    url = url.replace(/^([a-z][a-z0-9+.-]*:\/\/)/i, `$1${encodeURIComponent(camera.username)}:${encodeURIComponent(password)}@`);
  }
  return url;
}

function inputArgs(camera) {
  if (camera.source === 'demo') {
    return ['-re', '-f', 'lavfi', '-i', `testsrc2=size=${camera.demoSize || '1280x720'}:rate=25`,
            '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=44100'];
  }
  const args = [];
  const url = String(camera.url || '').toLowerCase();
  if (url.startsWith('rtsp')) {
    args.push('-rtsp_transport', camera.transport || 'tcp');
    if (camera.lowLatency) args.push('-fflags', 'nobuffer', '-flags', 'low_delay');
  } else if (url.startsWith('http')) {
    args.push('-reconnect', '1', '-reconnect_streamed', '1', '-reconnect_delay_max', '5');
  }
  args.push('-i', sourceUrl(camera));
  return args;
}

function videoArgs(camera, mode) {
  if (mode === 'copy') return ['-c:v', 'copy'];
  const bitrate = camera.bitrate || config.defaultBitrate || '1800k';
  const fps = config.transcodeFps > 0 ? config.transcodeFps : 25;
  const args = ['-c:v', 'libx264', '-preset', camera.preset || config.transcodePreset || 'ultrafast', '-tune', 'zerolatency',
    '-pix_fmt', 'yuv420p', '-profile:v', 'main', '-g', String(fps * 2), '-sc_threshold', '0',
    '-b:v', bitrate, '-maxrate', bitrate, '-bufsize', '3600k'];
  // keep encoding cheap: cap width (never upscale) and frame rate
  const scale = camera.scale || config.transcodeScale;
  if (scale) args.push('-vf', `scale=${scale}`);
  else if (config.transcodeMaxWidth > 0) args.push('-vf', `scale=w='min(${config.transcodeMaxWidth},iw)':h=-2`);
  if (config.transcodeFps > 0) args.push('-r', String(config.transcodeFps));
  if (config.transcodeThreads > 0) args.push('-threads', String(config.transcodeThreads));
  return args;
}
const audioArgs = (camera) => (camera.audio === false ? ['-an'] : ['-c:a', 'aac', '-b:a', '64k', '-ac', '1']);

export const hlsDirFor = (cameraId) => path.join(paths.hls, cameraId);
export const playlistPath = (cameraId) => path.join(hlsDirFor(cameraId), 'index.m3u8');

function pushLog(state, chunk) {
  const text = chunk.toString().trim();
  if (!text) return;
  state.log.push(text.slice(0, 300));
  if (state.log.length > 25) state.log.shift();
  if (/error|failed|invalid|refused|timed out|unauthorized/i.test(text)) state.lastError = text.slice(0, 400);
}

/** Fraction (0-1) of container memory in use. Uses cgroup limits so it works on Render. */
export function memoryUsage() {
  const num = (f) => { try { return Number(fs.readFileSync(f, 'utf8').trim()); } catch { return NaN; } };
  let max = num('/sys/fs/cgroup/memory.max'); let cur = num('/sys/fs/cgroup/memory.current');
  if (Number.isFinite(max) && Number.isFinite(cur)) {
    try { // ignore reclaimable page cache, count only real (anon + shmem) memory
      const stat = fs.readFileSync('/sys/fs/cgroup/memory.stat', 'utf8');
      const anon = Number(/^anon (\d+)/m.exec(stat)?.[1]); const shmem = Number(/^shmem (\d+)/m.exec(stat)?.[1] || 0);
      if (Number.isFinite(anon)) cur = anon + shmem;
    } catch {}
    return cur / max;
  }
  max = num('/sys/fs/cgroup/memory/memory.limit_in_bytes'); cur = num('/sys/fs/cgroup/memory/memory.usage_in_bytes');
  if (Number.isFinite(max) && Number.isFinite(cur) && max < 2 ** 60) return cur / max;
  return 1 - os.freemem() / os.totalmem();
}

function probeCodec(camera, timeoutMs = 12000) {
  return new Promise((resolve) => {
    const url = sourceUrl(camera);
    if (!url) return resolve(null);
    const args = ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=codec_name', '-of', 'csv=p=0'];
    if (/^rtsp/i.test(url)) args.push('-rtsp_transport', camera.transport || 'tcp');
    args.push(url);
    let out = ''; let done = false;
    const proc = spawn(config.ffprobe, args, { stdio: ['ignore', 'pipe', 'ignore'] });
    const finish = (v) => { if (done) return; done = true; clearTimeout(timer); resolve(v); };
    const timer = setTimeout(() => { try { proc.kill('SIGKILL'); } catch {} finish(null); }, timeoutMs);
    proc.stdout.on('data', (d) => { out += d.toString(); });
    proc.on('error', () => finish(null));
    proc.on('close', () => finish(out.trim().split(/\s+/)[0]?.toLowerCase() || null));
  });
}

export function activeTranscodes() {
  let n = 0; for (const [id, st] of LIVE) if (isRunning(id) && st.mode === 'transcode') n += 1; return n;
}

export function startCamera(camera) {
  if (camera.source === 'push') return null;   // pushed by an agent, nothing to run on the server
  const already = isRunning(camera.id);
  if (!already && config.maxStreams > 0 && activeCount() >= config.maxStreams) {
    throw new Error(`Stream limit reached (${config.maxStreams} simultaneous cameras). Stop another camera or raise MAX_STREAMS.`);
  }
  const mem = memoryUsage();
  if (!already && config.memoryGuardPct > 0 && mem * 100 >= config.memoryGuardPct) {
    throw new Error(`Server memory is ${Math.round(mem * 100)}% full - not starting another stream so the gateway stays up. Stop a camera or upgrade the instance.`);
  }
  stopCamera(camera.id);
  const outDir = hlsDirFor(camera.id);
  fs.rmSync(outDir, { recursive: true, force: true });
  fs.mkdirSync(outDir, { recursive: true });

  const state = { cameraId: camera.id, proc: null, outDir, desired: true, status: 'starting', pending: true, mode: null,
    startedAt: Date.now(), restarts: 0, lastError: null, log: [], timer: null, watchdog: null };
  LIVE.set(camera.id, state);

  const decide = async () => {
    if (camera.transcode === false) return 'copy';
    if (camera.source === 'demo') return 'transcode';          // synthetic feed has no source codec
    if (!config.autoCopy) return 'transcode';
    const codec = await probeCodec(camera);
    state.sourceCodec = codec;
    return codec === 'h264' ? 'copy' : 'transcode';             // H.264 plays natively in browsers
  };
  decide().then((mode) => {
    if (LIVE.get(camera.id) !== state || !state.desired) return;   // stopped while probing
    if (mode === 'transcode' && config.maxTranscodes > 0 && activeTranscodes() >= config.maxTranscodes) {
      state.pending = false; state.desired = false; state.status = 'error';
      state.lastError = `This camera needs re-encoding (${state.sourceCodec || 'unknown codec'}) and ${config.maxTranscodes} re-encoded streams are already running. Switch the camera to H.264 or raise MAX_TRANSCODES.`;
      return;
    }
    state.mode = mode; state.pending = false;
    launch(camera, state, mode, outDir);
  }).catch((e) => { state.pending = false; state.status = 'error'; state.lastError = e.message; });
  return state;
}

function launch(camera, state, mode, outDir) {
  const args = ['-hide_banner', '-loglevel', 'warning', '-nostdin', ...inputArgs(camera),
    ...videoArgs(camera, mode), ...audioArgs(camera), '-f', 'hls',
    '-hls_time', String(config.hlsTime), '-hls_list_size', String(config.hlsListSize),
    '-hls_flags', 'delete_segments+append_list+omit_endlist+independent_segments',
    '-hls_segment_type', 'mpegts',
    '-hls_segment_filename', path.join(outDir, 'seg_%06d.ts'),
    path.join(outDir, 'index.m3u8')];
  const proc = spawn(config.ffmpeg, args, { stdio: ['ignore', 'ignore', 'pipe'] });
  state.proc = proc;

  // If nothing is produced, say why instead of sitting on "starting" forever.
  state.watchdog = setTimeout(() => {
    if (state.proc !== proc || fs.existsSync(playlistPath(camera.id))) return;
    if (!state.lastError) state.lastError = 'No video received after 25s. The camera must be reachable from the internet - private addresses (192.168.x.x, 10.x.x.x, 172.16-31.x.x) cannot be reached from a cloud server. Use a public IP/domain with the port forwarded, or a tunnel (Tailscale / Cloudflare Tunnel).';
  }, 25000);
  state.watchdog.unref?.();

  proc.stderr.on('data', (chunk) => pushLog(state, chunk));

  // Probe the produced playlist once so the UI can show the real resolution.
  const probeTimer = setTimeout(() => {
    try {
      const probe = spawn(config.ffprobe, ['-v', 'error', '-select_streams', 'v:0',
        '-show_entries', 'stream=width,height,codec_name', '-of', 'json', playlistPath(camera.id)],
        { stdio: ['ignore', 'pipe', 'ignore'] });
      let out = '';
      probe.stdout.on('data', (d) => { out += d.toString(); });
      probe.on('close', () => {
        try {
          const stream = JSON.parse(out)?.streams?.[0];
          if (stream?.width && stream?.height) {
            state.resolution = `${stream.width}x${stream.height}`;
            state.codec = stream.codec_name || null;
          }
        } catch {}
      });
    } catch {}
  }, 4500);
  probeTimer.unref?.();
  proc.on('error', (err) => { state.status = 'error'; state.lastError = `ffmpeg could not start: ${err.message}`; });
  proc.on('exit', (code, signal) => {
    if (state.proc !== proc) return;
    state.status = code === 0 ? 'stopped' : 'error';
    if (code) state.lastError = state.lastError || `ffmpeg exited with code ${code}`;
    if (signal) state.lastError = state.lastError || `ffmpeg stopped (${signal})`;
    if (!state.desired) return;
    const delay = Math.min(30000, 2000 * 1.6 ** state.restarts);
    state.restarts += 1;
    state.status = 'reconnecting';
    state.timer = setTimeout(() => {
      if (!state.desired) return;
      try { startCamera(camera); } catch (e) { console.error('[stream] restart failed', e.message); }
    }, delay);
    state.timer.unref?.();
  });
  return state;
}

export function stopCamera(cameraId) {
  const state = LIVE.get(cameraId);
  if (!state) return false;
  state.desired = false;
  if (state.timer) clearTimeout(state.timer);
  if (state.watchdog) clearTimeout(state.watchdog);
  state.timer = null;
  try {
    if (state.proc && state.proc.exitCode === null) {
      state.proc.kill('SIGTERM');
      setTimeout(() => { try { if (state.proc && state.proc.exitCode === null) state.proc.kill('SIGKILL'); } catch {} }, 2500).unref?.();
    }
  } catch {}
  LIVE.delete(cameraId);
  return true;
}

export const isRunning = (cameraId) => {
  const s = LIVE.get(cameraId);
  return Boolean(s && s.desired && (s.pending || (s.proc && s.proc.exitCode === null)));
};

export function streamStatus(cameraId) {
  const state = LIVE.get(cameraId);
  const running = isRunning(cameraId);
  let live = false; let ageMs = null;
  try { const stat = fs.statSync(playlistPath(cameraId)); ageMs = Date.now() - stat.mtimeMs; live = ageMs < 15000; } catch { live = false; }
  if (!state) return { state: live ? 'live' : 'offline', live, running, restarts: 0, uptimeSeconds: 0, uptime: 0, resolution: null, lastError: null, log: [] };
  const uptimeSeconds = Math.round((Date.now() - state.startedAt) / 1000);
  return { state: live ? 'live' : state.status, live, running, restarts: state.restarts,
    uptimeSeconds, uptime: uptimeSeconds, resolution: state.resolution || null,
    lastError: state.lastError, log: state.log.slice(-5), playlistAgeMs: ageMs };
}

export function activeCount() { let n = 0; for (const id of LIVE.keys()) if (isRunning(id)) n += 1; return n; }
export function stopAll() { for (const id of [...LIVE.keys()]) stopCamera(id); for (const id of [...RECORDERS.keys()]) stopRecording(id); }

export function snapshot(camera, { timeoutMs = 15000 } = {}) {
  return new Promise((resolve, reject) => {
    const args = ['-hide_banner', '-loglevel', 'error', '-nostdin', ...inputArgs(camera),
      '-frames:v', '1', '-q:v', '3', '-f', 'image2pipe', '-vcodec', 'mjpeg', 'pipe:1'];
    const proc = spawn(config.ffmpeg, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    const chunks = []; let stderr = '';
    const timer = setTimeout(() => { try { proc.kill('SIGKILL'); } catch {} reject(new Error('Snapshot timed out - the camera did not respond')); }, timeoutMs);
    proc.stdout.on('data', (d) => chunks.push(d));
    proc.stderr.on('data', (d) => { stderr += d.toString(); });
    proc.on('error', (err) => { clearTimeout(timer); reject(err); });
    proc.on('exit', (code) => {
      clearTimeout(timer);
      const buf = Buffer.concat(chunks);
      if (buf.length > 100) return resolve(buf);
      reject(new Error(stderr.trim().split('\n').pop() || `Camera returned no frame (code ${code})`));
    });
  });
}

/* ----------------------------- recording ----------------------------- */
export const recordingsDirFor = (cameraId) => path.join(paths.recordings, cameraId);

export function startRecording(camera, { reencode = false } = {}) {
  stopRecording(camera.id);
  const dir = recordingsDirFor(camera.id);
  fs.mkdirSync(dir, { recursive: true });

  // Stream-copy is cheap but only works when the source codec is MP4-friendly
  // (H.264/H.265 from a real camera). Demo feeds and MJPEG sources must be
  // transcoded, so we fall back automatically after a failed first attempt.
  const video = reencode
    ? ['-c:v', 'libx264', '-preset', 'veryfast', '-tune', 'zerolatency', '-crf', '26',
       '-pix_fmt', 'yuv420p', '-vf', 'scale=w=min(1280\\,iw):h=-2']
    : ['-c:v', 'copy'];

  const args = ['-hide_banner', '-loglevel', 'warning', '-nostdin', ...inputArgs(camera),
    ...video, ...audioArgs(camera), '-f', 'segment',
    '-segment_time', String(config.segmentSeconds), '-reset_timestamps', '1', '-strftime', '1',
    '-segment_format', 'mp4', '-movflags', '+frag_keyframe+empty_moov+default_base_moof',
    path.join(dir, 'rec_%Y%m%d-%H%M%S.mp4')];

  const state = { proc: null, desired: true, startedAt: Date.now(), lastError: null, reencode };
  const proc = spawn(config.ffmpeg, args, { stdio: ['ignore', 'ignore', 'pipe'] });
  state.proc = proc;
  RECORDERS.set(camera.id, state);

  proc.stderr.on('data', (d) => {
    const t = d.toString().trim();
    if (/error|failed|could not|invalid/i.test(t)) state.lastError = t.slice(0, 300);
  });
  proc.on('error', (err) => { state.lastError = `ffmpeg could not start: ${err.message}`; });
  proc.on('exit', (code) => {
    if (!state.desired) return;
    const lived = Date.now() - state.startedAt;
    if (code !== 0 && !reencode && lived < 20000) {
      state.desired = false;
      try { startRecording(camera, { reencode: true }); } catch {}
      return;
    }
    if (lived < 4000) { state.desired = false; return; } // crash loop guard
    setTimeout(() => {
      if (state.desired && RECORDERS.get(camera.id) === state) {
        try { startRecording(camera, { reencode }); } catch {}
      }
    }, 5000).unref?.();
  });
  return state;
}

export function stopRecording(cameraId) {
  const state = RECORDERS.get(cameraId);
  if (!state) return false;
  state.desired = false;
  RECORDERS.delete(cameraId);
  try { state.proc?.kill('SIGTERM'); } catch {}
  return true;
}

export const recordingStatus = (cameraId) => {
  const state = RECORDERS.get(cameraId);
  const active = Boolean(state && state.desired && state.proc && state.proc.exitCode === null);
  return { recording: active, active, startedAt: state ? new Date(state.startedAt).toISOString() : null };
};

export function listRecordings(cameraId) {
  const dir = recordingsDirFor(cameraId);
  let files = [];
  try { files = fs.readdirSync(dir).filter((f) => f.endsWith('.mp4')); } catch { return []; }
  return files.map((file) => {
    let stat;
    try { stat = fs.statSync(path.join(dir, file)); } catch { return null; }
    const m = file.match(/rec_(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})(\d{2})\.mp4/);
    const at = m ? `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}Z` : stat.mtime.toISOString();
    return { id: `${cameraId}:${file}`, cameraId, file, name: file, size: stat.size, at, createdAt: at, durationHint: config.segmentSeconds };
  }).filter(Boolean).sort((a, b) => new Date(b.at) - new Date(a.at));
}

export function resolveRecording(cameraId, file) {
  if (!/^rec_\d{8}-\d{6}\.mp4$/.test(file)) return null;
  const full = path.join(recordingsDirFor(cameraId), file);
  return fs.existsSync(full) ? full : null;
}
export function deleteRecording(cameraId, file) {
  const full = resolveRecording(cameraId, file);
  if (!full) return false;
  fs.unlinkSync(full);
  return true;
}
export function storageUsage() {
  let bytes = 0; let files = 0;
  const walk = (dir) => {
    let entries = [];
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      const full = path.join(dir, e.name);
      if (e.isDirectory()) walk(full);
      else { try { bytes += fs.statSync(full).size; files += 1; } catch {} }
    }
  };
  walk(paths.recordings);
  return { bytes, files };
}
