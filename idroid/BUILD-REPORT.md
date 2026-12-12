# iDroid build report — 2026-12-12

What was really built and checked, in a Claude Code cloud session. Nothing here is
estimated: each line is a command that ran, with its result.

## Machine

| | |
| --- | --- |
| System | Ubuntu 24.04.5, Linux 6.18, **x86_64** (not arm64), 4 cores, 15 GB RAM |
| Already there | OpenJDK 21, gcc, clang, CMake, Ninja, Python 3, Go 1.24.7, Rust (rustup) |
| Installed (home folder only) | Android cmdline-tools 24.0, **NDK 29.0.14206865**, platform 36, build-tools 36.1.0, platform-tools 37.0.3 in `~/android-sdk`; Go 1.26.0 via `GOTOOLCHAIN` |
| Network note | `dl.google.com` (Android SDK) was blocked in the default cloud environment; the session was moved to the user's "IOS" environment, which allows it |

## Source

- `https://github.com/tiann/iDroid`, cloned with `--recurse-submodules` (the project has no
  submodules).
- `main` = tag **v0.6** = commit `bb5e85d` (the latest release on 2026-12-12).
- Local branch `dev/local-build` made from `v0.6`. No source file was changed.

## Build results

| Step | Command | Result |
| --- | --- | --- |
| ikernel | `scripts/build.sh` | **OK**: static arm64 ELF, 10.3 MB, 37/37 units. 1 warning (upstream): `kernel/loader.cpp:895` ignores `getrandom()` result |
| fwprep | `scripts/build-fwprep.sh` | **OK**: Android arm64 (`/system/bin/linker64`) and x86-64 host binaries |
| APK | `scripts/build-apk.sh` | **OK**: `build/apk/idroid.apk`, 6,678,383 bytes, version 0.6 (code 310). 1 warning (upstream): `app/jni/display.c:383` pointer type |
| GPU library + host | `scripts/gpu-sources.sh reims-vgpu metal2vulkan`, `scripts/build-gpu.sh lib host` | **OK**: patches applied cleanly; `gpu-host`, `libreims_vgpu.so`, `reims-vgpu-compile` built for Android arm64 (Rust warnings only, 0 errors). **Not in the APK**: `build-apk.sh` packs the GPU path only with the Metal bundle, which needs Xcode |
| Camera, audio, DNS, installer, Metal bundle | `scripts/build-camera.sh` etc. | **Not attempted**: they call `xcrun` and the iOS SDK, which exist only on macOS with Xcode |

APK check (`apksigner verify`, `aapt2 dump badging`):

- package `dev.idroid.panel`, versionName 0.6, compileSdk 36, native code `arm64-v8a` only;
- contains `libikernel.so`, `libfwprep.so`, `libidroidpanel.so`, `libidroidrelay.so`,
  `assets/LICENSE`, `assets/NOTICES.txt`;
- signed with a key made by this build (`CN=iDroid debug`, SHA-256
  `2f33571a…fb39d4` — not the project's key), so it will not install over the official app.
- SHA-256 of the APK file: `bb649b60d48c715d15301ecca76ef1413a0f75d6d0a970473d6b234d80eb388a`.

`build-apk.sh` reported these pieces missing (all need Xcode):
`build/gpu` (CPU drawing), camera, audio (no sound), `idroid-installd` (no .ipa install),
`idroid-dns`.

## Tests

| Check | Result |
| --- | --- |
| fwprep `go vet ./...` and `go test ./...` | **pass** (`fwprep`, `fwprep/aea`) |
| Java unit tests `TorchLinkTest`, `InstallJobsTest` (as in the project's CI) | **pass** |
| `bash -n` on every script in `scripts/` and `gpu/` | **pass** |
| ikernel unit tests, `scripts/test-host.sh build` | **build OK** (15 programs) |
| ikernel unit tests, run under QEMU arm64 user-mode emulation | 14 of 15 programs pass. `memobjtest`: 14 passed, 6 failed — the 6 check host mapping offsets read from `/proc/self/maps` and multi-thread `SIGSEGV` races, both of which QEMU user-mode imitates rather than provides. **Not verified**: they need real arm64 hardware (the project's CI runs them on an arm64 runner) |
| `idroid/build-idroid.sh --test` on a fresh clone | **pass**, same APK size and version |

## Not done, and why

- **Running iOS.** Needs an arm64 phone (8 GB RAM, kernel 5.13+, LSE atomics) or an arm64
  Linux/Apple Silicon machine for Docker. This machine is x86_64 and has no phone attached.
  So application stability and compatibility on a device were **not** tested.
- **Firmware.** Not downloaded: the app fetches iOS 27.2.1 from Apple's servers on the phone,
  under Apple's license. No firmware is in this repository or the APK.
- **Guest pieces and Metal bundle.** Need macOS with Xcode.
