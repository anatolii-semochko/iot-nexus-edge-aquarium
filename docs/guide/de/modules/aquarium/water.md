---
title: "Wasser und CO2"
description: "Die Dienste, die das Wasser halten - CO2, Wasserwechsel, Dünger, Filter -, die Sonden und ihre Kalibrierung, manuelle Tests und der Verlauf des Wassers."
order: 2
---

Das Wasser halten **Dienste**: Filterung, Heizung, Belüftung, Wasserwechsel,
CO2, Pflanzenernährung, UV. Jeder arbeitet nach seinem Zeitplan oder seiner
Sonde, kennt die Dienste, von denen er abhängt, und hält von selbst an, wenn
das Wasser es verlangt. Sie setzen die Ziele - das System hält sie und sagt,
wo Hände gebraucht werden.

Alles Folgende liegt im Aquarium unter **Service** (Einstellungen,
Kalibrierung) und **History** (Diagramme, Tests, Einträge) - den Symbolen
auf dem Aquarium-Panel.

## Die Dienste jetzt

![Der Tab Control - der Zustand jedes Dienstes](screen:aq-service-control)

**Service - Control** zeigt eine Karte pro Dienst:

- das **Symbol** und das **Abzeichen** - sein Live-Wert (Durchfluss in l/h,
  Temperatur, O2, der heutige Wasserwechsel „60.7 / 80 L“, der pH-Wert, die
  erledigten Dosen);
- den **Zustand** in großen Buchstaben - OK oder das, was den Dienst
  zurückhält (noch keine pH-Morgenbasis, ein Versorgungsproblem, eine
  Sicherheitsregel);
- **ON** - der Dienst ist in Betrieb (aus - er tut nichts, seine Regeln
  bleiben); **AUTO** bei Belüftung und CO2 - der Dienst folgt seiner Sonde
  statt seines Zeitplans.

Die Karte **Maintenance** startet eine Wartungsphase - siehe
[Wartung und Sicherheit](../maintenance/).

## CO2

CO2 lässt ein Pflanzenaquarium wachsen - zu viel davon tötet Fische. Das
System gibt es nach dem, was das Wasser zeigt, nur solange die Pflanzen es
nutzen können, und überwacht die ganze CO2-Leitung.

- **Modi** (Service - Settings - Parameters): **pH-Abfall** (Standard) - das
  Ziel ist die Morgenbasis minus 1,0; die Basis ist der mittlere pH-Wert der
  letzten 10 Minuten vor dem Fenster, einmal am Tag; **Ziel-pH** mit zwei
  Hysteresefeldern; **CO2 in mg/l** - ein Ziel-pH, berechnet über den
  letzten KH-Test; **Zeitplan** - das ganze Fenster.
- **Das Fenster** - nie im Dunkeln: die tatsächliche Lichtphase der
  verbundenen Leuchte, mit Abständen davor und danach (Settings - Schedules:
  „60 min bevor das Licht angeht bis 60 min bevor es ausgeht“). CO2 beginnt
  vor dem Licht, damit es da ist, wenn die Photosynthese anfängt. Ohne
  Leuchte gilt der Zeitplan.
- **Die Leitung** - der Knoten CO2 Control liest die pH-Sonde mit ihrer
  Temperatur, das Manometer der Flasche und den Blasenzähler und steuert das
  Ventil. In einer Gasflasche fällt der Druck mit dem Rest; eine
  Flüssigflasche hält ihren Dampfdruck, solange Flüssigkeit da ist - ihr
  Verbrauch wird darum über die Blasen gezählt.
- **Überwachung** - bei offenem, eingeschwungenem Ventil sagen Blasen
  außerhalb ihres Bandes „Druckminderer nachstellen“; bei geschlossenem
  Ventil bedeutet jede Blase ein undichtes Ventil; aus dem Drucktrend folgen
  die verbleibenden Tage, und eine Nachfüllung wird am Drucksprung erkannt.
- **Schutz** - ein pH unter seinem Minimum oder O2 unter seinem Minimum
  schließt das Ventil (ein Fehler); wahlweise auch fehlender Durchfluss oder
  ein niedriger Wasserstand; eine ausgefallene pH-Sonde schaltet auf den
  Zeitplan; das Ventil ist eine 60-Sekunden-Freigabe, die die Steuerung
  erneuert, solange es nötig ist - fällt die Steuerung aus, schließt es; und
  während die pH-Sonde kalibriert wird, bleibt das Ventil zu.

## Wasserwechsel und Dünger

![Der Tab Dosing](screen:aq-service-dosing)

**Service - Dosing**:

- **Water exchange** - **Daily exchange** als Anteil am Beckenvolumen (die
  Zeile darunter nennt die Liter pro Tag und die Dosis: „80.0 L a day of
  800 L - 4 doses of 20.0 L“); **Minimum supply pressure** - darunter wird
  eine Dosis mit einem Fehler übersprungen; **Expected flow** - setzt die
  Zeitgrenze einer Dosis (das Doppelte der erwarteten Zeit). Kleine tägliche
  Wechsel halten die Chemie gleichmäßig - das Gegenteil eines großen
  wöchentlichen; jeder Liter wird gemessen, und die Kartuschen des
  Frischwasserfilters werden gezählt (die MAINTENANCE-Liste).
- **Fertilizers** - die Tagesdosis jedes Kanals in ml (die Zeile darunter:
  wie lange eine volle Flasche reicht) und die **Pause between channels**,
  damit sich etwa Fe und P nie gleichzeitig mischen. Eine Dosis pro Kanal
  und Tag, bevor das Licht angeht: Dünger wirkt, wenn er beim Beginn der
  Photosynthese im Wasser ist. Jede Dosis bestätigt der Füllstand der
  Flasche - eine Dosis, die er nicht bestätigt, gibt einen Fehler („Pumpe
  neu kalibrieren oder den Schlauch prüfen“).
- **Ein Wasseraufbereiter** - ein Kanal, der von **Once a day** auf **By the
  fresh water** gestellt ist, gibt seine ml je 100 L des zugelaufenen
  Wassers, nach jedem Wasserwechsel. Die Liter zählt der Frischwasserzähler,
  von Hand nachgefülltes Wasser zählt also mit. Eine Dosis unter einer
  Sekunde Pumpzeit wartet auf das nächste Wasser - verdünnen Sie das Mittel.

Die Zeiten kommen aus **Service - Settings - Schedules** (Wasserwechsel -
die Zeiten der Dosen; Pflanzenernährung - „Daily at 09:00“).

## Filter

Ein Becken kann gar keinen Filter haben, Innenfilter mit eigenen Pumpen,
einen Außenkreislauf - oder alles zusammen (**Service - Profile -
Filters**). Der Außenkreislauf hat einen festen Filter (den Biofilter) und
optionale mit Bypass, die gemeinsam als ein Paket zu- und abgeschaltet
werden - der Durchfluss hat deshalb zwei Kurven, ohne und mit dem Paket.

Die Kreislaufpumpe hält den Solldurchfluss in l/h, und die Verschlammung des
Biofilters liest das System daraus, wie viel Leistung dieser Durchfluss
braucht, gemessen an der kalibrierten Durchflusskurve (unten) - so weiß die
MAINTENANCE-Liste, wann der Biofilter gereinigt werden muss.

## Sonden und Kalibrierung

![Der Tab Calibration](screen:aq-service-calibration)

**Service - Calibration** hat eine Karte für jede Sonde und jedes
kalibrierte Gerät: die **Sonde** (pH, Leitfähigkeit, Nitrat, Ammonium,
gelöster Sauerstoff), ihren Zustand (**Calibrated** oder fällig), wann und
von wem sie zuletzt kalibriert wurde, und **Calibrate**. Darunter - die
**Flow curve** (Kreislaufpumpe und Durchflussmesser), die **Bottle levels**
(die Füllstandssensoren der Dünger) und die **Dosing pumps** (ihre Förderraten).

Jede Kalibrierung ist eine geführte Schritt-für-Schritt-Aufgabe:

![Kalibrierung der pH-Sonde](screen:aq-cal-ph)

- eine Sonde: die Referenzpunkte (für pH 7 und 4,01), was von Hand zu tun
  ist (Sonde herausnehmen, spülen, in die Lösung tauchen); das System wartet
  auf einen stabilen Messwert und speichert ihn. Das Ergebnis ist die
  Korrektur - ein Offset bei einem Punkt, Steigung und Offset bei zweien.
  Während die Sonde kalibriert wird, ignoriert der Prozess sie (CO2 bleibt
  zu);

![Kalibrierung der Durchflusskurve](screen:aq-cal-flow)

- die Durchflusskurve: Die Pumpe steht, bis sich der Durchfluss beruhigt,
  läuft dann über die **Sweep length** (Standard 3 Minuten) von 0 auf 100 %
  und speichert den Durchfluss bei jedem Prozent - die Referenz für die
  Durchflussregelung und die Verschlammung des Biofilters; der **Flow meter
  lag** (4 s) verschiebt die Messwerte zur Leistung der Pumpe. Zwei
  Durchgänge mit sauberen Filtern: nur der Biofilter, dann mit dem
  optionalen Paket in der Leitung;

![Kalibrierung der Flaschenfüllstände](screen:aq-cal-levels)

- die Flaschenfüllstände: erst leere Flaschen, dann wird eine feste Portion
  (Standard 50 ml) Schritt für Schritt nachgefüllt - eine nichtlineare
  Tabelle pro Flasche;

![Kalibrierung der Dosierpumpen](screen:aq-cal-pumps)

- die Dosierpumpen (nach den Füllständen): Die gewählten Flaschen werden mit
  Wasser auf 100 % gefüllt (es geht ins Aquarium); die Pumpen laufen in
  Impulsen (30 s mit 10 s Pause), bis der Füllstandssensor jede Flasche leer
  zeigt - die Förderrate sind die Milliliter der Flasche geteilt durch die
  Pumpzeit.

Ist eine Kalibrierung fällig, zeigt die MAINTENANCE-Liste **Probe
calibration**, und der Zustand auf der Karte ändert sich.

## Manuelle Tests

![History - Manual Tests](screen:aq-history-tests)

Das Ergebnis eines Testsets wird über sein MAINTENANCE-Etikett eingegeben
(**Manual water tests**, wenn Tests fällig sind). **History - Manual Tests**
listet alle - wer, wann, der Test, der Wert - und oben als Abzeichen das
letzte Ergebnis jedes Tests (KH, GH, pH, NO3, NO2, NH4, PO4, Fe).

Ein Test, zu dem es eine Sonde gibt, wird mit ihr verglichen: Weichen sie
ab, bittet das System, die Sonde zu kalibrieren („Calibrate: pH reads 6.87,
test 7.45“). Der KH-Test speist außerdem den CO2-Modus „mg/l“.

## Der Verlauf des Wassers

![History - Parameters](screen:aq-history-parameters)

**History - Parameters** - die Diagramme: links die **Sensors** (die Sonden,
der Durchfluss, die Verschlammung des Biofilters, der Versorgungsdruck, der
CO2-Vorrat, der Rest der Kartuschen und Flaschen) und die **Activity**
(Heizer, Kompressor, CO2-Zufuhr, Pumpen, UV, die Dosierung jedes Düngers)
zum Ankreuzen; oben der Zeitraum (heute, gestern und heute, eine Woche, ein
Monat, drei Monate, ein Jahr, frei). Die Sensoren teilen sich ein Diagramm
in Prozent ihrer Bereiche; die Aktivitäten laufen als Bahnen darunter.

![History - Calibration](screen:aq-history-calibration)

**History - Calibration** - jede Kalibrierung: wer, wann, die Sonde, die
Punkte (Messwert der Sonde -> Referenz) und die Korrektur.

![History - Statistic](screen:aq-history-statistic)

**History - Statistic** - was das Wasser verbraucht hat, heute, in diesem
Monat und in diesem Jahr: das Frischwasser, das CO2 (aus dem Vorratsdruck),
jeder Dünger, der Strom jedes Geräts.

Die grüne, gelbe und rote Zone jedes Werts werden unter **Service -
Settings - Parameters** gesetzt; was ein Wert außerhalb davon auslöst - eine
Meldung welcher Stufe -, unter **Settings - Messages** (siehe [Wartung und
Sicherheit](../maintenance/)).
