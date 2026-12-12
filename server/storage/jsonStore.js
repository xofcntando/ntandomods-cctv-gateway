import fs from 'node:fs';
import path from 'node:path';
import { config } from '../config.js';

export const EMPTY = {
  users: [],
  cameras: [],
  events: [],
  audit: [],
  meta: { createdAt: new Date().toISOString() },
};

/* Free Render instances have no persistent disk, so the database is restored
   from the DB_SNAPSHOT environment variable (base64 of db.json) on boot.
   The admin console can produce that value from the current database. */
function restoreFromSnapshot(file) {
  const raw = String(config.dbSnapshot || '').trim();
  if (!raw) return false;
  if (fs.existsSync(file)) return false;              // real data wins
  try {
    const json = Buffer.from(raw, 'base64').toString('utf8');
    JSON.parse(json);                                  // validate before writing
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, json, { mode: 0o600 });
    console.log('[db] restored database from DB_SNAPSHOT');
    return true;
  } catch (err) {
    console.error('[db] DB_SNAPSHOT is not valid base64 JSON:', err.message);
    return false;
  }
}

/* File-backed store. Single JSON document, debounced atomic writes.
   This is the default backend and needs no external service. */
export class JsonStore {
  constructor(file) {
    this.backend = 'json';
    this.file = file;
    this.data = structuredClone(EMPTY);
    this.timer = null;
    restoreFromSnapshot(file);
    this.load();
  }

  /* async lifecycle hooks so index.js can treat every backend the same */
  async init() { return this; }
  async close() { this.flush(); }

  load() {
    try {
      if (fs.existsSync(this.file)) {
        const parsed = JSON.parse(fs.readFileSync(this.file, 'utf8'));
        this.data = { ...structuredClone(EMPTY), ...parsed };
      }
    } catch (err) {
      console.error('[db] read failed:', err.message);
      this.data = structuredClone(EMPTY);
    }
  }

  save() {
    if (this.timer) return;
    this.timer = setTimeout(() => { this.timer = null; this.flush(); }, 120);
  }

  flush() {
    try {
      fs.mkdirSync(path.dirname(this.file), { recursive: true });
      const tmp = `${this.file}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(this.data, null, 2));
      fs.renameSync(tmp, this.file);
    } catch (err) { console.error('[db] write failed:', err.message); }
  }

  users() { return this.data.users; }
  userById(id) { return this.data.users.find((u) => u.id === id); }
  userByEmail(email) { const e = String(email || '').toLowerCase(); return this.data.users.find((u) => u.email === e); }
  userByUsername(username) { const u = String(username || '').toLowerCase(); return this.data.users.find((x) => String(x.username || '').toLowerCase() === u); }
  userByLogin(login) { const v = String(login || '').trim(); return v ? this.userByEmail(v) || this.userByUsername(v) : null; }
  addUser(user) { this.data.users.push(user); this.save(); return user; }
  updateUser(id, patch) { const u = this.userById(id); if (!u) return null; Object.assign(u, patch); this.save(); return u; }
  removeUser(id) {
    this.data.users = this.data.users.filter((u) => u.id !== id);
    this.data.cameras = this.data.cameras.filter((c) => c.ownerId !== id);
    this.save();
  }

  cameras() { return this.data.cameras; }
  camerasFor(ownerId) { return this.data.cameras.filter((c) => c.ownerId === ownerId); }
  cameraById(id) { return this.data.cameras.find((c) => c.id === id); }
  addCamera(camera) { this.data.cameras.push(camera); this.save(); return camera; }
  updateCamera(id, patch) { const c = this.cameraById(id); if (!c) return null; Object.assign(c, patch, { updatedAt: new Date().toISOString() }); this.save(); return c; }
  removeCamera(id) {
    this.data.cameras = this.data.cameras.filter((c) => c.id !== id);
    this.data.events = this.data.events.filter((e) => e.cameraId !== id);
    this.save();
  }

  events({ ownerId, cameraId, limit = 100 } = {}) {
    let list = this.data.events;
    if (cameraId) list = list.filter((e) => e.cameraId === cameraId);
    if (ownerId) { const mine = new Set(this.camerasFor(ownerId).map((c) => c.id)); list = list.filter((e) => mine.has(e.cameraId)); }
    return [...list].sort((a, b) => new Date(b.at) - new Date(a.at)).slice(0, limit);
  }
  addEvent(event) {
    this.data.events.push(event);
    if (this.data.events.length > 3000) this.data.events = this.data.events.sort((a, b) => new Date(b.at) - new Date(a.at)).slice(0, 3000);
    this.save();
    return event;
  }
  clearEvents(cameraId) {
    this.data.events = cameraId ? this.data.events.filter((e) => e.cameraId !== cameraId) : [];
    this.save();
  }

  audit(entry) {
    this.data.audit.unshift({ ...entry, at: new Date().toISOString() });
    if (this.data.audit.length > 500) this.data.audit.length = 500;
    this.save();
  }
  auditLog(limit = 50) { return this.data.audit.slice(0, limit); }

  /* base64 of the whole database — paste into DB_SNAPSHOT to survive a redeploy */
  snapshotBase64() { return Buffer.from(JSON.stringify(this.data), 'utf8').toString('base64'); }
  snapshotJson() { return JSON.stringify(this.data, null, 2); }
  stats() {
    return {
      backend: 'json',
      users: this.data.users.length,
      cameras: this.data.cameras.length,
      events: this.data.events.length,
      bytes: Buffer.byteLength(JSON.stringify(this.data), 'utf8'),
    };
  }
}
