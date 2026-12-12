import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { config } from './config.js';
import { db } from './db.js';
import { planFor } from './plans.js';

export const hashPassword = (plain) => bcrypt.hash(plain, 10);
export const checkPassword = (plain, hash) => bcrypt.compare(plain, hash);
export const signSession = (user) => jwt.sign({ sub: user.id, role: user.role }, config.jwtSecret, { expiresIn: config.sessionTtl });

export function publicUser(user) {
  if (!user) return null;
  const plan = planFor(user.plan);
  return {
    id: user.id, name: user.name, username: user.username || null, email: user.email,
    role: user.role, status: user.status || 'approved', plan: plan.id, planName: plan.name,
    cameraLimit: plan.cameras, requestedPlan: user.requestedPlan || null,
    createdAt: user.createdAt, approvedAt: user.approvedAt || null, lastLoginAt: user.lastLoginAt || null,
  };
}
function tokenFrom(req) {
  const header = req.headers.authorization || '';
  if (header.startsWith('Bearer ')) return header.slice(7).trim();
  if (req.query && typeof req.query.token === 'string') return req.query.token;
  return null;
}
export function readSession(req) {
  const token = tokenFrom(req);
  if (!token) return null;
  try { return db.userById(jwt.verify(token, config.jwtSecret).sub) || null; } catch { return null; }
}
export function requireAuth(req, res, next) {
  const user = readSession(req);
  if (!user) return res.status(401).json({ error: 'Please sign in to continue' });
  if (user.status === 'suspended') return res.status(403).json({ error: 'This account has been suspended' });
  if (user.status === 'pending') return res.status(403).json({ error: 'Your account is awaiting admin approval', pending: true });
  // Starter is a 7-day trial counted from approval; admins are exempt.
  if (user.role !== 'admin' && user.plan === 'starter') {
    const start = Date.parse(user.approvedAt || user.createdAt || '');
    if (start && Date.now() > start + 7 * 86400000) {
      return res.status(402).json({ error: 'Your 7-day free trial has ended. Ask the administrator to upgrade your plan.', upgrade: true });
    }
  }
  req.user = user;
  next();
}
export function requireAdmin(req, res, next) {
  const user = readSession(req);
  if (!user) return res.status(401).json({ error: 'Please sign in to continue' });
  if (user.role !== 'admin') return res.status(403).json({ error: 'Administrator access required' });
  req.user = user;
  next();
}
