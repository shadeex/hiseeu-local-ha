# Changelog

## 0.4.1

- Die Station gibt nur wenige HD-Bilder gleichzeitig ab (getestet: zwei). Ist kein Platz frei, zeigt der HD-Pfad jetzt SD statt gar nichts.
- Lehnt die Station ein Bild ab, versucht es die App sofort erneut statt nach 8 Sekunden.

## 0.4.0

- Neu in Home Assistant pro Kamera: Akku, Signal, Ladekabel, Verbindung und Bewegungsmelder. Die Sensoren erscheinen von selbst, sobald ein MQTT-Broker (z. B. die App Mosquitto) läuft.
- Die Werte kommen direkt von der Station über eine Sitzung ohne Video. Es wird dafür kein Kamerabild angefordert.
- Neue Option `status_interval`: Abstand der Abfragen in Sekunden (Standard 5, 0 = aus).
- Neues optionales Feld `label` pro Kamera: der Name, unter dem das Gerät in Home Assistant erscheint.

## 0.3.0

- Fehler aus 0.2.0 behoben: Das Live-Bild in Home Assistant riss nach einiger Zeit ab („Timestamp discontinuity“). Die App schickt das Bild jetzt selbst weiter statt über ffmpeg und übernimmt dabei die Zeitstempel der Kamera.
- Setzt eine Kamera kurz aus, verbindet sich die App von selbst neu, ohne dass der Stream für die Zuschauer endet.
- Neue Option `audio`: gibt den Ton der Kamera (AAC) mit aus. Standard ist aus.
- Jede Kamera gibt es zusätzlich in HD unter `<name>_hd`, ebenfalls nur bei Bedarf.
- Neue Option `diagnose`: Die App fragt die Station beim Start einmal ab, was sie über Akku, Signal, Aufnahme und Fähigkeiten verrät, und schreibt es ins Log. Nur lesend, ohne die Kameras zu wecken, Kennungen und Zugangsdaten werden ausgeblendet.
- Das Log zeigt, ob und in welchem Format eine Kamera Ton sendet.
- ffmpeg ist nicht mehr nötig, die App wird dadurch kleiner.

## 0.2.0

**Schneller und zuverlässiger**
- Das erste Bild kommt nach dem Aufwachen der Kamera fast sofort. Bisher analysierte ffmpeg den Stream mehrere Sekunden lang und verwarf dabei das erste Schlüsselbild.
- Der Stream hat jetzt gültige Zeitstempel.

**Akkuschonend**
- Weckschleife behoben: Home Assistant wiederholt einen Fehlversuch nach 10 s, und genau dann schaltete die App die Kamera ab. Sie läuft jetzt 25 s nach.
- Akku-Bremse (`max_minutes`, Standard 5): Danach endet der Stream, und die Kamera bleibt zu, bis eine Weile niemand mehr anfragt. Ein vergessenes Dashboard hält sie so nicht wach.

**Sicherer**
- Die Streams sind nur noch für Home Assistant selbst erreichbar. Wer sie im Heimnetz braucht, schaltet `lan_access` ein.
- Der Login-Hash wird in den Optionen verdeckt angezeigt.
- mediamtx ist auf eine feste Version mit Prüfsumme gesetzt, nicht benötigte Dienste sind aus.

**Achtung beim Update:** Wer die Streams bisher direkt aus dem Heimnetz abruft (z. B. mit VLC), muss `lan_access` einschalten.

## 0.1.0

- Erste Version
