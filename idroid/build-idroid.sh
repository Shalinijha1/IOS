#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-or-later
#
# Sets up the tools and builds iDroid (https://github.com/tiann/iDroid) from its official
# source, on Linux x86_64 or arm64 (WSL 2 on Windows works too). It changes nothing
# system-wide: the Android SDK goes into $IDROID_SDK, Go's toolchain into Go's own cache,
# the source into $IDROID_SRC.
#
#   idroid/build-idroid.sh            set up, clone (if needed) and build the APK
#   idroid/build-idroid.sh --gpu      also build the GPU library and host (Rust; long)
#   idroid/build-idroid.sh --test     also run the checks that need no phone
#
# Settings (environment variables):
#   IDROID_SRC   where the source lives          (default: ~/iDroid)
#   IDROID_REF   tag or branch to check out      (default: v0.6, the latest release)
#   IDROID_SDK   where the Android SDK goes      (default: ~/android-sdk)
#
# Pieces that run inside iOS (audio driver, DNS bridge, IPA installer, camera, Metal
# bundle) need macOS with Xcode and are not built here: see idroid/README.md.
set -euo pipefail

SRC="${IDROID_SRC:-$HOME/iDroid}"
REF="${IDROID_REF:-v0.6}"
SDK="${IDROID_SDK:-$HOME/android-sdk}"
NDK_VERSION=29.0.14206865
CLT_ZIP=commandlinetools-linux-17093898_latest.zip
GPU=0
TEST=0
for a in "$@"; do
  case "$a" in
    --gpu) GPU=1 ;;
    --test) TEST=1 ;;
    -h|--help) sed -n 3,21p "$0"; exit 0 ;;
    *) echo "unknown option: $a" >&2; exit 2 ;;
  esac
done

say() { printf '\n==> %s\n' "$*"; }
die() { printf '\nERROR: %s\n' "$*" >&2; exit 1; }

say "1/6 Checking this machine"
echo "system: $(uname -s) $(uname -m)"
[ "$(uname -s)" = Linux ] || die "run this on Linux (or WSL 2 on Windows)"
missing=""
for t in git curl unzip java javac keytool cmake ninja gcc zip python3; do
  command -v "$t" >/dev/null || missing="$missing $t"
done
[ -z "$missing" ] || die "missing tools:$missing
  On Ubuntu/WSL: sudo apt install git curl unzip zip openjdk-21-jdk-headless cmake ninja-build gcc python3"
command -v go >/dev/null || die "Go is missing. Install any Go 1.21+ (sudo apt install golang-go);
  the script then fetches the exact Go 1.26 the project needs by itself."
echo "tools: ok"

say "2/6 Android SDK and NDK in $SDK"
export ANDROID_HOME="$SDK"
export ANDROID_NDK="$SDK/ndk/$NDK_VERSION"
SM="$SDK/cmdline-tools/latest/bin/sdkmanager"
if [ ! -x "$SM" ]; then
  tmp="$(mktemp -d)"
  curl -fL --retry 3 -o "$tmp/clt.zip" "https://dl.google.com/android/repository/$CLT_ZIP"
  unzip -q "$tmp/clt.zip" -d "$tmp"
  mkdir -p "$SDK/cmdline-tools"
  mv "$tmp/cmdline-tools" "$SDK/cmdline-tools/latest"
  rm -rf "$tmp"
fi
need=""
[ -d "$ANDROID_NDK" ] || need="$need ndk;$NDK_VERSION"
[ -f "$SDK/platforms/android-36/android.jar" ] || need="$need platforms;android-36"
ls "$SDK"/build-tools/36.* >/dev/null 2>&1 || need="$need build-tools;36.1.0"
[ -x "$SDK/platform-tools/adb" ] || need="$need platform-tools"
if [ -n "$need" ]; then
  echo "Installing:$need (the NDK is about 750 MB to download)"
  yes | "$SM" --sdk_root="$SDK" --licenses >/dev/null 2>&1 || true
  # shellcheck disable=SC2086
  "$SM" --sdk_root="$SDK" $need
fi
echo "SDK: ok"

say "3/6 Go toolchain (the version tools/fwprep/go.mod asks for)"
export GOTOOLCHAIN=go1.26.0+auto
go version

say "4/6 iDroid source ($REF) in $SRC"
if [ ! -d "$SRC/.git" ]; then
  git clone --recurse-submodules https://github.com/tiann/iDroid "$SRC"
fi
git -C "$SRC" fetch --tags --quiet origin || echo "(could not fetch; using what is here)"
if ! git -C "$SRC" rev-parse -q --verify dev/local-build >/dev/null; then
  git -C "$SRC" checkout -q -b dev/local-build "$REF"
  echo "made branch dev/local-build from $REF"
else
  echo "branch dev/local-build already there: left as it is"
fi
git -C "$SRC" submodule update --init --recursive
echo "at: $(git -C "$SRC" log -1 --format='%h %s')"

cd "$SRC"
if [ "$GPU" = 1 ]; then
  say "4b GPU library and host (Rust; the first build takes a long while)"
  command -v rustup >/dev/null || die "--gpu needs rustup (https://rustup.rs)"
  scripts/gpu-sources.sh reims-vgpu metal2vulkan
  (cd work/src/reims-vgpu && rustup toolchain install && rustup target add aarch64-linux-android)
  RVG_COMMITTED_METALLIBS=1 scripts/build-gpu.sh lib host
fi

say "5/6 Building ikernel, fwprep and the APK"
scripts/build.sh
scripts/build-fwprep.sh
scripts/build-apk.sh

if [ "$TEST" = 1 ]; then
  say "5b Checks that need no phone (the same as the project's Linux CI)"
  (cd tools/fwprep && go test ./...)
  scripts/test-host.sh build
  mkdir -p build/host/java-classes
  for p in "TorchLinkState TorchLinkTest" "InstallJobs InstallJobsTest"; do
    set -- $p
    javac --release 8 -Xlint:-options -d build/host/java-classes \
      "app/src/dev/idroid/panel/$1.java" "tests/host/$2.java"
    java -cp build/host/java-classes "dev.idroid.panel.$2"
  done
  if [ "$(uname -m)" = aarch64 ]; then
    IDROID_TARGET=local scripts/test-host.sh
  else
    echo "(ikernel's unit tests are arm64 programs: built in build/host, run them on an arm64 machine or phone)"
  fi
fi

say "6/6 Done"
ls -l "$SRC/build/apk/idroid.apk"
echo "Install on a phone with:  $SDK/platform-tools/adb install -r $SRC/build/apk/idroid.apk"
