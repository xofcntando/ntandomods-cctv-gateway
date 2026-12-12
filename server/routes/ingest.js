import { Router } from 'express';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { db } from '../db.js';
import { hlsDirFor } from '../streamManager.js';

/**
 * Push ingest: a small agent on a car, robot or any camera without a public IP runs ffmpeg and
 * PUTs HLS files here. The server only stores files - no ffmpeg runs on the server, so it costs
 * almost no CPU or RAM compared with pulling and transcoding a stream.
 */
const router = Router();
const FILE_RE = /^[A-Za-z0-9_.-]{1,64}\.(m3u8|ts|m4s|mp4)$/;

function authorize(req, res) {
  const camera = db.cameraById(req.params.id);
  const key = String(req.params.key || '');
  const ok = camera && camera.source === 'push' && camera.ingestKey
    && key.length === camera.ingestKey.length && crypto.timingSafeEqual(Buffer.from(key), Buffer.from(camera.ingestKey));
  if (!ok) { res.status(403).json({ error: 'Invalid camera or key' }); return null; }
  if (!FILE_RE.test(req.params.file)) { res.status(400).json({ error: 'Bad file name' }); return null; }
  return camera;
}

function prune(dir, playlist) {
  try {
    const keep = new Set(playlist.split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#')).map((l) => path.basename(l.split('?')[0])));
    for (const f of fs.readdirSync(dir)) {
      if (f === 'index.m3u8' || keep.has(f)) continue;
      const st = fs.statSync(path.join(dir, f));
      if (Date.now() - st.mtimeMs > 20000) fs.rmSync(path.join(dir, f), { force: true });   // players may still be fetching recent ones
    }
  } catch {}
}

router.put('/:id/:key/:file', express.raw({ type: () => true, limit: '12mb' }), (req, res) => {
  const camera = authorize(req, res); if (!camera) return;
  const dir = hlsDirFor(camera.id);
  try {
    fs.mkdirSync(dir, { recursive: true });
    const target = path.join(dir, req.params.file === 'index.m3u8' ? 'index.m3u8' : req.params.file);
    const tmp = `${target}.part`;
    fs.writeFileSync(tmp, req.body);
    fs.renameSync(tmp, target);
    if (req.params.file.endsWith('.m3u8')) {
      if (req.params.file !== 'index.m3u8') fs.renameSync(target, path.join(dir, 'index.m3u8'));
      prune(dir, req.body.toString('utf8'));
    }
    res.status(201).end();
  } catch (e) { res.status(500).json({ error: e.message }); }
});

router.delete('/:id/:key/:file', (req, res) => {
  const camera = authorize(req, res); if (!camera) return;
  try { fs.rmSync(path.join(hlsDirFor(camera.id), req.params.file), { force: true }); } catch {}
  res.status(200).end();
});

export default router;
