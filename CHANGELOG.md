# Changelog

The notable changes of Rasbora Aquarium (Nexus Aquarium until 2026-12-28), newest first; the details - `AGENTS.md`.

## 1.0.0 - the first release (unreleased - dated when tagged)

- **Modules** on STM32 + CAN nodes, each with its process: Aquarium Control
  (heating, stepless circulation on a flow loop, aeration, daily water change,
  UV, water level, a leak sensor, safe failure), Light (spectrum templates, day curves Smooth /
  Raw, day / week / month / year profiles, a target of Wh per day), CO2 (by pH
  and KH), Water Quality (probes, calibration, manual tests), Nutrient Dosing
  (daily doses, or a conditioner by the liters of fresh water).
- **A fleet** - several aquariums on one orchestrator, modules attached by id;
  a test fleet of ten simulated tanks.
- **The aquarium park** - every aquarium, near or at a site with its own system,
  in one Dashboard component: the state, the next work, what to do first.
- **Simulation** - a physics model playing every virtual node, faults and a
  person's acts; switching to physical needs no code change.
- **The Dashboard** - the tank drawn whole with live gauges and equipment, the
  maintenance list ahead, the History and Service popups, the photo gallery.
- **The guide's aquarium pages** (four languages) - kept here, merged into the
  core's guide by the stack.
