import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { config, paths } from './config.js';
import { db, initDb } from './db.js';
import { hashPassword, publicUser } from './auth.js';
import { planFor } from './plans.js';
import { stopAll, startCamera } from './streamManager.js';
import { stopAllDetectors, startMotionDetector } from './motion.js';
import authRoutes from './routes/auth.js';
import cameraRoutes from './routes/cameras.js';
import ingestRoutes from './routes/ingest.js';
import adminRoutes from './routes/admin.js';
import mediaRoutes from './routes/media.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);

app.use(express.json({ limit: '1mb' }));
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  next();
});

app.get('/healthz', (req, res) => res.json({ ok: true, service: 'ntandomods-cctv-gateway', uptime: Math.round(process.uptime()), storage: db.backend, at: new Date().toISOString() }));

app.get('/api/meta', (req, res) => {
  res.json({
    brand: config.brand, maker: 'Ntandomods', version: '1.0.0',
    allowRegistration: config.allowRegistration, requireApproval: config.requireApproval,
    ffmpeg: fs.existsSync(config.ffmpeg) || config.ffmpeg === 'ffmpeg',
    users: db.users().length,
  });
});

app.use('/api/auth', authRoutes);
app.use('/api/ingest', ingestRoutes);
app.use('/api/cameras', cameraRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/media', mediaRoutes);

const hlsVendor = path.join(paths.root, 'node_modules', 'hls.js', 'dist');
app.use('/vendor/hls', express.static(hlsVendor, { maxAge: '7d', immutable: true }));
app.use(express.static(paths.public, { maxAge: config.env === 'production' ? '1h' : 0, etag: true, extensions: ['html'] }));

app.use('/api', (req, res) => res.status(404).json({ error: 'Endpoint not found' }));

app.get('*', (req, res, next) => {
  if (req.path.startsWith('/api/')) return next();
  res.sendFile(path.join(paths.public, 'index.html'));
});

app.use((err, req, res, next) => {
  console.error('[error]', err?.stack || err);
  if (res.headersSent) return next(err);
  res.status(err.status || 500).json({ error: err.publicMessage || 'Something went wrong on our side' });
});

async function seedAdmin() {
  const existing = db.userByUsername(config.adminUsername) || db.userByLogin(config.adminUsername);
  if (existing) {
    if (existing.role !== 'admin') db.updateUser(existing.id, { role: 'admin', status: 'approved' });
    console.log(`[seed] admin ready: ${existing.username || existing.email}`);
    return existing;
  }
  const admin = {
    id: crypto.randomUUID(),
    name: 'Ntando',
    username: config.adminUsername,
    email: config.adminEmail.toLowerCase(),
    passwordHash: await hashPassword(config.adminPassword),
    role: 'admin',
    status: 'approved',
    plan: 'business',
    requestedPlan: null,
    createdAt: new Date().toISOString(),
    approvedAt: new Date().toISOString(),
    lastLoginAt: null,
  };
  db.addUser(admin);
  db.audit({ actor: 'system', action: 'admin.seed', detail: `Seeded administrator ${config.adminUsername}` });
  console.log(`[seed] created administrator ${config.adminUsername}`);
  return admin;
}

let server = null;

// After a crash or redeploy ffmpeg is gone; bring back the cameras that were running, staggered
// so the instance is not hit by every probe/encoder at the same moment.
function resumeCameras() {
  const todo = db.cameras().filter((c) => c.monitoring);
  if (!todo.length) return;
  console.log(`[resume] restarting ${todo.length} camera(s)`);
  todo.forEach((camera, i) => setTimeout(() => {
    try {
      startCamera(camera);
      if (camera.motionEnabled) startMotionDetector(camera, (event) => db.addEvent(event));
    } catch (e) { console.error('[resume] failed', camera.name, e.message); }
  }, 1500 * i).unref?.());
}

async function start() {
  // Connect the storage backend before anything touches the database.
  await initDb();

  server = app.listen(config.port, config.host, async () => {
    await seedAdmin();
    console.log(`\n  ${config.brand} CCTV Gateway`);
    console.log(`  → http://localhost:${config.port}`);
    console.log(`  → admin: ${config.adminUsername}`);
    console.log(`  → storage: ${db.backend}`);
    console.log(`  → data: ${paths.data}\n`);
    if (config.resumeOnBoot) resumeCameras();
  });
  return server;
}

start().catch((err) => {
  console.error('[fatal] startup failed:', err?.stack || err?.message || err);
  process.exit(1);
});

let shuttingDown = false;
function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`\n[shutdown] ${signal} received, stopping streams...`);
  try { stopAll(); } catch {}
  try { stopAllDetectors(); } catch {}
  try { db.flush(); } catch {}
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 4000).unref();
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('unhandledRejection', (err) => console.error('[unhandledRejection]', err));
