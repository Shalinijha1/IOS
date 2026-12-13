# Assessment Methodology

This page explains *what AuthSim checks and why*. The goal is to teach the
security properties that make a lock screen strong, by reviewing a device's
configuration — not by attacking anything.

## What an assessment is

An assessment is a **configuration review** of a simulated device. The engine
reads the synthetic settings and compares them to accepted best practice. Where
a setting diverges, it raises a finding with a severity, an explanation,
evidence (the exact setting), a recommendation, and references.

It is **not** an attack. The engine never guesses a secret, never unlocks
anything, and never reads real data.

## The four pillars the engine looks at

### 1. Credential strength
How hard is the secret to guess *in principle*?
- **PIN**: length and whether trivial PINs (0000, 1234, repeats, years) are
  blocked. A 4-digit PIN has 10,000 combinations; 6 digits has 1,000,000.
- **Password**: minimum length and whether common/breached passwords are
  blocked. Modern guidance (NIST SP 800-63B) favours length and blocklists over
  forced complexity rules.
- **Pattern**: minimum number of nodes. The full 3×3 pattern space (4+ nodes) is
  389,112, but short patterns shrink it drastically, and patterns are uniquely
  exposed to **smudge** and **shoulder-surfing** attacks because the gesture is
  visible.

### 2. Anti-guessing controls
Even a weak secret is safe if an attacker cannot try many guesses.
- **Rate limiting**: is interactive guessing throttled?
- **Lockout / escalating delay**: do delays grow and does the device lock after
  repeated failures?
- **Wipe-after-N**: optional data-erase after many failures (high-risk devices).

The single most important lesson here: **a short PIN with hardware-enforced
throttling is far safer than a longer one with no throttling.**

### 3. Credential storage
If an attacker can copy the stored material, how fast can they recover the
secret *offline*? This depends entirely on how the verifier is stored:
- plaintext/reversible → instant (catastrophic);
- unsalted fast hash → precomputable (rainbow tables);
- salted fast hash → no precomputation, but still fast per-guess;
- slow KDF → deliberately expensive per-guess;
- hardware-backed → throttled by a secure element, so offline guessing on other
  hardware is not possible.

### 4. Device posture & attack surface
Settings around the lock screen that change the risk:
- storage encryption on/off;
- hardware-backed key storage present;
- auto-lock timeout;
- lock-screen notification exposure (privacy / OTP leakage);
- USB debugging / developer mode;
- USB data while locked;
- security patch currency.

Biometrics are assessed separately: presentation-attack detection (liveness),
secure-hardware binding of the template/key, false-accept rate, and — crucially
— the **strength of the fallback credential**, which is the real security
boundary behind any biometric.

## The illustrative time estimates

The reports show rough "online" and "offline" guessing times. These exist only
to make the risk of a weak configuration tangible. They:

- are **order-of-magnitude, public figures** (see `config.py`);
- are computed as simple arithmetic (`keyspace / rate`) over the *simulated*
  configuration;
- assume worst cases to illustrate a point (e.g. the "online, no limit" column
  only applies when rate limiting and lockout are both off);
- are **not** measurements of, or predictions about, any real device.

When throttling is enforced, the engine reports interactive guessing as
effectively infeasible — which is the real-world intent of those controls.

## Scoring

The score starts at 100 and subtracts a weight per finding by severity
(critical 35, high 20, medium 10, low 4). The result is clamped to 0–100 and
mapped to a grade (A ≥ 90, B ≥ 75, C ≥ 60, D ≥ 40, else F). The score is a
teaching summary, not a certification.

## References the engine cites

- **NIST SP 800-63B** — Digital Identity Guidelines (Authentication)
- **OWASP MASVS** — Mobile Application Security Verification Standard
  (Authentication, Storage, Cryptography)
- **Android Platform Security** and **Keystore/Biometric** documentation
- **Apple Platform Security Guide**
- **ISO/IEC 30107** — Biometric Presentation Attack Detection
