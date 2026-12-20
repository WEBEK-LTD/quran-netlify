#!/usr/bin/env bash
# One-time setup of the recitation check («سمّع لنفسك») on the API server. Run as root:
#   bash /home/nuralqur/nuralquran-api/tools/recite-service/install.sh
# Safe to run again (after an update it only refreshes what changed). Steps:
#   1. Node.js 22 (cPanel's ea-nodejs22) and Python 3.12, if missing
#   2. the listening service's libraries (npm ci, as the site's user)
#   3. the listening pack (tools/recite-pack/build.sh, 10–20 minutes the first time, as the site's user)
#   4. the phone's part of the pack published at https://api.nuralquran.net/recite-pack/v1/
#   5. the service itself (systemd: nq-recite), on 127.0.0.1:8765 only, restarted if it stops
#   6. a check of the service and of the API
# Settings (optional, before the command): RECITE_USER (nuralqur), RECITE_WORKERS (6), RECITE_THREADS (4).
set -euo pipefail
[ "$(id -u)" = 0 ] || { echo "run as root" >&2; exit 1; }

U=${RECITE_USER:-nuralqur}
H=$(getent passwd "$U" | cut -d: -f6)
[ -n "$H" ] || { echo "no user $U" >&2; exit 1; }
APP=$H/nuralquran-api
SVC=$APP/tools/recite-service
BUILD=$APP/tools/recite-pack/build.sh
DOCROOT=${DOCROOT:-$H/public_html/api.nuralquran.net}
PACK=$H/recite-pack
WORKERS=${RECITE_WORKERS:-6}
THREADS=${RECITE_THREADS:-4}
[ -f "$SVC/server.mjs" ] && [ -f "$BUILD" ] || { echo "upload tools/recite-service and tools/recite-pack to $APP/tools first" >&2; exit 1; }
[ -d "$DOCROOT" ] || { echo "no $DOCROOT" >&2; exit 1; }
as_user() { runuser -u "$U" -- env HOME="$H" PATH="$NODE_DIR:/usr/local/bin:/usr/bin:/bin" "$@"; }

echo "== 1/6 Node.js and Python"
NODE=""
for n in /opt/cpanel/ea-nodejs22/bin/node /opt/cpanel/ea-nodejs20/bin/node "$(command -v node || true)"; do
  if [ -n "$n" ] && [ -x "$n" ] && [ "$("$n" -p 'process.versions.node.split(".")[0]')" -ge 20 ]; then NODE=$n; break; fi
done
if [ -z "$NODE" ]; then
  dnf -y install ea-nodejs22
  NODE=/opt/cpanel/ea-nodejs22/bin/node
fi
NODE_DIR=$(dirname "$NODE")
echo "   node $("$NODE" -v) ($NODE)"
PY=$(command -v python3.12 || true)
if [ -z "$PY" ]; then dnf -y install python3.12 python3.12-pip; PY=$(command -v python3.12); fi
echo "   $("$PY" -V) ($PY)"

echo "== 2/6 the service's libraries"
chown -R "$U:$U" "$SVC" "$APP/tools/recite-pack"
as_user bash -c "cd '$SVC' && npm ci --omit=dev --no-audit --no-fund --update-notifier=false --loglevel=error"

echo "== 3/6 the listening pack"
if [ -f "$PACK/v1/manifest.json" ] && [ -f "$PACK/v1/small/onnx/encoder_model_quantized.onnx" ]; then
  echo "   already built: $PACK/v1 (delete that folder to build it again)"
else
  mkdir -p "$PACK/tmp"; chown -R "$U:$U" "$PACK"
  as_user env TMPDIR="$PACK/tmp" PYTHON="$PY" bash "$BUILD" "$PACK"
  rm -rf "$PACK/tmp"
fi
[ -f "$PACK/v1/phone.json" ] || as_user "$PY" -I "$APP/tools/recite-pack/manifest.py" "$PACK/v1"

echo "== 4/6 publish the phone's part"
PUB=$DOCROOT/recite-pack
mkdir -p "$PUB/v1"
for d in base ort; do rm -rf "${PUB:?}/v1/$d"; cp -r "$PACK/v1/$d" "$PUB/v1/$d"; done
cp "$PACK/v1/NOTICE.txt" "$PACK/v1/phone.json" "$PUB/v1/"
cat > "$PUB/.htaccess" <<'HT'
# Listening files of the recitation check, downloaded once by the app (src/recite/pack.js).
Options -Indexes
AddType application/wasm .wasm
AddType text/javascript .mjs
AddType application/octet-stream .onnx
<IfModule mod_headers.c>
  Header set Access-Control-Allow-Origin "*"
  Header set Cache-Control "public, max-age=604800"
  <FilesMatch "phone\.json$">
    Header set Cache-Control "no-cache"
  </FilesMatch>
</IfModule>
HT
chown -R "$U:$U" "$PUB"
find "$PUB" -type d -exec chmod 755 {} +
find "$PUB" -type f -exec chmod 644 {} +
echo "   $(du -sh "$PUB" | cut -f1) in $PUB"

echo "== 5/6 the service (nq-recite)"
cat > /etc/systemd/system/nq-recite.service <<UNIT
[Unit]
Description=Nur Al-Quran recitation listening service (127.0.0.1:8765)
After=network.target

[Service]
User=$U
Group=$U
WorkingDirectory=$SVC
Environment=RECITE_MODEL_DIR=$PACK/v1
Environment=RECITE_MODEL=small
Environment=RECITE_WORKERS=$WORKERS
Environment=RECITE_THREADS=$THREADS
Environment=NODE_ENV=production
ExecStart=$NODE $SVC/server.mjs
Restart=always
RestartSec=5
Nice=5
CPUQuota=$((WORKERS * THREADS * 100))%
MemoryMax=$((WORKERS * 2 + 2))G
NoNewPrivileges=true
PrivateTmp=true

[Install]
WantedBy=multi-user.target
UNIT
systemctl daemon-reload
systemctl enable nq-recite >/dev/null 2>&1
systemctl restart nq-recite

echo "== 6/6 check"
ok=""
for i in $(seq 1 60); do
  if curl -s http://127.0.0.1:8765/health 2>/dev/null | grep -q '"ok":true'; then ok=1; break; fi
  sleep 2
done
[ -n "$ok" ] || { echo "the service did not start: journalctl -u nq-recite -n 50" >&2; exit 1; }
echo "   service: $(curl -s http://127.0.0.1:8765/health)"
WAV=$(mktemp --suffix=.wav)
"$PY" -c "import struct,sys,math;n=16000;d=b''.join(struct.pack('<h',int(3000*math.sin(i/9))) for i in range(n));sys.stdout.buffer.write(b'RIFF'+struct.pack('<I',36+2*n)+b'WAVEfmt '+struct.pack('<IHHIIHH',16,1,1,16000,32000,2,16)+b'data'+struct.pack('<I',2*n)+d)" > "$WAV"
echo "   API: $(curl -s -X POST -H 'Content-Type: audio/wav' -H 'X-NQ-Client: app' --data-binary @"$WAV" https://api.nuralquran.net/v1/recite/transcribe)"
echo "   phone files: $(curl -s -o /dev/null -w '%{http_code}' https://api.nuralquran.net/recite-pack/v1/phone.json)"
rm -f "$WAV"
echo "done. Status any time: systemctl status nq-recite — logs: journalctl -u nq-recite"
