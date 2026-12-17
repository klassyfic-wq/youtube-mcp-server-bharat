FROM node:22-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg ca-certificates fontconfig fonts-noto-core librsvg2-bin python3 python3-venv && fc-cache -f && rm -rf /var/lib/apt/lists/*
RUN python3 -m venv /opt/piper && /opt/piper/bin/pip install --no-cache-dir --upgrade pip && /opt/piper/bin/pip install --no-cache-dir piper-tts && ln -s /opt/piper/bin/piper /usr/local/bin/piper
WORKDIR /app
COPY server.mjs ./server.mjs
COPY google-media.mjs ./google-media.mjs
COPY ai-motion.mjs ./ai-motion.mjs
COPY video-effects.mjs ./video-effects.mjs
COPY programmatic-animation.mjs ./programmatic-animation.mjs
COPY generic-character.mjs ./generic-character.mjs
COPY multi-character-scene.mjs ./multi-character-scene.mjs
COPY character-library.mjs ./character-library.mjs
COPY local-tts.mjs ./local-tts.mjs
COPY lip-sync.mjs ./lip-sync.mjs
COPY frame-render-utils.mjs ./frame-render-utils.mjs
COPY shorts-preview.mjs ./shorts-preview.mjs
COPY render-job-manifest.mjs ./render-job-manifest.mjs
COPY cloud-run-reconcile.mjs ./cloud-run-reconcile.mjs
COPY google-flow-assets.mjs ./google-flow-assets.mjs
ENV PORT=8787 RENDERER_DATA_DIR=/data PIPER_BIN=/usr/local/bin/piper PIPER_VOICE_MODEL=/data/models/piper/voice.onnx
VOLUME ["/data"]
EXPOSE 8787
CMD ["node", "server.mjs"]
