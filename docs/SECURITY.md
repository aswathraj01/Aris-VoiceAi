# Security and privacy model

## Fixed controls

- User-editable rules can add preferences or make behavior more restrictive. They cannot override permission boundaries, disable confirmation for protected actions, or grant ARIS new capabilities.
- Do not execute model-generated shell commands, scripts, or source code.
- Expose only registered deterministic tools through the coordinator. Current tools launch Chrome/Gmail or search filenames in owner-selected local folders. Search does not open or read file contents. No model-generated tool calls or arbitrary shell execution are enabled.
- Require confirmation before sending or deleting data, changing system settings, making purchases, or taking other consequential actions.
- Provide an immediate pause/quit path and show the active state in the overlay.
- Store provider credentials in Windows Credential Manager or an equivalent OS-protected store. Never put credentials in source files, logs, memory, screenshots, or Git.
- Keep action history local, minimal, and redacted. Provide a way to clear it.
- Keep local data outside the source repository and exclude it from Git.

## Audio access

Audio Settings enumerates device metadata only; it does not request a stream or record audio. Windows microphone privacy remains controlled by the user in Windows Settings, which ARIS can open on request. ARIS opens the chosen input only while the owner has explicitly enabled wake-word listening from the tray; wake listening is off after every app or Windows startup. Output device choices affect ARIS speech only and do not change Windows defaults. Voice requests to switch devices are disabled until enabled in Audio Settings, and are limited to names in the current enumerated device list.

## Installer and startup

The NSIS installer is per-user. Startup registration runs ARIS under the same Windows account and is controlled by the tray setting. Voice setup is a fixed project script launched only after the user chooses the tray action; it installs pinned Python packages and downloads the Vosk model. The installer does not bundle Python, a language model, user data, or credentials. Windows can block unsigned builds. Startup is opt-in. Debug mode never arms the microphone at launch. The worker disarms on playback failure and exits if its controller pipe closes.

## Build dependency audit

As of November 8, 2026, `npm audit --omit=dev` reports no runtime dependency vulnerabilities. The development-only `electron-builder` dependency tree reports six moderate `minimatch` advisories. These packages are used only to produce installers and are not included in the packaged application. Recheck the audit before release and update to a compatible patched builder release when available; do not apply a major downgrade automatically.

## Provider and data boundary

Microphone capture requires explicit opt-in. Vosk recognizes speech locally. Windows SAPI renders speech to temporary audio files. Capture pauses during inference and playback. ARIS sends model requests only to loopback Ollama and disables cloud features on the daemon it starts. Verify the configuration separately if you start Ollama yourself.

In standard mode, explicit browser requests can open Google, Gmail or YouTube in Chrome. YouTube search terms leave the computer through the browser or a direct results request for playback. The browser may use your signed-in profile and save history. Offline mode blocks browser commands and download-based setup. Use offline mode to prevent these online actions.



## Local file search

Search is disabled until the owner creates `approved_roots.json` beside the app settings in Electron’s user-data directory (normally `%APPDATA%\aris-desktop`). Example content: `{"roots":["C:\\Users\\<your-name>\\Documents"]}`. Add only folders intended for ARIS to search. UNC paths and drive roots are rejected; symbolic links are skipped. Search is bounded by depth, entries, and returned results. The action log stores only time, action identifier, and outcome; it is capped at 100 entries.

## Local preferences

The only voice write operation is an explicit “remember …” request. “List preferences” reads them. The tray opens `preferences.json` for review, manual editing, and deletion. The store is local to the Windows user profile, capped at 40 entries and 300 characters per entry. Saved text is treated as untrusted personalization and cannot grant capabilities or override safety. Do not save passwords, tokens, or other secrets.

## User rules

`USER_RULES.md` is reserved for owner-authored behavior preferences. It is intentionally blank. The application must remain safe if the file is empty, malformed, or contains conflicting text; safety defaults come from code and this document.

## Incident note

The repository's earlier public history contained a credential-like value in a configuration file. Revoke that credential in its provider dashboard and do not reuse it. Removing the file in a later commit does not invalidate or erase the historical value. A separate history rewrite may be considered after the credential is revoked; it changes commit IDs and can disrupt existing clones.
\nSaved preferences are plain text. ARIS rejects common credential labels in explicit remember requests. Detection is incomplete. Never dictate sensitive details or put them in preferences.\n