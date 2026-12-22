#!/bin/sh
set -e

cd "$(dirname "$0")"

if [ ! -L extension/shared ]; then
  ln -s ../shared extension/shared
fi
if [ ! -L app/shared ]; then
  ln -s ../shared app/shared
fi

PY=$(command -v python3 2>/dev/null || true)
if [ -z "$PY" ]; then
  PY=$(command -v python 2>/dev/null || true)
fi
if [ -z "$PY" ]; then
  echo "Python 3 is required to install the Copper UDP native messaging host."
  exit 1
fi

chmod +x native_host/udp_bridge.py
HOSTDIR=$(cd native_host && pwd)

case "$(uname -s)" in
  Darwin)
    DEST="$HOME/Library/Application Support/Google/Chrome/NativeMessagingHosts"
    ;;
  *)
    DEST="${XDG_CONFIG_HOME:-$HOME/.config}/google-chrome/NativeMessagingHosts"
    ;;
esac
mkdir -p "$DEST"

"$PY" - "$HOSTDIR" "$DEST" <<'PY'
import json, os, sys
hostdir, dest = sys.argv[1], sys.argv[2]
manifest = {
    "name": "com.copper.udpbridge",
    "description": "Copper (Cu4Cr) UDP bridge",
    "path": os.path.join(hostdir, "udp_bridge.py"),
    "type": "stdio",
    "allowed_origins": ["chrome-extension://hppjcolkihhlallmlgmpipbgbcgjakfo/"],
}
with open(os.path.join(dest, "com.copper.udpbridge.json"), "w", encoding="utf-8") as handle:
    json.dump(manifest, handle, indent=2)
    handle.write("\n")
PY

echo "Copper UDP native messaging host installed."
echo "Python:   $PY"
echo "Manifest: $DEST/com.copper.udpbridge.json"
