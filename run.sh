#!/usr/bin/env bash
# StrangerTalk — one script is the whole install.
#
#   curl -LO https://github.com/turjaun985123/stranger-talk/releases/download/v0.2.2/run.sh
#   chmod +x run.sh
#   ./run.sh
#
# If the stranger-talk binary is already beside this script it is used
# as-is. Otherwise the pinned release binary is downloaded from GitHub,
# verified against the release sha256sums.txt, and then hosted on
# http://localhost:10000 (override with PORT=... HOST=...,
# VERSION=vX.Y.Z to fetch a different release).
set -euo pipefail

cd "$(dirname "$0")"

PORT="${PORT:-10000}"
HOST="${HOST:-0.0.0.0}"
VERSION="${VERSION:-v0.2.2}"
REPO="turjaun985123/stranger-talk"
ASSET="stranger-talk-${VERSION}-linux-x86_64"
BASE_URL="https://github.com/${REPO}/releases/download/${VERSION}"

download() {
    # download <url> <dest>
    if command -v curl >/dev/null 2>&1; then
        curl -fL --progress-bar -o "$2" "$1"
    elif command -v wget >/dev/null 2>&1; then
        wget -O "$2" "$1"
    else
        echo "error: need curl or wget to download the StrangerTalk binary" >&2
        exit 1
    fi
}

if [[ ! -x "./stranger-talk" ]]; then
    os="$(uname -s)"
    arch="$(uname -m)"
    if [[ "$os" != "Linux" || ( "$arch" != "x86_64" && "$arch" != "amd64" ) ]]; then
        echo "error: the StrangerTalk release binary is Linux x86_64 only" >&2
        echo "       (this machine is ${os} ${arch})." >&2
        echo "Build from source instead: https://github.com/${REPO}" >&2
        exit 1
    fi

    echo "Downloading StrangerTalk ${VERSION} binary from GitHub releases..."
    tmp_bin="$(mktemp "./.stranger-talk-download.XXXXXX")"
    tmp_sums="$(mktemp "./.sha256sums.XXXXXX")"
    trap 'rm -f "$tmp_bin" "$tmp_sums"' EXIT

    download "${BASE_URL}/${ASSET}" "$tmp_bin"
    download "${BASE_URL}/sha256sums.txt" "$tmp_sums"

    expected="$(awk -v asset="$ASSET" '$2 == asset || $2 == "*" asset {print $1}' "$tmp_sums")"
    if [[ -z "$expected" ]]; then
        echo "error: ${ASSET} not listed in ${VERSION} sha256sums.txt; refusing to run it" >&2
        exit 1
    fi
    if command -v sha256sum >/dev/null 2>&1; then
        actual="$(sha256sum "$tmp_bin" | awk '{print $1}')"
    elif command -v shasum >/dev/null 2>&1; then
        actual="$(shasum -a 256 "$tmp_bin" | awk '{print $1}')"
    else
        echo "error: need sha256sum or shasum to verify the download" >&2
        exit 1
    fi
    if [[ "$actual" != "$expected" ]]; then
        echo "error: checksum mismatch for ${ASSET}; refusing to run it" >&2
        echo "       expected ${expected}" >&2
        echo "       got      ${actual}" >&2
        exit 1
    fi
    echo "Checksum OK (${ASSET})"

    chmod +x "$tmp_bin"
    mv "$tmp_bin" "./stranger-talk"
    rm -f "$tmp_sums"
    trap - EXIT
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
    # Production defaults for the freshly created file only. APP_URL
    # comes from the environment when set (Render provides
    # RENDER_EXTERNAL_URL), else localhost — trusted-host checks
    # expect the public host, so this matters behind a proxy.
    app_url="${APP_URL:-${RENDER_EXTERNAL_URL:-http://localhost:${PORT}}}"
    sed -i \
        -e 's|^APP_ENV=.*|APP_ENV=production|' \
        -e 's|^APP_DEBUG=.*|APP_DEBUG=false|' \
        -e "s|^APP_URL=.*|APP_URL=${app_url}|" \
        ".env"
    unset app_url
    chmod 600 ".env"
    echo "Created .env (production defaults, port ${PORT})"
fi

# APP_URL from the environment wins on EVERY start, not just first
# .env creation — otherwise attaching a custom domain (Render:
# set APP_URL=https://your-domain in the service environment) leaves
# a stale .env APP_URL behind and trusted-host checks answer 400.
if [[ -n "${APP_URL:-}" ]]; then
    tmp_env="$(mktemp "./.env.XXXXXX")"
    grep -v '^APP_URL=' ".env" > "$tmp_env" || true
    printf 'APP_URL=%s\n' "$APP_URL" >> "$tmp_env"
    chmod 600 "$tmp_env"
    mv "$tmp_env" ".env"
    echo "APP_URL set from environment: ${APP_URL}"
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
