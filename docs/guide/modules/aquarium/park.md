---
title: "The aquarium park"
description: "All your aquariums on one screen: their state, their values and what to do first."
order: 0
---

The park shows every aquarium you may see, in this system and in other ones. It is a Dashboard component: it stands under
the cards and is set up with the **Set up** button.

![All the aquariums on one screen](screen:aq-park)

![A problem explains itself: what happened and what to do](screen:aq-park-problem)

![On a phone the list comes first](screen:aq-park-phone)

<!-- help: park -->
## The park

Every aquarium you look after, on one screen.

- **See who needs you** - red and amber stand out, green ones can wait.
- **Work through the list** - **What to do** puts the most urgent first.
- **Open an aquarium** - click its picture, or go straight to its control, settings or history.

<!-- help: park.states -->
## The tabs: by state

Each tab keeps the aquariums of one state:

- **Problem** - something is wrong now and needs a person.
- **No connection** - a remote system has gone silent. Its last data stay on the screen, in grey.
- **Attention** - it works, but look at it soon.
- **All right** - nothing to do.

The tabs choose the aquariums only. **What to do** always covers them all.

<!-- help: park.row -->
## An aquarium's row

The stripe on the left is the state: green, amber, red, or grey with no connection.

The line at the bottom says what is wrong. When nothing is, it says what comes next: a work or a water test.

The buttons open the control, the settings and the history.

<!-- help: park.values -->
## The values

- **Bold** - a probe measures it, the value is live. Amber and red - it has left its limits.
- **With a flask** - there is no probe, this is the last water test by hand, and how old it is. It has no colour: nobody has set limits for it here.
- **A pale dash** - neither a probe nor a test.

Which values are shown is chosen in **Set up**.

<!-- help: park.todo -->
## What to do

Problems, works and forecasts of all the aquariums in one list:

- **Urgent** - an error, or the time has come.
- **Soon** - needs attention, or is due within 14 days.
- **Within a month** - the rest of the plan.

**Take** puts a task on you, and the others see it. You don't mark it as done: once the cartridge is replaced or the bottle filled, the task goes by itself.

A forecast appears only when the measurements of the last days really move towards a limit.

<!-- help: park.remote -->
## Near and remote

A cloud beside the name means the aquarium runs on another system and reports over the internet. You set it up in the same
forms. Without a connection your change waits and is made once the system answers; the aquarium itself keeps working.

<!-- help: park.start -->
## The first aquarium

1. Add a node of the type **Aquarium Control** on the **Nodes** page.
2. Add what the aquarium has: the light, CO2, dosing, water quality.
3. It appears in the park by itself.

An aquarium of another system is connected in **Set up**: give the system a name and enter the key you get in that system.

<!-- help: aquarium -->
## One aquarium

The whole aquarium: the picture with its instruments above, the photo and the maintenance below.

Click an instrument to see its limits. The icons beside the name open the light, the history and the service.

<!-- help: aquarium.scene -->
## The picture

Each instrument stands where it is in a real aquarium. Its green, amber and red zones are the limits you set.

Pale - this aquarium doesn't have it. Bubbles, rays and a running pump are what works right now.

<!-- help: aquarium.cabinet -->
## Maintenance

What is due, soonest first, with the days left. Click a line to do it: enter a test, note a replaced cartridge, calibrate a probe.

<!-- help: aquarium.history -->
## History

What the aquarium went through: the charts of the values, the messages, the water tests, the changes of the settings. Put two values on one chart and you see what moved first.

<!-- help: aquarium.service modules/aquarium/maintenance -->
## Service

Everything that is set up once: the control and the light, the dosing, the calibration, the limits of the values.

**Backup** saves these settings under a name: a stable version before a trial, another one for the holidays. Apply it, and the aquarium works as it did then.

<!-- help: light modules/aquarium/light -->
## The light

The day's light from sunrise to sunset: the curve, the power now and what the plants get of it. The mode switches between the schedule and your hand. The fast test runs the whole day in a minute.
