# iDroid: local build notes

This folder is about **iDroid** (<https://github.com/tiann/iDroid>), a separate open-source
project that runs an unmodified iOS user space on an arm64 Android phone, inside an ordinary
app. It is **not part of Nexora** and changes nothing else in this repository.

iDroid is © the iDroid authors, under the GNU GPL v3 or later. Its name and icon are
reserved by its authors (its `TRADEMARKS.md`): a changed version needs a name, icon and
package name of its own. Nothing of iDroid's source is copied here; `build-idroid.sh`
clones it from its official repository.

| File | What it is |
| --- | --- |
| `README.md` | This document: architecture, setup, build, devices, limits, troubleshooting |
| `build-idroid.sh` | One script that installs the tools (in your home folder only), clones iDroid and builds the APK |
| `BUILD-REPORT.md` | What was actually built and tested on 2026-12-12, and what was not |

---

## 1. What iDroid is, in plain words

An iPhone and most Android phones use the same kind of processor (arm64). iDroid uses that:
it runs Apple's own iOS programs **directly on the phone's processor**, with no emulator.
The only thing it replaces is the part of iOS that talks to the hardware, the *kernel*.

- **`ikernel`** (folder `kernel/`, C++20) pretends to be Apple's XNU kernel. Every time an
  iOS program asks the kernel for something (open a file, send a message, draw), Linux's
  `seccomp` stops it and hands the request to `ikernel`, which answers the way XNU would:
  BSD system calls, Mach messages and ports, `kqueue`, threads, and IOKit (Apple's driver
  system).
- **Each iOS program is a normal Linux process** inside the Android app's sandbox. What they
  share (ports, messages, the process list, screen surfaces) lives in one shared memory area.
- **`fwprep`** (folder `tools/fwprep/`, Go) prepares the firmware on the phone: it unpacks
  Apple's IPSW file (downloaded straight from Apple, ~11 GB), adjusts the system library
  cache so it can run at a fixed address with pointer authentication switched off, builds
  the hardware description from the phone model's device tree, and sets up the Data volume.
- **The Android app** (folder `app/`, plain Java + a little C, *no Gradle*) is "the phone":
  setup guide, firmware download, boot, screen, touch, keys, sound, sensors, and `.ipa`
  installing. It carries `ikernel`, `fwprep` and the GPU host as files named `lib*.so`,
  because Android only lets an app run programs packaged that way.
- **Graphics.** With a supported GPU, Apple's Metal is translated to Vulkan by
  [`reims-vgpu`](https://github.com/steelbrain/reims-vgpu) and
  [`metal2vulkan`](https://github.com/steelbrain/metal2vulkan) (patched by iDroid, folder
  `gpu/`). Otherwise iOS draws with the CPU.
- **Networking.** iOS apps use the Android phone's internet connection; services that listen
  inside iOS stay on loopback. A small helper inside iOS (`guest/dns`) answers name lookups
  for Network.framework.
- **Pieces that run inside iOS** (folder `guest/`): the speaker driver, the DNS bridge, the
  `.ipa` installer daemon, and the camera provider. These are iOS programs, so they are
  built with Apple's iOS SDK.

Where things are in the source:

| Folder | Role |
| --- | --- |
| `kernel/` | `ikernel`: traps, BSD, Mach/IPC/MIG, memory, IOKit, IOSurface, links to the app |
| `app/` | The Android app `dev.idroid.panel` |
| `tools/fwprep/` | Firmware preparation (Go, used by both the app and computer scripts) |
| `gpu/` | GPU host, patches to `reims-vgpu`/`metal2vulkan`, Metal bundle stubs |
| `guest/` | Code that runs inside iOS (needs macOS + Xcode) |
| `scripts/` | Build, deploy, boot, test scripts |
| `tests/` | Unit tests (`host/`), guest tests (`guest/`), XNU comparison tests (`abi/`) |
| `docker/`, `Dockerfile` | Run iOS on an arm64 Linux machine or Apple Silicon Mac, with a web viewer |

The project's own, deeper documents: `docs/architecture.md`, `docs/building.md`,
`docs/development.md`, `gpu/README.md`, `KNOWN-ISSUES.md`.

---

## 2. What you need

### To build (on a computer)

| What | Version | Needed for |
| --- | --- | --- |
| Linux x86_64 or arm64, or **WSL 2** on Windows | any recent | the scripts are shell scripts |
| Android NDK | **29.0.14206865** exactly | `ikernel`, the app's C parts, `fwprep` for Android |
| Android SDK platform | 36 | the app |
| Android build-tools | 36.x | `aapt2`, `d8`, `apksigner` |
| JDK | 17 or newer (21 tested) | the app's Java |
| Go | 1.26 (fetched automatically by any Go ≥ 1.21) | `fwprep` |
| CMake, Ninja, gcc, zip, unzip, curl, git, Python 3 | any recent | the build |
| Rust via `rustup` | the nightly `reims-vgpu` names | only for the GPU parts |
| **macOS with Xcode** (iOS SDK) | Xcode 27.2 in the project's CI | only the pieces that run inside iOS |

About 4 GB of disk for the SDK and NDK, plus ~10 GB if you build the GPU parts.

### To run (on a phone)

| Requirement | Details |
| --- | --- |
| Processor | arm64 **with LSE atomics** (Cortex-A73/A53-class phones, e.g. Snapdragon 685, will not work) |
| Linux kernel | 5.13 or later (5.10 on some devices, e.g. Android 5.10 GKI with the PAC prctl backported) |
| Memory | 8 GB RAM |
| Free storage | 50 GB (less if you use an IPSW file already on the phone) |
| GPU (optional) | Adreno: mostly supported. Mali: tested on several (G715, G925, G615…). PowerVR C-Series: supported. Others: CPU drawing |
| Firmware | iOS 27.2.1 (24B156) for iPhone 14 (`iPhone14,7`), downloaded from Apple's servers by the app. It is Apple's software under Apple's license |
| Android setting | The "phantom process" limit must be lifted (Developer options on Android 13+, ADB on Android 12); the app's setup guide walks through it |

There is no list of "supported phone models"; the app's first screen checks the phone and
shows a red item for anything missing. The project's `KNOWN-ISSUES.md` has the current GPU
table.

---

## 3. Build it

### Option A: the script in this folder (Linux or WSL 2)

1. Open a Linux terminal (on Windows: open **Ubuntu** from the Start menu, after installing
   WSL 2).
2. Install the basic tools once (this asks for your Linux password; it is the only
   system-wide step, and you can skip it if they are already there):

   ```bash
   sudo apt install git curl unzip zip openjdk-21-jdk-headless cmake ninja-build gcc python3 golang-go
   ```

3. Get this repository's `idroid` folder (clone the repository, or copy the folder).
4. Run the script. It downloads the Android SDK and NDK (~1 GB) into `~/android-sdk`,
   clones iDroid v0.6 into `~/iDroid`, and builds:

   ```bash
   bash idroid/build-idroid.sh --test
   ```

5. The APK is at `~/iDroid/build/apk/idroid.apk`.

Options: `--gpu` also builds the GPU library and host (needs `rustup`; takes 10–30 minutes
the first time), `--test` runs the checks that need no phone. `IDROID_REF=main` builds the
newest code instead of the v0.6 release.

### Option B: by hand, as the project documents it

```bash
export ANDROID_HOME=~/android-sdk
export ANDROID_NDK=$ANDROID_HOME/ndk/29.0.14206865
export GOTOOLCHAIN=go1.26.0+auto
cd ~/iDroid
scripts/build.sh            # ikernel           -> build/android/ikernel
scripts/build-fwprep.sh     # fwprep            -> build/android/fwprep, build/host/fwprep
scripts/build-apk.sh        # the app           -> build/apk/idroid.apk
```

On a **Mac with Xcode**, also run these before `build-apk.sh` for a complete app:

```bash
scripts/build-camera.sh
scripts/build-audio.sh
scripts/build-installer.sh
scripts/build-dns.sh
scripts/gpu-sources.sh
scripts/build-gpu.sh
```

`build-apk.sh` prints a line `build-apk.sh: no …` for every piece it did not find.

### Option C: run without a phone (Docker on an arm64 machine)

On an arm64 Linux machine (kernel 5.13+) or an Apple Silicon Mac with 8 GB for Docker:

```bash
docker run --rm -it --platform linux/arm64 --security-opt seccomp=unconfined -p 127.0.0.1:8080:8080 -v idroid-data:/data ghcr.io/tiann/idroid:latest
```

Then open <http://127.0.0.1:8080>. This does **not** work on an ordinary Intel/AMD PC:
iDroid needs a real arm64 processor.

---

## 4. Install and use

1. Copy `idroid.apk` to the phone, or with the phone plugged in and USB debugging on:

   ```bash
   ~/android-sdk/platform-tools/adb install -r ~/iDroid/build/apk/idroid.apk
   ```

2. Open iDroid and follow its setup guide: **Check device → Allow processes → Get firmware
   (~11 GB) → Prepare (~2 minutes)**.
3. Tap **Boot iOS**. The first boot sits at the Apple logo for a few minutes.

A build you make yourself is signed with **your own** key (`build/debug.keystore`, made on
the first build). Android will not install it over the official iDroid app from the
project's Releases page: uninstall that first (this deletes its prepared iOS system).

---

## 5. Known limitations

**Of a build made on Linux (like the one in `BUILD-REPORT.md`):**

- **No sound**: the speaker driver is an iOS program, built only with Xcode.
- **No `.ipa` installing** from the app: the installer daemon needs Xcode.
- **Name lookups through Network.framework may fail** (some apps show no internet): the DNS
  bridge needs Xcode.
- **No camera** inside iOS.
- **CPU drawing only**: the APK includes the GPU path only together with the Metal bundle,
  which needs Xcode. The GPU library and host *can* be built on Linux, but are left out of
  the APK without the bundle.

If you need these, use the official APK from the project's Releases page, or build on a Mac.

**Of iDroid itself (from its `KNOWN-ISSUES.md`, v0.6):**

- iOS shows Wi-Fi off and no cellular service, though the internet works (Safari).
- Some apps have no network at all (libcurl's `getaddrinfo()`), issue #210.
- Photos draws some full-size photos black (#193).
- Android's navigation gestures can clash with iOS swipes (#87).
- No lock screen; the side button does not lock.
- App Store downloads are encrypted and will not run; only unencrypted `.ipa` files install.
- Phones without LSE atomics are not and will not be supported.

---

## 6. Troubleshooting

| What you see | What it means / what to do |
| --- | --- |
| `test-host.sh: no NDK` or `android.toolchain.cmake` not found | `ANDROID_NDK` must point to NDK **29.0.14206865** exactly |
| `go: go.mod requires go >= 1.26.0` | Set `GOTOOLCHAIN=go1.26.0+auto` (the script does) |
| `build-apk.sh: no build/…` lines | Not errors: pieces that need a Mac were not built (section 5) |
| Download of the SDK or NDK fails (403, blocked) | Your network blocks `dl.google.com`; allow it or use another network |
| `INSTALL_FAILED_UPDATE_INCOMPATIBLE` | The official iDroid is installed with a different key: uninstall it first |
| Setup guide shows a red item | That phone cannot run iDroid for now; see `KNOWN-ISSUES.md` "What a device needs" |
| Stuck at the Apple logo for many minutes | Not loading, stuck: long-press iDroid's icon → Settings → Share logs, before reopening |
| The Docker image fails on a PC | It needs an arm64 processor; Intel/AMD PCs cannot run it |

---

## 7. Ideas for future work

- **A build on macOS** (or the project's GitHub Actions on a fork) to get the guest pieces
  and the Metal bundle, for a complete APK.
- **Run ikernel's unit tests on real arm64 hardware** (a phone with `adb`, or an arm64 Linux
  machine with `IDROID_TARGET=local scripts/test-host.sh`). Only emulated runs were possible
  here (`BUILD-REPORT.md`).
- **Contribute upstream**: two small compiler warnings in v0.6 (`kernel/loader.cpp:895`
  ignores `getrandom()`'s result; `app/jni/display.c:383` passes `void**` for `JNIEnv**`).
  The project wants a `Signed-off-by:` line on every commit (`CONTRIBUTING.md`).
- **A fork** with its own name, icon and package name (required by `TRADEMARKS.md`) if you
  want to publish a changed app.
- Follow upstream work on the open issues above (network #210, gestures #87, GPU support).
