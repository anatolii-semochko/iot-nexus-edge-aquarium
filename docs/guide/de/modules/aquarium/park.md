---
title: "Der Aquarienpark"
description: "Alle Ihre Aquarien auf einem Bildschirm: Zustand, Messwerte und was zuerst zu tun ist."
order: 0
---

Der Park zeigt alle Aquarien, die Sie sehen dürfen, aus diesem System und aus anderen. Er ist ein Baustein des
Dashboards: Er steht unter den Karten und wird mit **Einrichten** angepasst.

![Alle Aquarien auf einem Bildschirm](screen:aq-park)

![Eine Störung erklärt sich selbst: was geschehen ist und was zu tun ist](screen:aq-park-problem)

![Auf dem Telefon steht die Liste zuerst](screen:aq-park-phone)

<!-- help: park -->
## Der Park

Alle Aquarien, um die Sie sich kümmern, auf einem Bildschirm.

- **Sehen, wo Sie gebraucht werden** - Rot und Gelb fallen auf, Grün kann warten.
- **Die Liste abarbeiten** - **Zu tun** stellt das Dringendste nach oben.
- **Ein Aquarium öffnen** - klicken Sie auf das Bild oder gehen Sie direkt zu Steuerung, Einstellungen oder Verlauf.

<!-- help: park.states -->
## Die Reiter: nach Zustand

Jeder Reiter zeigt die Aquarien in einem Zustand:

- **Störung** - jetzt stimmt etwas nicht, jemand muss handeln.
- **Keine Verbindung** - ein entferntes System meldet sich nicht. Seine letzten Daten bleiben grau stehen.
- **Achtung** - es läuft, aber sehen Sie bald nach.
- **Alles in Ordnung** - nichts zu tun.

Die Reiter wählen nur die Aquarien aus. **Zu tun** umfasst immer alle.

<!-- help: park.row -->
## Die Zeile eines Aquariums

Der Streifen links ist der Zustand: grün, gelb, rot oder grau ohne Verbindung.

Die Zeile unten sagt, was nicht stimmt. Ist alles in Ordnung, sagt sie, was als Nächstes ansteht: eine Arbeit oder ein Wassertest.

Die Tasten öffnen Steuerung, Einstellungen und Verlauf.

<!-- help: park.values -->
## Die Messwerte

- **Fett** - eine Sonde misst, der Wert ist aktuell. Gelb und Rot - er liegt außerhalb der Grenzen.
- **Mit Kolben** - es gibt keine Sonde, das ist der letzte Wassertest von Hand und sein Alter. Er hat keine Farbe: Hier hat niemand Grenzen dafür festgelegt.
- **Blasser Strich** - weder Sonde noch Test.

Welche Werte zu sehen sind, wählen Sie unter **Einrichten**.

<!-- help: park.todo -->
## Zu tun

Störungen, Arbeiten und Vorhersagen aller Aquarien in einer Liste:

- **Dringend** - ein Fehler, oder es ist so weit.
- **Bald** - braucht Aufmerksamkeit oder ist in höchstens 14 Tagen fällig.
- **Innerhalb eines Monats** - der Rest des Plans.

**Übernehmen** trägt die Aufgabe auf Sie ein, und die anderen sehen es. Abhaken müssen Sie nichts: Ist die Kartusche gewechselt oder der Dünger nachgefüllt, verschwindet die Aufgabe von selbst.

Eine Vorhersage erscheint nur, wenn die Messwerte der letzten Tage wirklich auf eine Grenze zulaufen.

<!-- help: park.remote -->
## Hier und entfernt

Eine Wolke neben dem Namen heißt: Das Aquarium läuft in einem anderen System und meldet sich über das Internet. Sie stellen
es in denselben Formularen ein. Ohne Verbindung wartet Ihre Änderung, bis das System antwortet; das Aquarium selbst arbeitet weiter.

<!-- help: park.start -->
## Das erste Aquarium

1. Legen Sie auf der Seite **Knoten** einen Knoten vom Typ **Aquarium Control** an.
2. Fügen Sie hinzu, was das Aquarium hat: Licht, CO2, Dosierung, Wasserqualität.
3. Im Park erscheint es von selbst.

Ein Aquarium aus einem anderen System verbinden Sie unter **Einrichten**: Geben Sie dem System einen Namen und tragen Sie den Schlüssel, den Sie erhalten, in jenem System ein.

<!-- help: aquarium -->
## Ein Aquarium

Das ganze Aquarium: oben das Bild mit den Instrumenten, unten Foto und Wartung.

Klicken Sie auf ein Instrument, um seine Grenzen zu sehen. Die Symbole neben dem Namen öffnen Licht, Verlauf und Service.

<!-- help: aquarium.scene -->
## Das Bild

Jedes Instrument sitzt dort, wo es auch im echten Aquarium ist. Die grünen, gelben und roten Zonen sind die Grenzen, die Sie festgelegt haben.

Blass - das hat dieses Aquarium nicht. Blasen, Strahlen und eine laufende Pumpe zeigen, was gerade arbeitet.

<!-- help: aquarium.cabinet -->
## Wartung

Was fällig ist, das Nächste zuerst, mit den verbleibenden Tagen. Klicken Sie auf eine Zeile, um sie zu erledigen: einen Test eintragen, einen Kartuschenwechsel vermerken, eine Sonde kalibrieren.

<!-- help: aquarium.history -->
## Verlauf

Was das Aquarium erlebt hat: Diagramme der Messwerte, Meldungen, Wassertests, Änderungen der Einstellungen. Legen Sie zwei Werte in ein Diagramm, und Sie sehen, was sich zuerst bewegt hat.

<!-- help: aquarium.service modules/aquarium/maintenance -->
## Service

Alles, was man einmal einstellt: Steuerung und Licht, Dosierung, Kalibrierung, Grenzen der Messwerte.

**Sicherung** speichert diese Einstellungen unter einem Namen: eine stabile Version vor einem Versuch, eine andere für den Urlaub. Wenden Sie sie an, und das Aquarium arbeitet wie damals.

<!-- help: light modules/aquarium/light -->
## Das Licht

Der Lichttag vom Sonnenaufgang bis zum Untergang: die Kurve, die Leistung jetzt und was davon bei den Pflanzen ankommt. Die Betriebsart wechselt zwischen Zeitplan und Ihrer Hand. Der Schnelltest spielt den ganzen Tag in einer Minute ab.
