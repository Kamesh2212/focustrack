// Where FocusTrack's local API listens: the one place the extension names it.
// It must match the app (profile::DEFAULT_PORT) and manifest.json's
// host_permissions; a FocusTrack test checks both.
globalThis.FOCUSTRACK_API = "http://127.0.0.1:17865/v1";
