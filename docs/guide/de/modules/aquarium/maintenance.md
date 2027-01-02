---
title: "Wartung und Sicherheit"
description: "Was wann fällig ist, Wartungsphasen, die Sicherheitsregeln und die Abhängigkeiten der Dienste, Meldungen, Protokolle, Fotos und Sicherungen."
order: 3
---

Das System sagt dem Besitzer, was wann Hände braucht - und macht die Arbeit
selbst sicher: In einer Wartungsphase lässt sich abschalten, was die Arbeit
verlangt, und an ihrem Ende kommt alles zurück. Die Sicherheit steckt nicht
in jedem Modul einzeln: Eine Tabelle entscheidet, was jede gemessene
Bedingung mit jedem Dienst macht, gleich nach welchem Zeitplan er läuft.

## Die MAINTENANCE-Liste

![Die MAINTENANCE-Liste auf dem Aquarium-Panel](screen:aq-maintenance-list)

Auf dem Aquarium-Panel (Dashboard), unter dem Namen des Aquariums: was
fällig ist, das Nächste oben. Jede Zeile nennt was, ein Detail (wie viel
übrig ist, wie es erledigt wird) und die Tage bis zur Fälligkeit: grün -
rechtzeitig, orange - heute oder bald, rot - überfällig oder nicht
eingerichtet. Die Liste zählt:

- die **Verbrauchsmaterialien** - die Kartuschen des Wasserfilters (Liter
  übrig), die CO2-Flasche (nach Druck oder Blasen), die UV-Lampe (Stunden),
  jede Düngerflasche (ml übrig bei ihrer Tagesdosis);
- die **Reinigung des Biofilters** - wann seine Verschlammung (aus der
  Durchflusskurve) die Grenze erreicht;
- die fälligen **manuellen Wassertests** und **Sondenkalibrierungen**;
- den nächsten **Wasserwechsel** (einen automatischen - Volumen und Dosen).

![Ein Wartungs-Popup - eine Filterkartusche](screen:aq-maintenance-popup)

Ein Klick auf eine Zeile öffnet, was sie braucht: eine Kartusche oder die
UV-Lampe - was übrig ist, die Tage, die Kapazität der neuen (mit der letzten
vorbelegt) und **Replaced**; die manuellen Tests - die Eingabe eines Tests;
eine Sondenkalibrierung - ihre geführte Aufgabe; der Biofilter - **Filter
cleaned**, danach wahlweise die Durchflusskurve; die CO2-Flasche und die
Düngerflaschen - ihr Zustand (eine Nachfüllung erkennt das System selbst,
am steigenden Druck oder Füllstand). Der Eintrag geht mit dem Namen der
Person in den Verlauf.

## Eine Wartungsphase

Die Karte **Maintenance** unter **Service - Control** (siehe [Wasser und
CO2](../water/)):

1. **Save state** - der Normalzustand: jeder Dienst an oder aus, AUTO von
   Belüftung und CO2, die unter Service - Devices abgeschalteten Geräte.
   Zuerst und einmalig; bis dahin zeigt die Karte „Not saved“.
2. Dauer wählen (15 Minuten bis 4 Stunden) und **Start** - auf der Karte
   läuft ein Countdown. Schalten Sie ab, was die Arbeit braucht (auf den
   Karten, unter Devices); während der Phase kommen nur kritische Meldungen
   durch.
3. Läuft der Countdown ab, kehrt der Normalzustand von selbst zurück („the
   services' normal state restored“); **Restore** beendet die Phase früher.

## Sicherheitsregeln

![Service - System - Safety](screen:aq-service-system)

**Service - System - Safety** - eine Tabelle: eine Zeile pro **Bedingung**,
eine Spalte pro **Dienst**; in der Zelle, was die Bedingung mit dem Dienst
macht:

- **Niedriger Wasserstand** - der untere Niveauschalter ist trocken: Die Pumpe
  könnte trocken laufen, der Heizer aus dem Wasser ragen - Filterung,
  Heizung, Wasserwechsel, CO2, Pflanzenernährung und UV **stoppen**;
- **Überlauf** - der obere Niveauschalter ist nass: kein Frischwasser mehr;
- **Wasser auf dem Boden** - der Lecksensor unter dem Schrank ist nass: kein
  Frischwasser mehr, dazu ein Fehler. Auch die Pumpe stoppt, wenn Sie es hier
  einschalten: Ein Außenfilter leckt, solange sie läuft, doch ohne Strömung
  sterben seine Bakterien nach wenigen Stunden. Die Zeile erscheint, wenn der
  Basisknoten den Sensor hat (Rolle `leak`);
- **Kein Umlaufdurchfluss** - unter der Schwelle (l/h): ein Durchlaufheizer
  oder CO2-Reaktor ohne Wasser - Heizung und CO2 stoppen;
- **O2 kritisch niedrig** (unter %) - Schutz der Fische: Die Belüftung wird
  **zwangsweise eingeschaltet**, gleich welcher Modus oder Zeitplan;
- **O2 zu niedrig für CO2**, **pH zu niedrig** - CO2 stoppt;
- **Überhitzung** - das Wasser ist um mehr als die eingestellten Grad
  wärmer als der Ausschaltpunkt des Heizers (ein klebendes Relais, ein
  heißer Raum): ein **Fehler**;
- **Wassertemperatursensor ausgefallen** - kein Messwert: Der Heizer bleibt
  aus.

Die Schwellen stehen in der Zeile; ein Schalter in einer Zelle schaltet die
Regel für diesen Dienst ab - nur für Ausrüstung, die sie nicht braucht
(etwa einen Tauchheizer bei fehlendem Durchfluss).

![Service - System - Parents](screen:aq-system-parents)

**Service - System - Parents** - die Abhängigkeiten der Dienste: Ein Dienst
läuft nur, solange die in seiner Zeile angekreuzten Dienste arbeiten. Die
Heizung braucht die Filterung (der Heizer sitzt im Kreislauf); CO2 braucht
Licht und Filterung; Pflanzenernährung und UV brauchen die Filterung.

## Meldungen

![Service - Settings - Messages](screen:aq-settings-messages)

**Service - Settings - Messages** - welche Meldung ein Ereignis auslöst: für
jeden **Wert** (außerhalb seiner gelben oder roten Zone aus Parameters) und
jede **Sicherheitsregel** die Stufe der **Warnung** und des **Fehlers** -
„Level 1 - silent“, lautere oder keine Meldung. Was eine Stufe tut - Ton,
die LEDs und der Summer des Bedienerknotens, Ruhezeiten - und wer sie
erhält, legen die systemweiten **Einstellungen - Meldungsstufen** und
**Meldungsgruppen** fest.

## Protokolle und Änderungen

![Service - Settings - Logs](screen:aq-settings-logs)

**Service - Settings - Logs** - was von jedem Wert aufgezeichnet wird:
**Record** (ja oder nein), der **Period**, über den ein Eintrag gemittelt
wird, die **Deadband** (eine kleinere Änderung ist kein neuer Eintrag),
**At least every** (ein Eintrag auch ohne Änderung) und **Expires after**
(wie lange der Verlauf ihn behält).

![History - Logs](screen:aq-history-logs)

**History - Logs** - die Meldungen des Aquariums: alle oder nur Meldungen,
Warnungen oder Fehler; neue oder alle; einer der Prozesse des Aquariums
oder alle; eine Textsuche. **Read** markiert eine Meldung für Sie als
gelesen.

![History - Changes](screen:aq-history-changes)

**History - Changes** - jede Änderung: wann, wer (ein Mensch, ein Prozess
in seinem Namen, die KI), in welchem Prozess und was - eine Aktion (eine
Nachfüllung, ein Kalibrierschritt) oder eine Einstellung.

## Fotos

![Die Fotogalerie](screen:aq-photos)

Ein Klick auf das Foto des Aquariums (der Schrank auf dem Dashboard) öffnet
seine Galerie: Suche nach Namen, die Quelle (hochgeladen, Kamera), **Add
photo**; eine Zeile pro Foto - die Miniatur (ein Klick - Vollbild mit Zoom),
Name, wann, wer; **löschen** und **aufklappen** (das Foto größer, sein Name
zum Bearbeiten, Datei, Größe und seine KI-Analyse). Im Schrank steht das
neueste Foto.

## Sicherung

![Service - Backup](screen:aq-service-backup)

**Service - Backup** - die Konfiguration des Aquariums: die Einstellungen
seiner Prozesse (Steuerung, CO2, Dosierung, Wasserqualität, Licht) und sein
Profil. **Save current** speichert sie unter dem Namen im Feld; **Upload
file** holt eine früher heruntergeladene Sicherung eines anderen Aquariums;
jede gespeicherte Sicherung lässt sich herunterladen, anwenden oder löschen.
Kalibrierungen und Verlauf gehören nicht dazu - sie gehören zu den Sonden
und Tagen genau dieses Aquariums.
