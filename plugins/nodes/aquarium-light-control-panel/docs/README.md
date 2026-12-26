# Aquarium Light Control Panel

STM32 node meant to be mounted in the aquarium cabinet's own front
panel - the manual-control and status side of the lighting system,
whereas [Aquarium Light Control](../../aquarium-light-control/docs/README.md)
is the actual lighting driver. Its own physical board with its own CAN
presence/heartbeat, but it shares its process (`aquarium-light-control`)
with that node - see that node's own docs for the process's full
Settings-popup reference (channels, templates, message-group reactions).

## Hardware / devices (6 total)

| Device | Hardware | Notes |
|---|---|---|
| Display | 0.91" OLED 128x32, SSD1306, I2C | writable String, lines joined by `\n` |
| Button 1 counter | push button | reports a press *count*, not raw held state |
| Button 2 short-press counter | push button | firmware classifies short vs. long press itself |
| Button 2 long-press counter | (same button) | separate counter from short-press, see below |
| Buzzer | passive buzzer | process-driven - the process turns it on/off, no firmware alarm logic of its own |
| Heartbeat | - | once per second |

Buttons are reported as event counters rather than raw on/off state
specifically so a press shorter than the orchestrator's own tick
interval is never missed - the counter just increments once per
classified press, and a persisting counter can't be "missed" the way a
polled instantaneous state could.

## How to use it

**Button 1 - "Auto + Mute"**: switches lighting to AUTO mode and
silences the buzzer for whatever Warning/Error is currently sounding,
in one press. The mute holds until that condition's own severity
changes - if the active Warning/Error clears and a *different* one
starts (or the same one gets worse), the buzzer sounds again.

**Button 2, short press**:
- From AUTO: enters MANUAL at "OFF" (every main channel off).
- Already in MANUAL: cycles forward through the available Templates,
  alphabetically - OFF -> Template 1 -> Template 2 -> ... -> last
  Template -> OFF -> ...

**Button 2, long press**: also enters MANUAL, but switches to browsing
the *full* template list and beeps once to confirm the switch. There is
no way back to the previous (short-press) list without returning to
Auto first and re-entering Manual.
(Today the "scheduled" list from short-press and the "full" list from
long-press are the same list - the scheduled-program feature that would
make them differ isn't built yet.)

**Idle timeout**: if Manual mode sits untouched (default 5 minutes,
configurable on the shared process's Configuration tab), the process
automatically reverts to Auto on its own.

**Buzzer**: sounds according to whichever message group(s) the shared
process is configured to react to (its Settings popup's Messages tab)
and the platform's normal alarm/message-level policy.

**Display** (two lines):
- No active Warning/Error - line 1: `AUTO`/`MANUAL` + current template
  name (or `OFF`/`-`); line 2: total power, Plant-channel power, and
  non-Plant-channel power, all in Watts.
- Active Warning/Error - line 1 unchanged; line 2 becomes a scrolling
  ticker of the active message text(s).

## Known limitations

- No physical board exists yet - stays `backend: virtual` until hardware
  is assembled and flashed (the light node has its prototype).
- The display's multi-frame CAN transport isn't designed yet. The
  process still composes and writes the display text every tick (so it
  is visible in the Devices UI), it just can't reach real hardware until
  that transport exists.
- The long-press confirmation beep is fire-and-forget and can race with
  an active Warning/Error alarm burst on the same physical buzzer - not
  arbitrated, an accepted limitation for now.
