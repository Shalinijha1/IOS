# Responsible Use

AuthSim exists to help people **learn** how mobile authentication security
works and how to **improve** it. Please use it in that spirit.

## The boundary this tool is built around

AuthSim is a **simulation**. It is intentionally built so that it *cannot* be
used to break into a phone:

- It has no code that talks to a real device, an emulator's lock screen, ADB, or
  a USB connection.
- It never reads, stores, or guesses a real PIN, password, pattern, or
  biometric.
- The "attacks" it describes are analyses of synthetic configurations, used to
  explain defensive concepts.

If you came here hoping to unlock a phone you are locked out of, this tool
cannot do that — and that is by design. For a device you own, use the official
recovery options:

- **Android**: your Google account recovery / Find My Device.
- **iPhone/iPad**: Apple ID recovery / Find My / Apple Support.

If the device is not yours, you need the owner's permission and, in many places,
accessing it without that permission is illegal.

## If you do authorized testing on real/lab devices elsewhere

AuthSim does not perform such testing, but if your wider work does, follow the
basics of responsible security research:

1. **Get written authorization** that names the exact devices and the time
   window, from someone who can actually grant it.
2. **Stay in scope.** Test only what you were authorized to test.
3. **Protect data.** Don't access, copy, or exfiltrate personal data. Prefer
   wiped lab devices and emulators.
4. **Be non-destructive.** Don't change credentials or settings on devices you
   don't own.
5. **Disclose responsibly.** Report weaknesses to the right party and give them
   time to fix issues before any public discussion.
6. **Keep records.** Log what you did, when, and under whose authority.

## The authorization gate

Every assessment in AuthSim requires you to confirm authorization first. Even
though the targets are simulated, this is deliberate: it builds the habit of
starting from permission, and it makes the tool refuse anything described as a
real or third-party device.

## Legal note

Laws on computer and device access vary by country and region (for example,
computer-misuse and unauthorized-access statutes). Unauthorized access to
someone else's device can be a serious offense. This project is for education
and authorized research only. You are responsible for how you use what you
learn.
