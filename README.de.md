# Hiseeu- und EseeCloud-Akkukameras in Home Assistant (lokal, ohne Cloud)

🇬🇧 **English guide:** [README.md](README.md)

Akku-WLAN-Kameras hinter einer **Hiseeu / EseeCloud-Basisstation (NVR)** lokal in Home Assistant einbinden — **ohne Cloud**, ohne ONVIF, ohne dass die Kameras ins Internet funken müssen. Das Add-on spricht das native `kp2p`-Protokoll der Station (TCP-Port 10000), holt den H.265-Stream und stellt ihn als lokales RTSP bereit. Die Streams starten **nur bei Bedarf** (on-demand), damit die Akkus geschont werden.

**Das kann es**

- Live-Bild in SD und HD, das erste Bild kommt nach etwa 4 Sekunden, auch wenn die Kamera schläft
- Akku, Signal, Ladekabel, Verbindung und Bewegungsmelder als Sensoren (über MQTT)
- Akku-Bremse gegen vergessene Live-Bilder
- Ton auf Wunsch (`audio`, ab Werk aus)
- Streams nur für Home Assistant erreichbar, das Heimnetz lässt sich freischalten

Getestet mit einer ARCCTV/EseeCloud-Basisstation (`AR-D6024`, meldet sich als `G4S-W6P`, `monopoly`-Gerät) und 4 Akkukameras auf HAOS (x86-64). Andere EseeCloud/Hiseeu/Juan-Stationen nutzen dasselbe Protokoll und sollten funktionieren.

> ⚠️ **Wichtig:** Der `login_hash` ist das Zugangsgeheimnis deiner Station. Trag ihn nur in die Add-on-Optionen ein, teile ihn nicht öffentlich, und committe ihn nicht in ein Repo.

---

## Wie es funktioniert

```
Kamera (Akku, H.265)  ──►  Basisstation/NVR  ──kp2p/TCP 10000──►  Add-on (kp2p.js ► rtsp.js ► mediamtx)  ──RTSP:8556──►  Home Assistant
```

- `kp2p.js` meldet sich mit dem `login_hash` an der Station an und liefert den rohen H.265-Stream.
- `rtsp.js` verpackt ihn ohne Neucodierung in RTSP und behält dabei die Zeitstempel der Kamera.
- `mediamtx` veröffentlicht pro Kamera einen RTSP-Pfad und startet den Abruf erst, wenn jemand zuschaut (`runOnDemand`), und beendet ihn 25 s nach dem letzten Zuschauer.
- `status.js` fragt die Station ohne Video nach Akku, Signal, Ladekabel und Bewegungsmelder und legt dafür per MQTT Sensoren in Home Assistant an.
- Eine **Akku-Bremse** beendet Streams, die zu lange am Stück laufen (Standard: 5 Minuten).

---

## Voraussetzungen

- Home Assistant **OS** oder **Supervised** (das Add-on braucht den Supervisor; auf HA Container läuft es nicht).
- Architektur `amd64` oder `aarch64`.
- Die Basisstation hängt im selben LAN wie Home Assistant, feste/bekannte IP.
- Einmalig: ein **Windows- oder Mac-PC mit Wireshark**, um den `login_hash` auszulesen (kein Android nötig).

---

## Schritt 1 — `login_hash` der Station ermitteln (einmalig)

Die Station akzeptiert kein einfaches Klartext-Passwort, sondern einen 32-stelligen Hash, den die offizielle App/CMS beim Login schickt. Diesen Hash liest du einmalig aus dem Netzwerkverkehr der offiziellen Desktop-Software mit.

1. Installiere die offizielle **EseeCloud / IMOU-Lite / „CMS"**-Desktop-App (die, mit der du die Kameras am PC ansiehst) und **Wireshark**.
2. Starte in Wireshark eine Aufzeichnung auf deiner **LAN-Schnittstelle** (die mit deiner `192.168.x.x`-Adresse).
3. Setze den Anzeigefilter:
   ```
   tcp.port == 10000 && ip.addr == <IP-DEINER-STATION>
   ```
4. **Melde dich jetzt in der Desktop-App an bzw. öffne eine Kamera-Live-Ansicht.** In Wireshark erscheinen Pakete zur Station.
5. Suche das Login-Paket: Rechtsklick auf ein Paket an Port 10000 → *Follow → TCP Stream*. Im Datenstrom taucht ein Block mit der Kennung **`P2PK`** auf; das Login verwendet Befehl **`140` (AUTH3)** mit einem großen Payload. Darin stehen dein Benutzername (`admin`) und direkt dahinter ein **32 Zeichen langer Hex-String** — das ist der `login_hash`.
   - Der Hash sieht aus wie `0123456789abcdef0123456789abcdef` (Beispiel, nicht deiner).
6. Notiere dir diesen 32-Zeichen-Hash. Fertig — Wireshark wird nicht mehr gebraucht.

> Hintergrund: Bei `monopoly`-Geräten ist der Hash `md5(eseeid + Geräte-Passwort + "JAE&.^F12")`. Du musst ihn aber nicht selbst berechnen — der mitgeschnittene Wert ist genau das, was die Station akzeptiert.

---

## Schritt 2 — Add-on-Repository hinzufügen und installieren

1. In Home Assistant: **Einstellungen → Add-ons → Add-on-Store**.
2. Oben rechts **⋮ → Repositories**, URL dieses Repos eintragen:
   ```
   https://github.com/shadeex/hiseeu-local-ha
   ```
3. Store neu laden, **„Hiseeu Local Cameras"** öffnen und **Installieren** (der erste Build dauert ein paar Minuten, es wird mediamtx geladen und das Node-Image gebaut).

---

## Schritt 3 — Add-on konfigurieren

Im Reiter **Konfiguration** des Add-ons:

```yaml
nvr_host: "192.168.1.50"     # IP deiner Basisstation
user: "admin"
login_hash: "0123...cdef"    # der 32-Zeichen-Hash aus Schritt 1
rtsp_port: 8556              # Standard; 8554 ist von HAs go2rtc belegt
substream: true              # true = SD (leicht), false = HD
audio: false                 # true = Ton mitsenden, falls die Kamera welchen liefert
max_minutes: 5               # Akku-Bremse: max. Minuten am Stück, 0 = aus
lan_access: false            # true = Streams im ganzen Heimnetz, ohne Passwort
status_interval: 5           # Akku, Signal, Bewegung alle 5 s abfragen (braucht MQTT), 0 = aus
diagnose: false              # true = Station beim Start einmal abfragen, Ergebnis im Log
cameras:
  - name: haustuer           # frei wählbar, wird Teil der RTSP-URL
    channel: 0               # 0 = Kamera 1, 1 = Kamera 2 ...
    label: Haustür           # optional, Anzeigename der Sensoren
  - name: terrasse
    channel: 1
```

Speichern und das Add-on **starten**. Im **Log** sollte stehen: `Starte mediamtx auf Port 8556 ...`. Setze unter **Info** den **Start beim Booten** auf *an*.

Schneller Test (optional) von einem Rechner im LAN, dafür vorher `lan_access: true` setzen:
```
ffprobe rtsp://<HA-IP>:8556/haustuer
```
→ sollte `codec: hevc` und eine Auflösung zeigen. (VLC spielt die reinen H.265-Streams oft nicht ab — das ist kein Fehler, Home Assistant kommt damit klar.)

---

## Schritt 4 — Kameras in Home Assistant einbinden

Die SD-Bilder werden als `ffmpeg`-Kameras über `configuration.yaml` eingebunden. HA erreicht das Add-on intern über `127.0.0.1` (gemeinsames Host-Netzwerk).

```yaml
# configuration.yaml
camera:
  - platform: ffmpeg
    name: Haustür
    input: -rtsp_transport tcp -i rtsp://127.0.0.1:8556/haustuer
  - platform: ffmpeg
    name: Terrasse
    input: -rtsp_transport tcp -i rtsp://127.0.0.1:8556/terrasse
```

Danach **Entwicklerwerkzeuge → YAML → Konfiguration prüfen**, dann **Core neu starten**. Du hast nun `camera.haustur`, `camera.terrasse` usw.

### HD dazu (optional)

Jede Kamera gibt es zusätzlich in HD unter `<name>_hd`, dafür ist kein Neustart nötig:

1. **Einstellungen → Geräte & Dienste → Integration hinzufügen → Generische Kamera**
2. **Stream-Quell-URL:** `rtsp://127.0.0.1:8556/haustuer_hd`, unter *Weitere Optionen* **TCP** als RTSP-Transport
3. **Standbild-URL:** ein Platzhalterbild, damit Vorschaubilder die Kamera nicht wecken. Lege dafür [`extras/kamera_schlaeft.svg`](extras/kamera_schlaeft.svg) nach `/config/www/` und trage `http://127.0.0.1:8123/local/kamera_schlaeft.svg` ein. Läuft dein Home Assistant mit HTTPS, nimm `https://` und schalte *SSL-Zertifikat überprüfen* aus. Gab es den Ordner `www` vorher nicht, einmal neu starten.

Die Station gibt nur wenige HD-Bilder gleichzeitig ab (getestet: zwei). Ab dem nächsten liefert der HD-Pfad automatisch das SD-Bild. Für Klingelfotos reicht SD.

### Sensoren

Läuft ein MQTT-Broker (z. B. die App **Mosquitto**) samt MQTT-Integration, erscheint pro Kamera von selbst ein Gerät mit Akku, Signal, Ladekabel, Verbindung und Bewegung. Die Werte kommen von der Station, ein Kamerabild wird dafür nicht angefordert.

> Der Bewegungssensor ist noch nicht im Alltag bestätigt: Die Station liefert den Wert, aber ob er bei jeder Bewegung zuverlässig umspringt, ist offen. Verlass dich noch nicht darauf.

---

## Schritt 5 — Kacheln ins Dashboard

Pro Kamera eine `tile`-Karte. Antippen öffnet die Live-Ansicht; die Kachel selbst holt kein Dauer-Standbild, das schont den Akku. Die Übersicht unter **Medien → Kamera** lädt dagegen von jeder Kamera ein Vorschaubild und weckt sie damit alle.

```yaml
type: tile
entity: camera.haustur
name: Haustür
icon: mdi:doorbell-video
```

---

## Schritt 6 — Klingel-Push mit Standbild (optional, iOS)

Bei Akkukameras schläft die Kamera und braucht nach dem Wecken ein paar Sekunden bis zum ersten Bild. Beim echten Klingeln ist sie durch die Bewegungserkennung meist schon wach. Damit das Foto trotzdem immer kommt, weckt die Automation die Kamera erst und schickt das Bild kurz danach nach:

```yaml
# als zusätzlicher Zweig in deiner Klingel-Automation (iOS Companion-App)
sequence:
  - action: camera.snapshot        # weckt den On-Demand-Stream
    continue_on_error: true
    target:
      entity_id: camera.haustur
    data:
      filename: /media/klingel_haustuer.jpg
  - delay: { seconds: 2 }
  - action: notify.mobile_app_<dein_handy>
    data:
      title: "Es klingelt"
      message: "Jemand steht an der Haustür."
      data:
        tag: klingel
        image: "/api/camera_proxy/camera.haustur"
        push:
          interruption-level: time-sensitive
```

Tipp: Den eigentlichen Alarm sofort (ohne Bild) senden und diese Bild-Meldung mit **demselben `tag`** direkt danach — iOS ersetzt die Meldung dann in-place, sobald das Foto da ist. So ist der Alarm sofort da und das Bild folgt.

> Das Bild liegt unter `/media`, nicht unter `/config/www`: Was in `www` liegt, ist ohne Anmeldung abrufbar.

---

## Akku-Hinweise

- Die Streams laufen **on-demand**: Sie starten beim Zuschauen und stoppen 25 s danach. Das Dashboard-Vorschaubild bleibt deshalb leer, bis du die Kamera antippst — normal bei Akkukameras.
- Nach `max_minutes` am Stück greift die **Akku-Bremse**: Der Stream endet und die Kamera bleibt zu, bis 1 Minute lang niemand mehr anfragt. Bei mehreren Bremsungen hintereinander sind es 5, 15 und 60 Minuten. So hält ein vergessenes, offenes Dashboard die Kamera nicht wach.
- Bis zum ersten Bild vergehen so viele Sekunden, wie die Kamera zum Aufwachen braucht, typisch 3–5 s.
- SD ist deutlich kleiner als HD und braucht weniger Funk. Beim Start sind beide gleich schnell.

---

## Fehlersuche

| Symptom | Ursache / Lösung |
|---|---|
| Add-on-Log: `login_hash ist leer` | Hash in den Optionen eintragen (Schritt 1/3). |
| kp2p-Login `-20` | Falscher/alter Hash. Mitschnitt aus Schritt 1 wiederholen. |
| Kamera bleibt `unavailable` | `nvr_host` prüfen; Station im selben LAN? Port 10000 erreichbar? |
| RTSP-Konflikt / Port belegt | `rtsp_port` ≠ 8554 lassen (HA-go2rtc belegt 8554). |
| Standbild-Timeout | Funkverbindung zwischen Kamera und Station prüfen; ab 0.2.0 sollte das selten sein. |
| HD-Kamera zeigt nur SD, Log: `keinen HD-Platz frei` | Es laufen schon zwei HD-Bilder. Eines schließen, etwa eine Minute warten, neu öffnen. |
| Sensoren fehlen, Log: `Kein MQTT-Broker gefunden` | Mosquitto installieren und starten, danach diese App neu starten. |
| Log: `Akku-Bremse aktiv` | Irgendwo ist noch ein Live-Bild offen. Schließen, kurz warten, neu öffnen. |
| VLC im Heimnetz geht seit 0.2.0 nicht mehr | `lan_access: true` setzen und die App neu starten. |

---

## Häufige Fragen

**Funktionieren Akkukameras von Hiseeu oder EseeCloud mit Home Assistant?**
Ja, wenn sie an einer Basisstation (NVR) hängen, die `kp2p` auf TCP-Port 10000 spricht. Die App meldet sich an der Station an und macht aus jeder Kamera einen lokalen RTSP-Stream.

**Müssen die Kameras RTSP oder ONVIF können?**
Nein. Die getestete Station kann beides nicht, den RTSP-Stream erzeugt diese App.

**Geht das auch mit einer einzelnen EseeCloud-WLAN-Kamera ohne Basisstation?**
Nicht getestet. Antwortet die Kamera auf TCP-Port 10000, ist es mit `channel: 0` einen Versuch wert. Schreib gern ein Issue mit Modell und Ergebnis.

**Kann ich die Streams in Frigate, go2rtc oder VLC nutzen?**
Ja, mit `lan_access: true` über `rtsp://<HA-IP>:8556/<name>`. Eine Aufnahme rund um die Uhr ist bei Akkukameras keine gute Idee, und die Akku-Bremse (`max_minutes`) beendet lange Streams.

**Meine Station ist von einer anderen Marke. Geht das?**
Läuft sie mit der EseeCloud-App oder einer umbenannten Version davon, stehen die Chancen gut, weil das Protokoll dasselbe ist. Getestet ist nur die oben genannte Station.

---

## Credits & Lizenz

- `kp2p.js` aus [hiseeu-c90-unchained](https://github.com/levvy0g/hiseeu-c90-unchained) von **levvy0g** (MIT) — hier mitgeliefert, siehe `hiseeu_local/LICENSE-kp2p`.
- [mediamtx](https://github.com/bluenviron/mediamtx) von **bluenviron** (MIT) — wird beim Build geladen.
- Add-on-Wrapper + Anleitung: MIT, siehe `LICENSE`.
