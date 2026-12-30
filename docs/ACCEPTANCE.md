# Windows acceptance

## Private review build 5e57a9a

Tested on a second personal Windows x64 PC. The public preview tag remains at 6219140. No binary is attached to that release.

| Check | Evidence |
| --- | --- |
| Dependencies | Node 24, Python 3.11 x64 in a fresh isolated environment, pinned Electron 45.2.3 and checksum-verified US Vosk model. Setup loaded both recognizers. A deliberately incomplete model failed. |
| Regression suites | 40 JavaScript and 17 hardware-free Python tests passed. Startup restored both saved device IDs and left capture off in the mocked worker test. |
| Offline preflight | A missing runtime stopped the launcher with setup guidance. The worker loaded, Windows speech produced non-silent samples through simulated playback, and a private cloud-disabled Ollama process answered the fixed prompt with qwen3:8b. |
| Voice | Synthetic wake tests passed at 16, 22.05 and 48 kHz. The unspelled greeting still decoded as Harris and stayed blocked. Development and packaged Electron tests passed through recognition, local replies, follow-up, arithmetic, a spoken timer, cancellation, timeout and disarm. Packaged testing substituted the sound device in a disposable copy. The observed application fetches were limited to loopback model inventory and chat. |
| Private installer | Single-pass unsigned NSIS install and uninstall both exited successfully. All 78 installed file hashes matched. Both shortcuts specified offline mode. The installed 0.1.0 app launched with an isolated profile, offline arguments, startup registration disabled, one avatar and microphone off. Removal cleared both shortcuts, candidate directory and uninstall registration. No startup entry remained. |

Still pending are live microphone and audible speaker checks with consent, natural wake reliability, disconnected-host validation, signed installation, login, upgrade and interactive menu checks. Windows protections were unchanged. A successful unsigned test on one PC does not resolve the original Application Control block.

## Original preview evidence

Tested on Helix-Lap. This is an engineering candidate for local review. Release approval and signing are separate steps.

| Check | Result |
| --- | --- |
| Install | Clean, isolated Python 3.13 voice environment, dependencies and verified US English archive passed. Worker loaded, configured routes and stopped. |
| Regression suites | The original candidate passed 22 JavaScript and 14 mocked Python tests. See the review checks below for subsequent changes. |
| Synthetic recognition | “Hey A.R.I.S.” (spelled), “Hey Iris”, “Iris” and “Hey Iris, open Chrome” passed at 16,000, 22,050 and 48,000 Hz. Exact combined command retained. All 15 negatives rejected at all three rates. No browser launched. |
| Known miss | “Hey ARIS” produced the same unrestricted US transcript as “Harris”. Do not accept that alias. A standalone “open Chrome” sometimes became “open crow” in additional runs, including 16 kHz. The application does not map that phrase to a browser action. Adding a pause in “Hey, ARIS” produced the same “hey eris” as “Hey, Eris”. Neither is an accepted shortcut. |
| Offline development UI | Checksum-verified Electron 45.2.3 archive, synthetic device, real Vosk and cloud-disabled loopback Ollama with qwen2.5-coder:7b. The model answered Paris for the capital of France. A follow-up two plus two used local arithmetic. With memory enabled, the next model request included the Paris exchange and excluded the local calculation. During the tested turn Electron main-process fetch called only loopback /api/tags and /api/chat. The overlay made no HTTP requests. This is application-level observation, not a system-wide packet capture. |
| UX | Seven character-only Electron captures (124 x 166), playback-driven mouth changes, keyboard menu activation and callbacks (popup intercepted), reduced motion, simulated input failure and retry, 15-second silence timeout, interruption and off passed. |
| Devices | 12 input and 12 output entries enumerated. Simulated output routing passed. No device stream opened. |
| Installer | Standard per-user NSIS candidate compiled. CRC and all 78 payload file digests passed static checks. Neither installer nor uninstaller was executed. |

### Original preview gates

- [ ] With the owner's opt-in and a quiet room, verify physical wake, a spoken answer, a second question, interrupt, silence timeout and mic off. Test the chosen device and accent. Do not record bystanders.
- [ ] Validate network isolation on an approved offline test host. The development test used loopback and disabled cloud features. Windows networking remained connected. The default qwen3:8b was unavailable here.
- [ ] Build and sign on a trusted Windows builder. Local Application Control blocked the unsigned unpacked executable. The default electron-builder NSIS workflow also failed at its temporary generator. The separate single-pass build completed.
- [ ] On an authorized clean machine run `npm run test:ui -- --packaged`, then check install, tray, startup opt-in, device switching, update and uninstall. Verify optional browser actions separately in standard mode.

### Reproduce

Follow the [README](../README.md) setup and checks. For an unpacked candidate run `npm run pack:win -- --publish never`. For a private review installer follow the [single-pass NSIS instructions](WINDOWS_BUILD.md). Build outputs stay in `dist/`. Do not distribute an unsigned or unverified candidate.

### Follow-up review on Helix-Lap

- 33 JavaScript tests and 16 hardware-free Python tests passed on Windows. Checks cover local timers, malformed worker messages, missing models, precise browser intent, cancellation, blank speech endpoints, startup mode, preference filtering and junction rejection.
- The native development entry point uses synthetic input, local Vosk, loopback Ollama and Windows speech with a silent playback substitute. A recognized five-second timer produced non-silent SAPI confirmation and completion buffers (57,641 and 38,570 samples). The timer required no additional model request. Unknown avatar states showed one error face with a matching accessible label.
- Login registration uses a fake Windows API in tests. Offline arguments and installer compilation were checked. Actual startup, upgrade and uninstall still need a signed build and an isolated test host.
