# ARIS • Local-first desktop voice assistant

![Windows](https://img.shields.io/badge/Platform-Windows_10%2F11-0078D4) ![Electron](https://img.shields.io/badge/Desktop-Electron-47848F) ![Voice](https://img.shields.io/badge/Voice-Offline-2E8B57)

ARIS (A-R-I-S) is a Windows desktop assistant project. The first release is a local-first MVP: a lightweight status overlay, voice interaction, a small allowlisted set of computer actions, and user-controlled preferences.

The MVP does not attempt unrestricted computer control or self-modifying behavior. Actions are added through reviewed tools with narrow permissions. User rules and preferences remain editable by the owner.

## ✨ Features

- Tray-controlled offline wake-word listening; microphone off on launch.
- Local replies using Ollama, offline Vosk recognition and Windows speech output.
- Separate audio device selection and optional voice-driven switching.
- Narrow, allowlisted actions and owner-approved filename search.
- Editable preferences, diagnostic console and per-user installer.

## 🚀 Quick start

Requires Windows 10/11 x64, Node.js LTS, Python 3.11+ and optionally Ollama for local model replies. From PowerShell in the cloned repository:

```powershell
npm ci
npm start -- --offline
```

For offline voice setup, run:

```powershell
powershell -NoProfile -File scripts/setup_voice.ps1
ollama pull qwen3:8b
```

The `--offline` switch blocks browser actions. For local answers ARIS prefers qwen3:8b and can use an installed qwen2.5-coder:7b if the primary model is absent. An explicit ARIS_OLLAMA_MODEL is never silently substituted.

Enable **Microphone wake word** from the notification-area tray. Say “Hey Iris” to begin; turn off the tray toggle to stop listening. Use **Audio Settings** to choose a microphone or speaker and enable optional voice switching. See the [developer guide](docs/DEVELOPMENT.md) for privacy controls and troubleshooting.

## 🧪 Development and tests

```powershell
npm run check
npm run test:tools
npm run debug
```

The first two commands check source syntax and run automated local action, preference and audio-selection tests. They do not verify real microphone, speaker, wake-word or Windows installer behavior. For hardware checks and Windows packaging, follow the [developer guide](docs/DEVELOPMENT.md).

## 📦 Project status

See [the project plan](docs/PROJECT_PLAN.md), [architecture](docs/ARCHITECTURE.md), [security model](docs/SECURITY.md), and [developer guide](docs/DEVELOPMENT.md). The Windows status shell is in place, and Section 2 adds tray-controlled, offline wake-word listening with local speech output. The microphone is off at startup; enable “Microphone wake word” from the Windows notification-area tray menu to let ARIS listen locally for “Iris” or “Hey Iris.” A wake-only phrase gets a short “Mm-hmm” acknowledgment. `npm run debug` opens the diagnostic console. Section 3 adds deterministic Chrome/Gmail launch and filename-only search in owner-approved folders. Section 4 adds explicit local preference capture with a tray-accessible review/edit/delete file. Section 5 adds a per-user Windows installer, an opt-in tray action for offline voice setup, and a separate audio settings window to detect/select microphones and speakers and optionally switch ARIS audio routes by voice. See the [developer guide](docs/DEVELOPMENT.md) for one-time voice setup and hotkeys.

## 🔒 User rules

`USER_RULES.md` is intentionally blank so the owner can define ARIS's behavior. Until rules are added, the application follows the fixed safety controls in the code and [security model](docs/SECURITY.md).

## 📄 License

No license has been selected yet. Do not redistribute this project until its owner chooses one.

### Offline verification (development)

After the one-time package and model downloads, disconnect internet while leaving the
local Ollama service running. Launch with `npm start -- --offline`, enable the microphone in
the tray, say “Hey Iris”, wait for “Mm-hmm”, then ask an offline question such as
“What is 2 plus 2?” Verify a spoken reply, a second question without repeating
the wake word, and automatic return to wake mode after the selected silence
timeout. Disable the microphone in the tray and confirm it no longer responds.
Opening websites or YouTube requires connectivity; speech and model responses
do not. No API keys are required.

Run `python scripts/test_voice_worker.py` for hardware-free regression
tests (wake parsing, sample rate changes, silence deadlines, transcript
segments, independent wake confirmation and missing model). `npm run test:tools` includes local-model endpoint
checks. These do not replace a real Windows microphone and speaker test.

Wake recognition intentionally requires independent confirmation by the unrestricted recognizer. Similar-sounding words such as Irish or Aries are rejected; this can also miss a valid wake phrase. New setups use Vosk small US English 0.15. Run setup again to add it alongside an existing Indian English model, or use ARIS_VOSK_MODEL_DIR to select a model explicitly. The synthetic command "Hey Iris, open Chrome" passes at 22,050 and 48,000 Hz. The Windows voice pronounces "Hey ARIS" like "Harris", so that transcript stays blocked. Try "Hey Iris", wait for acknowledgment and then speak the command.
