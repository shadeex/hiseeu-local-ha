# Changelog

## 0.3.0

- Jede Kamera gibt es zusätzlich in HD unter `<name>_hd`, ebenfalls nur bei Bedarf.
- Neue Option `diagnose`: Die App fragt die Station beim Start einmal ab, was sie über Akku, Signal, Aufnahme und Fähigkeiten verrät, und schreibt es ins Log. Nur lesend, ohne die Kameras zu wecken, Kennungen und Zugangsdaten werden ausgeblendet.
- Das Log zeigt, ob und in welchem Format eine Kamera Ton sendet.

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
