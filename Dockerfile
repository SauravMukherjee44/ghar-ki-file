FROM node:22-bookworm-slim AS ui
WORKDIR /ui
COPY web/package*.json ./
RUN npm ci
COPY web/ .
RUN npm run build

FROM debian:bookworm-slim AS speech
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl cmake build-essential ninja-build git
WORKDIR /src
RUN curl -fLsS --retry 3 https://codeload.github.com/ggml-org/whisper.cpp/tar.gz/refs/tags/v1.7.6 | tar -xz --strip-components=1
RUN cmake -S . -B build -G Ninja -DCMAKE_BUILD_TYPE=Release -DBUILD_SHARED_LIBS=OFF -DGGML_NATIVE=OFF -DWHISPER_BUILD_TESTS=OFF && cmake --build build --target whisper-cli -j 4


FROM --platform=$BUILDPLATFORM debian:bookworm-slim AS model
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl
RUN mkdir /models && curl -fLsS --retry 3 https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-small-q5_1.bin -o /models/model.bin && echo '6fe57ddcfdd1c6b07cdcc73aaf620810ce5fc771  /models/model.bin' | sha1sum -c -

FROM python:3.12-slim-bookworm
ENV PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1
RUN apt-get update && apt-get install -y --no-install-recommends espeak-ng libgomp1 ffmpeg tesseract-ocr tesseract-ocr-hin && rm -rf /var/lib/apt/lists/*
WORKDIR /srv
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
ARG GHAR_WITH_LIVE_VOICE=0
COPY requirements-live.txt .
RUN if [ "$GHAR_WITH_LIVE_VOICE" = 1 ]; then pip install --no-cache-dir -r requirements-live.txt; fi
COPY --from=speech /src/build/bin/whisper-cli /usr/local/bin/
COPY --from=model /models /models
COPY --from=ui /ui/dist /srv/dist
COPY app /srv/app
EXPOSE 8080
CMD ["sh", "-c", "exec uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8080} --limit-concurrency 24"]
