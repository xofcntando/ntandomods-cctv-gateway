import { paths, config } from './config.js';
import { JsonStore } from './storage/jsonStore.js';
import { MongoStore } from './storage/mongoStore.js';

/* Storage facade.
 *
 * Routes import `db` and call it synchronously. The facade forwards every call to
 * whichever backend is active, so the routes never care whether the data lives in
 * a JSON file or in MongoDB.
 *
 *   MONGO_URL unset        -> JSON file at DATA_DIR/db.json (default, zero setup)
 *   MONGO_URL=mongodb+srv  -> MongoDB (Atlas, self-hosted, Render private service)
 *
 * initDb() is awaited once in index.js before the HTTP listener starts.
 */
class StoreFacade {
  constructor() {
    this.active = new JsonStore(paths.db);
    this.initialised = false;
  }

  get backend() { return this.active.backend; }
  get ready() { return this.initialised; }

  /* Swap in MongoDB when MONGO_URL is present. Falls back to JSON on failure so a
     bad connection string never takes the whole service down. */
  async init() {
    const uri = String(config.mongoUrl || '').trim();
    if (!uri) {
      this.initialised = true;
      console.log(`[db] backend: json (${paths.db})`);
      return this;
    }

    try {
      const mongo = new MongoStore(uri, { dbName: config.mongoDb });
      await mongo.init();
      this.active = mongo;
      this.initialised = true;
      console.log('[db] backend: mongo');
      return this;
    } catch (err) {
      console.error('[db] mongo connection failed:', err.message);
      if (config.mongoRequired) {
        throw new Error(`MONGO_URL is set but MongoDB is unreachable: ${err.message}`);
      }
      console.warn('[db] falling back to the JSON file store');
      this.initialised = true;
      return this;
    }
  }

  async close() { return this.active.close?.(); }

  /* ---- users ---- */
  users() { return this.active.users(); }
  userById(id) { return this.active.userById(id); }
  userByEmail(email) { return this.active.userByEmail(email); }
  userByUsername(username) { return this.active.userByUsername(username); }
  userByLogin(login) { return this.active.userByLogin(login); }
  addUser(user) { return this.active.addUser(user); }
  updateUser(id, patch) { return this.active.updateUser(id, patch); }
  removeUser(id) { return this.active.removeUser(id); }

  /* ---- cameras ---- */
  cameras() { return this.active.cameras(); }
  camerasFor(ownerId) { return this.active.camerasFor(ownerId); }
  cameraById(id) { return this.active.cameraById(id); }
  addCamera(camera) { return this.active.addCamera(camera); }
  updateCamera(id, patch) { return this.active.updateCamera(id, patch); }
  removeCamera(id) { return this.active.removeCamera(id); }

  /* ---- events ---- */
  events(opts) { return this.active.events(opts); }
  addEvent(event) { return this.active.addEvent(event); }
  clearEvents(cameraId) { return this.active.clearEvents(cameraId); }

  /* ---- audit ---- */
  audit(entry) { return this.active.audit(entry); }
  auditLog(limit) { return this.active.auditLog(limit); }

  /* ---- snapshots / admin ---- */
  snapshotBase64() { return this.active.snapshotBase64(); }
  snapshotJson() { return this.active.snapshotJson(); }
  stats() { return this.active.stats(); }
  save() { return this.active.save?.(); }
  flush() { return this.active.flush?.(); }
  liveSnapshot() { return this.active.liveSnapshot?.() ?? Promise.resolve(JSON.parse(this.active.snapshotJson())); }
  importData(payload) { return this.active.importData?.(payload); }
}

export const db = new StoreFacade();
export async function initDb() { return db.init(); }
export default db;
