#!/usr/bin/with-contenv bashio
set -e

if ! bashio::config.has_value 'login_hash'; then
  bashio::log.fatal "login_hash ist leer. Bitte in den App-Optionen den Login-Hash der Station eintragen."
  exit 1
fi

node /app/config.js > /data/mediamtx.yml

bashio::log.info "Starte mediamtx auf Port $(bashio::config 'rtsp_port'), NVR $(bashio::config 'nvr_host'), Akku-Bremse $(bashio::config 'max_minutes') min, LAN-Zugriff $(bashio::config 'lan_access')"
if bashio::config.true 'diagnose'; then node /app/diagnose.js & fi

if [ "$(bashio::config 'status_interval')" != "0" ]; then
  if bashio::services.available "mqtt"; then
    export MQTT_HOST MQTT_PORT MQTT_USER MQTT_PASSWORD
    MQTT_HOST=$(bashio::services mqtt "host")
    MQTT_PORT=$(bashio::services mqtt "port")
    MQTT_USER=$(bashio::services mqtt "username")
    MQTT_PASSWORD=$(bashio::services mqtt "password")
  fi
  # Neustart nach einem Absturz, aber nicht, wenn es sich ordentlich beendet (kein Broker)
  (export APP_VERSION="$(bashio::addon.version)"; until node /app/status.js; do sleep 30; done) &
fi
exec mediamtx /data/mediamtx.yml
