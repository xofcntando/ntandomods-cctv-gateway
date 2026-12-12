import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(ROOT, 'data'));

export const paths = {
  root: ROOT, public: path.join(ROOT, 'public'), data: DATA_DIR,
  hls: path.join(DATA_DIR, 'hls'), recordings: path.join(DATA_DIR, 'recordings'),
  events: path.join(DATA_DIR, 'events'), tmp: path.join(DATA_DIR, 'tmp'),
  db: path.join(DATA_DIR, 'db.json'), secrets: path.join(DATA_DIR, 'secrets.json'),
};
for (const dir of [paths.data, paths.hls, paths.recordings, paths.events, paths.tmp]) {
  try { fs.mkdirSync(dir, { recursive: true }); } catch {}
}

function loadSecrets() {
  let stored = {};
  try { if (fs.existsSync(paths.secrets)) stored = JSON.parse(fs.readFileSync(paths.secrets, 'utf8')); } catch { stored = {}; }
  const jwtSecret = process.env.JWT_SECRET || stored.jwtSecret || crypto.randomBytes(48).toString('base64url');
  const appSecret = process.env.APP_SECRET || stored.appSecret || crypto.randomBytes(48).toString('base64url');
  if (!process.env.JWT_SECRET || !process.env.APP_SECRET) {
    try { fs.writeFileSync(paths.secrets, JSON.stringify({ jwtSecret, appSecret }), { mode: 0o600 }); } catch {}
  }
  return { jwtSecret, appSecret };
}
const secrets = loadSecrets();

export const config = {
  port: Number(process.env.PORT || 8080),
  host: process.env.HOST || '0.0.0.0',
  env: process.env.NODE_ENV || 'development',
  ffmpeg: process.env.FFMPEG_PATH || 'ffmpeg',
  ffprobe: process.env.FFPROBE_PATH || 'ffprobe',
  jwtSecret: secrets.jwtSecret,
  appSecret: secrets.appSecret,
  sessionTtl: process.env.SESSION_TTL || '30d',
  streamTokenTtl: Number(process.env.STREAM_TOKEN_TTL || 21600),
  allowRegistration: process.env.ALLOW_REGISTRATION !== 'false',
  requireApproval: process.env.REQUIRE_APPROVAL !== 'false',
  maxCameras: Number(process.env.MAX_CAMERAS || 60),
  maxUsers: Number(process.env.MAX_USERS || 500),
  hlsTime: Number(process.env.HLS_TIME || 1),
  hlsListSize: Number(process.env.HLS_LIST_SIZE || 6),
  segmentSeconds: Number(process.env.RECORD_SEGMENT_SECONDS || 300),
  // resource guards — free instances have 512MB RAM, so keep transcoding lean
  maxStreams: Number(process.env.MAX_STREAMS || 50),
  // re-encoding is the expensive part. Cameras that already send H.264 are passed through
  // (no CPU), so only this many streams may be re-encoded at once.
  recordingEnabled: process.env.RECORDING_ENABLED !== 'false',   // paid plans record; the free plan is view-only (plans.js). Set false to disable everywhere
  maxTranscodes: Number(process.env.MAX_TRANSCODES || 2),
  autoCopy: process.env.AUTO_COPY !== 'false',            // probe the source, pass H.264 through untouched
  memoryGuardPct: Number(process.env.MEMORY_GUARD_PCT || 85), // refuse new streams above this % of container RAM
  resumeOnBoot: process.env.RESUME_ON_BOOT !== 'false',   // restart cameras that were running before a restart
  transcodePreset: process.env.TRANSCODE_PRESET || 'ultrafast',
  transcodeMaxWidth: Number(process.env.TRANSCODE_MAX_WIDTH || 960),
  transcodeFps: Number(process.env.TRANSCODE_FPS || 15),
  transcodeScale: process.env.TRANSCODE_SCALE || '',      // optional explicit override, e.g. "854:-2"
  transcodeThreads: Number(process.env.TRANSCODE_THREADS || 0),
  defaultBitrate: process.env.DEFAULT_BITRATE || '1800k',
  // free-tier persistence: restore db.json from a base64 env var on boot
  dbSnapshot: process.env.DB_SNAPSHOT || '',
  ephemeral: !process.env.DATA_DIR || process.env.DATA_DIR === '/app/data',
  // storage backend: set MONGO_URL to use MongoDB, leave blank for the JSON file
  mongoUrl: process.env.MONGO_URL || process.env.MONGODB_URI || '',
  mongoDb: process.env.MONGO_DB || 'ntandomods_cctv',
  // when true a broken MONGO_URL is fatal instead of silently falling back to JSON
  mongoRequired: process.env.MONGO_REQUIRED === 'true',
  publicUrl: process.env.PUBLIC_URL || '',
  adminUsername: process.env.ADMIN_USERNAME || 'Ntando',
  adminPassword: process.env.ADMIN_PASSWORD || 'mods',
  adminEmail: process.env.ADMIN_EMAIL || 'ntando@ntandomods.com',
  brand: 'NtandoMods',
};
export default config;
