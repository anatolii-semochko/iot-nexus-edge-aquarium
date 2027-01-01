---
title: "The aquarium's messages"
description: "What the aquarium's most frequent messages mean and what to do."
order: 4
---

The same explanations open in the interface: click a problem in **What to do**.

<!-- help: message:check_ -->
## The level dropped more or less than was dispensed

**What happened.** Once a day the system compares how much fertilizer has left the bottle with how much the pump has given. They differ by more than 5 % (red - by more than 10 %), so the doses are not what you set.

**What to do**

1. Look at the hose: is it loose, bent or dripping?
2. Look at the bottle: has anyone poured something in or out by hand?
3. If both are fine, calibrate the pump: **Service - Calibration - Dosing pumps**. A hose wears out, and the pump's rate changes.

The message goes after the next daily check or after a refill.

<!-- help: message:flow_unreachable -->
## The flow you set is not reached

**What happened.** The pump has been running at full power for over a minute, yet the flow stays more than 5 % below the one you set. Most often the filter is clogged.

**What to do**

1. Clean the filter and its sponge, and check that all the taps are fully open and no hose is bent.
2. If the filter is clean, the pump can't give that much: set a lower flow in **Service - Settings**.

<!-- help: message:flow_uncalibrated -->
## The flow is not calibrated

**What happened.** The system doesn't know yet what flow this pump gives at each power. It holds the flow anyway, but can't tell how clogged the filter is.

**What to do.** Start **Service - Calibration - Flow curve**, best with a clean filter. It takes about 3 minutes; the pump stops for a while and then speeds up from zero to full.

<!-- help: message:no_baseline -->
## There is no fresh morning pH

**What happened.** In the **pH drop** mode CO2 is counted from the pH measured in the 10 minutes before CO2 starts. There has been no such measurement for over 3 days, so CO2 goes by the schedule. The protection by pH and oxygen works as before.

**What to do.** Usually nothing: the next measurement is before the next start. If the message comes back every day, check the pH probe and whether the system is on in the morning.

<!-- help: message:zone_ -->
## A value has left its limits

**What happened.** Amber - outside the normal range, red - outside the safe one. You set both limits for this aquarium.

**What to do**

1. Open the **history**: a sharp jump is more often the probe, a slow drift is the water.
2. Check the value with a test by hand.
3. If such values suit your fish and plants, change the limits: **Service - Settings - Parameters**.

<!-- help: message:reserve_ -->
## The fertilizer is running out

**What happened.** At most 15 % is left in the bottle, in red - at most 5 %. An empty bottle means the plants miss their doses.

**What to do.** Fill the bottle up. The system sees the level rise, and the message goes by itself.

<!-- help: message:cartridge_ -->
## The cartridge is almost used up

**What happened.** The system counts the litres that went through the cartridge. Little of its life is left, and then it cleans the water worse.

**What to do.** Replace it, open this work in **What to do** and press **Replaced**: the count starts again.
