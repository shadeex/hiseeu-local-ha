# Hiseeu / EseeCloud battery cameras in Home Assistant (local, no cloud)

🇩🇪 **Deutsche Anleitung:** [README.de.md](README.de.md)

Bring battery Wi-Fi cameras behind a **Hiseeu / EseeCloud base station (NVR)** into Home Assistant **locally — no cloud**, no ONVIF, no need for the cameras to reach the internet. This add-on speaks the camera system's native `kp2p` protocol (TCP port 10000), pulls the H.265 stream, and republishes it as local RTSP. Streams start **on demand only**, so the batteries are spared.

**What it does**

- Live view in SD and HD, first picture after about 4 seconds even if the camera is asleep
- Battery, signal, charging cable, connection and motion as sensors (through MQTT)
- Battery guard against forgotten live views
- Sound if you want it (`audio`, off by default)
- Streams reachable by Home Assistant only, LAN access can be enabled

Tested with an ARCCTV/EseeCloud base station (`AR-D6024`, reports itself as `G4S-W6P`, a `monopoly` device) and 4 battery cameras on HAOS (x86-64). Other EseeCloud/Hiseeu/Juan stations use the same protocol and should work.

> ⚠️ **Important:** The `login_hash` is your station's access secret. Only put it into the add-on options, never share it publicly, and never commit it to a repo.

---

## How it works

```
Camera (battery, H.265)  ──►  Base station/NVR  ──kp2p/TCP 10000──►  Add-on (kp2p.js ► rtsp.js ► mediamtx)  ──RTSP:8556──►  Home Assistant
```

- `kp2p.js` logs in to the station with the `login_hash` and delivers the raw H.265 stream.
- `rtsp.js` repackages it without re-encoding into RTSP and keeps the camera's own timestamps.
- `mediamtx` publishes one RTSP path per camera and only starts pulling when someone is watching (`runOnDemand`), stopping 25 s after the last viewer leaves.
- `status.js` asks the station (no video) for battery, signal, charging cable and motion and creates the sensors in Home Assistant through MQTT.
- A **battery guard** ends streams that run for too long in one go (default: 5 minutes).

---

## Requirements

- Home Assistant **OS** or **Supervised** (the add-on needs the Supervisor; it does not run on HA Container).
- Architecture `amd64` or `aarch64`.
- The base station is on the same LAN as Home Assistant, with a fixed/known IP.
- One-time: a **Windows or Mac PC with Wireshark** to read out the `login_hash` (no Android needed).

---

## Step 1 — Find your station's `login_hash` (one-time)

The station does not accept a plain-text password; it expects a 32-character hash that the official app/CMS sends on login. You read this hash once from the network traffic of the official desktop software.

1. Install the official **EseeCloud / IMOU-Lite / "CMS"** desktop app (the one you use to view the cameras on the PC) and **Wireshark**.
2. In Wireshark, start a capture on your **LAN interface** (the one with your `192.168.x.x` address).
3. Set the display filter:
   ```
   tcp.port == 10000 && ip.addr == <YOUR-STATION-IP>
   ```
4. **Now log in to the desktop app or open a camera live view.** Packets to the station appear in Wireshark.
5. Find the login packet: right-click a packet on port 10000 → *Follow → TCP Stream*. In the stream you'll see a block marked **`P2PK`**; the login uses command **`140` (AUTH3)** with a large payload. Inside it are your username (`admin`) and, right after it, a **32-character hex string** — that is the `login_hash`.
   - The hash looks like `0123456789abcdef0123456789abcdef` (example, not yours).
6. Write down that 32-character hash. Done — Wireshark is no longer needed.

> Background: on `monopoly` devices the hash is `md5(eseeid + device_password + "JAE&.^F12")`. You don't have to compute it yourself — the captured value is exactly what the station accepts.

---

## Step 2 — Add the add-on repository and install

1. In Home Assistant: **Settings → Add-ons → Add-on Store**.
2. Top right **⋮ → Repositories**, add this repo's URL:
   ```
   https://github.com/shadeex/hiseeu-local-ha
   ```
3. Reload the store, open **"Hiseeu Local Cameras"** and **Install** (the first build takes a few minutes — it downloads mediamtx and builds the Node image).

---

## Step 3 — Configure the add-on

In the add-on's **Configuration** tab:

```yaml
nvr_host: "192.168.1.50"     # your base station's IP
user: "admin"
login_hash: "0123...cdef"    # the 32-char hash from step 1
rtsp_port: 8556              # default; 8554 is taken by HA's built-in go2rtc
substream: true              # true = SD (light), false = HD
audio: false                 # true = include sound if the camera provides any
max_minutes: 5               # battery guard: max. minutes in one go, 0 = off
lan_access: false            # true = streams open to the whole home network, no password
status_interval: 5           # read battery, signal, motion every 5 s (needs MQTT), 0 = off
diagnose: false              # true = query the station once at start, result in the log
cameras:
  - name: frontdoor          # free to choose, becomes part of the RTSP URL
    channel: 0               # 0 = camera 1, 1 = camera 2 ...
    label: Front door        # optional, display name of the sensors
  - name: patio
    channel: 1
```

Save and **start** the add-on. The **Log** should say: `Starte mediamtx auf Port 8556 ...`. Under **Info**, turn **Start on boot** on.

Quick test (optional) from a machine on the LAN, set `lan_access: true` first:
```
ffprobe rtsp://<HA-IP>:8556/frontdoor
```
→ should show `codec: hevc` and a resolution. (VLC often won't play the raw H.265 streams — that's not an error, Home Assistant handles them fine.)

---

## Step 4 — Add the cameras to Home Assistant

The SD pictures are added as `ffmpeg` cameras via `configuration.yaml`. HA reaches the add-on internally over `127.0.0.1` (shared host network).

```yaml
# configuration.yaml
camera:
  - platform: ffmpeg
    name: Front Door
    input: -rtsp_transport tcp -i rtsp://127.0.0.1:8556/frontdoor
  - platform: ffmpeg
    name: Patio
    input: -rtsp_transport tcp -i rtsp://127.0.0.1:8556/patio
```

Then **Developer Tools → YAML → Check configuration**, then **Restart Core**. You now have `camera.front_door`, `camera.patio`, etc.

### Adding HD (optional)

Every camera is also available in HD as `<name>_hd`, no restart needed:

1. **Settings → Devices & services → Add integration → Generic Camera**
2. **Stream source URL:** `rtsp://127.0.0.1:8556/frontdoor_hd`, with **TCP** as the RTSP transport in the advanced options
3. **Still image URL:** a placeholder picture, so that thumbnails do not wake the camera. Put [`extras/kamera_schlaeft.svg`](extras/kamera_schlaeft.svg) into `/config/www/` and enter `http://127.0.0.1:8123/local/kamera_schlaeft.svg`. If your Home Assistant uses HTTPS, take `https://` and turn off SSL certificate verification. If the `www` folder did not exist before, restart once.

The station only serves a few HD pictures at a time (tested: two). Beyond that the HD path delivers the SD picture automatically. SD is enough for doorbell photos.

### Sensors

With an MQTT broker (e.g. the **Mosquitto** app) and the MQTT integration running, one device per camera appears by itself with battery, signal, charging cable, connection and motion. The values come from the station, no camera picture is requested for them.

> The motion sensor is not confirmed in daily use yet: the station provides the value, but whether it switches reliably on every movement is still open. Do not rely on it yet.

---

## Step 5 — Dashboard tiles

One `tile` card per camera. Tapping opens the live view; the tile itself does not fetch a constant still image, which spares the battery. The overview under **Media → Camera**, however, loads a thumbnail of every camera and wakes them all.

```yaml
type: tile
entity: camera.front_door
name: Front Door
icon: mdi:doorbell-video
```

---

## Step 6 — Doorbell push with a still image (optional, iOS)

With battery cameras the camera sleeps and needs a few seconds after waking to produce the first frame. On a real doorbell press the camera is usually already awake from motion detection. To make sure the photo still arrives, the automation wakes the camera first and sends the image right after:

```yaml
# as an extra branch in your doorbell automation (iOS companion app)
sequence:
  - action: camera.snapshot        # wakes the on-demand stream
    continue_on_error: true
    target:
      entity_id: camera.front_door
    data:
      filename: /media/doorbell_frontdoor.jpg
  - delay: { seconds: 2 }
  - action: notify.mobile_app_<your_phone>
    data:
      title: "Doorbell"
      message: "Someone is at the front door."
      data:
        tag: doorbell
        image: "/api/camera_proxy/camera.front_door"
        push:
          interruption-level: time-sensitive
```

Tip: send the actual alert immediately (without an image) and this image message with the **same `tag`** right after — iOS then replaces the notification in place once the photo is ready. That way the alert is instant and the picture follows.

> The picture is stored under `/media`, not `/config/www`: anything in `www` can be opened without logging in.

---

## Battery notes

- Streams run **on demand**: they start when watched and stop 25 s later. The dashboard thumbnail therefore stays blank until you tap the camera — normal for battery cameras.
- After `max_minutes` in one go the **battery guard** kicks in: the stream ends and the camera stays closed until nobody has asked for it for 1 minute. After several stops in a row this becomes 5, 15 and 60 minutes. A forgotten open dashboard can no longer keep the camera awake.
- The first picture takes as long as the camera needs to wake up, typically 3–5 s.
- SD is much smaller than HD and needs less radio bandwidth. Both start equally fast.

---

## Troubleshooting

| Symptom | Cause / fix |
|---|---|
| Add-on log: `login_hash ist leer` | Enter the hash in the options (step 1/3). |
| kp2p login `-20` | Wrong/stale hash. Redo the capture from step 1. |
| Camera stays `unavailable` | Check `nvr_host`; same LAN? Port 10000 reachable? |
| RTSP conflict / port in use | Keep `rtsp_port` ≠ 8554 (HA's go2rtc uses 8554). |
| Still-image timeout | Check the radio link between camera and station; should be rare since 0.2.0. |
| HD camera only shows SD, log: `keinen HD-Platz frei` | Two HD pictures are already running. Close one, wait about a minute, open it again. |
| Sensors missing, log: `Kein MQTT-Broker gefunden` | Install and start Mosquitto, then restart this app. |
| Log: `Akku-Bremse aktiv` | The battery guard is on because a live view is still open somewhere. Close it, wait a moment, open it again. |
| VLC on the LAN stopped working with 0.2.0 | Set `lan_access: true` and restart the add-on. |

---

## FAQ

**Do Hiseeu or EseeCloud battery cameras work with Home Assistant?**
Yes, if they are connected to a base station (NVR) that speaks `kp2p` on TCP port 10000. This app logs in to the station and turns each camera into a local RTSP stream.

**Do the cameras need RTSP or ONVIF?**
No. The tested station offers neither, this app provides the RTSP stream itself.

**Does it work with a single EseeCloud Wi-Fi camera without a base station?**
Not tested. If the camera answers on TCP port 10000 it is worth a try with `channel: 0`. Please open an issue and tell me the model and the result.

**Can I use the streams in Frigate, go2rtc or VLC?**
Yes, set `lan_access: true` and use `rtsp://<HA-IP>:8556/<name>`. Recording around the clock is not a good idea with battery cameras, and the battery guard (`max_minutes`) ends long streams.

**My station is a different brand. Will it work?**
If its app is EseeCloud or a rebranded version of it, chances are good, because the protocol is the same. Only the station named above has been tested.

---

## Credits & license

- `kp2p.js` from [hiseeu-c90-unchained](https://github.com/levvy0g/hiseeu-c90-unchained) by **levvy0g** (MIT) — bundled here, see `hiseeu_local/LICENSE-kp2p`.
- [mediamtx](https://github.com/bluenviron/mediamtx) by **bluenviron** (MIT) — fetched at build time.
- Add-on wrapper + guide: MIT, see `LICENSE`.
