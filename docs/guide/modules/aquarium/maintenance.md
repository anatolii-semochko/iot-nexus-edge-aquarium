---
title: "Maintenance and safety"
description: "What is due and when, maintenance periods, the safety rules and the services' dependencies, messages, logs, photos and backups."
order: 3
---

The system tells the owner what needs hands and when - and makes the work
itself safe: a maintenance period switches off what the work requires and
puts everything back at its end. Safety does not live in each module: one
table decides what every measured condition does to every service, whatever
its schedule.

## The MAINTENANCE list

![The MAINTENANCE list on the aquarium's panel](screen:aq-maintenance-list)

On the aquarium's panel (the Dashboard), under the aquarium's name: what is
due, soonest first. Each line - what, a detail (how much is left, how it is
done) and the days until it is due: green - in time, amber - today or soon,
red - overdue or not set up. The list counts:

- the **consumables** - the water filter's cartridges (litres left), the CO2
  cylinder (by its pressure or its bubbles), the UV lamp (hours), each
  fertilizer bottle (ml left at its daily dose);
- the **bio-filter's cleaning** - when its clogging (from the flow curve)
  will reach the limit;
- the **manual water tests** and the **probe calibrations** that are due;
- the next **water change** (an automatic one - its volume and doses).

![A maintenance popup - a filter cartridge](screen:aq-maintenance-popup)

A click on a line opens what it needs: a cartridge or the UV lamp - what is
left, the days left, the new one's resource (prefilled with the last one)
and **Replaced**; the manual tests - entering a test; a probe calibration -
its guided task; the bio-filter - **Filter cleaned**, then optionally the flow
curve; the CO2 cylinder and the fertilizer bottles - their state (a refill
is recognised by itself, by the pressure or the level rising). The record
goes into the history with the person's name.

## A maintenance period

The **Maintenance** card on **Service - Control** (see
[Water and CO2](../water/)):

1. **Save state** - the normal state: each service on or off, AUTO of
   aeration and CO2, the devices switched off in Service - Devices. First,
   once; the card says "Not saved" until then.
2. Choose the period (15 minutes to 4 hours) and **Start** - a countdown
   runs on the card. Switch off what the work needs (on the cards, in
   Devices); during the period only the critical messages come through.
3. When the countdown ends, the normal state comes back by itself ("the
   services' normal state restored"); **Restore** ends the period earlier.

## Safety rules

![Service - System - Safety](screen:aq-service-system)

**Service - System - Safety** - a table: a row per **condition**, a column
per **service**; in each cell what the condition does to the service:

- **Low water level** - the low level switch is dry: the pump may run dry,
  the heater out of water - filtration, heating, water exchange, CO2, plant
  nutrition and UV **stop**;
- **Overflow** - the high level switch is wet: no more fresh water;
- **Water on the floor** - the leak sensor under the cabinet is wet: no more
  fresh water, and an error. The circulation pump stops too if you switch it
  on here: an external filter leaks while the pump runs, but without flow its
  bacteria starve within hours. Shown when the base node has the sensor
  (role `leak`);
- **No circulation flow** - below the threshold (l/h): a flow-through heater
  or a CO2 reactor without water - heating and CO2 stop;
- **O2 critically low** (below %) - fish safety: aeration is **forced on**
  whatever its mode or schedule;
- **O2 low for CO2**, **pH too low** - CO2 stops;
- **Overheating** - the water is warmer than the heater's off point by more
  than the set degrees (a stuck relay, a hot room): an **error**;
- **Water temperature sensor failed** - no reading: the heater stays off.

The thresholds are in the row; a switch in a cell turns that rule off for
that service - only for equipment that doesn't need it (an immersion heater
and no flow, for one).

![Service - System - Parents](screen:aq-system-parents)

**Service - System - Parents** - the services' dependencies: a service runs
only while the services ticked in its row work. Heating needs filtration (the
heater sits in the loop); CO2 needs the light and filtration; plant nutrition
and UV - filtration.

## Messages

![Service - Settings - Messages](screen:aq-settings-messages)

**Service - Settings - Messages** - which message each event gives: for
every **value** (outside its yellow or red zone of Parameters) and every
**safety rule**, the **warning** and the **error** level - "Level 1 -
silent", the louder ones, or no message. What a level does - its sound, the
operator node's LEDs and buzzer, quiet hours - and who gets it are the
system's **Settings - Message Levels** and **Message Groups**.

## Logs and changes

![Service - Settings - Logs](screen:aq-settings-logs)

**Service - Settings - Logs** - what is recorded of each value: **Record**
(on or off), the **Period** a sample is averaged over, the **Deadband** (a
change smaller than it is not a new sample), **At least every** (a sample
even with no change) and **Expires after** (how long the history keeps it).

![History - Logs](screen:aq-history-logs)

**History - Logs** - the aquarium's messages: all, or only messages,
warnings or errors; new or all; one of the aquarium's processes or all of
them; a search by text. **Read** marks a message read for you.

![History - Changes](screen:aq-history-changes)

**History - Changes** - every change: when, who (a person, a process acting
for one, the AI), which process and what - an action (a refill, a
calibration step) or a setting.

## Photos

![The photo gallery](screen:aq-photos)

A click on the aquarium's photo (the cabinet on the Dashboard) opens its
gallery: a search by name, the source (uploaded, camera), **Add photo**; a
row per photo - the thumbnail (a click - full screen, with zoom), its name,
when, who; **delete** and **expand** (the photo larger, its name to edit,
the file, the size and its AI analysis). The cabinet shows the newest photo.

## Backup

![Service - Backup](screen:aq-service-backup)

**Service - Backup** - the aquarium's configuration: its processes' settings
(control, CO2, dosing, water quality, light) and its profile. **Save
current** stores it under the name in the field; **Upload file** brings one
downloaded before, from another aquarium; each saved backup can be
downloaded, applied or deleted.
Calibrations and the history are not in a backup - they belong to this
aquarium's probes and days.
