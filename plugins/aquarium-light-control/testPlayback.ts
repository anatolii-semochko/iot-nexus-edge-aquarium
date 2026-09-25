// Test/Stop playback durations - the single source of truth shared by the
// server (process.ts, orchestrator) and the UI (ui/aquariumTest.js, Vite
// bundle). Both sides import this file directly, so changing a value here
// changes it everywhere - never redefine these anywhere else.
// Plain data only, no imports: it has to load unchanged in both runtimes.

// Choices offered by every Test duration selector in the UI.
export const TEST_DURATION_OPTIONS_SEC = [2, 5, 10, 15, 30, 60];

// Preselected in the UI, and the server's fallback when a start request
// arrives without its own durationMs.
export const DEFAULT_TEST_DURATION_SEC = 10;
