# ARIS · Windows voice assistant

**Local speech recognition, local replies and Windows speech output.** ARIS lives in the notification area. You decide when it can listen.

| Mic off | Wake standby | Listening | Thinking | Speaking | Interrupted | Error |
|:---:|:---:|:---:|:---:|:---:|:---:|:---:|
| ![idle](docs/aris-idle.png) | ![armed](docs/aris-armed.png) | ![listening](docs/aris-listening.png) | ![thinking](docs/aris-thinking.png) | ![speaking](docs/aris-speaking.png) | ![interrupted](docs/aris-interrupted.png) | ![paused](docs/aris-paused.png) |

Only the pixel robot floats on your desktop. Its face follows the current voice state. The mouth follows the synthesized speech level in 60 ms intervals. Reduced motion keeps expressions static, and a screen reader can announce state changes. The blue glow marks keyboard focus.

## Start on Windows 10 or 11 x64

Use Node.js 24 with npm, 64-bit Python 3.11, 3.12 or 3.13, an English Windows speech voice, and Ollama. Run the following from the repository root with internet access for the first installation.

```powershell
npm ci
npm run setup:electron
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/setup_voice.ps1
ollama pull qwen3:8b
```

Skip the pull if you already have `qwen3:8b` or `qwen2.5-coder:7b`. Automatic selection prefers `qwen3:8b`. If its inventory entry is missing, incomplete or cloud-backed, ARIS checks the local `qwen2.5-coder:7b` fallback before sending a request. It never switches a pinned model or retries a failed inference on another model. To pin a downloaded model, set `$env:ARIS_OLLAMA_MODEL = 'qwen2.5-coder:7b'`. ARIS checks the local model inventory and rejects remote-backed entries. It never pulls a language model automatically.

**If setup fails** — Open the robot menu to read the error. For a missing or unreadable Vosk model, check that `ARIS_VOSK_MODEL_DIR` points to the extracted model containing `am`. Alternatively, run **Set up offline voice** in standard mode, then enable the microphone again. If only the language model is unavailable, local commands still work. Check `ollama list` and choose a fully downloaded model before restarting ARIS. No model is downloaded in response to a spoken request.

Voice setup creates a virtual environment under `%LOCALAPPDATA%\ARIS` and verifies the Vosk small US English 0.15 archive before extraction. Setup loads both the wake and command recognizers before reporting success, without starting capture. An existing Indian English installation still works. Run setup again to add US English, or set `ARIS_VOSK_MODEL_DIR` to an extracted model directory.

### Check local assets without opening a microphone

Run `npm run offline:check` to load the speech worker, synthesize two local speech samples into a silent test sink and verify that a temporary cloud-disabled Ollama process can answer a fixed test prompt. The inference check allows up to two minutes and sends no personal data. No downloads are attempted. For an optional live check, `npm run offline:session` starts a separate, disposable profile with the microphone off. Settings and preferences in that profile are discarded on exit. Only enable the microphone in a quiet room with everyone’s consent. Ask a simple question, confirm audible speech, cancel and turn the microphone off. Quit from the tray to end the private server. Leave Windows networking unchanged.

The offline launcher never asks the Electron npm wrapper to download a missing runtime. If you ran a fresh `npm ci`, repeat `npm run setup:electron` while online first.

### Start offline

```powershell
npm run offline
```

Login startup is opt-in. Enable **Start ARIS with Windows** from the installed offline app to retain offline mode. Windows startup never enables microphone capture.

The equivalent executable switch is `ARIS.exe --offline`. This mode disables browser commands and the download-based setup action. Quit any running instance before switching modes. No API key is needed. ARIS uses loopback HTTP for model requests. When ARIS starts Ollama it sets `OLLAMA_NO_CLOUD=true`. For a separately managed Ollama instance, configure that setting on its server before starting it.

1. Click or right-click the robot, or press Enter or Space when focused. Choose **Enable microphone** from this menu or the Windows tray. The microphone stays off at launch and when you open the menu.
2. Say **“Hey A.R.I.S.”** (speak the four initials) or **“Hey Iris”**, wait for “Mm-hmm,” then ask **“What is two plus two?”** You can also try one utterance, such as “Hey Iris, what is two plus two?”
3. Ask a follow-up before the silence timeout. Choose 10, 15 or 20 seconds in **Audio Settings**.
4. While listening, say **help**, **what time is it**, **what is the date**, or **calculate six times seven**. These use the local clock and arithmetic without calling Ollama. Use plus, minus, times or divided by with two numbers (spoken zero through twenty or up to six digits each).
5. Say **stop** or **cancel** while listening to return to wake mode, or **turn microphone off** to disarm. During playback use the keyboard or menu because capture pauses.
6. **Cancel turn** or **Ctrl+Alt+Shift+X** interrupts the turn and returns to wake mode. **Turn microphone off** closes the worker and stops listening. **Ctrl+Alt+Shift+A** toggles the overlay. Hiding the avatar leaves the microphone setting unchanged. Open the menu for **Audio settings** or **Quit ARIS**.

**Offline timer** — Say **set a timer for five minutes**, **timer status** or **cancel timer**. Use one duration in seconds, minutes or hours, up to 24 hours. One timer runs in memory. A second start cannot replace it. Use **Cancel timer** in the avatar menu at any time. Ending a conversation leaves the timer running. Turning the microphone off or quitting clears it. Completion uses local speech and waits if ARIS is busy. Keep the computer awake and ARIS running for timely alerts.

The unrestricted recognizer must independently confirm the wake phrase. A bare name can wake ARIS on its own. For a combined wake and command, start with “Hey Iris” so a sentence such as “Iris is a flower” cannot dispatch a command. The English Windows voice rendered “Hey ARIS” like “Harris” in testing. That ambiguous match stays blocked. Spelled initials require a greeting and a complete independent spelling. They wake ARIS without dispatching a command. Performance varies by accent and microphone.

## What stays local

| Capability | Behavior |
| --- | --- |
| Speech | Vosk processes input locally. Windows System.Speech renders a temporary WAV for playback. |
| Answers | The current transcript, user rules and saved preferences go to the local model. Conversation memory is off at launch. In the avatar menu, choose **Remember last 3 exchanges until conversation ends** for follow-ups. Only model turns are retained in RAM (1,000 characters per message). **Clear conversation memory** drops them immediately and interrupts a pending reply. Cancel, silence timeout, disabling memory or turning off the mic also clears them. The opt-in lasts until disabled or app exit. |
| Tools | Filename search is limited to approved folders. Explicit preferences and an action log are stored locally. Model text cannot run arbitrary commands. |
| Browser | Standard `npm start` also supports Chrome, Gmail and YouTube commands. These may use the internet. |
| Controls | Device switching by voice and startup at login are opt-in. Use the tray to review preferences, logs and audio routes. |

## Verification

```powershell
npm run check
npm run test:tools
python -B scripts/test_voice_worker.py
& "$env:LOCALAPPDATA\ARIS\venv\Scripts\python.exe" scripts/smoke_wake_word.py
npm run test:ui
```

The UI test launches Electron in offline mode with a disposable profile, synthetic audio and a private loopback Ollama server. It checks real recognition, inference, non-silent speech synthesis, error recovery, timeout, cancellation and microphone controls. It checks the main process fetch destinations and fails on any overlay HTTP request during the turn. It never opens a physical audio device. Add `-- --capture` to refresh all seven screenshots. The harness intercepts the menu popup and invokes its real callbacks. Physical playback latency and Windows menu navigation require manual checks.

**Candidate status** · See the [acceptance checklist](docs/ACCEPTANCE.md) for evidence and remaining checks. Run `npm run candidate:win` with NSIS 3 installed to compile and verify an unsigned per-user installer. See the [Windows build guide](docs/WINDOWS_BUILD.md) for signing and validation. No distribution license has been selected.

[Developer guide](docs/DEVELOPMENT.md) · [Architecture](docs/ARCHITECTURE.md) · [Security](docs/SECURITY.md) · [Project plan](docs/PROJECT_PLAN.md)
