# Windows candidate and release checks

## Compile a private review build

Use Windows x64, Node 24, npm, Python 3.12 or 3.13 and NSIS 3 with Modern UI 2. Helix-Lap used NSIS 3.0.4.1 from electron-builder's cache. Put makensis.exe on PATH or set `$env:MAKENSIS` to its full path.

```powershell
npm ci
npm run check
npm run test:tools
python -B scripts/test_voice_worker.py
npm run candidate:win
```

This runs electron-builder's unpacked target, generates an explicit file manifest, and invokes the NSIS compiler with [candidate.nsi](../scripts/candidate.nsi). NSIS embeds its own uninstaller in one compilation. No unsigned application, helper, installer or uninstaller runs during this build. The verification script compares all unpacked file digests to decompressed NSIS blocks and checks the installer CRC. File placement, permissions, shortcuts and uninstall behavior still need a live test. The build process is reproducible. Timestamps and tool versions can change the resulting hash.

For a cached unpacked Electron runtime, verify its archive against the pinned Electron checksum list, then substitute these commands for the last step.

```powershell
npm run pack:win -- --publish never --config.electronDist=../electron
npm run candidate:compile
```

The review artifact is `dist/ARIS-0.1.0-x64-user-unsigned.exe` with a companion SHA-256 file. It targets a separate per-user folder under Local AppData, uses offline shortcuts and does not start ARIS on completion. Quit and uninstall a previous candidate before installing another. User voice models, preferences and other personal files are outside the payload. If you enabled login startup, disable it in the tray before uninstall. This candidate is unsigned and for internal review only. Do not distribute it or attempt to run it against Windows policy.

## Why the default build stopped

Helix-Lap Code Integrity events 3033 and 3077 identified the unsigned unpacked ARIS executable and the intermediate ARIS Setup executable. The pinned electron-builder 26.18.1 NSIS target runs its intermediate installer to generate an uninstaller before it signs the finished binaries. Windows prevented that launch. Its generic error was `spawn UNKNOWN`. The partial helper is not an installer. Signing only the final file would not resolve this build-host requirement.

## Authorized signing and validation

1. Use an approved Windows signing builder whose existing policy permits the normal NSIS build step. Keep endpoint protections in place. Use the organization's existing trusted publisher identity through its managed certificate store or protected signing service. Never commit credentials, signing material or generated artifacts.
2. Use a fresh checkout at the reviewed commit. Repeat the tests and the standard electron-builder target. For the pinned version, the Windows store signer can be selected with the organization's approved certificate subject. Require signing and disable publication.

   ```powershell
   if (-not $env:ARIS_SIGNER_SUBJECT) { throw 'Configure an approved Windows store identity first.' }
   npm run dist:win -- --publish never --config.forceCodeSigning=true "--config.win.signtoolOptions.certificateSubjectName=$env:ARIS_SIGNER_SUBJECT"
   ```

3. Confirm the authorized signer, chain and timestamp of the packaged application and finished installer with Windows SDK SignTool (`signtool verify /pa /all /v <file>`). Verify the installed uninstaller as well. Record the exact commit, file hashes and results. Stop on any signing or trust failure.
4. On an authorized clean Windows test machine check install, default microphone off, shortcut behavior, startup opt-in, audio setup and recovery, local-only voice interaction, update and uninstall. Confirm the user's data remains intact. Obtain owner approval before any publication or merge.

References include [electron-builder Windows signing](https://www.electron.build/docs/api/app-builder-lib.interface.windowssigntoolsigningconfig/) and [Microsoft SignTool](https://learn.microsoft.com/en-us/windows/win32/seccrypto/signtool). The field names above refer to the schema installed by this repository's lockfile.
