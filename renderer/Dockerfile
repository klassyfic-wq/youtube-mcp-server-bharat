FROM node:22-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg blender libgl1-mesa-dri libosmesa6 ca-certificates curl unzip fontconfig fonts-noto-core librsvg2-bin python3 python3-venv libglib2.0-0 libgomp1 libx11-6 libxext6 libxrender1 libsm6 libfontconfig1 libfreetype6 libasound2 libnss3 libatk1.0-0 libatk-bridge2.0-0 libxdamage1 libxcomposite1 libxrandr2 libgbm1 libgtk-3-0 libdrm2 libxkbcommon0 libpango-1.0-0 libcairo2 libatspi2.0-0 && fc-cache -f && rm -rf /var/lib/apt/lists/*
RUN blender --background --factory-startup --python-expr "import bpy; assert bpy.app.version >= (3, 0, 0), 'Blender 3.0+ required'; assert 'CYCLES' in {item.identifier for item in bpy.types.RenderSettings.bl_rna.properties['engine'].enum_items}, 'Cycles render engine required'; print('Blender runtime', bpy.app.version_string)" >/dev/null
RUN curl -fsSL -o /tmp/rhubarb.zip https://github.com/DanielSWolf/rhubarb-lip-sync/releases/download/v1.14.0/Rhubarb-Lip-Sync-1.14.0-Linux.zip \
 && echo "a9a9074862cff47b2d59b8bf399a678a3b0b74f9452ad6ad94cb292913dd8667  /tmp/rhubarb.zip" | sha256sum -c - \
 && mkdir -p /opt/rhubarb \
 && unzip -q /tmp/rhubarb.zip -d /opt/rhubarb \
 && RHUBARB_PATH="$(find /opt/rhubarb -type f -name rhubarb -print -quit)" \
 && test -n "$RHUBARB_PATH" \
 && chmod +x "$RHUBARB_PATH" \
 && ldd "$RHUBARB_PATH" | tee /tmp/rhubarb-deps.txt \
 && ! grep -q "not found" /tmp/rhubarb-deps.txt \
 && "$RHUBARB_PATH" --version >/dev/null \
 && printf '#!/bin/sh\nRHUBARB_PATH="$(find /opt/rhubarb -type f -name rhubarb -print -quit)"\ncd "$(dirname "$RHUBARB_PATH")"\nexec "$RHUBARB_PATH" "$@"\n' > /usr/local/bin/rhubarb \
 && chmod +x /usr/local/bin/rhubarb \
 && rm -f /tmp/rhubarb.zip
RUN npm install --global hyperframes@0.10.63 && hyperframes browser ensure
RUN python3 -m venv /opt/piper && /opt/piper/bin/pip install --no-cache-dir --upgrade pip && /opt/piper/bin/pip install --no-cache-dir piper-tts==1.9.2 && ln -s /opt/piper/bin/piper /usr/local/bin/piper && /usr/local/bin/piper --help >/dev/null
RUN python3 -m venv /opt/edge-tts && /opt/edge-tts/bin/pip install --no-cache-dir --upgrade pip && /opt/edge-tts/bin/pip install --no-cache-dir edge-tts==7.4.3 && /opt/edge-tts/bin/edge-tts --help >/dev/null \
 && mkdir -p /usr/share/licenses/edge-tts \
 && LICENSE_DIR="$(find /opt/edge-tts/lib -type d -path "*/edge_tts-7.4.3.dist-info/licenses" -print -quit)" \
 && test -n "$LICENSE_DIR" \
 && cp "$LICENSE_DIR"/LICENSE "$LICENSE_DIR"/gpl-3.0.txt /usr/share/licenses/edge-tts/
WORKDIR /app
COPY server.mjs ./server.mjs
COPY google-media.mjs ./google-media.mjs
COPY ai-motion.mjs ./ai-motion.mjs
COPY video-effects.mjs ./video-effects.mjs
COPY programmatic-animation.mjs ./programmatic-animation.mjs
COPY character-engine.mjs ./character-engine.mjs
COPY generic-character.mjs ./generic-character.mjs
COPY multi-character-scene.mjs ./multi-character-scene.mjs
COPY character-library.mjs ./character-library.mjs
COPY asset-provenance.mjs ./asset-provenance.mjs
COPY local-tts.mjs ./local-tts.mjs
COPY lip-sync.mjs ./lip-sync.mjs
COPY audio-mix.mjs ./audio-mix.mjs
COPY frame-render-utils.mjs ./frame-render-utils.mjs
COPY shorts-preview.mjs ./shorts-preview.mjs
COPY render-job-manifest.mjs ./render-job-manifest.mjs
COPY cloud-run-reconcile.mjs ./cloud-run-reconcile.mjs
COPY google-flow-assets.mjs ./google-flow-assets.mjs
COPY hyperframes.mjs ./hyperframes.mjs
COPY render-config.mjs ./render-config.mjs
COPY blender-render.mjs ./blender-render.mjs
COPY media-qa.mjs ./media-qa.mjs
COPY motion-library.mjs ./motion-library.mjs
COPY rig-library.mjs ./rig-library.mjs
COPY blender_scene.py ./blender_scene.py
RUN python3 -m py_compile ./blender_scene.py
ENV PORT=8787 RENDERER_DATA_DIR=/data BLENDER_ASSET_ROOTS=/data PIPER_BIN=/usr/local/bin/piper EDGE_TTS_BIN=/opt/edge-tts/bin/edge-tts RHUBARB_BIN=/usr/local/bin/rhubarb BLENDER_BIN=/usr/bin/blender BLENDER_SCENE_SCRIPT=/app/blender_scene.py LIBGL_ALWAYS_SOFTWARE=1
VOLUME ["/data"]
EXPOSE 8787
CMD ["node", "server.mjs"]
