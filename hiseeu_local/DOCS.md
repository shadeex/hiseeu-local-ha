# Hiseeu Local Cameras

Stellt die Kameras eines Hiseeu/EseeCloud-NVR (Basisstation) lokal als RTSP bereit, ohne Cloud.
Die Streams werden nur bei Bedarf gestartet (akkuschonend).

## Optionen
- `nvr_host`: IP der Basisstation (NVR) im Heimnetz.
- `user`: NVR-Benutzer, meist `admin`.
- `login_hash`: 32-stelliger Login-Hash der Station (siehe README, Schritt 1).
- `rtsp_port`: RTSP-Port des Add-ons. Standard `8556` (nicht `8554`, das belegt HAs eingebautes go2rtc).
- `substream`: `true` = SD-Stream (leicht), `false` = HD.
- `cameras`: Liste aus `name` und `channel` (0 = Kamera 1, 1 = Kamera 2 ...).

## Nutzung
RTSP je Kamera: `rtsp://<HA-IP>:<rtsp_port>/<name>`, z. B. `rtsp://homeassistant.local:8556/kamera1`.
Home Assistant erreicht die Streams intern über `rtsp://127.0.0.1:8556/<name>`.
