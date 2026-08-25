#pragma once

void buzzerInit();

// Plain on/off, process-driven - no escalation stages of its own
// (unlike control-node's own buzzer.cpp). Call every loop() with the
// last commanded state (from CAN_ID_BUZZER); only calls tone()/noTone()
// when the state actually changes, same tone()-every-loop() crackle fix
// control-node's own buzzer.cpp already applied.
void buzzerUpdate(bool on);
