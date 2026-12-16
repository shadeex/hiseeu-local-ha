#!/usr/bin/with-contenv bashio
set -e

HOST="$(bashio::config 'nvr_host')"
USER="$(bashio::config 'user')"
HASH="$(bashio::config 'login_hash')"
PORT="$(bashio::config 'rtsp_port')"
if bashio::config.true 'substream'; then STREAM=1; else STREAM=0; fi

if [ -z "${HASH}" ]; then
  bashio::log.fatal "login_hash ist leer. Bitte in den App-Optionen den Login-Hash der Station eintragen."
  exit 1
fi

printf '%s' "${HASH}" > /data/hash.txt
chmod 600 /data/hash.txt

CFG=/data/mediamtx.yml
cat > "${CFG}" <<EOF
logLevel: info
readTimeout: 20s
writeTimeout: 20s
rtspAddress: :${PORT}
rtmp: no
hls: no
webrtc: no
srt: no
api: no
metrics: no
pprof: no
paths:
EOF

COUNT=0
for i in $(bashio::config 'cameras|keys'); do
  NAME="$(bashio::config "cameras[${i}].name")"
  CH="$(bashio::config "cameras[${i}].channel")"
  COUNT=$((COUNT+1))
  cat >> "${CFG}" <<EOF
  ${NAME}:
    runOnDemand: >-
      sh -c 'node /app/kp2p.js --host ${HOST} --user ${USER} --passfile /data/hash.txt --ch ${CH} --stream ${STREAM} --out -
      | ffmpeg -hide_banner -loglevel warning -fflags nobuffer -f hevc -i pipe:0 -c:v copy -rtsp_transport tcp -f rtsp rtsp://127.0.0.1:\$RTSP_PORT/\$MTX_PATH'
    runOnDemandRestart: yes
    runOnDemandStartTimeout: 15s
    runOnDemandCloseAfter: 10s
EOF
done

bashio::log.info "Starte mediamtx auf Port ${PORT} mit ${COUNT} Kamera(s), NVR ${HOST}, Substream=${STREAM}"
exec mediamtx "${CFG}"
