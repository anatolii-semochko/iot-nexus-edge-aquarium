#pragma once

void oledDisplayInit();

// text is `\n`-joined lines (matches the `display` Device type's own
// contract - see devices/standalone/actuator/display), rendered
// verbatim, no formatting logic here either. Not yet wired to anything
// in main.cpp - there is no CAN scheme for receiving a String value yet
// (see ../../docs/wiring.md's own note), so this function exists and
// works standalone but has no real caller today.
void oledDisplayShowText(const char *text);
