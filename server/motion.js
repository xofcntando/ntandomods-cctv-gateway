import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import jpeg from 'jpeg-js';
import { config, paths } from './config.js';
import { sourceUrl } from './streamManager.js';

/** Frame-difference motion detection: ffmpeg decodes 1fps @320px to MJPEG,
 *  jpeg-js decodes frames, we compare luma delta + changed-pixel ratio. */
const DETECTORS = new Map();
const MAX_DETECTORS = Number(process.env.MAX_MOTION_DETECTORS || 8);
const SOI = Buffer.from([0xff, 0xd8]);
const EOI = Buffer.from([0xff, 0xd9]);

function detectorArgs(camera) {
  const args = ['-hide_banner', '-loglevel', 'error', '-nostdin'];
  if (camera.source === 'demo') args.push('-re', '-f', 'lavfi', '-i', 'testsrc2=size=640x360:rate=10');
  else {
    if (String(camera.url || '').toLowerCase().startsWith('rtsp')) args.push('-rtsp_transport', camera.transport || 'tcp');
    args.push('-i', sourceUrl(camera));
  }
  args.push('-an', '-vf', 'fps=1,scale=320:-2', '-q:v', '7', '-f', 'image2pipe', '-vcodec', 'mjpeg', 'pipe:1');
  return args;
}
function extractJpegs(buffer, onFrame) {
  let start = buffer.indexOf(SOI);
  while (start !== -1) {
    const end = buffer.indexOf(EOI, start + 2);
    if (end === -1) break;
    onFrame(buffer.subarray(start, end + 2));
    start = buffer.indexOf(SOI, end + 2);
  }
  return start === -1 ? Buffer.alloc(0) : buffer.subarray(start);
}
function luma(frame) {
  const { data, width, height } = jpeg.decode(frame, { useTArray: true, formatAsRGBA: true });
  const out = new Float32Array(width * height);
  for (let i = 0, p = 0; i < data.length; i += 4, p += 1) out[p] = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
  return { luma: out, width, height };
}

export function startMotionDetector(camera, onEvent) {
  if (DETECTORS.size >= MAX_DETECTORS && !DETECTORS.has(camera.id)) return { error: `Motion detection limit reached (${MAX_DETECTORS} cameras)` };
  stopMotionDetector(camera.id);
  const state = { cameraId: camera.id, desired: true, proc: null, prev: null, lastEventAt: 0,
    threshold: Number(camera.motionSensitivity || 7), cooldownMs: 20000, frames: 0 };
  const proc = spawn(config.ffmpeg, detectorArgs(camera), { stdio: ['ignore', 'pipe', 'pipe'] });
  state.proc = proc;
  DETECTORS.set(camera.id, state);

  let buffer = Buffer.alloc(0);
  proc.stdout.on('data', (chunk) => {
    buffer = Buffer.concat([buffer, chunk]);
    if (buffer.length > 4 * 1024 * 1024) buffer = Buffer.alloc(0);
    buffer = extractJpegs(buffer, (frame) => {
      state.frames += 1;
      let current;
      try { current = luma(frame); } catch { return; }
      if (state.prev && state.prev.luma.length === current.luma.length) {
        let sum = 0; let changed = 0;
        for (let i = 0; i < current.luma.length; i += 1) {
          const d = Math.abs(current.luma[i] - state.prev.luma[i]);
          sum += d;
          if (d > 25) changed += 1;
        }
        const meanDiff = sum / current.luma.length;
        const changedRatio = changed / current.luma.length;
        const now = Date.now();
        if ((meanDiff > state.threshold || changedRatio > 0.04) && now - state.lastEventAt > state.cooldownMs) {
          state.lastEventAt = now;
          const filename = `${camera.id}-${now}.jpg`;
          try { fs.writeFileSync(path.join(paths.events, filename), frame); } catch {}
          onEvent({ cameraId: camera.id, cameraName: camera.name, type: 'motion', at: new Date(now).toISOString(),
            score: Number(meanDiff.toFixed(2)), changedRatio: Number(changedRatio.toFixed(3)), thumbnail: filename });
        }
      }
      state.prev = current;
    });
  });
  proc.stderr.on('data', () => {});
  proc.on('error', () => {});
  proc.on('exit', () => {
    if (!state.desired || DETECTORS.get(camera.id) !== state) return;
    setTimeout(() => {
      if (state.desired && DETECTORS.get(camera.id) === state) { try { startMotionDetector(camera, onEvent); } catch {} }
    }, 8000).unref?.();
  });
  return { ok: true };
}

export function stopMotionDetector(cameraId) {
  const state = DETECTORS.get(cameraId);
  if (!state) return false;
  state.desired = false;
  DETECTORS.delete(cameraId);
  try { state.proc?.kill('SIGTERM'); } catch {}
  return true;
}
export const motionStatus = (cameraId) => {
  const state = DETECTORS.get(cameraId);
  return { enabled: Boolean(state && state.desired), frames: state?.frames || 0 };
};
export const stopAllDetectors = () => { for (const id of [...DETECTORS.keys()]) stopMotionDetector(id); };
