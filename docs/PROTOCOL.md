# DriftKing – Protokoll

Wie der Browser-Teil (`/driftking/`, `wwwroot`) mit dem Server spricht – online mit dem Plugin in MatGame, offline in der App mit `DriftKing.Local`.
Beide Seiten antworten mit **denselben Pfaden, Methoden und JSON-Formen** (camelCase). Anmeldung, Gäste und Geräte-Login sind Sache von MatGame
(`/api/matgame/...`, siehe `../MatGame/docs/PROTOCOL.md`); DriftKing liest nur das Konto der Anfrage.

Protokollnummer: `DriftKingModule.Protocol = 1` (steigt nur, wenn alte Apps nicht mehr mitkommen).

## Wer entscheidet was

| Was | Wer |
|---|---|
| Fahrphysik, Driftwinkel, Punkte, Ketten, Runden, Zeiten des **eigenen** Autos | der Browser, der es fährt |
| Physik und Punkte der **Bots** | der Browser des Gastgebers (`hostSeat`; solo: der Spieler) |
| Wer welchen Platz senden darf, Start, Countdown, Ende, Reihenfolge, Geld, XP, Medaillen | der Raum (`DriftRoom`) und `RunRules` |
| Plausibilität | Server: Punkte ≤ Sekunden × `MaxPointsPerSecond` (Einstellung, Standard 8 000), Rennzeit ≥ Länge × Runden ÷ 330 km/h; darüber wird gekappt und markiert (`flagged`) |

## API (`/driftking/api`)

Fehler: `400 { error, field }`, `401` nicht angemeldet, `403` verboten, `426 { error, update: true }` App zu alt (MatGame SDK).
Änderungen aus dem Browser tragen das Antiforgery-Token (`RequestVerificationToken`), Apps ein Bearer-Token.

| Methode | Pfad | Antwort |
|---|---|---|
| GET | `/session` | `{ signedIn, player: PlayerView?, version, offline }` |
| GET | `/home` | `{ player, stats: StatsView, car: CarView, announcement, history: HistoryView[], settings: { maxPlayers, guestsCreateRooms } }` |
| GET | `/catalog` | `{ cars: DealerCarView[], maps: MapView[] }` |
| GET | `/garage` | `GarageView { cars: [{ car: CarView, description, parts: [{ key, name, level, nextPrice? }] }], selectedId, money }` |
| POST | `/garage/buy` `{ carId }` | `GarageView` (das gekaufte Auto ist gewählt) |
| POST | `/garage/{id}/upgrade` `{ part: engine\|turbo\|suspension\|tires\|steering }` | `GarageView` |
| PUT | `/garage/{id}/look` `{ paint?, rims?, neon? ('none' = aus), decal?, number?, fitment? }` | `GarageView` |
| PUT | `/garage/select` `{ id }` | `GarageView` |
| GET | `/competitions` | `CompetitionView[]` (mit `mine { bestScore, bestTimeMs, medal, attempts }`) |
| GET | `/competitions/{id}/leaderboard` | `LeaderView[]` |
| GET | `/profile` | `{ player, stats, gold, silver, bronze, cars }` |
| GET | `/bests` | `[{ map, mode, score, timeMs, bestLapMs }]` |
| GET | `/leaderboard?by=xp\|score\|wins\|total` | `LeaderView[]` (nur Konten) |
| GET | `/history` | `HistoryView[]` |
| GET | `/info` | `{ game, version, rooms, running }` |

`CarView` = `{ id, carId, key, name, body, drive: 'RWD'|'AWD', paint, rims, neon, decal, number, levels { engine, turbo, suspension, tires, steering }, fitment?,
spec { massKg, powerKw, topSpeedKmh, gripFront, gripRear, steerLockDeg, handbrakeGrip, stability, drive, gears } }` – `spec` kommt immer vom Server
(`Tuning.SpecOf`); `js/game/catalog.js specOf` spiegelt die Formel für Vorschauen und lokale Leihwagen.
`key` ist der Schlüssel des Autos und zugleich der seines 3D-Modells (`js/game/car`, z. B. `s14a`); ein Schlüssel ohne eigenes Modell fällt auf
die Karosserie `body` zurück. `DealerCarView.key` ebenso.

Die neuen Werte für `decal` sind `ember`, `voltage`, `steel`, `tsuru`, `koi` und `kasumi`. Der Client speichert die Farben eines Komplettdesigns in den vorhandenen Feldern.

`tokyo` unterstützt lokale freie Fahrt und Online-Räume. `MapCatalog` überspringt Karten mit `openWorld: true`. Der Server legt Tokio als `RoomSetup.City` ohne Karteneintrag an. Die Story, ihre Leihwagen und das Fotoalbum bleiben lokal und getrennt nach Server und Spieler. Die Solofahrt in Tokio braucht keinen Hub-Raum.

`fitment` enthält die Umbauten eines Autos. Fehlt das Objekt beim Speichern, bleibt der bisherige Umbau erhalten. Die Werte werden gemeinsam validiert, im Offline-Profil oder als `GarageCar.Fitment` (JSONB) gespeichert und beim Raumbeitritt mit dem Auto übertragen. Alle Zahlen sind ganzzahlig.

| Feld | Werte |
|---|---|
| `spacerFront`, `spacerRear` | 0–60 mm je Rad |
| `camberFront`, `camberRear` | 0–6 Grad zusätzlicher negativer Sturz |
| `lowering` | 0–45 mm zusätzlich zum Fahrwerk |
| `exhaust` | `stock`, `street`, `twin`, `quad`, `race` |
| `finish` | `steel`, `titanium`, `black` |
| `pressureFront`, `pressureRear` | 16–32 in Zehntelbar, Standard 22 |
| `shorterDrive` | 0–20 % weniger Geschwindigkeit bei gleicher Drehzahl |

Fahrprofil, Hilfen, Kamera und Effekte liegen in `driftking.settings` auf dem Gerät. Auf Rundkursen bleibt das Paketformat unverändert.

## Hub (`/driftking/hub`, SignalR)

Methoden (Client → Server):

| Methode | Antwort | |
|---|---|---|
| `ListRooms()` | `RoomListView[]` | öffentliche Lobbys und laufende öffentliche Tokio-Räume mit freien Plätzen |
| `CreateRoom(RoomOptions)` | `RoomView` | Raum aufmachen, der Aufrufer ist Gastgeber |
| `Solo(RoomOptions)` | `RoomView` (Status `countdown`) | Lauf allein gegen Bots – oder ein Wettbewerb (`competitionId`) –, startet sofort |
| `JoinRoom(code)` | `RoomView` | in der Lobby und jederzeit in Tokio beitreten |
| `LeaveRoom()` | – | |
| `Ready(bool)` / `Configure(RoomOptions)` / `ChangeCar()` | `RoomView` | Lobby; `Configure` nur der Gastgeber |
| `StartRoom()` | `RoomView` | Gastgeber; alle anderen müssen bereit sein; Bots füllen die freien Plätze |
| `State(seat, number[])` | – | ~12×/s: eigener Platz, beim Gastgeber auch die Bots |
| `Challenge(targetSeat, mode)` | – | anderen Fahrer in höchstens 50 m Entfernung und höchstens 3 m Höhenunterschied im Zentrum, mit Steigungszuschlag außerhalb, mit `race` oder `drift` herausfordern |
| `AnswerDuel(id, accept)` | – | eingeladener Fahrer antwortet innerhalb von 15 s |
| `CancelDuel(id)` | – | Anfrage zurückziehen oder Duell aufgeben |
| `ChallengeTuner(tunerId, routeId, mode)` | `{startAt, serverNow}` | einen der acht KI-Fahrer im Raum reservieren, 3 s bis zum Start |
| `Finish(seat, FinishInput)` | – | `{ score, timeMs?, bestLapMs?, laps, bestCombo, maxAngle, driftDistanceM, collisions }` (ganze Zahlen außer Winkel/Strecke) |

`RoomOptions` = `{ map?, mode?: freeride|score|race, laps?, durationS?, bots?, botSkill? (1–10), isPrivate?, competitionId? }`.

Nachrichten (Server → Client): `Room(RoomView)` bei jeder Änderung, `State(seat, number[])` der anderen, `Left(seat)`, `Finished(seat)`,
`Results(ResultsView)` am Ende, `Closed(reason)`.

`RoomView.startAt` und `serverNow` sind Unix-Millisekunden des Servers: der Client rechnet `startAt - (serverNow - Date.now())` in seine Uhr um.
Der Countdown dauert 4 s. Ende: alle Autos fertig, oder die Zeit des Modus plus 15 s (Drift-Wertung), oder 30 s nach dem letzten menschlichen Fahrer.

### Private Tokio-Fahrten über MatGame

Der bestehende MatGame-Hub `/driftking/hub` nimmt Gäste und Konten mit MatGame-Sitzung oder Gerätetoken an. `OpenTokyo()` erzeugt einen privaten, bereits gestarteten Raum und gibt eine `RoomView` zurück. `JoinTokyo(code)` tritt einer gestarteten Tokio-Fahrt bei. Die vier Buchstaben gelten nur auf diesem Master. Die Fahrer- und Autodaten kommen aus dem Konto und der Garage auf dem Server. Der Raum ist nicht gelistet. Die Einladung `/driftking/?raum=ABCD` verwendet den bestehenden Aufruf `JoinRoom(code)` und funktioniert auch nach der Gastanmeldung. Der letzte Ausstieg schließt den Raum.

### Tokio online

`CreateRoom({ map: "tokyo", isPrivate: true })` nutzt `freeride` mit 2 bis 8 Plätzen je nach Servereinstellung, ohne Laufzeit, Rennbots oder `Finish`. Nach dem Start ist `JoinRoom` weiterhin möglich. Der letzte Ausstieg schließt den Raum. Bei `Room` aktualisiert der Client die Autos im laufenden Spiel. Die gemeinsame Uhr für Verkehr und Tuner läuft ab `RoomView.startAt`.

Nur die zwei beteiligten Spieler erhalten `Duel({ id, mode, routeId, from, to, status, startAt, endsAt, serverNow, scoreA, scoreB, winner })`. `from`, `to` und `winner` bezeichnen Sitze. Zeitangaben sind Unix-Millisekunden. `pending` wird nach Annahme zu `active`. Endzustände sind `finished`, `declined`, `expired`, `cancelled` und `left`. Bei Gleichstand ist `winner` null. Ein Fahrer kann nur an einem Duell gleichzeitig teilnehmen.

Für `race` prüft der Server Tore in Reihenfolge, Straßenhöhe und Mindestzeiten anhand von `data/tokyo-duels.json` und `data/tokyo-sprints.json`. Die vier Sprints für Spieler starten auf den Außenstraßen. Das Skript `node scripts/tokyo-sprints.mjs` erzeugt die Torlisten und die Höhe jedes Tors aus dem Straßennetz. Das letzte Tor oder 120 s beenden das Rennen. Bei `drift` zählt der Zuwachs des Live-Punktestands in 45 s ab Start mit Plausibilitätsgrenzen für Tempo, Winkel und Punkte. Die Physik läuft auf den Clients. KI-Duelle werden lokal ausgewertet. Für Zuschauer liefert der Server die Reservierung samt Startzeit zur deterministischen Simulation. Tokio schreibt keine Ergebnisse oder Belohnungen.

### Gepackter Zustand (`State`)

`[tMs, x, y, z, yaw, vx, vz, steer, throttle, brake, handbrake, driftAngleDeg, score, combo, lap, progress, flags]` – der Server liest nur
`score` (12), `lap` (14) und `progress` (15) als Rückfall für Autos ohne `Finish`; höchstens 24 endliche Zahlen. `flags`: Bit 0 fertig, Bit 1 driftet, Bit 2 Bremslicht.

Tokio sendet zusätzlich an Index 17 die gesicherten Punkte und an 18 den Zustand des eigenen KI-Duells (0/1). Der Server setzt in `flags` Bit 3 bei einer offenen oder laufenden Herausforderung zwischen Spielern. Er ersetzt die Werte ab Index 19 durch die eigene Reservierung `[tunerId, routeId, drift, startOffsetMs]`. Die ID 0 bedeutet frei. Der Zeitversatz gilt relativ zum Raumstart. Verlassen, Ende und Abbruch geben den Tuner wieder frei. Die ersten zwei Sekunden nach einer Reservierung ignoriert der Server ältere Freimeldungen.

## Offline (App)

`DriftKing.Local` beantwortet dieselbe API und die Hub-Methoden `ListRooms` (leer), `Solo`, `LeaveRoom`, `State`, `Finish` mit denselben Formen und sendet
`Room`, `Finished`, `Results` über die Brücke der App. `CreateRoom`, `JoinRoom`, `Ready`, `Configure`, `ChangeCar`, `StartRoom` gibt es nur online.
Der Fortschritt liegt in `%APPDATA%\MatGame\driftking\profile.json` (nur auf dem Gerät). Neue Endpunkte brauchen ihre Offline-Antwort und einen Test in `LocalGameTests`.
