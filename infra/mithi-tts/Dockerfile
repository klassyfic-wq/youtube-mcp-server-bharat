FROM python:3.11-slim-bookworm
ENV PYTHONUNBUFFERED=1 PIP_NO_CACHE_DIR=1 MITHI_MODEL_DIR=/models/mithi MITHI_CPU_THREADS=4
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates espeak-ng libgomp1 libsndfile1 && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir torch --index-url https://download.pytorch.org/whl/cpu \
 && pip install --no-cache-dir -r requirements.txt \
 && python -m spacy download en_core_web_sm
RUN python -c "from huggingface_hub import snapshot_download; snapshot_download(repo_id='Oomni/mithi-v2-flash', local_dir='/models/mithi', allow_patterns=['config.json','run.py','decoder.safetensors','writer.safetensors','voices.safetensors','LICENSE','README.md','indic_encoder/*','indic_encoder/**'])"
COPY server.py ./server.py
EXPOSE 8080
CMD ["python", "server.py"]
