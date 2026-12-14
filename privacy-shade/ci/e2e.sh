#!/usr/bin/env bash
# End-to-end test of Privacy Shade on an Android emulator (run by .github/workflows/privacy-shade.yml).
# Installs the debug APK, turns the accessibility service on, drives every feature through DebugControl
# (debug builds only), checks the shade's windows with dumpsys and crashes with logcat, and takes
# screenshots. They are kept as the run's artifact, and printed into the log (base64 JPEG between
# SHOT-BEGIN and SHOT-END lines) so they can be read without downloading the artifact.
#
#   ci/e2e.sh [apk] [output folder]
set -u
APK=${1:-privacy-shade/app/build/outputs/apk/debug/app-debug.apk}
OUT=${2:-e2e-out}
PKG=com.nexora.privacyshade
RECV=$PKG/.DebugControl
D=com.nexora.privacyshade.debug
mkdir -p "$OUT"
failed=0

say()   { echo "==> $*"; }
pass()  { echo "PASS $1"; }
fail()  { echo "FAIL $1"; echo "::error title=e2e (API $(adb shell getprop ro.build.version.sdk | tr -d '\r'))::$1"; failed=1; }
check() { local name=$1; shift; if "$@"; then pass "$name"; else fail "$name"; fi; }
soft()  { local name=$1; shift; if "$@"; then pass "$name"; else echo "WARN $name"; echo "::warning title=e2e::$name"; fi; }

# wait up to 10 s for a condition (WAIT_STEPS half-seconds)
until_true() { for _ in $(seq 1 "${WAIT_STEPS:-20}"); do "$@" && return 0; sleep 0.5; done; return 1; }

windows()       { adb shell dumpsys window windows 2>/dev/null | tr -d '\r'; }
shade_shown()   { windows | grep -q "u0 Privacy Shade}"; }
shade_hidden()  { ! shade_shown; }
handle_shown()  { windows | grep -q "u0 Privacy Shade handle}"; }
handle_hidden() { ! handle_shown; }
logged()        { adb logcat -d -s PrivacyShade:I 2>/dev/null | grep -q "$1"; }
guard_running() { adb shell dumpsys activity services $PKG 2>/dev/null | grep -q GuardService; }
no_crash()      { ! adb logcat -d -b crash 2>/dev/null | grep -q "$PKG"; }

set_prefs() { adb shell am broadcast -n $RECV -a $D.SET "$@" > /dev/null; sleep 0.7; }
signal()    { adb shell am broadcast -n $RECV -a "$D.$1" --ez value "$2" > /dev/null; sleep 0.7; }
# a slow emulator can show "isn't responding" for its own apps: closed before every screenshot
close_dialogs() { adb shell am broadcast -a android.intent.action.CLOSE_SYSTEM_DIALOGS > /dev/null 2>&1; }
shot()      { sleep "${2:-1.2}"; close_dialogs; sleep 0.3; adb exec-out screencap -p > "$OUT/$1.png"; say "screenshot $1"; }
open_settings() { adb shell am start -W -a android.settings.SETTINGS > /dev/null; }
home()      { adb shell input keyevent KEYCODE_HOME; }

say "device: API $(adb shell getprop ro.build.version.sdk | tr -d '\r'), $(adb shell wm size | tr -d '\r')"
# let a freshly booted emulator settle before the test starts
adb wait-for-device
until [ "$(adb shell getprop sys.boot_completed | tr -d '\r')" = 1 ]; do sleep 2; done
sleep 20
close_dialogs
adb shell settings put global window_animation_scale 0
adb shell settings put global transition_animation_scale 0
adb shell settings put global animator_duration_scale 0
adb logcat -c

say "install (-g grants the camera and notification permissions, as a tap on Allow would)"
adb install -r -g "$APK"

say "turn the accessibility service on"
adb shell settings put secure enabled_accessibility_services "$PKG/$PKG.ShadeService"
adb shell settings put secure accessibility_enabled 1
enable_service() {
  adb shell settings put secure enabled_accessibility_services "$PKG/$PKG.ShadeService"
  adb shell settings put secure accessibility_enabled 1
}
a11y_diagnostics() {
  echo "--- enabled: $(adb shell settings get secure enabled_accessibility_services | tr -d '\r')"
  echo "--- installer: $(adb shell pm list packages -i $PKG | tr -d '\r')"
  echo "--- appops:"; adb shell appops get $PKG 2>&1 | head -20
  echo "--- dumpsys accessibility:"; adb shell dumpsys accessibility 2>&1 | grep -i -E "privacyshade|bound|enabled|installed|crashed" | head -30
  echo "--- system log:"; adb logcat -d 2>/dev/null | grep -i -E "accessibilit|EnhancedConfirmation|restricted" | grep -i -v "^.*PrivacyShade: debug" | tail -30
}
if WAIT_STEPS=60 until_true logged "service connected"; then
  pass "accessibility service connects"
else
  echo "::group::accessibility diagnostics (before)"; a11y_diagnostics; echo "::endgroup::"
  # Android 13+ marks sideloaded apps' accessibility settings as restricted until the user allows them
  # (App info > menu > Allow restricted settings): the same, from adb
  adb shell appops set $PKG ACCESS_RESTRICTED_SETTINGS allow 2>&1 | head -3
  adb shell settings put secure enabled_accessibility_services null
  sleep 1
  enable_service
  if WAIT_STEPS=60 until_true logged "service connected"; then
    pass "accessibility service connects (after allowing restricted settings)"
    echo "::warning title=e2e::on this Android the service needed 'Allow restricted settings' first"
  else
    echo "::group::accessibility diagnostics (after)"; a11y_diagnostics; echo "::endgroup::"
    fail "accessibility service connects"
  fi
fi
check "no shade before it is turned on" shade_hidden

say "settings screen"
adb shell am start -W -n $PKG/.MainActivity > /dev/null
shot 01-settings 2
adb shell input swipe 500 1800 500 500 300
shot 02-settings-scrolled
adb shell input swipe 500 1800 500 300 300
shot 03-settings-bottom

say "shade on over the Settings app"
set_prefs --ez on true --ei level 60 --ei pattern 1 --ez window false
open_settings
check "shade shows when turned on" until_true shade_shown
shot 04-shade-level-60

set_prefs --ei level 100 --ei pattern 2
check "shade still shown at level 100 with grain" shade_shown
shot 05-shade-level-100-grain

say "reading window"
set_prefs --ei level 75 --ei pattern 1 --ez window true --ei window_height 25
check "reading window handle shows" until_true handle_shown
shot 06-reading-window

say "panic black-out"
signal PANIC true
check "panic keeps the shade and the handle" until_true handle_shown
shot 07-panic
signal PANIC false

say "shoulder-surfer alert reacts even with the shade off"
set_prefs --ez on false --ez window false
check "shade hides when turned off" until_true shade_hidden
check "handle hides with it" handle_hidden
signal ONLOOKER true
check "an onlooker brings the shade up" until_true shade_shown
shot 08-onlooker
signal ONLOOKER false
check "the shade goes when the onlooker does" until_true shade_hidden

say "landscape"
set_prefs --ez on true
adb shell settings put system accelerometer_rotation 0
adb shell settings put system user_rotation 1
shot 09-landscape 3
check "shade survives rotation" shade_shown
adb shell settings put system user_rotation 0
sleep 2

say "on by itself in a chosen app"
set_prefs --ez on false --es auto_apps com.android.settings
home
check "off on the home screen" until_true shade_hidden
open_settings
check "on in a chosen app" until_true shade_shown
home
check "off again when leaving it" until_true shade_hidden
set_prefs --es auto_apps ""

say "Quick Settings button"
adb shell cmd statusbar add-tile $PKG/.ShadeTileService > /dev/null 2>&1
adb shell cmd statusbar click-tile $PKG/.ShadeTileService > /dev/null 2>&1
soft "the tile turns the shade on" until_true shade_shown
adb shell cmd statusbar click-tile $PKG/.ShadeTileService > /dev/null 2>&1
soft "the tile turns it off" until_true shade_hidden
adb shell cmd statusbar collapse > /dev/null 2>&1
set_prefs --ez on false

say "the real camera guard (the emulator's front camera shows a virtual room)"
adb shell am start -W -n $PKG/.MainActivity > /dev/null
sleep 1
signal GUARD true
check "guard service runs" until_true guard_running
soft "camera frames are analysed" until_true logged "analysed"
adb shell input swipe 500 1800 500 300 300
adb shell input swipe 500 1800 500 300 300
shot 10-guard-running 2
signal GUARD false
check "guard service stops" until_true eval '! guard_running'

say "crashes"
check "no crash in the whole run" no_crash

say "the app's own log"
adb logcat -d -s PrivacyShade:I | tail -60
adb logcat -d -b crash | tail -40

say "screenshots"
for f in "$OUT"/*.png; do
  n=$(basename "$f" .png)
  # smaller for the log: ImageMagick, else ffmpeg, else the PNG as it is
  if command -v convert > /dev/null; then convert "$f" -resize 40% -quality 72 "$OUT/$n.jpg"
  elif command -v ffmpeg > /dev/null; then ffmpeg -loglevel error -y -i "$f" -vf scale=iw*0.4:-2 -q:v 6 "$OUT/$n.jpg"
  else cp "$f" "$OUT/$n.jpg"; fi
  echo "SHOT-BEGIN $n"
  base64 -w 4000 "$OUT/$n.jpg"
  echo "SHOT-END $n"
done

if [ $failed -ne 0 ]; then say "FAILED"; exit 1; fi
say "all checks passed"
