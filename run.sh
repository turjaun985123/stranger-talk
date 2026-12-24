#!/usr/bin/env bash
# Run StrangerTalk from a release bundle.
# Default: http://localhost:10000  (override with PORT=... HOST=...)
set -euo pipefail

cd "$(dirname "$0")"

PORT="${PORT:-10000}"
HOST="${HOST:-0.0.0.0}"

if [[ ! -x "./stranger-talk" ]]; then
    echo "error: ./stranger-talk binary not found beside run.sh" >&2
    echo "Download the complete release tarball and extract it first:" >&2
    echo "  tar -xzf stranger-talk-v0.1.0-linux-x86_64.tar.gz" >&2
    echo "  cd stranger-talk && ./run.sh" >&2
    exit 1
fi

# Create .env on first run; never overwrite an existing one.
if [[ ! -f ".env" ]]; then
    if [[ -f ".env.example" ]]; then
        cp ".env.example" ".env"
    else
        cat > ".env" <<'EOF'
APP_NAME=StrangerTalk
APP_ENV=production
APP_KEY=
APP_DEBUG=false
APP_URL=http://localhost:10000
SESSION_DRIVER=cookie
CACHE_STORE=memory
QUEUE_CONNECTION=sync
BROADCAST_CONNECTION=discard
EOF
    fi
    # Production defaults for the freshly created file only.
    sed -i \
        -e 's|^APP_ENV=.*|APP_ENV=production|' \
        -e 's|^APP_DEBUG=.*|APP_DEBUG=false|' \
        -e "s|^APP_URL=.*|APP_URL=http://localhost:${PORT}|" \
        ".env"
    chmod 600 ".env"
    echo "Created .env (production defaults, port ${PORT})"
fi

# Generate an APP_KEY if none is set. The key is never printed.
if ! grep -q '^APP_KEY=.\+' ".env"; then
    key="$(./stranger-talk key:generate --show)"
    if grep -q '^APP_KEY=' ".env"; then
        # Use a delimiter that cannot appear in the generated key.
        sed -i "s|^APP_KEY=.*|APP_KEY=${key}|" ".env"
    else
        printf 'APP_KEY=%s\n' "$key" >> ".env"
    fi
    unset key
    chmod 600 ".env"
    echo "Generated APP_KEY in .env"
fi

mkdir -p storage/app storage/logs

export SERVER_HOST="$HOST"
export SERVER_PORT="$PORT"

echo "StrangerTalk starting on http://localhost:${PORT}"
echo "Open that address in your browser. Ctrl+C stops it."
exec ./stranger-talk
