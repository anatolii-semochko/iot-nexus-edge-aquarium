---
title: "Water and CO2"
description: "The services that keep the water - CO2, water exchange, fertilizers, filters - the probes and their calibration, manual tests and the water's history."
order: 2
---

The water is kept by **services**: filtration, heating, aeration, water
exchange, CO2, plant nutrition, UV. Each works by its own schedule or its own
probe, knows which services it depends on and stops by itself when the water
demands it. You set the targets; the system holds them and says where hands
are needed.

Everything below is in the aquarium: **Service** (settings, calibration) and
**History** (charts, tests, records) - the icons on the aquarium's panel.

## The services now

![The Control tab - every service's state](screen:aq-service-control)

**Service - Control** shows one card per service:

- the **icon** and the **badge** - its live value (flow in l/h, temperature,
  O2, today's water exchange "60.7 / 80 L", the pH, the doses done);
- the **state** in large letters - OK, or what holds the service back (no
  baseline pH yet, a supply problem, a safety rule);
- **ON** - the service is in use (off - it does nothing, its rules stay);
  **AUTO** on aeration and CO2 - the service follows its probe instead of
  its schedule.

The **Maintenance** card starts a maintenance period - see
[Maintenance and safety](../maintenance/).

## CO2

CO2 makes a planted tank grow - and too much of it kills fish. The system
gives it by what the water shows, only while the plants can use it, and
watches the whole CO2 line.

- **Modes** (Service - Settings - Parameters): **pH drop** (the default) - the
  target is the morning baseline minus 1.0, the baseline being the mean pH of
  the last 10 minutes before the window, once a day; **target pH** with two
  hysteresis fields; **CO2 in mg/L** - a target pH computed through the last
  KH test; **schedule** - the whole window.
- **The window** - never in the dark: the attached light's real light period,
  with margins before and after (Settings - Schedules: "from 60 min before
  the light comes on to 60 min before it goes off"). CO2 starts before the
  light, so it is there when photosynthesis begins. Without a light - the
  schedule.
- **The line** - the CO2 Control node reads the pH probe with its
  temperature, the cylinder's pressure gauge and the bubble counter, and
  drives the valve. A gas cylinder's pressure falls with what is left; a
  liquid one holds its vapour pressure while there is liquid, so its use is
  counted by the bubbles.
- **Supervision** - with the valve open and steady, bubbles out of their band
  say "adjust the regulator"; with it closed, any bubble means a leaking
  valve; the pressure trend gives the days left, and a refill is recognised
  by the pressure's jump.
- **Protection** - pH below its minimum or O2 below its minimum closes the
  valve (an error); optionally no flow or a low water level; a failed pH
  probe falls back to the schedule; the valve is a 60-second lease the
  controller renews while needed - a lost controller lets it close; while
  the pH probe is calibrated, the valve stays closed.

## Water exchange and fertilizers

![The Dosing tab](screen:aq-service-dosing)

**Service - Dosing**:

- **Water exchange** - **Daily exchange** as a share of the tank's volume
  (the line under it gives the litres a day and the dose: "80.0 L a day of
  800 L - 4 doses of 20.0 L"); **Minimum supply pressure** - below it a dose
  is skipped with an error; **Expected flow** - sets a dose's time limit
  (twice the expected time). Small daily exchanges keep the chemistry even -
  the opposite of a large weekly one; every litre is measured, and the fresh
  water's cartridges are counted (the MAINTENANCE list).
- **Fertilizers** - each channel's daily dose in ml (the line under it: how
  long a full bottle lasts) and the **pause between channels**, so that, say,
  Fe and P never mix at once. One dose a channel a day, before the light
  comes on: fertilizers work when they are in the water as photosynthesis
  starts. Each dose is confirmed by the bottle's level - a dose the level
  doesn't confirm raises an error ("recalibrate the pump or check the hose").
- **A water conditioner** - a channel switched from **Once a day** to **By the
  fresh water** gives its ml per 100 L of the water that came in, after every
  water change. The fresh-water meter counts the litres, so water filled by
  hand counts too. A dose shorter than one second of the pump waits for the
  next water - dilute the conditioner.

The times come from **Service - Settings - Schedules** (water exchange - the
doses' times; plant nutrition - "Daily at 09:00").

## Filters

The tank may have no filter at all, internal filters with their own pumps,
an external loop - or all of these (**Service - Profile - Filters**). The
external loop has one permanent filter (the bio-filter) and optional ones
with a bypass, switched in and out together as one pack - the flow has two
curves, without and with the pack.

The circulation pump is held at the target flow in l/h, and the bio-filter's
clogging is read from how much power that flow needs, against the calibrated
flow curve (below) - so the MAINTENANCE list knows when the bio-filter needs
cleaning.

## Probes and calibration

![The Calibration tab](screen:aq-service-calibration)

**Service - Calibration** has a card for every probe and every calibrated
device: the **probe** (pH, conductivity, nitrate, ammonium, dissolved O2),
its state (**Calibrated** or due), when and by whom it was calibrated last,
and **Calibrate**. Below - the **flow curve** (the circulation pump and the
flow meter), the **bottle levels** (the fertilizer level sensors) and the
**dosing pumps** (their rates).

Every calibration is a guided step-by-step task:

![Calibrating the pH probe](screen:aq-cal-ph)

- a probe: the reference points (for pH - 7 and 4.01), what to do by hand
  (take the probe out, rinse it, put it into the solution), the system waits
  for a steady reading and stores it; the result is the correction - an
  offset with one point, slope and offset with two. While the probe is
  calibrated, the process ignores it (CO2 stays closed);

![Calibrating the flow curve](screen:aq-cal-flow)

- the flow curve: the pump stops until the flow settles, then sweeps 0 to
  100 % over the **sweep length** (3 minutes by default) and stores the flow
  at every per cent - the reference for the flow control and the bio-filter's
  clogging; the **flow meter lag** (4 s) shifts the readings to the pump's
  power. Two passes with clean filters: the bio-filter alone, then with the
  optional pack in line;

![Calibrating the bottle levels](screen:aq-cal-levels)

- the bottle levels: empty bottles first, then a set portion (50 ml by
  default) added step by step - a non-linear table per bottle;

![Calibrating the dosing pumps](screen:aq-cal-pumps)

- the dosing pumps (after the bottle levels): fill the chosen bottles with
  water to 100 % (it goes into the aquarium); the pumps run in pulses (30 s,
  with 10 s pauses) until each bottle's level sensor shows it empty - the
  rate is the bottle's millilitres over the pumping time.

When the calibration is due, the MAINTENANCE list shows **Probe
calibration** and the card's state changes.

## Manual tests

![History - Manual Tests](screen:aq-history-tests)

A test kit's result is entered from its MAINTENANCE label (**Manual water
tests**, when tests are due). **History - Manual Tests** lists them all -
who, when, the test, the value - with the latest of each test as badges on
top (KH, GH, pH, NO3, NO2, NH4, PO4, Fe).

A test that has a probe is compared with it: when they differ, the system
asks to calibrate the probe ("Calibrate: pH reads 6.87, test 7.45"). The KH
test also feeds CO2's "mg/L" mode.

## The water's history

![History - Parameters](screen:aq-history-parameters)

**History - Parameters** - the charts: on the left the **sensors** (the
probes, the flow, the bio-filter's clogging, the supply pressure, the CO2
storage, the cartridges and bottles left) and the **activity** (the heater,
the compressor, the CO2 supply, the pumps, the UV, each fertilizer's dosing)
to tick; on top the period (today, yesterday and today, a week, a month,
three months, a year, custom). The sensors share one chart in per cent of
their ranges; the activities run as lanes under it.

![History - Calibration](screen:aq-history-calibration)

**History - Calibration** - every calibration: who, when, the probe, the
points (the probe's reading -> the reference) and the correction.

![History - Statistic](screen:aq-history-statistic)

**History - Statistic** - what the water used, today, this month and this
year: the fresh water, the CO2 (from the storage pressure), each fertilizer,
the electricity of each device.

Each value's green, yellow and red zones are set in **Service - Settings -
Parameters**; what a value outside them does - a message of which level - in
**Settings - Messages** (see [Maintenance and safety](../maintenance/)).
