import { spawn } from 'node:child_process';
import { config } from './config.js';
import { sourceUrl } from './streamManager.js';

export function probeCamera(camera, { timeoutMs = 15000 } = {}) {
  return new Promise((resolve) => {
    if (camera.source === 'demo') return resolve({ ok: true, codec: 'h264', width: 1280, height: 720, fps: 25, note: 'Synthetic test pattern' });
    const url = sourceUrl(camera);
    if (!url) return resolve({ ok: false, error: 'No stream URL configured' });
    const args = ['-hide_banner', '-v', 'error', '-print_format', 'json', '-show_streams'];
    if (url.toLowerCase().startsWith('rtsp')) args.push('-rtsp_transport', camera.transport || 'tcp');
    args.push('-i', url);
    const proc = spawn(config.ffprobe, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let out = ''; let err = '';
    const timer = setTimeout(() => { try { proc.kill('SIGKILL'); } catch {} resolve({ ok: false, error: 'Timed out while contacting the camera' }); }, timeoutMs);
    proc.stdout.on('data', (d) => { out += d.toString(); });
    proc.stderr.on('data', (d) => { err += d.toString(); });
    proc.on('error', (e) => { clearTimeout(timer); resolve({ ok: false, error: `ffprobe not available: ${e.message}` }); });
    proc.on('exit', () => {
      clearTimeout(timer);
      try {
        const parsed = JSON.parse(out);
        const video = (parsed.streams || []).find((s) => s.codec_type === 'video');
        if (!video) return resolve({ ok: false, error: err.trim().split('\n').pop() || 'No video stream found' });
        const [num, den] = String(video.avg_frame_rate || '0/1').split('/').map(Number);
        const codec = String(video.codec_name || '').toLowerCase();
        resolve({ ok: true, codec: video.codec_name, width: video.width, height: video.height,
          fps: den ? Math.round((num / den) * 100) / 100 : null,
          note: ['hevc', 'h265'].includes(codec) ? 'H.265 source - transcoding required for browser playback (on by default)' : null });
      } catch { resolve({ ok: false, error: err.trim().split('\n').pop() || 'Could not read stream info' }); }
    });
  });
}
