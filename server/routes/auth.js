import { Router } from 'express';
import crypto from 'node:crypto';
import { db } from '../db.js';
import { config } from '../config.js';
import { publicPlans, planFor } from '../plans.js';
import { hashPassword, checkPassword, signSession, publicUser, requireAuth } from '../auth.js';

const router = Router();
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

router.get('/config', (req, res) => {
  res.json({
    brand: config.brand, maker: 'Ntandomods',
    needsSetup: db.users().length === 0,
    allowRegistration: config.allowRegistration,
    requireApproval: config.requireApproval,
    plans: publicPlans(),
  });
});

router.post('/register', async (req, res) => {
  try {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const username = String(req.body?.username || '').trim();
    const password = String(req.body?.password || '');
    const name = String(req.body?.name || '').trim() || username || email.split('@')[0];
    const planId = planFor(String(req.body?.plan || 'starter')).id;

    if (!EMAIL_RE.test(email)) return res.status(400).json({ error: 'Enter a valid email address' });
    if (password.length < 8) return res.status(400).json({ error: 'Password must be at least 8 characters' });
    if (username && !/^[a-zA-Z0-9._-]{3,24}$/.test(username)) return res.status(400).json({ error: 'Username: 3-24 letters, numbers, dot, dash or underscore' });

    const isFirstUser = db.users().length === 0;
    if (!isFirstUser && !config.allowRegistration) return res.status(403).json({ error: 'Registration is closed. Contact NtandoMods support.' });
    if (db.users().length >= config.maxUsers) return res.status(403).json({ error: 'User limit reached for this deployment' });
    if (db.userByEmail(email)) return res.status(409).json({ error: 'An account with that email already exists' });
    if (username && db.userByUsername(username)) return res.status(409).json({ error: 'That username is taken' });

    const needsApproval = config.requireApproval && !isFirstUser;
    const user = {
      id: crypto.randomUUID(), email, username: username || null, name,
      role: isFirstUser ? 'admin' : 'user',
      status: needsApproval ? 'pending' : 'approved',
      plan: planId, requestedPlan: null,
      passwordHash: await hashPassword(password),
      createdAt: new Date().toISOString(),
      approvedAt: needsApproval ? null : new Date().toISOString(),
      approvedBy: needsApproval ? null : 'system',
      lastLoginAt: new Date().toISOString(),
    };
    db.addUser(user);
    db.audit({ action: 'user.register', actor: user.email, detail: `plan=${planId} status=${user.status}` });

    if (needsApproval) {
      return res.status(201).json({ pending: true, message: 'Account created. An administrator must approve it before you can sign in.', user: publicUser(user) });
    }
    res.status(201).json({ token: signSession(user), user: publicUser(user) });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.post('/login', async (req, res) => {
  try {
    const login = String(req.body?.login || req.body?.email || req.body?.username || '').trim();
    const password = String(req.body?.password || '');
    const user = db.userByLogin(login);
    if (!user) return res.status(401).json({ error: 'Invalid credentials' });
    if (!(await checkPassword(password, user.passwordHash))) return res.status(401).json({ error: 'Invalid credentials' });
    if (user.status === 'pending') return res.status(403).json({ pending: true, error: 'Your account is awaiting administrator approval.' });
    if (user.status === 'suspended') return res.status(403).json({ error: 'This account has been suspended. Contact NtandoMods support.' });
    user.lastLoginAt = new Date().toISOString();
    db.save();
    db.audit({ action: 'user.login', actor: user.email, detail: 'success' });
    res.json({ token: signSession(user), user: publicUser(user) });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.get('/me', requireAuth, (req, res) => res.json({ user: publicUser(req.user) }));

router.patch('/me', requireAuth, async (req, res) => {
  try {
    const patch = {};
    if (typeof req.body?.name === 'string' && req.body.name.trim()) patch.name = req.body.name.trim().slice(0, 60);
    if (req.body?.password) {
      if (String(req.body.password).length < 8) return res.status(400).json({ error: 'Password must be at least 8 characters' });
      if (!(await checkPassword(String(req.body.currentPassword || ''), req.user.passwordHash))) return res.status(403).json({ error: 'Current password is incorrect' });
      patch.passwordHash = await hashPassword(String(req.body.password));
    }
    res.json({ user: publicUser(db.updateUser(req.user.id, patch)) });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.post('/request-plan', requireAuth, (req, res) => {
  if (!req.body?.plan) return res.status(400).json({ error: 'Choose a plan' });
  const planId = planFor(String(req.body.plan)).id;
  const updated = db.updateUser(req.user.id, { requestedPlan: planId });
  db.audit({ action: 'plan.request', actor: req.user.email, detail: planId });
  res.json({ user: publicUser(updated), message: `Request for the ${planFor(planId).name} plan sent for approval.` });
});

export default router;
