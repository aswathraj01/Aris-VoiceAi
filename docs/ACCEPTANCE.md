# Windows acceptance · 29 December 2026

Tested on Helix-Lap. This is an engineering candidate for local review. Release approval and signing are separate steps.

| Check | Result |
| --- | --- |
| Install | Clean, isolated Python 3.13 voice environment, dependencies and verified US English archive passed. Worker loaded, configured routes and stopped. |
| Regression suites | 17 JavaScript and 11 mocked Python tests passed. |
| Synthetic recognition | “Hey Iris”, “Iris” and “Hey Iris, open Chrome” passed at 22,050 and 48,000 Hz. Exact combined command retained. All 11 negatives rejected at both rates. No browser launched. |
| Known miss | “Hey ARIS” produced the same unrestricted US transcript as “Harris”. Do not accept that alias. |
| Offline development UI | Checksum-verified Electron 45.2.3 archive, synthetic device, real Vosk and cloud-disabled loopback Ollama with qwen2.5-coder:7b. “What is two plus two?” returned “Two plus two is four.” Both SAPI buffers were non-silent. During the tested turn Electron main-process fetch called only loopback /api/tags and /api/chat. The overlay made no HTTP requests. This is application-level observation, not a system-wide packet capture. |
| UX | All seven borderless avatar states, keyboard control, reduced motion, simulated input failure and retry, 15-second silence timeout, interruption and off passed. |
| Devices | 12 input and 12 output entries enumerated. Simulated output routing passed. No device stream opened. |

## Remaining gates

- [ ] With the owner's opt-in and a quiet room, verify physical wake, a spoken answer, a second question, interrupt, silence timeout and mic off. Test the chosen device and accent. Do not record bystanders.
- [ ] Validate network isolation on an approved offline test host. The development test used loopback and disabled cloud features. Windows networking remained connected. The default qwen3:8b was unavailable here.
- [ ] Build and sign on a trusted Windows builder. Local Application Control blocked the unsigned unpacked executable. NSIS failed spawning its uninstaller generator. Do not use a partial installer.
- [ ] On an authorized clean machine run `npm run test:ui -- --packaged`, then check install, tray, startup opt-in, device switching, update and uninstall. Verify optional browser actions separately in standard mode.

## Reproduce

Follow the [README](../README.md) setup and checks. For an unpacked candidate run `npm run pack:win -- --publish never`. For the assisted installer run `npm run dist:win -- --publish never` on a trusted builder. Build outputs stay in `dist/`. Do not distribute an unsigned or unverified candidate.
