---
title: "Die Meldungen des Aquariums"
description: "Was die häufigsten Meldungen des Aquariums bedeuten und was zu tun ist."
order: 4
---

Dieselben Erklärungen öffnen sich in der Oberfläche: Klicken Sie unter **Zu tun** auf eine Störung.

<!-- help: message:check_ -->
## Der Füllstand passt nicht zur dosierten Menge

**Was ist passiert?** Einmal am Tag vergleicht das System, wie viel Dünger aus der Flasche verschwunden ist und wie viel die Pumpe gefördert hat. Der Unterschied ist größer als 5 % (rot: als 10 %), die Dosis stimmt also nicht.

**Was tun?**

1. Sehen Sie sich den Schlauch an: lose, geknickt, undicht?
2. Sehen Sie sich die Flasche an: Hat jemand von Hand etwas zu- oder abgegossen?
3. Ist beides in Ordnung, kalibrieren Sie die Pumpe: **Service - Kalibrierung - Dosierpumpen**. Ein Schlauch nutzt sich ab, und die Pumpe fördert dann anders.

Die Meldung verschwindet nach der nächsten täglichen Prüfung oder nach dem Nachfüllen.

<!-- help: message:flow_unreachable -->
## Der eingestellte Durchfluss wird nicht erreicht

**Was ist passiert?** Die Pumpe läuft seit über einer Minute mit voller Leistung, und der Durchfluss liegt trotzdem mehr als 5 % unter dem eingestellten. Meist ist der Filter verstopft.

**Was tun?**

1. Reinigen Sie Filter und Schwamm, prüfen Sie, ob alle Hähne ganz offen sind und kein Schlauch geknickt ist.
2. Ist der Filter sauber, schafft die Pumpe nicht mehr: Stellen Sie unter **Service - Einstellungen** einen kleineren Durchfluss ein.

<!-- help: message:flow_uncalibrated -->
## Der Durchfluss ist nicht kalibriert

**Was ist passiert?** Das System weiß noch nicht, welchen Durchfluss diese Pumpe bei welcher Leistung bringt. Es hält den Durchfluss trotzdem, kann aber nicht sagen, wie stark der Filter verstopft ist.

**Was tun?** Starten Sie **Service - Kalibrierung - Durchflusskurve**, am besten mit sauberem Filter. Sie dauert etwa 3 Minuten: Die Pumpe steht kurz und fährt dann von null auf volle Leistung hoch.

<!-- help: message:no_baseline -->
## Es fehlt ein frischer Morgen-pH

**Was ist passiert?** In der Betriebsart **pH-Absenkung** rechnet das System vom pH-Wert der 10 Minuten vor dem CO2-Start. Seit über 3 Tagen gibt es keine solche Messung, deshalb läuft CO2 nach Zeitplan. Der Schutz über pH und Sauerstoff arbeitet wie bisher.

**Was tun?** Meist nichts: Vor dem nächsten Start wird wieder gemessen. Kommt die Meldung jeden Tag, prüfen Sie die pH-Sonde und ob das System morgens eingeschaltet ist.

<!-- help: message:zone_ -->
## Ein Messwert liegt außerhalb der Grenzen

**Was ist passiert?** Gelb heißt außerhalb des Normalbereichs, Rot außerhalb des sicheren Bereichs. Beide Grenzen legen Sie für dieses Aquarium fest.

**Was tun?**

1. Öffnen Sie den **Verlauf**: Ein plötzlicher Sprung liegt eher an der Sonde, eine langsame Änderung am Wasser.
2. Prüfen Sie den Wert mit einem Test von Hand.
3. Geht es Ihren Fischen und Pflanzen damit gut, ändern Sie die Grenzen: **Service - Einstellungen - Parameter**.

<!-- help: message:reserve_ -->
## Der Dünger geht zur Neige

**Was ist passiert?** In der Flasche sind höchstens 15 %, bei roter Meldung höchstens 5 %. Ist sie leer, fehlen den Pflanzen die Dosen.

**Was tun?** Füllen Sie die Flasche nach. Das System sieht den Füllstand steigen, und die Meldung verschwindet von selbst.

<!-- help: message:cartridge_ -->
## Die Kartusche ist fast verbraucht

**Was ist passiert?** Das System zählt die Liter, die durch die Kartusche gelaufen sind. Es bleibt nur noch wenig, danach reinigt sie schlechter.

**Was tun?** Wechseln Sie sie, öffnen Sie diese Arbeit unter **Zu tun** und drücken Sie **Getauscht**: Die Zählung beginnt von vorn.
