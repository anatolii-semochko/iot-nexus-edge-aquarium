"""Generates migrations/038_seed_aquarium_fleet.sql + extra-res/devices/aquarium-NN-devices.yaml.

Since 2027-01 the outputs moved on by hand: the leak sensors came with migrations/054 and in the device lists.

usage: python3 scripts/gen-aquarium-fleet.py  (edit FLEET, run, commit both outputs)

The test fleet (AGENTS_TO_DO.md 2026-10-16, stage E): aquariums 03..10, each
a configuration to run through - from a bare base node to the full kit.
Devices are cloned from the Planted Tank's seed rows (seed key *-01) by role.
"""
import json
import os
import re

# the project root (this script lives in scripts/)
AQ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DEV = f"{AQ}/extra-res/devices"

BASE_ALL = [
    "heartbeat", "water-temperature", "room-temperature", "circulation-flow", "circulation-pump", "heater", "aeration", "uv",
    "level-high", "level-low", "fresh-water-counter", "fresh-water-pressure", "fresh-water-valve", "buzzer",
]
SOURCE_FILES = {
    "aquarium-control": "aquarium-control-devices.yaml",
    "aquarium-co2-control": "aquarium-co2-control-devices.yaml",
    "aquarium-water-quality": "aquarium-water-quality-devices.yaml",
    "aquarium-nutrient-dosing": "aquarium-nutrient-dosing-devices.yaml",
}
MODULE_NAMES = {"aquarium-co2-control": "CO2", "aquarium-water-quality": "Water Quality", "aquarium-nutrient-dosing": "Dosing"}
MODULE_ALL = None  # every role of the module's seed node


def flt(type_, name, volume, efficiency="middle", optional=False):
    return {"type": type_, "name": name, "volumeL": volume, "efficiency": efficiency, "optional": optional}


def eq(volume, length, width, depth, **more):
    return {"volumeL": volume, "surfaceLengthCm": length, "surfaceWidthCm": width, "waterDepthCm": depth, **more}


# a liquid CO2 cylinder (model.ts Equipment)
LIQUID = {"co2StorageType": "liquid", "co2StorageL": 3.4, "co2FillKg": 2, "co2BubbleMg": 2, "co2FullBar": 80, "co2MinBar": 10}

FLEET = [
    dict(n=3, name="Bare Tank", note="the base node alone - no devices, no filter, no pump",
         base=["heartbeat"], modules={},
         equipment=eq(60, 60, 30, 35, circulationPump=False), filters=[]),
    dict(n=4, name="Betta Bowl", note="one device: an internal filter",
         base=["heartbeat", "internal-filter-1"], modules={},
         equipment=eq(20, 40, 25, 25, circulationPump=False), filters=[flt("internal", "Sponge filter", 0.3, "low")]),
    dict(n=5, name="Shrimp Cube", note="one device: an air compressor (an air-driven sponge - no filter of its own)",
         base=["heartbeat", "aeration"], modules={},
         equipment=eq(30, 30, 30, 30, circulationPump=False, aeratorWatts=2), filters=[]),
    dict(n=6, name="Nano Planted", note="several devices, no pump: heater, temperatures, level switches, an internal filter",
         base=["heartbeat", "water-temperature", "room-temperature", "heater", "level-high", "level-low", "internal-filter-1", "buzzer"],
         modules={}, equipment=eq(45, 45, 30, 30, circulationPump=False, heaterWatts=50),
         filters=[flt("internal", "Hang-on filter", 0.8)]),
    dict(n=7, name="Community Tank", note="the base node's whole set, a canister bio-filter, no modules",
         base=BASE_ALL, modules={},
         equipment=eq(240, 120, 45, 45, pumpMaxLph=1600, pumpWatts=35, heaterWatts=250),
         filters=[flt("external", "Canister", 6)], targetFlowLph=1000),
    dict(n=8, name="Low-tech Planted", note="no pump: heater, two internal filters + a CO2 module on a liquid cylinder",
         base=["heartbeat", "water-temperature", "room-temperature", "heater", "internal-filter-1", "internal-filter-2", "buzzer"],
         modules={"aquarium-co2-control": MODULE_ALL},
         equipment=eq(90, 80, 35, 35, circulationPump=False, heaterWatts=100, **LIQUID),
         filters=[flt("internal", "Internal left", 1), flt("internal", "Internal right", 1)]),
    dict(n=9, name="Discus Tank", note="the whole base, a bio-filter + an optional pack of two, water quality and dosing (no CO2)",
         base=BASE_ALL, modules={"aquarium-water-quality": MODULE_ALL, "aquarium-nutrient-dosing": MODULE_ALL},
         equipment=eq(350, 150, 55, 50, pumpMaxLph=2400, pumpWatts=50, heaterWatts=300),
         filters=[flt("external", "Canister", 10, "high"), flt("external", "Sand filter", 4, "middle", True),
                  flt("external", "Carbon reactor", 2, "low", True)],
         targetFlowLph=1600),
    dict(n=10, name="Dutch Aquascape", note="the full kit without a light: the whole base, CO2 on a liquid cylinder, water quality, dosing",
         base=BASE_ALL, modules={"aquarium-co2-control": MODULE_ALL, "aquarium-water-quality": MODULE_ALL, "aquarium-nutrient-dosing": MODULE_ALL},
         equipment=eq(180, 90, 50, 45, pumpMaxLph=1500, pumpWatts=30, heaterWatts=200, **LIQUID),
         filters=[flt("external", "Canister", 5, "high")], targetFlowLph=1100),
]


def entries(path):
    text = open(f"{DEV}/{path}").read()
    body = text.split("deviceList:\n", 1)[1]
    parts = re.split(r"\n(?=  - name: )", body.strip("\n"))
    out = {}
    for p in parts:
        m = re.match(r'  - name: "(aquarium-[a-z0-9-]+?)-01-([a-z0-9-]+)"', p)
        if m:
            out[m.group(2)] = (m.group(1), p.rstrip())
    return out


def seed(node_type, n):
    return f"{node_type}-{n:02d}"


def sql_str(s):
    return "'" + s.replace("'", "''") + "'"


HEARTBEAT = '{"stoppable": false, "warning": {"numberSkippedTicks": 3, "level": 1}, "error": {"numberSkippedTicks": 10, "level": 1}}'

sql = [
    "-- The test fleet (AGENTS_TO_DO.md 2026-10-16, stage E): aquariums 03..10 -",
    "-- one configuration each, from a bare base node to the full kit, to run",
    "-- the optional-equipment logic through. Virtual and simulated, like the",
    "-- Planted Tank (01, the full kit with the light) and the Simple Tank (02).",
    "-- Generated together with extra-res/devices/aquarium-NN-devices.yaml (keep",
    "-- in sync): the devices are cloned from the Planted Tank's seed rows",
    "-- (migrations/022, 035) by role, the EdgeX names carry the new seed key",
    "-- (Rasbora AGENTS.md section 87). Idempotent: ON CONFLICT on seed_key /",
    "-- edgex_device_name, NOT EXISTS per node for the processes.",
    "",
]
for a in FLEET:
    n, name = a["n"], a["name"]
    base_seed = seed("aquarium-control", n)
    sql.append(f"-- {n:02d} {name}: {a['note']}")
    nodes = [("aquarium-control", base_seed, name)] + [(t, seed(t, n), f"{name} {MODULE_NAMES[t]}") for t in a["modules"]]
    sql.append("INSERT INTO nodes (type, name, seed_key, bus_type, bus_config, simulated, heartbeat_control)\nVALUES")
    sql.append(",\n".join(f"  ({sql_str(t)}, {sql_str(nm)}, {sql_str(sk)}, 'can', '{{\"bus\": \"can2\"}}'::jsonb, true, '{HEARTBEAT}'::jsonb)" for t, sk, nm in nodes))
    sql.append("ON CONFLICT (seed_key) DO NOTHING;")
    if a["modules"]:
        keys = ", ".join(sql_str(seed(t, n)) for t in a["modules"])
        sql.append(f"UPDATE nodes SET parent_id = (SELECT id FROM nodes WHERE seed_key = {sql_str(base_seed)})\n  WHERE seed_key IN ({keys}) AND parent_id IS NULL;")
    # devices by role from the -01 rows
    for t, sk, _ in nodes:
        roles = a["base"] if t == "aquarium-control" else list(entries(SOURCE_FILES[t]).keys())
        src = seed(t, 1)
        role_list = ", ".join(sql_str(r) for r in roles)
        sql.append(
            "INSERT INTO devices (type, name, node_id, backend, edgex_device_name, capabilities)\n"
            f"SELECT d.type, d.name, (SELECT id FROM nodes WHERE seed_key = {sql_str(sk)}), d.backend,\n"
            f"  replace(d.edgex_device_name, {sql_str(src + '-')}, {sql_str(sk + '-')}), d.capabilities\n"
            f"FROM devices d WHERE d.node_id = (SELECT id FROM nodes WHERE seed_key = {sql_str(src)})\n"
            f"  AND d.capabilities->>'role' IN ({role_list})\n"
            "ON CONFLICT (edgex_device_name) DO NOTHING;"
        )
    # processes
    control = {
        "equipment": a["equipment"],
        "filters": a["filters"],
        "optionalFilter": {"present": True, "inLine": False},
    }
    if "targetFlowLph" in a:
        control["pump"] = {"targetFlowLph": a["targetFlowLph"], "calibrationMinutes": 3, "calibrationLagSeconds": 4}
    procs = [("aquarium-control", "permanent", f"{name} Control", "ARRAY[]::text[]", base_seed, json.dumps(control)),
             ("aquarium-simulation", "simulation", f"{name} Simulation", "ARRAY['ON', 'OFF']", base_seed,
              json.dumps({"params": {}, "faults": {}, "publishIntervalSeconds": 5}))]
    for t in a["modules"]:
        procs.append((t, "permanent", f"{name} {MODULE_NAMES[t]}", "ARRAY[]::text[]", seed(t, n), None))
    for kind, ptype, pname, actions, sk, config in procs:
        # dosing: the Planted Tank's channels (names, daily ml)
        cfg = (
            f"COALESCE((SELECT jsonb_build_object('channels', config->'channels') FROM processes WHERE kind = 'aquarium-nutrient-dosing' AND node_id = (SELECT id FROM nodes WHERE seed_key = 'aquarium-nutrient-dosing-01')), '{{}}'::jsonb)"
            if kind == "aquarium-nutrient-dosing"
            else f"{sql_str(config)}::jsonb" if config else "'{}'::jsonb"
        )
        sql.append(
            "INSERT INTO processes (name, group_id, type, kind, actions, node_id, config)\n"
            f"SELECT {sql_str(pname)}, (SELECT id FROM process_groups WHERE name = 'System'), {sql_str(ptype)}, {sql_str(kind)}, {actions}, n.id,\n"
            f"  {cfg}\n"
            f"FROM nodes n WHERE n.seed_key = {sql_str(sk)}\n"
            f"  AND NOT EXISTS (SELECT 1 FROM processes p WHERE p.kind = {sql_str(kind)} AND p.node_id = n.id);"
        )
    sql.append("")

    # EdgeX device list
    lines = [
        f"# {name} (aquarium {n:02d}: {a['note']}) - EdgeX device-list entries for",
        "# migrations/038_seed_aquarium_fleet.sql (generated together - keep in sync).",
        "# All `backend: virtual` - played by the aquarium's simulation.",
        "deviceList:",
    ]
    for t, sk, _ in nodes:
        src_entries = entries(SOURCE_FILES[t])
        roles = a["base"] if t == "aquarium-control" else list(src_entries.keys())
        for r in roles:
            prefix, text = src_entries[r]
            lines.append(text.replace(f"{prefix}-01-", f"{sk}-") + "\n")
    open(f"{DEV}/aquarium-{n:02d}-devices.yaml", "w").write("\n".join(lines).rstrip() + "\n")

open(f"{AQ}/migrations/038_seed_aquarium_fleet.sql", "w").write("\n".join(sql))
print("ok", len(FLEET))
