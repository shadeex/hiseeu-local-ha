#!/usr/bin/with-contenv bashio
set -e

if ! bashio::config.has_value 'login_hash'; then
  bashio::log.fatal "login_hash ist leer. Bitte in den App-Optionen den Login-Hash der Station eintragen."
  exit 1
fi

node /app/config.js > /data/mediamtx.yml

bashio::log.info "Starte mediamtx auf Port $(bashio::config 'rtsp_port'), NVR $(bashio::config 'nvr_host'), Akku-Bremse $(bashio::config 'max_minutes') min, LAN-Zugriff $(bashio::config 'lan_access')"
if bashio::config.true 'diagnose'; then node /app/diagnose.js & fi
exec mediamtx /data/mediamtx.yml
