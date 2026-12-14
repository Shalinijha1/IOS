# Privacy Shade

A free privacy screen for any Android phone (Android 10 or newer), inspired by the **Privacy Display**
of the Samsung Galaxy S26 Ultra. People beside you see a dark, grainy screen; you, looking straight at
it, can still read. No ads, no account, and **no internet access**: nothing leaves your phone.

Not made by or affiliated with Samsung.

![Privacy Shade off, on, with the reading window, and seen from the side](preview.png)

*A mock-up drawn to show the idea, not a screenshot from a phone.*

## What the research found

### How Samsung's Privacy Display works

The Galaxy S26 Ultra's Privacy Display is a **hardware** feature, built on Samsung Display's
*Flex Magic Pixel* OLED panel:

1. The screen has two kinds of pixels: **narrow** pixels, which shine mostly straight ahead, and
   **wide** pixels, which shine in every direction.
2. With Privacy Display off, both kinds are lit, so the screen looks normal from any angle.
3. With it on, the wide pixels are turned almost off and the narrow ones carry the picture. From the
   front it stays clear; from the side (reported from about 30 degrees) it looks dark or blurred.
4. It is turned on from a Quick Settings button, or by itself in chosen apps (for example banking
   apps). Samsung says it does not dim the screen for you the way a privacy screen protector does.

### Can an app do the same?

**Not exactly.** An app cannot change which way a screen's pixels shine: that is built into the
glass and the pixels. So no free app (and no paid one) can turn a normal phone into an S26 Ultra
screen. What an app *can* do is the next best thing, and that is what free apps of this kind do too
(for example BlackBerry's old *Privacy Shade* and *Privacy Screen Guard & Filter*):

| | Galaxy S26 Ultra Privacy Display | Privacy Shade (this app) |
|---|---|---|
| How | special pixels that only shine forward | a dark, patterned layer drawn over the screen |
| From the front | full brightness | darker (you choose how much) |
| From the side | dark or blurred | dark and grainy, much harder to read |
| Quick Settings button | yes | yes |
| On by itself in chosen apps | yes | yes |
| Reading window (only a strip clear) | no | yes |
| Phones | S26 Ultra only | any Android 10+ phone |
| Price | comes with a phone costing well over $1,000 | free |

Why it works at all: every phone screen gets dimmer and loses contrast when seen from an angle. A
darker screen, broken up by a fine pattern, stays readable for you (close, straight in front) but
drops below what someone further away and to the side can make out. The **reading window** helps
most: only the strip you are reading is clear, so a quick glance from the side sees almost nothing.

## What the app does

- **Privacy shade**: a dark layer over every app. Your taps go straight through to the app below.
- **Strength**: how dark it is (it never goes fully black).
- **Pattern**: *Plain dark*, *Fine lines* (best for text) or *Grain*.
- **Reading window**: only one strip of the screen stays clear. Drag the blue tab on the right edge
  to move it; set its height in the app.
- **Turn on by itself**: pick apps (bank, messages, password manager...). The shade turns on when you
  open one and off when you leave it.
- **Quick Settings button**: turn it on and off from anywhere.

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
   apps and to know which app is open. It reads no text from your screen.
5. **If the switch is greyed out** or says *Restricted setting*: go back to Privacy Shade, tap
   **Open this app's info**, tap the **⋮** menu at the top right, tap **Allow restricted settings**,
   then do step 4 again.
6. Back in Privacy Shade, turn on **Privacy shade**. Then tap **Add the Quick Settings button**.

To remove it later: long-press its icon, tap *Uninstall*.

## For developers

- Plain Android in Java, no libraries: `app/src/main/java/com/nexora/privacyshade/`.
  - `ShadeService`: an accessibility service. Its overlay windows (`TYPE_ACCESSIBILITY_OVERLAY`) sit
    over every app and let touches through on Android 12 and newer, where a dark normal
    "draw over apps" window would block them. It listens only to `typeWindowStateChanged` to learn
    the package on screen, with `canRetrieveWindowContent="false"`.
  - `ShadeView`: draws the dark layer, the pattern and the reading window.
  - `ShadeTileService`: the Quick Settings button. `MainActivity`: the settings screen.
- Build: `./gradlew assembleRelease` in this folder (JDK 17 or newer, Android SDK platform 36).
- The GitHub workflow `.github/workflows/privacy-shade.yml` builds the APK on every push that changes
  this folder, and publishes a release for a `privacy-v<versionName>` tag.

## Sources

- [Tom's Guide: Galaxy S26 Ultra has the world's first Privacy Display, here's how it works](https://www.tomsguide.com/phones/samsung-phones/samsung-galaxy-s26-ultra-has-the-worlds-first-privacy-display-heres-how-it-works)
- [SamMobile: Galaxy S26 Ultra Privacy Display explained](https://www.sammobile.com/news/galaxy-s26-ultra-privacy-display-explained/)
- [Gizmochina: Samsung Galaxy S26 Ultra Privacy Display explained](https://www.gizmochina.com/2026/02/28/samsung-galaxy-s26-ultra-privacy-display-explained/)
- [T3: What is Samsung Privacy Display and how does it work?](https://www.t3.com/tech/phones/what-is-samsung-privacy-display-how-does-it-work-s26-ultra)
- [SlashGear: Android screen privacy apps](https://www.slashgear.com/779629/three-android-phone-screen-privacy-apps-to-foil-snoops)
- [TechPP: Privacy Screen Guard and Filter for Android](https://techpp.com/2017/04/17/privacy-screen-guard-and-filter-app-android/)
