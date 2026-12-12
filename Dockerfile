# NtandoMods CCTV Gateway — production image
# Works on Render's free instance type (no disk, no card) as well as paid plans.
FROM node:22-bookworm-slim AS base

# ffmpeg is the transcoding core
RUN apt-get update \
 && apt-get install -y --no-install-recommends ffmpeg ca-certificates tini \
 && rm -rf /var/lib/apt/lists/*

ENV NODE_ENV=production \
    PORT=8080 \
    DATA_DIR=/app/data

WORKDIR /app

# dependencies first for better layer caching
COPY package.json package-lock.json* ./
RUN npm install --omit=dev --no-audit --no-fund

COPY server ./server
COPY public ./public

# /app/data is the default (ephemeral on free instances, fine for a demo).
# /data is pre-created so a mounted persistent disk works with no extra setup.
RUN mkdir -p /app/data/hls /app/data/recordings /app/data/events /app/data/tmp \
             /data/hls /data/recordings /data/events /data/tmp \
 && chown -R node:node /app /data

USER node
EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||8080)+'/healthz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

ENTRYPOINT ["/usr/bin/tini", "--"]
CMD ["node", "server/index.js"]
