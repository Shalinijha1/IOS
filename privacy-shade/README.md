# Privacy Shade

A free privacy screen for any Android phone (Android 10 or newer), inspired by the **Privacy Display**
of the Samsung Galaxy S26 Ultra. You can read your screen; people beside you can't. No ads, no
account, and **no internet access**: nothing leaves your phone.

Not made by or affiliated with Samsung.

<p align="center">
  <img src="screenshots/settings.jpg" width="230" alt="The settings, with the live preview and the readability estimate">
  <img src="screenshots/reading-window.jpg" width="230" alt="The reading window over the Settings app">
  <img src="screenshots/onlooker.jpg" width="230" alt="Someone looking: the screen is hidden">
</p>

*Screenshots from the automatic test on an Android 15 emulator.*

## What it does

- **Privacy shade over every app**, tuned to how human eyes work (below). Your taps go straight through.
- **One privacy level slider**, with a **live preview** and an estimate of how readable the screen
  is for you and for someone beside you.
- **Shoulder-surfer alert** (optional): the front camera spots a second face looking at your screen,
  and the screen hides at once. On the phone only: no pictures are saved, nothing is sent.
- **On by itself** in apps you choose (bank, messages, password manager) and **while you type a
  password or PIN** in any app, keyboard included.
- **Adapts to the room's light**: darker in a dark bus at night, lighter in sunlight.
- **Reading window**: only the strip you are reading is clear. Drag the blue tab to move it.
- **Panic button**: double-tap the blue tab to black the screen out at once; again to bring it back.
- **Quick Settings button** to turn it on and off from anywhere.

## How it works, in plain words

The Galaxy S26 Ultra's screen has two kinds of pixels and switches off the ones that shine sideways.
No app can change how a screen's pixels shine. Privacy Shade uses something else: **how eyes work**.

1. Someone twice as far away as you sees the same letters at half the size. Eyes need much more
   contrast to read small detail than large detail.
2. From the side, letters look narrower still, the screen looks dimmer, and reflections of the room
   wash it out more.
3. So the shade lowers the screen's contrast and brightness *just enough*: you, close and straight in
   front, can still read; for someone beside you, the text drops to around the limit of what eyes can
   see. A fine pattern, sized to your screen's pixels, looks like an even tint to you but lands right
   on top of the letters for someone further away.

| Privacy level | You (30 cm, straight on) | Someone beside you (60 cm, 40° to the side) |
|---|---|---|
| Off | easy to read | easy to read |
| 50% | easy to read | readable with effort |
| 75% | readable with effort | hard to make out |
| 100% | readable with effort | hard to make out (can't be read in bright light) |

These are estimates from a model of human vision; real eyes, rooms and screens differ. It is honest
about the trade-off: you see a darker, flatter screen too, which Samsung's hardware avoids. The
engineering details, with the science and the references, are in [DESIGN.md](DESIGN.md).

## Install it on your phone

1. On your phone, open this repository's
   [Releases](https://github.com/Shalinijha1/IOS/releases) page and download
   `Privacy-Shade-<version>.apk` (the newest *Privacy Shade* release).
2. Open the downloaded file. If the phone asks, allow your browser to **install unknown apps**, then
   tap **Install**. (Play Protect may warn that it doesn't know the app, because it is not from the
   Play Store: tap *More details*, then *Install anyway*.)
3. Open **Privacy Shade** and tap **Open Accessibility settings**.
4. Find **Privacy Shade** (on Samsung: *Installed apps*), tap it and turn it on. Android shows a
   warning, because this permission is powerful: the app uses it only to draw the shade over other
   apps, to know which app is open, and to know when a password field is selected. It cannot read
   the text on your screen.
5. **If the switch is greyed out** or says *Restricted setting*: go back to Privacy Shade, tap
   **Open this app's info**, tap the **⋮** menu at the top right, tap **Allow restricted settings**,
   then do step 4 again.
6. Back in Privacy Shade, turn on **Privacy shade**, and tap **Add the Quick Settings button**.
7. Optional: turn on **Watch for people looking** and allow the camera when asked.

To remove it later: long-press its icon, tap *Uninstall*.

## Privacy

- No internet permission at all: the app cannot send anything anywhere.
- The accessibility permission is limited to two kinds of events (which app opened, which field got
  the focus), with screen-content reading turned off.
- The camera is used only when you turn on the shoulder-surfer alert. Small greyscale frames are
  checked for faces in memory, a little over twice a second, and dropped at once. Android shows its
  camera-in-use dot and a notification the whole time, with a Stop button. It pauses while the
  screen is off.

## For developers

- Plain Android in Java, no libraries. The logic that matters (`app/src/main/java/.../core/`) is
  plain Java with 37 unit tests that run on any computer.
- Build: `./gradlew testReleaseUnitTest assembleRelease` in this folder (JDK 17 or newer, Android
  SDK platform 36).
- Every push runs the unit tests, lint, a release build, and an end-to-end test on Android 10 and
  Android 15 emulators ([ci/e2e.sh](ci/e2e.sh)). A `privacy-v<versionName>` tag publishes a release.
- How it is built and why: [DESIGN.md](DESIGN.md).

## Sources

- [Tom's Guide: Galaxy S26 Ultra has the world's first Privacy Display, here's how it works](https://www.tomsguide.com/phones/samsung-phones/samsung-galaxy-s26-ultra-has-the-worlds-first-privacy-display-heres-how-it-works)
- [SamMobile: Galaxy S26 Ultra Privacy Display explained](https://www.sammobile.com/news/galaxy-s26-ultra-privacy-display-explained/)
- [Gizmochina: Samsung Galaxy S26 Ultra Privacy Display explained](https://www.gizmochina.com/2026/02/28/samsung-galaxy-s26-ultra-privacy-display-explained/)
- [T3: What is Samsung Privacy Display and how does it work?](https://www.t3.com/tech/phones/what-is-samsung-privacy-display-how-does-it-work-s26-ultra)
- [SlashGear: Android screen privacy apps](https://www.slashgear.com/779629/three-android-phone-screen-privacy-apps-to-foil-snoops)
- The vision science: see the references in [DESIGN.md](DESIGN.md).
