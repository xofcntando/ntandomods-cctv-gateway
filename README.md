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

## Deploy to Render

The repo ships with `Dockerfile` and `render.yaml`, so Render can build it as-is.

### Option A — Blueprint (one click)

1. Push this folder to a GitHub/GitLab repo.
2. In Render: **New → Blueprint**, pick the repo. Render reads `render.yaml`.
3. When prompted, set `ADMIN_PASSWORD` (it is marked `sync: false`, so Render asks for it).
4. Apply. Render builds the Docker image, mounts the 10 GB disk at `/data`, and starts the service.

### Option B — Manual web service

1. **New → Web Service**, connect the repo, choose **Docker** as the runtime.
2. Health check path: `/healthz`.
3. Add a **Disk**: name `cctv-data`, mount path `/data`, 10 GB.
4. Environment variables:

```
NODE_ENV=production
PORT=8080
DATA_DIR=/data
ADMIN_USERNAME=Ntando
ADMIN_PASSWORD=<choose a strong one>
ADMIN_EMAIL=ntando@ntandomods.com
REQUIRE_APPROVAL=true
ALLOW_REGISTRATION=true
MAX_CAMERAS=60
MAX_USERS=500
```

`JWT_SECRET` and `APP_SECRET` are generated automatically by `render.yaml`. If you deploy manually, either set them yourself or let the app generate and persist them in `data/secrets.json` on the disk.

### Why a disk is required

`/data` holds `db.json`, the encrypted camera credentials, HLS segments, recordings and motion snapshots. Without a persistent disk, every redeploy wipes every account and camera.

### Free-tier note

The free plan sleeps after 15 minutes of inactivity and has no persistent disk. Streaming needs a paid instance (Starter is enough for a handful of cameras).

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

---

## Security notes

- Camera passwords are encrypted at rest with AES-256-GCM (key derived via scrypt from a persisted app secret).
- `<video>` and `<img>` cannot send `Authorization` headers, so media URLs carry a short-lived HMAC token bound to the user and camera. Tokens expire after 6 hours and are re-issued every time the player opens.
- HLS segments and recordings are never cached by the service worker.
- The admin console is gated by `requireAdmin` on every route, not just in the UI.
- Put the service behind HTTPS (Render does this automatically). RTSP credentials travel inside the encrypted tunnel to the server, but the browser session should always be HTTPS.

---

Made by **Ntandomods**.
