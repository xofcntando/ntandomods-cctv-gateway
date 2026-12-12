import { Router } from 'express';
import crypto from 'node:crypto';
import { db } from '../db.js';
import { config } from '../config.js';
import { planFor } from '../plans.js';
import { requireAuth } from '../auth.js';
import { encrypt, signToken, redactUrl } from '../crypto.js';
import {
  startCamera, stopCamera, streamStatus, snapshot, startRecording, stopRecording,
  recordingStatus, listRecordings, deleteRecording,
} from '../streamManager.js';
import { startMotionDetector, stopMotionDetector, motionStatus } from '../motion.js';
import { probeCamera } from '../probe.js';

const BITRATES = ['900k', '1200k', '1800k', '2500k', '4000k'];
const cleanBitrate = (v) => { const b = String(v || '').trim().toLowerCase(); return BITRATES.includes(b) ? b : null; };
function privateHostWarning(url) {
  try {
    const h = new URL(url).hostname;
    if (/^(10\.|192\.168\.|127\.|169\.254\.)/.test(h) || /^172\.(1[6-9]|2\d|3[01])\./.test(h) || h === 'localhost' || h.endsWith('.local')) {
      return `${h} is a private network address. This gateway runs in the cloud and cannot reach it. Use a public IP/domain with the port forwarded, or a tunnel (Tailscale / Cloudflare Tunnel).`;
    }
  } catch {}
  return null;
}

function agentCommand(req, camera) {
  if (camera.source !== 'push') return null;
  const base = config.publicUrl || `${req.headers['x-forwarded-proto'] || req.protocol}://${req.headers['x-forwarded-host'] || req.get('host')}`;
  return `GATEWAY=${base} CAM_ID=${camera.id} KEY=${camera.ingestKey} SOURCE=/dev/video0 ./ntando-agent.sh`;
}

const router = Router();
router.use(requireAuth);

export function publicCamera(camera) {
  return {
    id: camera.id, name: camera.name, location: camera.location || '', source: camera.source,
    url: redactUrl(camera.url), username: camera.username || '', hasPassword: Boolean(camera.password),
    transport: camera.transport || 'tcp', transcode: camera.transcode !== false,
    audio: camera.audio !== false, bitrate: camera.bitrate || '1800k',
    motionEnabled: Boolean(camera.motionEnabled), motionSensitivity: camera.motionSensitivity || 7,
    monitoring: Boolean(camera.monitoring), recording: Boolean(camera.recording),
    createdAt: camera.createdAt, updatedAt: camera.updatedAt || camera.createdAt,
    stream: streamStatus(camera.id), motion: motionStatus(camera.id), recorder: recordingStatus(camera.id),
  };
}

const owned = (req, res) => {
  const camera = db.cameraById(req.params.id);
  if (!camera) { res.status(404).json({ error: 'Camera not found' }); return null; }
  if (camera.ownerId !== req.user.id && req.user.role !== 'admin') {
    res.status(403).json({ error: 'You do not have access to this camera' }); return null;
  }
  return camera;
};

router.get('/', (req, res) => {
  const plan = planFor(req.user.plan);
  res.json({
    cameras: db.camerasFor(req.user.id).map(publicCamera),
    plan: { id: plan.id, name: plan.name, cameraLimit: plan.cameras, recording: plan.recording, motionAlerts: plan.motionAlerts },
  });
});

router.post('/', (req, res) => {
  try {
    const plan = planFor(req.user.plan);
    if (db.camerasFor(req.user.id).length >= plan.cameras) {
      return res.status(402).json({ error: `Your ${plan.name} plan allows ${plan.cameras} camera${plan.cameras === 1 ? '' : 's'}. Upgrade to add more.`, upgrade: true });
    }
    if (db.cameras().length >= config.maxCameras) return res.status(507).json({ error: 'This gateway has reached its camera capacity' });

    const name = String(req.body?.name || '').trim();
    if (!name) return res.status(400).json({ error: 'Give the camera a name' });
    const source = ['rtsp', 'http', 'demo', 'push'].includes(req.body?.source) ? req.body.source : 'rtsp';
    const url = String(req.body?.url || '').trim();
    if (source !== 'demo' && source !== 'push') {
      if (!url) return res.status(400).json({ error: 'Enter the camera stream URL' });
      if (!/^(rtsp|rtsps|http|https):\/\//i.test(url)) return res.status(400).json({ error: 'URL must start with rtsp://, rtsps://, http:// or https://' });
    }

    const bitrate = req.body?.bitrate ? cleanBitrate(req.body.bitrate) : '1800k';
    if (!bitrate) return res.status(400).json({ error: `Bitrate must be one of ${BITRATES.join(', ')}` });

    const camera = {
      id: crypto.randomUUID().slice(0, 8), ownerId: req.user.id,
      name: name.slice(0, 60), location: String(req.body?.location || '').slice(0, 80),
      source, url, ingestKey: source === 'push' ? crypto.randomBytes(18).toString('hex') : undefined, username: String(req.body?.username || '').slice(0, 64),
      password: encrypt(String(req.body?.password || ''), config.appSecret),
      transport: req.body?.transport === 'udp' ? 'udp' : 'tcp',
      transcode: req.body?.transcode !== false, audio: req.body?.audio !== false,
      bitrate,
      motionEnabled: Boolean(req.body?.motionEnabled) && plan.motionAlerts,
      motionSensitivity: Number(req.body?.motionSensitivity || 7),
      monitoring: false, recording: false, createdAt: new Date().toISOString(),
    };
    db.addCamera(camera);
    db.audit({ action: 'camera.create', actor: req.user.email, detail: `${camera.name} (${source})` });
    let streamWarning = null;
    try { startCamera(camera); }
    catch (e) {
      // e.g. MAX_STREAMS reached on a small instance — keep the camera, warn the client
      streamWarning = e.message;
      console.error('[camera] start failed', e.message);
      db.updateCamera(camera.id, { monitoring: false });
    }
    if (!streamWarning) db.updateCamera(camera.id, { monitoring: true });   // so it resumes after a restart
    if (!streamWarning && source !== 'demo') streamWarning = privateHostWarning(url);
    if (camera.motionEnabled && !streamWarning) {
      try { startMotionDetector(camera, (event) => db.addEvent(event)); } catch (e) { console.error('[motion] start failed', e.message); }
    }
    res.status(201).json({ camera: publicCamera(camera), warning: streamWarning, agentCommand: agentCommand(req, camera) });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.get('/:id/agent', (req, res) => {
  const camera = owned(req, res);
  if (!camera) return;
  const cmd = agentCommand(req, camera);
  if (!cmd) return res.status(400).json({ error: 'Only push cameras use the agent' });
  res.json({ command: cmd, script: '/agent/ntando-agent.sh' });
});

router.get('/:id', (req, res) => {
  const camera = owned(req, res);
  if (!camera) return;
  res.json({ camera: publicCamera(camera) });
});

router.patch('/:id', (req, res) => {
  const camera = owned(req, res);
  if (!camera) return;
  const patch = {};
  if (req.body?.name) patch.name = String(req.body.name).slice(0, 60);
  if (req.body?.location !== undefined) patch.location = String(req.body.location).slice(0, 80);
  if (req.body?.username !== undefined) patch.username = String(req.body.username).slice(0, 64);
  if (req.body?.password) patch.password = encrypt(String(req.body.password), config.appSecret);
  if (req.body?.transport) patch.transport = req.body.transport === 'udp' ? 'udp' : 'tcp';
  if (req.body?.transcode !== undefined) patch.transcode = Boolean(req.body.transcode);
  if (req.body?.audio !== undefined) patch.audio = Boolean(req.body.audio);
  if (req.body?.bitrate) {
    const b = cleanBitrate(req.body.bitrate);
    if (!b) return res.status(400).json({ error: `Bitrate must be one of ${BITRATES.join(', ')}` });
    patch.bitrate = b;
  }
  if (req.body?.motionSensitivity) patch.motionSensitivity = Number(req.body.motionSensitivity);
  if (req.body?.url) {
    const url = String(req.body.url).trim();
    if (!/^(rtsp|rtsps|http|https):\/\//i.test(url)) return res.status(400).json({ error: 'Invalid stream URL' });
    patch.url = url;
  }
  const updated = db.updateCamera(camera.id, patch);
  if (patch.url || patch.username || patch.password || patch.transport) { try { startCamera(updated); } catch {} }
  res.json({ camera: publicCamera(updated) });
});

router.delete('/:id', (req, res) => {
  const camera = owned(req, res);
  if (!camera) return;
  stopCamera(camera.id); stopRecording(camera.id); stopMotionDetector(camera.id);
  db.removeCamera(camera.id);
  db.audit({ action: 'camera.delete', actor: req.user.email, detail: camera.name });
  res.json({ ok: true });
});

router.post('/:id/test', async (req, res) => {
  const camera = owned(req, res);
  if (!camera) return;
  res.json(await probeCamera(camera));
});

router.post('/:id/start', (req, res) => {
  const camera = owned(req, res);
  if (!camera) return;
  try { startCamera(camera); }
  catch (e) { return res.status(429).json({ error: e.message, limit: true }); }
  db.updateCamera(camera.id, { monitoring: true });
  setTimeout(() => res.json({ camera: publicCamera(db.cameraById(camera.id)) }), 500);
});

router.post('/:id/stop', (req, res) => {
  const camera = owned(req, res);
  if (!camera) return;
  stopCamera(camera.id);
  db.updateCamera(camera.id, { monitoring: false });
  res.json({ camera: publicCamera(db.cameraById(camera.id)) });
});

router.get('/:id/stream', (req, res) => {
  const camera = owned(req, res);
  if (!camera) return;
  const token = signToken({ cid: camera.id, uid: req.user.id, scope: 'media' }, config.appSecret, config.streamTokenTtl);
  res.json({
    token, expiresIn: config.streamTokenTtl,
    hlsUrl: `/api/media/${camera.id}/index.m3u8?token=${token}`,
    snapshotUrl: `/api/media/${camera.id}/snapshot.jpg?token=${token}`,
    status: streamStatus(camera.id),
  });
});

router.post('/:id/snapshot', async (req, res) => {
  const camera = owned(req, res);
  if (!camera) return;
  try {
    const jpeg = await snapshot(camera);
    res.set('Content-Type', 'image/jpeg');
    res.set('Cache-Control', 'no-store');
    res.send(jpeg);
  } catch (err) { res.status(502).json({ error: err.message }); }
});

router.get('/:id/events', (req, res) => {
  const camera = owned(req, res);
  if (!camera) return;
  res.json({ events: db.events({ cameraId: camera.id, limit: 60 }) });
});

router.post('/:id/motion', (req, res) => {
  const camera = owned(req, res);
  if (!camera) return;
  const plan = planFor(req.user.plan);
  const enabled = Boolean(req.body?.enabled);
  if (enabled && !plan.motionAlerts) return res.status(402).json({ error: 'Motion alerts need the Home plan or higher', upgrade: true });
  db.updateCamera(camera.id, { motionEnabled: enabled, motionSensitivity: Number(req.body?.sensitivity || camera.motionSensitivity || 7) });
  const updated = db.cameraById(camera.id);
  if (enabled) {
    const result = startMotionDetector(updated, (event) => db.addEvent(event));
    if (result.error) return res.status(429).json({ error: result.error });
  } else stopMotionDetector(camera.id);
  res.json({ camera: publicCamera(updated) });
});

router.get('/:id/recordings', (req, res) => {
  const camera = owned(req, res);
  if (!camera) return;
  res.json({ recordings: listRecordings(camera.id), status: recordingStatus(camera.id) });
});

router.post('/:id/recordings/start', (req, res) => {
  const camera = owned(req, res);
  if (!camera) return;
  if (!config.recordingEnabled) return res.status(403).json({ error: 'Recording is disabled on this gateway (view-only mode).' });
  if (!planFor(req.user.plan).recording) return res.status(402).json({ error: 'Recording needs the Home plan or higher', upgrade: true });
  startRecording(camera);
  db.updateCamera(camera.id, { recording: true });
  res.json({ status: recordingStatus(camera.id) });
});

router.post('/:id/recordings/stop', (req, res) => {
  const camera = owned(req, res);
  if (!camera) return;
  stopRecording(camera.id);
  db.updateCamera(camera.id, { recording: false });
  res.json({ status: recordingStatus(camera.id) });
});

router.delete('/:id/recordings/:file', (req, res) => {
  const camera = owned(req, res);
  if (!camera) return;
  if (!deleteRecording(camera.id, req.params.file)) return res.status(404).json({ error: 'Recording not found' });
  res.json({ ok: true });
});

export default router;
