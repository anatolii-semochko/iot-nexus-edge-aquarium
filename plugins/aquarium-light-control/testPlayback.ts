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

// The Spectrum Profiles editor's live preview (Play in an open editor):
// the node shows the form's spectrum until Stop or the editor closes. The
// server holds each preview request this long; the open editor renews it
// every LIVE_PREVIEW_RENEW_SEC - a browser closed without a word lets the
// preview lapse on its own instead of lighting the node for good.
export const LIVE_PREVIEW_HOLD_SEC = 60;
export const LIVE_PREVIEW_RENEW_SEC = 20;
// a form change reaches the node at most this often
export const LIVE_PREVIEW_DEBOUNCE_MS = 300;
