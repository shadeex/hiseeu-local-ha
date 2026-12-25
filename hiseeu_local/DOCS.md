# Hiseeu Local Cameras

Stellt die Kameras eines Hiseeu/EseeCloud-NVR (Basisstation) lokal als RTSP bereit, ohne Cloud.
Die Streams werden nur bei Bedarf gestartet (akkuschonend).

## Optionen
- `nvr_host`: IP der Basisstation (NVR) im Heimnetz.
- `user`: NVR-Benutzer, meist `admin`.
- `login_hash`: 32-stelliger Login-Hash der Station (siehe [Anleitung](https://github.com/shadeex/hiseeu-local-ha/blob/main/README.de.md), Schritt 1).
- `rtsp_port`: RTSP-Port der App. Standard `8556` (nicht `8554`, das belegt HAs eingebautes go2rtc).
- `substream`: `true` = SD-Stream (leicht), `false` = HD.
- `audio`: `true` = Ton mitsenden, falls die Kamera welchen liefert (AAC). Standard `false`.
- `max_minutes`: Akku-Bremse. So viele Minuten darf eine Kamera am Stück laufen (Standard `5`, `0` = aus).
- `lan_access`: `false` = nur Home Assistant erreicht die Streams, `true` = das ganze Heimnetz, ohne Passwort.
- `status_interval`: Alle wie viele Sekunden Akku, Signal und Bewegungsmelder abgefragt werden (Standard `5`, `0` = aus).
- `diagnose`: `true` = beim Start einmal abfragen, was die Station über Akku, Signal und Fähigkeiten verrät (Ergebnis im Log, nur lesend).
- `cameras`: Liste aus `name` und `channel` (0 = Kamera 1, 1 = Kamera 2 ...), dazu optional `label` als Anzeigename in Home Assistant.

## Nutzung
Home Assistant erreicht die Streams über `rtsp://127.0.0.1:8556/<name>`, in HD über `rtsp://127.0.0.1:8556/<name>_hd`.
Mit `lan_access: true` geht es auch von anderen Geräten: `rtsp://<HA-IP>:8556/<name>`.

Die Station gibt nur wenige HD-Bilder gleichzeitig ab (getestet: zwei). Ist kein Platz frei, liefert der
HD-Pfad das SD-Bild.

## Sensoren
Läuft in Home Assistant ein MQTT-Broker, legt die App pro Kamera ein Gerät an: Akku, Signal, Ladekabel,
Verbindung und Bewegung (PIR), jeweils soweit die Station den Wert liefert. Für die Abfrage wird kein Bild
angefordert. Eine sehr kurze Bewegung zwischen zwei Abfragen kann verloren gehen, dafür `status_interval`
kleiner stellen.

## Akku-Bremse
Nach `max_minutes` endet der Stream. Die Kamera ist wieder frei, sobald 1 Minute lang niemand mehr
anfragt, also zum Beispiel nachdem das offene Live-Bild geschlossen wurde. Löst die Bremse mehrmals
hintereinander aus, verlängert sich diese Ruhezeit auf 5, 15 und 60 Minuten. Nach 6 Stunden ohne
Bremsung beginnt die Zählung von vorn.
