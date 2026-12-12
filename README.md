# NtandoMods CCTV Gateway

**Made by Ntandomods** — link any RTSP / HTTP IP camera to Android, iPhone, iPad and PC from a single web gateway.

Paste a camera's stream URL once. The server transcodes it with ffmpeg into HLS, and the same feed then plays natively in Safari on iOS, in Chrome on Android, and in any desktop browser. No NVR, no port forwarding, no app store.

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/xofcntando/ntandomods-cctv-gateway)

---

## Screenshots

| Landing page | Create account (admin approval) |
| --- | --- |
| ![Landing](docs/screenshots/01-landing.png) | ![Register](docs/screenshots/02-register.png) |

| Camera wall | Live player |
| --- | --- |
| ![Camera wall](docs/screenshots/03-camera-wall.png) | ![Live player](docs/screenshots/04-live-player.png) |

| Admin console | Plans & billing |
| --- | --- |
| ![Admin](docs/screenshots/05-admin-console.png) | ![Plans](docs/screenshots/06-plans.png) |

| Admin console — free-tier Backup / Snapshot | Free-tier snapshot value |
| --- | --- |
| ![Admin free tier](docs/screenshots/07-admin-free-tier.png) | ![Snapshot modal](docs/screenshots/08-snapshot-modal.png) |

---

## What's inside

| Area | Details |
| --- | --- |
| Streaming | ffmpeg → HLS (1s segments, 6-segment window, zerolatency, `yuv420p`) |
| Playback | hls.js on Chrome/Firefox/Edge, native HLS on iOS Safari |
| Devices | Android (browser + installable PWA), iOS/iPadOS, Windows, macOS, Linux |
| Auth | JWT sessions (30 days), bcrypt password hashes |
| Camera credentials | AES-256-GCM encrypted vault, never returned to the browser |
| Media security | HMAC-SHA256 signed URLs scoped to one camera + one user (6h TTL) |
| Motion detection | 1 fps frame-differencing, JPEG snapshot per event, 20s cooldown |
| Recording | Rolling MP4 segments on disk, playable/downloadable in the dashboard |
| Approvals | Every new account is `pending` until the admin approves it |
| Audit | Every admin action written to an append-only audit log |

---

## Admin account

| Field | Value |
| --- | --- |
| Username | `Ntando` |
| Password | `mods` |
| Role | `admin` (full console, approves every sign-up) |

The admin account is seeded automatically on first boot. Override it with the `ADMIN_USERNAME` / `ADMIN_PASSWORD` environment variables if you want a different one on a fresh database.

> **Change the password before going public.** Sign in, open **Settings → Password**, and set something long. The seeded `mods` password is only there so you can get in the first time.

---

## Plans and prices

| Plan | Price | Cameras | Recording retention | Motion alerts |
| --- | --- | --- | --- | --- |
| **Starter** | Free | 1 | — | — |
| **Home** | $9.99 / month ($99 / year) | 4 | 7 days | Yes |
| **Pro** *(most popular)* | $24.99 / month ($249 / year) | 12 | 30 days | Yes |
| **Business** | $59.99 / month ($599 / year) | 50 | 90 days | Yes |

Plan definitions live in `server/plans.js`. Users request a plan from **Plans & billing**; nothing changes until the admin approves the request in the admin console.

---

## Deploy to Render — free, no card

`render.yaml` is configured for Render's **free instance type**: no credit card, no persistent disk, no paid plan. Click the button at the top of this page, or:

1. Render → **New → Blueprint** → pick this repo. Render reads `render.yaml`.
2. It asks for `ADMIN_PASSWORD` (marked `sync: false`). Set a strong one, or leave it blank to keep the default `mods` for the first login.
3. **Apply**. Render builds the Docker image and starts the service on `https://<name>.onrender.com`.

Nothing else is required. The blueprint already sets `plan: free`, `DATA_DIR=/app/data`, and the memory guards described below.

### What "free" costs you

| Free-tier behaviour | Impact |
| --- | --- |
| Sleeps after 15 min idle | First request after a nap takes ~30–60s to wake. Live streams stop while asleep and restart when you open the dashboard. |
| No persistent disk | `db.json` is wiped on every redeploy. Solved with `DB_SNAPSHOT` (below). |
| 512 MB RAM | Transcoding is capped: `MAX_STREAMS=2`, `ultrafast`, `960:-2` downscale, 1 thread, 1200k bitrate. |
| 750 instance hours/month | Enough for one always-on service. |

### Keeping data on the free tier

There are two ways to make data survive a redeploy. **MongoDB is the recommended one** — set it up once and forget about it.

#### Option A — MongoDB (recommended)

Free instances have no disk, but MongoDB lives outside the container, so accounts, cameras, events and audit history survive every redeploy, restart and wake-from-sleep with no manual step.

1. Create a free cluster at [MongoDB Atlas](https://www.mongodb.com/cloud/atlas/register) (M0 free tier, no card).
2. **Database Access** → add a user with a password.
3. **Network Access** → allow `0.0.0.0/0` (Render's IPs are dynamic on the free plan).
4. **Connect → Drivers** → copy the `mongodb+srv://…` string.
5. Render Dashboard → your service → **Environment** → set `MONGO_URL` to that string → **Save**.

The boot log then prints:

```
[db] mongo connected: cluster0.xxxxx.mongodb.net/ntandomods_cctv
[db] mongo hydrated: 2 users, 1 cameras, 0 events
[db] backend: mongo
```

That's it. `DB_SNAPSHOT` is ignored while `MONGO_URL` is set. Collections are `users`, `cameras`, `events` and `audit`, each indexed on `id` (unique) plus the fields the app filters on.

#### Option B — DB_SNAPSHOT (no external service)

If you would rather not run a database, the whole JSON document can be restored from an environment variable on boot.

1. Sign in as admin → **Admin console → Snapshot**.
2. Copy the base64 value.
3. Render Dashboard → your service → **Environment** → add `DB_SNAPSHOT` with that value → **Save** (this redeploys).
4. On the next boot the log prints `[db] restored database from DB_SNAPSHOT` and every account, camera and plan is back.

Real files always win: if `db.json` already exists on the container, the snapshot is ignored. Take a fresh snapshot after adding cameras or approving users, otherwise the next redeploy rolls back to the older copy. **Backup** in the same toolbar downloads a plain `db.json` you can keep offline.

#### Moving an existing JSON deployment onto MongoDB

1. Set `MONGO_URL` and redeploy (the app comes up with an empty database).
2. Admin console → **Backup** → save the `.json` file.
3. POST it to the restore endpoint:

```bash
curl -X POST https://<your-app>.onrender.com/api/admin/restore \
  -H "authorization: Bearer <admin token>" \
  -H "content-type: application/json" \
  -d "{\"data\": $(cat ntandomods-backup-*.json), \"mode\": \"merge\"}"
```

`mode: "merge"` upserts by `id`; `mode: "replace"` wipes users, cameras and events first. The response reports how many documents were imported and the new counts.

### Upgrading to a real disk

Free instances cannot mount disks. When you want always-on streaming and durable local storage:

1. Change `plan: free` to `plan: starter` in `render.yaml`.
2. Uncomment the `disk:` block at the bottom and set `DATA_DIR=/data`.
3. Remove `DB_SNAPSHOT` (no longer needed) and raise `MAX_STREAMS` to 4–8.

MongoDB and a disk are independent — you can keep `MONGO_URL` set with a disk mounted, in which case Mongo wins and the disk only holds HLS segments and recordings.

### Manual web service instead of the blueprint

**New → Web Service** → repo → runtime **Docker** → health check `/healthz`. Then set:

```
NODE_ENV=production
PORT=8080
DATA_DIR=/app/data
ADMIN_USERNAME=Ntando
ADMIN_PASSWORD=<strong password>
ADMIN_EMAIL=ntando@ntandomods.com
REQUIRE_APPROVAL=true
ALLOW_REGISTRATION=true
MAX_STREAMS=2
TRANSCODE_PRESET=ultrafast
TRANSCODE_SCALE=960:-2
TRANSCODE_THREADS=1
DEFAULT_BITRATE=1200k
```

`JWT_SECRET` and `APP_SECRET` are generated by the blueprint. If you deploy manually, set them yourself — otherwise they are generated and written to `data/secrets.json`, which is lost on redeploy, logging everyone out.

### Streaming on a free instance

Two simultaneous cameras at 960px is the realistic ceiling for 512 MB. If a stream will not start you will now see the reason in the UI instead of a silent failure:

> Stream limit reached (2 simultaneous cameras). Stop another camera or raise MAX_STREAMS.

Prefer each camera's **sub-stream** — a 4K main stream will exhaust the instance even at a downscaled output, because decoding still happens at source resolution.

---

## Run locally

```bash
npm install
PORT=8090 node server/index.js
# open http://localhost:8090
```

ffmpeg must be on `PATH`. On Debian/Ubuntu: `sudo apt install ffmpeg`. On macOS: `brew install ffmpeg`.

---

## Adding a camera

1. Sign in → **Add camera**.
2. Give it a name and paste the stream URL.

Common URL shapes:

```
rtsp://user:pass@192.168.1.64:554/Streaming/Channels/101     Hikvision
rtsp://user:pass@192.168.1.108:554/cam/realmonitor?channel=1&subtype=0   Dahua
rtsp://user:pass@192.168.1.50:554/h264Preview_01_main        Reolink
http://user:pass@192.168.1.20/video.mjpg                     MJPEG-over-HTTP
rtsp://user:pass@192.168.1.30:554/stream1                    Tapo / generic ONVIF
```

Put the credentials in the URL, or leave them out and fill the **Username / Password** fields — those are encrypted with AES-256-GCM before they touch disk and are never sent back to the browser.

Choose **Demo feed** as the source to create a synthetic test pattern camera — handy for checking the player, recording and motion detection without real hardware.

### If the stream will not start

- **Test connection** in the camera dialog runs `ffprobe` and reports the codec, resolution and any error.
- Most cameras only allow one or two simultaneous RTSP sessions. If the vendor app is open on your phone, the gateway may be locked out — close it and restart the stream.
- Prefer the camera's **sub-stream** for remote viewing; 4K main streams will overwhelm a small Render instance.
- `tcp` transport is the default and is more reliable than `udp` over the internet. Switch to `udp` only if `tcp` stalls.

---

## Project layout

```
server/
  index.js          express app, static hosting, graceful shutdown
  config.js         paths, secrets, env parsing
  db.js             JSON document store with atomic debounced writes
  auth.js           hashing, JWT sessions, route guards
  crypto.js         AES-256-GCM vault + HMAC media tokens
  streamManager.js  ffmpeg lifecycle, HLS, snapshots, recording
  motion.js         frame-differencing motion detector
  probe.js          ffprobe wrapper
  plans.js          plan catalogue and limits
  routes/           auth, cameras, media, admin
public/
  index.html        app shell
  css/styles.css    design system
  js/app.js         SPA (landing, auth, dashboard, player, admin)
  sw.js             service worker (app shell only)
  manifest.webmanifest
Dockerfile
render.yaml
```

---

## API sketch

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/healthz` | health probe |
| `GET` | `/api/auth/config` | brand, plans, registration flags |
| `POST` | `/api/auth/register` | create account (pending by default) |
| `POST` | `/api/auth/login` | `{ login, password }` → JWT |
| `GET` | `/api/cameras` | list cameras + plan |
| `POST` | `/api/cameras` | add a camera |
| `POST` | `/api/cameras/:id/stream` | signed HLS + snapshot URLs |
| `GET` | `/api/media/:id/index.m3u8?t=…` | token-authorised playlist |
| `GET` | `/api/admin/overview` | stats, pending queue, audit |
| `POST` | `/api/admin/users/:id/approve` | approve + assign plan |
| `GET` | `/api/admin/backup` | download `db.json` (live dump on MongoDB) |
| `GET` | `/api/admin/snapshot` | base64 value for `DB_SNAPSHOT` |
| `POST` | `/api/admin/restore` | import a backup into the active backend |

---

## Security notes

- Camera passwords are encrypted at rest with AES-256-GCM (key derived via scrypt from a persisted app secret).
- `<video>` and `<img>` cannot send `Authorization` headers, so media URLs carry a short-lived HMAC token bound to the user and camera. Tokens expire after 6 hours and are re-issued every time the player opens.
- HLS segments and recordings are never cached by the service worker.
- The admin console is gated by `requireAdmin` on every route, not just in the UI.
- Put the service behind HTTPS (Render does this automatically). RTSP credentials travel inside the encrypted tunnel to the server, but the browser session should always be HTTPS.

---

Made by **Ntandomods**.
