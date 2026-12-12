import { Router } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { config, paths } from '../config.js';
import { db } from '../db.js';
import { verifyToken } from '../crypto.js';
import { playlistPath, resolveRecording, snapshot } from '../streamManager.js';

/** Media is authorised with a short-lived HMAC token because <video> and HLS
 *  segment requests cannot carry an Authorization header on every platform. */
const router = Router();

function authorize(req, res) {
  const token = String(req.query.token || '');
  const payload = verifyToken(token, config.appSecret);
  if (!payload || payload.scope !== 'media') { res.status(403).json({ error: 'Invalid or expired stream token' }); return null; }
  const camera = db.cameraById(req.params.cameraId || payload.cid);
  if (!camera) { res.status(404).json({ error: 'Camera not found' }); return null; }
  const user = db.userById(payload.uid);
  if (!user || (camera.ownerId !== user.id && user.role !== 'admin')) { res.status(403).json({ error: 'Not allowed' }); return null; }
  return { camera, user };
}

router.get('/:cameraId/index.m3u8', (req, res) => {
  const ctx = authorize(req, res);
  if (!ctx) return;
  const file = playlistPath(ctx.camera.id);
  if (!fs.existsSync(file)) return res.status(503).type('text/plain').send('#EXTM3U\n#EXT-X-VERSION:3\n# stream warming up\n');
  try {
    const token = encodeURIComponent(req.query.token);
    const body = fs.readFileSync(file, 'utf8').split('\n').map((line) => {
      const t = line.trim();
      if (!t || t.startsWith('#')) return line;
      return `/api/media/${ctx.camera.id}/${t}?token=${token}`;
    }).join('\n');
    res.set('Content-Type', 'application/vnd.apple.mpegurl');
    res.set('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.set('Access-Control-Allow-Origin', '*');
    res.send(body);
  } catch (err) { res.status(500).type('text/plain').send(`# error: ${err.message}`); }
});

router.get('/:cameraId/:segment', (req, res, next) => {
  if (!/^seg_\d+\.ts$/.test(req.params.segment)) return next();
  const ctx = authorize(req, res);
  if (!ctx) return;
  const file = path.join(paths.hls, ctx.camera.id, req.params.segment);
  if (!fs.existsSync(file)) return res.status(404).end();
  res.set('Content-Type', 'video/mp2t');
  res.set('Cache-Control', 'public, max-age=30');
  res.set('Access-Control-Allow-Origin', '*');
  fs.createReadStream(file).pipe(res);
});

router.get('/:cameraId/snapshot.jpg', async (req, res) => {
  const ctx = authorize(req, res);
  if (!ctx) return;
  try {
    const jpeg = await snapshot(ctx.camera);
    res.set('Content-Type', 'image/jpeg');
    res.set('Cache-Control', 'no-store');
    res.send(jpeg);
  } catch (err) { res.status(502).json({ error: err.message }); }
});

router.get('/recordings/:cameraId/:file', (req, res) => {
  const ctx = authorize(req, res);
  if (!ctx) return;
  const file = resolveRecording(ctx.camera.id, req.params.file);
  if (!file) return res.status(404).json({ error: 'Recording not found' });
  res.set('Content-Type', 'video/mp4');
  res.sendFile(path.resolve(file));
});

router.get('/events/:file', (req, res) => {
  if (!verifyToken(String(req.query.token || ''), config.appSecret)) return res.status(403).end();
  if (!/^[a-zA-Z0-9-]+\.jpg$/.test(req.params.file)) return res.status(400).end();
  const file = path.join(paths.events, req.params.file);
  if (!fs.existsSync(file)) return res.status(404).end();
  res.set('Content-Type', 'image/jpeg');
  res.set('Cache-Control', 'public, max-age=3600');
  fs.createReadStream(file).pipe(res);
});

export default router;
