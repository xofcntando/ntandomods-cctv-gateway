import { MongoClient } from 'mongodb';
import { EMPTY } from './jsonStore.js';

const EVENTS_CAP = 3000;
const AUDIT_CAP = 500;

/* MongoDB backend.
 *
 * Every route in this app calls the store synchronously (db.users(), db.cameraById()
 * and so on), so this backend keeps a warm in-memory mirror of the four collections
 * and writes every mutation through to MongoDB. Reads are served from memory, which
 * keeps the API fast and means the routes never had to be rewritten.
 *
 * On boot the mirror is hydrated from Mongo, so data survives redeploys with no
 * snapshot env var and no persistent disk.
 */
export class MongoStore {
  constructor(uri, { dbName = 'ntandomods_cctv', appName = 'ntandomods-cctv-gateway' } = {}) {
    this.backend = 'mongo';
    this.uri = uri;
    this.dbName = dbName;
    this.appName = appName;
    this.client = null;
    this.mongo = null;
    this.data = structuredClone(EMPTY);
    this.ready = false;
    this.queue = Promise.resolve();
  }

  /* ---- lifecycle ------------------------------------------------------- */

  async init() {
    const client = new MongoClient(this.uri, {
      appName: this.appName,
      serverSelectionTimeoutMS: 12000,
      connectTimeoutMS: 12000,
      retryWrites: true,
      maxPoolSize: 10,
    });
    await client.connect();
    this.client = client;
    this.mongo = client.db(this.dbName);

    await this.mongo.command({ ping: 1 });
    await this.ensureIndexes();
    await this.hydrate();

    this.ready = true;
    const host = (() => { try { return new URL(this.uri).host; } catch { return 'unknown'; } })();
    console.log(`[db] mongo connected: ${host}/${this.dbName}`);
    return this;
  }

  async ensureIndexes() {
    await Promise.all([
      this.mongo.collection('users').createIndex({ id: 1 }, { unique: true }),
      this.mongo.collection('users').createIndex({ email: 1 }, { unique: true }),
      this.mongo.collection('users').createIndex({ username: 1 }, { sparse: true }),
      this.mongo.collection('cameras').createIndex({ id: 1 }, { unique: true }),
      this.mongo.collection('cameras').createIndex({ ownerId: 1 }),
      this.mongo.collection('events').createIndex({ id: 1 }, { unique: true }),
      this.mongo.collection('events').createIndex({ cameraId: 1, at: -1 }),
      this.mongo.collection('events').createIndex({ at: -1 }),
      this.mongo.collection('audit').createIndex({ at: -1 }),
    ]);
  }

  async hydrate() {
    const [users, cameras, events, audit] = await Promise.all([
      this.mongo.collection('users').find({}, { projection: { _id: 0 } }).toArray(),
      this.mongo.collection('cameras').find({}, { projection: { _id: 0 } }).toArray(),
      this.mongo.collection('events').find({}, { projection: { _id: 0 } }).sort({ at: -1 }).limit(EVENTS_CAP).toArray(),
      this.mongo.collection('audit').find({}, { projection: { _id: 0 } }).sort({ at: -1 }).limit(AUDIT_CAP).toArray(),
    ]);
    this.data = {
      users,
      cameras,
      events,
      audit,
      meta: { createdAt: new Date().toISOString() },
    };
    const counts = `${users.length} users, ${cameras.length} cameras, ${events.length} events`;
    console.log(`[db] mongo hydrated: ${counts}`);
  }

  async close() {
    if (this.client) { try { await this.client.close(); } catch {} }
  }

  /* Serialise writes so two rapid mutations cannot interleave. */
  enqueue(fn) {
    this.queue = this.queue.then(fn).catch((err) => {
      console.error('[db] mongo write failed:', err.message);
    });
    return this.queue;
  }

  /* ---- users ----------------------------------------------------------- */

  users() { return this.data.users; }
  userById(id) { return this.data.users.find((u) => u.id === id); }
  userByEmail(email) {
    const e = String(email || '').toLowerCase();
    return this.data.users.find((u) => u.email === e);
  }
  userByUsername(username) {
    const u = String(username || '').toLowerCase();
    return this.data.users.find((x) => String(x.username || '').toLowerCase() === u);
  }
  userByLogin(login) {
    const v = String(login || '').trim();
    return v ? this.userByEmail(v) || this.userByUsername(v) : null;
  }
  addUser(user) {
    this.data.users.push(user);
    this.enqueue(() => this.mongo.collection('users').replaceOne({ id: user.id }, user, { upsert: true }));
    return user;
  }
  updateUser(id, patch) {
    const u = this.userById(id);
    if (!u) return null;
    Object.assign(u, patch);
    this.enqueue(() => this.mongo.collection('users').updateOne({ id }, { $set: patch }));
    return u;
  }
  removeUser(id) {
    this.data.users = this.data.users.filter((u) => u.id !== id);
    const orphaned = this.data.cameras.filter((c) => c.ownerId === id).map((c) => c.id);
    this.data.cameras = this.data.cameras.filter((c) => c.ownerId !== id);
    this.data.events = this.data.events.filter((e) => !orphaned.includes(e.cameraId));
    this.enqueue(async () => {
      await this.mongo.collection('users').deleteOne({ id });
      await this.mongo.collection('cameras').deleteMany({ ownerId: id });
      if (orphaned.length) await this.mongo.collection('events').deleteMany({ cameraId: { $in: orphaned } });
    });
  }

  /* ---- cameras --------------------------------------------------------- */

  cameras() { return this.data.cameras; }
  camerasFor(ownerId) { return this.data.cameras.filter((c) => c.ownerId === ownerId); }
  cameraById(id) { return this.data.cameras.find((c) => c.id === id); }
  addCamera(camera) {
    this.data.cameras.push(camera);
    this.enqueue(() => this.mongo.collection('cameras').replaceOne({ id: camera.id }, camera, { upsert: true }));
    return camera;
  }
  updateCamera(id, patch) {
    const c = this.cameraById(id);
    if (!c) return null;
    const stamped = { ...patch, updatedAt: new Date().toISOString() };
    Object.assign(c, stamped);
    this.enqueue(() => this.mongo.collection('cameras').updateOne({ id }, { $set: stamped }));
    return c;
  }
  removeCamera(id) {
    this.data.cameras = this.data.cameras.filter((c) => c.id !== id);
    this.data.events = this.data.events.filter((e) => e.cameraId !== id);
    this.enqueue(async () => {
      await this.mongo.collection('cameras').deleteOne({ id });
      await this.mongo.collection('events').deleteMany({ cameraId: id });
    });
  }

  /* ---- events ---------------------------------------------------------- */

  events({ ownerId, cameraId, limit = 100 } = {}) {
    let list = this.data.events;
    if (cameraId) list = list.filter((e) => e.cameraId === cameraId);
    if (ownerId) {
      const mine = new Set(this.camerasFor(ownerId).map((c) => c.id));
      list = list.filter((e) => mine.has(e.cameraId));
    }
    return [...list].sort((a, b) => new Date(b.at) - new Date(a.at)).slice(0, limit);
  }
  addEvent(event) {
    this.data.events.push(event);
    if (this.data.events.length > EVENTS_CAP) {
      this.data.events = this.data.events.sort((a, b) => new Date(b.at) - new Date(a.at)).slice(0, EVENTS_CAP);
    }
    this.enqueue(() => this.mongo.collection('events').replaceOne({ id: event.id }, event, { upsert: true }));
    return event;
  }
  clearEvents(cameraId) {
    this.data.events = cameraId ? this.data.events.filter((e) => e.cameraId !== cameraId) : [];
    this.enqueue(() => this.mongo.collection('events').deleteMany(cameraId ? { cameraId } : {}));
  }

  /* ---- audit ----------------------------------------------------------- */

  audit(entry) {
    const doc = { ...entry, at: new Date().toISOString() };
    this.data.audit.unshift(doc);
    if (this.data.audit.length > AUDIT_CAP) this.data.audit.length = AUDIT_CAP;
    this.enqueue(() => this.mongo.collection('audit').insertOne({ ...doc }));
  }
  auditLog(limit = 50) { return this.data.audit.slice(0, limit); }

  /* ---- snapshots ------------------------------------------------------- */

  snapshotBase64() { return Buffer.from(JSON.stringify(this.data), 'utf8').toString('base64'); }
  snapshotJson() { return JSON.stringify(this.data, null, 2); }
  stats() {
    return {
      backend: 'mongo',
      database: this.dbName,
      users: this.data.users.length,
      cameras: this.data.cameras.length,
      events: this.data.events.length,
      bytes: Buffer.byteLength(JSON.stringify(this.data), 'utf8'),
    };
  }

  /* Called by /api/admin/backup on mongo: dump straight from the database. */
  async liveSnapshot() {
    const [users, cameras, events, audit] = await Promise.all([
      this.mongo.collection('users').find({}, { projection: { _id: 0 } }).toArray(),
      this.mongo.collection('cameras').find({}, { projection: { _id: 0 } }).toArray(),
      this.mongo.collection('events').find({}, { projection: { _id: 0 } }).sort({ at: -1 }).toArray(),
      this.mongo.collection('audit').find({}, { projection: { _id: 0 } }).sort({ at: -1 }).toArray(),
    ]);
    return { users, cameras, events, audit, meta: { exportedAt: new Date().toISOString(), backend: 'mongo', database: this.dbName } };
  }

  /* Bulk import used by /api/admin/restore and by the JSON -> Mongo migration. */
  async importData(payload) {
    const users = Array.isArray(payload?.users) ? payload.users : [];
    const cameras = Array.isArray(payload?.cameras) ? payload.cameras : [];
    const events = Array.isArray(payload?.events) ? payload.events : [];
    const audit = Array.isArray(payload?.audit) ? payload.audit : [];

    if (users.length) {
      await this.mongo.collection('users').bulkWrite(
        users.map((u) => ({ replaceOne: { filter: { id: u.id }, replacement: u, upsert: true } })), { ordered: false });
    }
    if (cameras.length) {
      await this.mongo.collection('cameras').bulkWrite(
        cameras.map((c) => ({ replaceOne: { filter: { id: c.id }, replacement: c, upsert: true } })), { ordered: false });
    }
    if (events.length) {
      await this.mongo.collection('events').bulkWrite(
        events.map((e) => ({ replaceOne: { filter: { id: e.id }, replacement: e, upsert: true } })), { ordered: false });
    }
    if (audit.length) {
      await this.mongo.collection('audit').insertMany(audit, { ordered: false });
    }
    await this.hydrate();
    return { users: users.length, cameras: cameras.length, events: events.length, audit: audit.length };
  }
}
