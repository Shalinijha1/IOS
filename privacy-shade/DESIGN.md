# Privacy Shade: design

This note is for engineers: what the app is trying to do, the model behind the shade, how the parts
fit together, how it is tested, and what it cannot do. The README is the user's guide.

## 1. Problem and threat model

**Goal:** make a phone's screen readable for its user and hard to read for someone nearby, on any
Android 10+ phone, with no special hardware and nothing leaving the phone.

**In scope:** casual shoulder-surfing: a person beside or behind you on a bus, in a queue or in an
office, glancing at your screen from roughly 0.5 to 1 m, often at an angle.

**Out of scope:** a determined attacker with a camera or zoom lens, screen recording, malware, and
anyone looking from straight behind your head (they share your viewing angle; nothing short of
eye-tracking can tell you apart).

### What the Galaxy S26 Ultra does

Samsung's Privacy Display is built on the *Flex Magic Pixel* OLED: every pixel location has a
**narrow** emitter (light mostly forward) and a **wide** one (light everywhere). Privacy mode turns
the wide emitters down, so luminance falls off steeply off-axis while the on-axis picture keeps its
brightness. It is a change to the panel's angular emission profile, which no software can reproduce:
an app can only change *what* the pixels show, never *where their light goes*.

### What software can use instead

Three physical facts differ between the two viewers, and the app is built on them.

1. **Distance → spatial frequency.** At twice the distance, the same letters subtend half the angle,
   so the eye receives them at twice the spatial frequency (cycles per degree, cpd). On the falling
   side of the contrast sensitivity function (CSF) above ~8 cpd, sensitivity drops steeply: the
   onlooker needs several times more contrast than you do.
2. **Angle → foreshortening, falloff, glare.** From 40° to the side, letters are narrower by cos 40°
   (frequency up another ~30%), an OLED emits less light in that direction, and the screen's
   specular reflection of the room is a larger share of what reaches the eye.
3. **Masking is frequency-selective.** A pattern masks a target most when the two are within about
   an octave of each other. A pattern placed ~1.3 octaves above the letters *as you see them* is
   above the band your reading uses (it reads as a tint); for the onlooker, the letters move up an
   octave, next to the pattern, where it masks them.

So the shade **lowers contrast** (a grey veil) and **luminance** (a black layer) to the point where
your contrast reserve stays readable while the onlooker's falls toward threshold, and adds a **mask
pattern** sized in millimetres from the screen's real pixel density.

## 2. The model (`core/PrivacyModel.java`)

All of it is plain Java, unit-tested on the JVM (`app/src/test`).

**Viewers.** You: 300 mm, 0°, effective reflectance 0.5% (people tilt a phone to avoid glare).
Onlooker: 600 mm, 40°, effective reflectance 2%.

**Letters.** Body text 14 sp (1 sp = 1/160 in at font scale 1.0); cap height 0.7 em; letters are
identified from a band around **3 cycles per letter height** (Solomon & Pelli, 1994). So:

    f = 3 / θ,   θ = 2·atan(h·cos(angle) / 2d)   (degrees)

You see 14 sp letters at about **10 cpd**; the onlooker at about **26 cpd**.

**Contrast sensitivity.** Mannos & Sakrison (1974):

    A(f) = 2.6 · (0.0192 + 0.114 f) · exp(−(0.114 f)^1.1)

peaks at ~8 cpd with A ≈ 1. Threshold Michelson contrast `T(f) = 1 / (S0 · A(f))`, with
`S0 = 50` for letters on a phone in daily use: laboratory gratings reach 200 to 500, letter
thresholds are higher, and higher again for small text a few times above acuity. 50 is deliberately
cautious (the first version used 100, and the end-to-end screenshots looked darker than its "easy to
read" label promised). A(10) ≈ 0.95, A(26) ≈ 0.29: on distance and angle alone, the onlooker needs
about 3.3x the contrast you do.

**What reaches each eye.** Android composites overlay windows in sRGB-encoded space, but contrast is
perceived on linear light, so the model blends in sRGB and converts with the sRGB transfer function.
For black text (0) on white (1) under a veil of grey `G = 0.5` with alpha `v`, under black with
alpha `d`:

    hi = lin(((1−v) + v·G)·(1−d)) · k(angle)
    lo = lin((v·G)·(1−d)) · k(angle)
    M  = (hi − lo) / (hi + lo + 2R)

`k(angle) = cos(angle)^0.6` is a fit to typical OLED angular luminance; `R = E·ρ / (π·L_white)` is
the reflected room light (E in lux from the light sensor, ρ the viewer's effective reflectance,
`L_white = 400 nits`).

**Contrast reserve** = `M / T(f)`. Following the reading-rehabilitation literature (Whittaker &
Lovie-Kitchin, 1993): about **10** reads fluently, **3 to 4** reads word by word, **1** is the edge
of seeing anything. The app's labels: ≥10 easy, ≥3 with effort, ≥1 hard to make out, <1 can't be read.

**From one slider to the layers.** Level `L ∈ [0, 1]`:

- the reserve you keep, `r(L)`, falls evenly in log from what the unshaded screen gives you in this
  light (about 47 at 300 lux) to 4, so the first steps of the slider are gentle;
- black layer `d(L) = 0.55·L`, times 1.3 in the dark (≤10 lux) down to 0.5 in sunlight (≥2000 lux),
  evenly in log(lux), capped at 0.8: in the dark your eyes adapt and the screen is a beacon; in
  sunlight you need the brightness;
- veil `v` is then found by **bisection** so that your reserve equals `r(L)` exactly (reserve falls
  monotonically with v), or 0 if the room is already bright enough;
- mask darkness `0.30·L`, period `P = 2·d·tan(1/(2.5·f_you)) · dpi / 25.4` px, clamped to 2 to 24 px
  (about 3.7 px at 450 dpi).

Veil and black layer are **folded into one layer** (`ShadeParams.overlayArgb`): black over (grey over
content) equals one layer of alpha `1−(1−d)(1−v)` and grey `(1−d)·v·G / alpha`. That is one
full-screen draw instead of two (tested to within one 8-bit step).

**What it predicts** (300 lux, adaptive):

| Level | You | Someone 60 cm away at 40° |
|---|---|---|
| 0 | 47 (easy) | 13.6 (easy) |
| 25% | 25.5 (easy) | 7.2 (with effort) |
| 50% | 13.7 (easy) | 3.9 (with effort) |
| 75% | 7.4 (with effort) | 2.1 (hard to make out) |
| 100% | 4.0 (with effort) | 1.1 (hard to make out) |

At 3000 lux the onlooker drops to 0.85 (can't be read) at 100%. The ratio between the two viewers is
about 3.5 at every level: that is the physics, and the honest limit of a software privacy screen. The
mask pattern and the onlooker's lower adaptation luminance are left out of the estimate, so the real
gap should be somewhat larger. The estimate is shown in the app, labelled as an estimate.

**Assumptions to calibrate on real phones:** S0, k(angle) per panel, the reflectances, L_white
(follows the brightness setting; not read yet), and the 3-cycles-per-letter band for small UI text.

## 3. Architecture

```
            ┌──────────────── settings (SharedPreferences, Prefs) ───────────────┐
            │                                                                      │
 MainActivity ── live preview (ShadeView + PrivacyModel) ── estimate               │
            │                                                                      ▼
 ShadeTileService ─ on/off ─►  Prefs  ─► ShadeService (AccessibilityService) ─► ShadeView overlay
                                            ▲   ▲         Triggers.decide()        + handle
 GuardService ─ FaceScanner ─ GuardLogic ─► ShadeBus (in-process, main thread)
   (camera FGS)  (Camera2 +     (2 of 3 on,     ▲
                  FaceDetector)  3 s off)        └─ panic (handle double-tap), room light
```

- **ShadeService** is an accessibility service because its `TYPE_ACCESSIBILITY_OVERLAY` windows sit
  above apps and the keyboard and are *trusted* for touch: since Android 12, a normal
  `TYPE_APPLICATION_OVERLAY` above 80% opacity blocks touches to the app below. It subscribes only
  to `typeWindowStateChanged` (which app is on screen) and `typeViewFocused` (`isPassword()`), with
  `canRetrieveWindowContent="false"`: it cannot read any screen text.
- **Triggers** (`core/Triggers`) is a pure function: panic → black-out; onlooker → full shade or
  black-out (even when the shade is off: that is the point); manual, chosen app or password field →
  shade; else hidden. **ForegroundTracker** ignores System UI, keyboards and the app itself, so a
  keyboard opening over a banking app does not drop the shade.
- **ShadeView** draws the folded layer, the mask (a `BitmapShader` tile, rebuilt only when its
  period changes), the reading window with soft edges, and a message bubble. The same view is the
  live preview in the settings.
- **Room light:** the light sensor is read only while the shade shows, smoothed (EMA, α = 0.2), and
  the shade is redrawn only when the light changes by more than ~28% in log terms: no flicker.

### Shoulder-surfer alert

- `GuardService` is a foreground service of type `camera`, so Android shows its notification and the
  camera-in-use indicator. Android only lets an app start camera use while it is in the foreground,
  so it is started from the settings screen (and restarted there if Android stopped it), never from
  the background. It pauses on `SCREEN_OFF`.
- `FaceScanner`: Camera2, the front camera, the smallest YUV size ≥ 320x240, the AE range with the
  lowest top frame rate, `acquireLatestImage` with 2 buffers, analysis at most every 400 ms. The
  Y plane is copied (row stride and pixel stride honoured), rotated upright by
  `(sensorOrientation + displayRotation) % 360` (`core/GrayImage`), cropped to an even width,
  converted to RGB 565 and passed to `android.media.FaceDetector`: Android's own detector, on the
  phone, no library, no model download. Buffers and the detector are reused frame after frame.
  Frames are never written anywhere.
- `FaceFilter`: faces with confidence ≥ 0.4 and eyes ≥ 4% of the image width apart; the largest is
  you, every other one is an onlooker. `GuardLogic`: on after 2 of the last 3 frames, off after 3 s
  with none.
- The camera is shared: if another app takes it (a video call), the scanner backs off and retries
  every 5 s.

## 4. Testing

- **Unit tests** (37, `app/src/test`, JUnit 4 on the JVM): the CSF, sRGB, letter frequencies, that
  the bisection hits the target reserve, that a higher level always hides more, that the onlooker
  always sees less than you, that the folded layer matches the two layers, the trigger table, the
  foreground tracker, the debouncer's timing, the face filter, the image rotations, the window
  geometry.
- **Lint** with `NewApi` fatal: a call above minSdk without a version check fails the build.
- **End to end** (`ci/e2e.sh`, every push, on Android 10 and Android 15 emulators): installs a debug
  build, enables the accessibility service over adb, and drives the app through a debug-only
  receiver (`src/debug/.../DebugControl`, never in a release; the release job checks for it). It
  asserts with `dumpsys window` that the shade and the handle appear and go when they should: on,
  off, reading window, panic, an onlooker with the shade off, rotation, a chosen app opening and
  closing, the Quick Settings tile; that the camera guard's service runs on the emulator's virtual
  camera; and that nothing crashed (`logcat -b crash`). Screenshots of each step are kept.

## 5. Limits

- It is not the S26 Ultra: you also see a darker, flatter screen. The trade-off is explicit in the
  slider and the estimate.
- Someone directly behind you sees what you see.
- Large text and images remain recognisable longer for the onlooker (the model is for body text).
- The face guard needs the onlooker's face to be roughly frontal to the front camera, which it is
  when they look at your screen; it misses people at the edge of the camera's view, and it costs
  battery (a camera at its lowest frame rate and a detector run ~2.5 times a second).
- Android can refuse the guard after the app has been closed for long; reopening the app restarts it.

## References

- J. L. Mannos, D. J. Sakrison, "The effects of a visual fidelity criterion on the encoding of
  images", IEEE Trans. Information Theory 20(4), 1974.
- J. A. Solomon, D. G. Pelli, "The visual filter mediating letter identification", Nature 369, 1994.
- G. T. Whittaker, J. Lovie-Kitchin, "Visual requirements for reading", Optometry and Vision
  Science 70(1), 1993.
- P. G. J. Barten, *Contrast Sensitivity of the Human Eye and Its Effects on Image Quality*, SPIE, 1999.
- G. E. Legge, G. S. Rubin, A. Luebker, "Psychophysics of reading. V. The role of contrast in normal
  vision", Vision Research 27(7), 1987.
- Samsung Display, Flex Magic Pixel; Galaxy S26 Ultra Privacy Display coverage (see README).
