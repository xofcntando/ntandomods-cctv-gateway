import { Router } from 'express';
import { db } from '../db.js';
import { planFor, publicPlans } from '../plans.js';
import { requireAdmin, publicUser } from '../auth.js';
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

/* ---- free-tier persistence helpers -------------------------------------
   Render's free instances have no disk, so the whole database is exported as
   base64 and pasted into the DB_SNAPSHOT environment variable. On boot the
   server writes it back to db.json before seeding the admin account.        */

router.get('/backup', (req, res) => {
  db.audit({ action: 'db.backup', actor: req.user.email, detail: 'download' });
  res.setHeader('content-disposition', `attachment; filename="ntandomods-backup-${new Date().toISOString().slice(0, 10)}.json"`);
  res.type('application/json').send(db.snapshotJson());
});

router.get('/snapshot', (req, res) => {
  const b64 = db.snapshotBase64();
  res.json({
    envVar: 'DB_SNAPSHOT',
    base64: b64,
    bytes: Buffer.byteLength(b64, 'utf8'),
    counts: db.stats(),
    instructions: 'Render Dashboard → your service → Environment → add DB_SNAPSHOT with this value → Save (redeploys).',
  });
});

export default router;
