#!/bin/sh
set -e

# Ensure yt-dlp is available
if [ ! -f "/usr/local/bin/yt-dlp" ]; then
    echo "[entrypoint] yt-dlp not found, installing..."
    pip3 install --no-cache-dir --break-system-packages yt-dlp || true
fi

# Verify yt-dlp
YTDLP_VER=$(yt-dlp --version 2>/dev/null || echo "missing")
echo "[entrypoint] yt-dlp version: $YTDLP_VER"

# Verify ffmpeg
FFMPEG_VER=$(ffmpeg -version 2>/dev/null | head -n1 || echo "missing")
echo "[entrypoint] ffmpeg: $FFMPEG_VER"

# Ensure data directories
mkdir -p /app/backend/data /app/backend/downloads

# Execute CMD
exec "$@"