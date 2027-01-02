# Rasbora Aquarium

*An aquarium that runs by itself for months - with the person deciding what
matters.*

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/guide/_screens/aquarium-dark.webp">
  <img alt="An aquarium on the Dashboard: the light's day, the tank with its gauges and equipment, the maintenance list" src="docs/guide/_screens/aquarium-light.webp">
</picture>

Rasbora Aquarium is the aquarium package of
[Rasbora](https://github.com/anatolii-semochko/rasbora), an open
platform for edge automation. It makes one system of what is usually a shelf of
separate devices: light, CO2, fertilizers, heating, circulation, water changes,
filters, UV and the water's measurements - one Dashboard, one set of safety
rules, one history, one maintenance list, with an AI assistant on top. It works
on site, with no cloud needed.

- **Live demo** - [demo.rasbora.org](https://demo.rasbora.org)
  (Dashboard -> Aquariums): three tanks on simulated equipment.
- **The guide** - [rasbora.org/docs/modules/aquarium](https://rasbora.org/docs/modules/aquarium/)
  (English, Ukrainian, German, Spanish; its pages live here, in `docs/guide/`).
- **The engineering behind it** - [rasbora.org/solutions/aquarium](https://rasbora.org/solutions/aquarium/):
  light by dose, CO2, fertilizers, calibration, safety, with calculators.
- **For equipment makers** - [your equipment in a system that runs the whole tank](https://rasbora.org/solutions/aquarium/for-makers/)
  ([below](#for-equipment-makers)).

## Contents

- [What is different](#what-is-different)
- [Modules](#modules)
- [What is real and what is simulated](#what-is-real-and-what-is-simulated)
- [How it looks](#how-it-looks)
- [For equipment makers](#for-equipment-makers)
- [Quick start](#quick-start)
- [The code](#the-code)
- [License](#license) - [Author](#author)

## What is different

- **Light as a daily dose.** The target is **Wh per day**, not "80 % for 9
  hours". The spectrum, the day's curve and the seasons are kept, the channels'
  power is computed back from the dose - and measured, not assumed.
- **CO2 by pH and KH**, tied to the light's day, with the gas left in the
  cylinder counted.
- **Supplies in days, not in millilitres.** Every bottle, cartridge and
  cylinder says when it runs out; the maintenance list shows what is due, when
  and what to buy.
- **Calibration is part of the system** - probes, pumps, flow and levels, each
  with its procedure, its history and its next date.
- **Safe failure first.** Every service has its limits and its state for a lost
  sensor, a lost node or a lost computer; the light's limits are kept in the
  node itself.
- **Simulated before it is built.** A physics model of the tank plays every node
  that isn't there yet, with faults to try. Going from virtual to physical is a
  switch per node, not a change of code.

## Modules

| Module | What it does |
|---|---|
| **Aquarium Control** (the base) | heating, circulation with a flow loop, aeration, daily water change, UV, water level |
| **Light Control** + its panel | 8 measured channels for the tank, 4 for the room; spectra, day curves, week / month / year programs |
| **CO2 Control** | CO2 by pH, the cylinder's pressure, the bubble counter |
| **Water Quality** | dissolved oxygen, conductivity, nitrate, ammonium |
| **Nutrient Dosing** | five channels: peristaltic pumps, the bottles' levels |

A tank takes the modules it needs, and more can be added later: what is missing
is shown as a grey placeholder, and the logic works without it. One computer
runs several tanks. `migrations/038` brings ten test tanks, from a bare one to
the full kit.

## What is real and what is simulated

- **Built:** the light node - an STM32 on a CAN bus, a prototype on perfboard
  with measured channels; its firmware, wiring and schematics are here. The
  firmware's CANopen version (2.0) is checked on the host, not on the board yet.
- **Written, not proven on hardware:** the light's panel (its firmware and
  wiring).
- **Simulated for now:** the other modules' nodes. Their control processes, UI,
  safety rules, history and calibration run against the model; the boards and
  the firmware are still to be made.
- Not a certified product: mains voltage, gas under pressure and water in one
  place need a competent person.

## How it looks

| | |
|---|---|
| ![A day of light: the programs, the curves, the dose](docs/guide/_screens/aq-light-day-light.webp) | ![The spectrum templates](docs/guide/_screens/aq-light-spectrum-light.webp) |
| The light's day | The spectrum |
| ![The maintenance list](docs/guide/_screens/aq-maintenance-popup-light.webp) | ![The parameters over time](docs/guide/_screens/aq-history-parameters-light.webp) |
| What is due and when | The history |
| ![Dosing: the bottles and their days left](docs/guide/_screens/aq-service-dosing-light.webp) | ![The pH probe's calibration](docs/guide/_screens/aq-cal-ph-light.webp) |
| Fertilizers | Calibration |

## For equipment makers

The package is a working example of what a layer above the equipment can do. Your
pump, light, doser or probe becomes a package of its own - its node, settings,
calibration, safe failure and place on the tank's scene - over CAN, Modbus, MQTT
or your own API, and can be simulated before the hardware is ready. More:
[for equipment makers](https://rasbora.org/solutions/aquarium/for-makers/);
to talk about it - [the author](#author).

## Quick start

Docker with Compose, and the core beside this repository:

```
git clone https://github.com/anatolii-semochko/rasbora.git rasbora
git clone https://github.com/anatolii-semochko/rasbora-aquarium.git rasbora-aquarium
cd rasbora-aquarium
../rasbora/scripts/first-env.sh .      # .env with random passwords and this computer's time zone
docker compose -f docker-compose.yml -f docker-compose.edgex.yml up -d --build
../rasbora/scripts/wait-ready.sh .     # says when it is ready, and where
```

The first build takes a while. Sign in as `admin`; the password is `ADMIN_DEFAULT_PASSWORD` in `.env`, the web
interface's port - `UI_PORT` there (8081).

Ten test tanks are there, all simulated, and the Dashboard opens one of them. What it shows is yours to choose:
**Service** -> **Config** -> **Dashboard** -> **+ Component**.
`Makefile.dist` is for a Raspberry Pi that takes ready images instead of building
them.

Only to look around - the [live demo](https://demo.rasbora.org) needs none of
this.

## The code

| Where | What |
|---|---|
| `plugins/aquarium/` | the tank's processes: control, CO2, water quality, dosing, the physics model, safety, maintenance |
| `plugins/aquarium-light-control/` | the light: dose, curves, programs, its process and editors |
| `plugins/aquarium-dashboard/` | the tank's scene, the History and Service popups |
| `plugins/nodes/` | the node types: devices, docs; the light node's and the panel's firmware |
| `plugins/devices/` | the device types: contracts and icons |
| `migrations/`, `extra-res/` | this package's database and EdgeX profiles |
| `docs/guide/` | the guide's pages and screenshots |

Good places to start: [the physics model](plugins/aquarium/model.ts),
[the safety rules](plugins/aquarium/safety.ts),
[the maintenance list](plugins/aquarium/maintenance.ts),
[the light's dose](plugins/aquarium-light-control/dmctw.ts),
[the light node's firmware](plugins/nodes/aquarium-light-control/firmware/src/).

The package stays outside the core and never edits it - the same way any project
is built on Rasbora:
[creating a target project](https://github.com/anatolii-semochko/rasbora/blob/main/docs/CREATING_A_TARGET_PROJECT.md).
[`AGENTS.md`](AGENTS.md) is the detailed technical reference, written as the work
went on; [`CHANGELOG.md`](CHANGELOG.md) - the releases.

## License

The code - Apache License 2.0 ([`LICENSE`](LICENSE)). The pictures, the
screenshots and the Rasbora name are not covered by it ([`NOTICE`](NOTICE)).

## Author

Designed and built by **Anatolii Semochko** -
[rasbora.org/author](https://rasbora.org/author/),
[anatoliy.semochko@gmail.com](mailto:anatoliy.semochko@gmail.com),
[LinkedIn](https://www.linkedin.com/in/anatolii-semochko/).
