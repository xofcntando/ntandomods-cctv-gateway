import { Router } from 'express';
import { db } from '../db.js';
import { planFor, publicPlans } from '../plans.js';
import crypto from 'node:crypto';
import { requireAdmin, publicUser, hashPassword } from '../auth.js';
import { publicCamera } from './cameras.js';
import { activeCount, storageUsage, stopCamera } from '../streamManager.js';
import { stopMotionDetector } from '../motion.js';

const router = Router();
router.use(requireAdmin);

router.get('/overview', (req, res) => {
  const users = db.users();
  const cameras = db.cameras();
  const pending = users.filter((u) => u.status === 'pending');
  const byPlan = {};
  for (const u of users) byPlan[u.plan] = (byPlan[u.plan] || 0) + 1;
  const mrr = users.reduce((sum, u) => (u.status === 'approved' ? sum + (planFor(u.plan).price || 0) : sum), 0);
  res.json({
    stats: { users: users.length, pending: pending.length, cameras: cameras.length, liveStreams: activeCount(),
      events: db.events({ limit: 3000 }).length, storage: storageUsage(), mrr: Number(mrr.toFixed(2)), byPlan },
    pending: pending.map(publicUser),
    plans: publicPlans(),
    audit: db.auditLog(30),
  });
});

router.get('/users', (req, res) => {
  res.json({ users: db.users().map((u) => ({ ...publicUser(u), cameraCount: db.camerasFor(u.id).length })) });
});

// Admin creates an account directly: approved immediately, admin hands the login to the person.
router.post('/users', async (req, res) => {
  try {
    const username = String(req.body?.username || '').trim();
    const email = String(req.body?.email || '').trim().toLowerCase() || (username ? `${username.toLowerCase()}@users.local` : '');
    const password = String(req.body?.password || '');
    const name = String(req.body?.name || '').trim() || username || email.split('@')[0];
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return res.status(400).json({ error: 'Enter a valid email address' });
    if (password.length < 8) return res.status(400).json({ error: 'Password must be at least 8 characters' });
    if (username && !/^[a-zA-Z0-9._-]{3,24}$/.test(username)) return res.status(400).json({ error: 'Username: 3-24 letters, numbers, dot, dash or underscore' });
    if (db.userByEmail(email)) return res.status(409).json({ error: 'An account with that email already exists' });
    if (username && db.userByUsername(username)) return res.status(409).json({ error: 'That username is taken' });
    const user = {
      id: crypto.randomUUID(), email, username: username || null, name,
      role: req.body?.role === 'admin' ? 'admin' : 'user', status: 'approved',
      plan: planFor(String(req.body?.plan || 'starter')).id, requestedPlan: null,
      passwordHash: await hashPassword(password),
      createdAt: new Date().toISOString(), approvedAt: new Date().toISOString(), approvedBy: req.user.email, lastLoginAt: null,
    };
    db.addUser(user);
    db.audit({ action: 'user.create', actor: req.user.email, detail: `${user.email} plan=${user.plan} role=${user.role}` });
    res.status(201).json({ user: publicUser(user) });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.post('/users/:id/approve', (req, res) => {
  const user = db.userById(req.params.id);
  if (!user) return res.status(404).json({ error: 'User not found' });
  const planId = req.body?.plan ? planFor(req.body.plan).id : (user.requestedPlan || user.plan);
  const updated = db.updateUser(user.id, { status: 'approved', plan: planId, requestedPlan: null,
    approvedAt: new Date().toISOString(), approvedBy: req.user.email });
  db.audit({ action: 'user.approve', actor: req.user.email, detail: `${updated.email} -> ${planId}` });
  res.json({ user: publicUser(updated) });
});

router.post('/users/:id/suspend', (req, res) => {
  const user = db.userById(req.params.id);
  if (!user) return res.status(404).json({ error: 'User not found' });
  if (user.id === req.user.id) return res.status(400).json({ error: 'You cannot suspend your own account' });
  const updated = db.updateUser(user.id, { status: 'suspended' });
  db.audit({ action: 'user.suspend', actor: req.user.email, detail: updated.email });
  res.json({ user: publicUser(updated) });
});

router.post('/users/:id/reinstate', (req, res) => {
  const user = db.userById(req.params.id);
  if (!user) return res.status(404).json({ error: 'User not found' });
  const updated = db.updateUser(user.id, { status: 'approved' });
  db.audit({ action: 'user.reinstate', actor: req.user.email, detail: updated.email });
  res.json({ user: publicUser(updated) });
});

router.post('/users/:id/plan', (req, res) => {
  const user = db.userById(req.params.id);
  if (!user) return res.status(404).json({ error: 'User not found' });
  if (!req.body?.plan) return res.status(400).json({ error: 'Choose a plan' });
  const updated = db.updateUser(user.id, { plan: planFor(req.body.plan).id, requestedPlan: null });
  db.audit({ action: 'user.plan', actor: req.user.email, detail: `${updated.email} -> ${updated.plan}` });
  res.json({ user: publicUser(updated) });
});

router.post('/users/:id/role', (req, res) => {
  const user = db.userById(req.params.id);
  if (!user) return res.status(404).json({ error: 'User not found' });
  if (user.id === req.user.id) return res.status(400).json({ error: 'You cannot change your own role' });
  const role = req.body?.role === 'admin' ? 'admin' : 'user';
  const updated = db.updateUser(user.id, { role });
  db.audit({ action: 'user.role', actor: req.user.email, detail: `${updated.email} -> ${role}` });
  res.json({ user: publicUser(updated) });
});

router.delete('/users/:id', (req, res) => {
  const user = db.userById(req.params.id);
  if (!user) return res.status(404).json({ error: 'User not found' });
  if (user.id === req.user.id) return res.status(400).json({ error: 'You cannot delete your own account' });
  for (const camera of db.camerasFor(user.id)) { stopCamera(camera.id); stopMotionDetector(camera.id); }
  db.removeUser(user.id);
  db.audit({ action: 'user.delete', actor: req.user.email, detail: user.email });
  res.json({ ok: true });
});

router.get('/cameras', (req, res) => {
  res.json({ cameras: db.cameras().map((c) => {
    const owner = db.userById(c.ownerId);
    return { ...publicCamera(c), ownerEmail: owner?.email || 'unknown', ownerName: owner?.name || 'unknown' };
  }) });
});

router.post('/cameras/:id/stop', (req, res) => {
  const camera = db.cameraById(req.params.id);
  if (!camera) return res.status(404).json({ error: 'Camera not found' });
  stopCamera(camera.id); stopMotionDetector(camera.id);
  db.updateCamera(camera.id, { monitoring: false });
  db.audit({ action: 'camera.force-stop', actor: req.user.email, detail: camera.name });
  res.json({ ok: true });
});

router.get('/audit', (req, res) => res.json({ audit: db.auditLog(100) }));

/* ---- persistence helpers -----------------------------------------------
   JSON backend: Render's free instances have no disk, so the whole database
   is exported as base64 and pasted into DB_SNAPSHOT. On boot the server
   writes it back to db.json before seeding the admin account.
   Mongo backend: data already lives outside the container, so the snapshot
   is only useful as an offline copy.                                    */

router.get('/backup', async (req, res) => {
  db.audit({ action: 'db.backup', actor: req.user.email, detail: `download (${db.backend})` });
  const payload = await db.liveSnapshot();
  res.setHeader('content-disposition', `attachment; filename="ntandomods-backup-${new Date().toISOString().slice(0, 10)}.json"`);
  res.type('application/json').send(JSON.stringify(payload, null, 2));
});

router.get('/snapshot', (req, res) => {
  const b64 = db.snapshotBase64();
  const mongo = db.backend === 'mongo';
  res.json({
    backend: db.backend,
    envVar: 'DB_SNAPSHOT',
    base64: b64,
    bytes: Buffer.byteLength(b64, 'utf8'),
    counts: db.stats(),
    instructions: mongo
      ? 'Running on MongoDB — your data is already durable. This value is an offline copy you can POST to /api/admin/restore if you ever need to rebuild the database.'
      : 'Render Dashboard → your service → Environment → add DB_SNAPSHOT with this value → Save (redeploys).',
  });
});

/* Restore a backup into the active backend. Accepts either the plain db.json
   export or the base64 blob from /snapshot. Used to move a JSON deployment
   onto MongoDB without losing accounts and cameras. */
router.post('/restore', async (req, res) => {
  const { base64, data, mode = 'merge' } = req.body || {};
  let payload = data;
  if (!payload && base64) {
    try { payload = JSON.parse(Buffer.from(String(base64).trim(), 'base64').toString('utf8')); }
    catch { return res.status(400).json({ error: 'base64 is not valid JSON' }); }
  }
  if (!payload || typeof payload !== 'object') {
    return res.status(400).json({ error: 'Send { data: {...} } or { base64: "..." }' });
  }
  if (mode === 'replace') {
    for (const u of db.users()) db.removeUser(u.id);
    for (const c of db.cameras()) db.removeCamera(c.id);
    db.clearEvents();
  }
  if (typeof db.importData !== 'function') {
    return res.status(409).json({ error: `The ${db.backend} backend cannot import data. Set MONGO_URL to restore into MongoDB.` });
  }
  const imported = await db.importData(payload);
  db.audit({ action: 'db.restore', actor: req.user.email, detail: `${mode}: ${JSON.stringify(imported)}` });
  res.json({ ok: true, backend: db.backend, mode, imported, counts: db.stats() });
});

export default router;
