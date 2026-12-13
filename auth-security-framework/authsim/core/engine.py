"""Vulnerability assessment engine.

The engine runs a catalogue of *checks* against a VirtualDevice and its
mechanisms. Each check inspects the simulated configuration and, where it
diverges from accepted best practice, emits a Finding with a severity, an
explanation, evidence drawn from the config, and a concrete mitigation.

This is a configuration review, not an attack. No check ever tries to guess,
unlock or extract anything; they read the synthetic settings and reason about
them.
"""

from __future__ import annotations

import datetime as _dt
import uuid
from dataclasses import dataclass, field, asdict
from typing import Callable, Dict, List, Optional

from .. import config
from .devices import VirtualDevice
from .mechanisms import (
    AuthMechanism,
    BiometricMechanism,
    PasswordMechanism,
    PatternMechanism,
    PinMechanism,
)
from ..knowledge.mitigations import reference_for


@dataclass
class Finding:
    id: str
    title: str
    severity: str           # critical | high | medium | low | info
    category: str           # e.g. "rate-limiting", "storage", "biometric"
    description: str
    evidence: str
    recommendation: str
    references: List[str] = field(default_factory=list)
    mechanism: Optional[str] = None

    def to_dict(self) -> dict:
        return asdict(self)


@dataclass
class AssessmentResult:
    device: dict
    findings: List[Finding]
    score: int
    grade: str
    summary: Dict[str, int]
    generated_utc: str
    authorization: Optional[dict] = None
    framework: str = f"{config.FRAMEWORK_NAME} {config.VERSION}"

    def to_dict(self) -> dict:
        d = asdict(self)
        d["findings"] = [f.to_dict() for f in self.findings]
        return d


def _grade(score: int) -> str:
    if score >= 90:
        return "A"
    if score >= 75:
        return "B"
    if score >= 60:
        return "C"
    if score >= 40:
        return "D"
    return "F"


class VulnerabilityEngine:
    """Runs all registered checks against a device."""

    def __init__(self) -> None:
        self._device_checks: List[Callable[[VirtualDevice], List[Finding]]] = [
            self._check_screen_lock,
            self._check_encryption,
            self._check_keystore,
            self._check_auto_lock,
            self._check_notifications,
            self._check_usb_debugging,
            self._check_usb_data_locked,
            self._check_patch_level,
            self._check_has_credential,
        ]

    # ------------------------------------------------------------------ API

    def assess(
        self,
        device: VirtualDevice,
        authorization: Optional[dict] = None,
    ) -> AssessmentResult:
        findings: List[Finding] = []

        for check in self._device_checks:
            findings.extend(check(device))

        for mech in device.mechanisms:
            findings.extend(self._check_mechanism(device, mech))

        findings = self._dedupe_and_sort(findings)

        score = 100
        summary = {s: 0 for s in config.SEVERITY_ORDER}
        for f in findings:
            summary[f.severity] = summary.get(f.severity, 0) + 1
            score -= config.SEVERITY_WEIGHTS.get(f.severity, 0)
        score = max(0, min(100, score))

        return AssessmentResult(
            device=device.to_dict(),
            findings=findings,
            score=score,
            grade=_grade(score),
            summary=summary,
            generated_utc=_dt.datetime.now(_dt.timezone.utc).isoformat(),
            authorization=authorization,
        )

    # -------------------------------------------------------- helpers

    @staticmethod
    def _fid() -> str:
        return "F-" + uuid.uuid4().hex[:8].upper()

    def _dedupe_and_sort(self, findings: List[Finding]) -> List[Finding]:
        order = {s: i for i, s in enumerate(config.SEVERITY_ORDER)}
        seen = set()
        unique = []
        for f in findings:
            key = (f.title, f.mechanism)
            if key in seen:
                continue
            seen.add(key)
            unique.append(f)
        unique.sort(key=lambda f: order.get(f.severity, 99))
        return unique

    # -------------------------------------------------- device-level checks

    def _check_screen_lock(self, d: VirtualDevice) -> List[Finding]:
        if d.screen_lock_enabled:
            return []
        return [Finding(
            id=self._fid(),
            title="No screen lock configured",
            severity="critical",
            category="lock-screen",
            description=(
                "The device has no screen lock, so anyone with physical access "
                "has full access. This also typically disables credential-bound "
                "disk encryption on both platforms."
            ),
            evidence="screen_lock_enabled = False",
            recommendation=(
                "Require a strong screen lock (6+ digit PIN or alphanumeric "
                "password). Enforce it via MDM for managed fleets."
            ),
            references=reference_for("lock-screen"),
        )]

    def _check_encryption(self, d: VirtualDevice) -> List[Finding]:
        if d.storage_encrypted:
            return []
        return [Finding(
            id=self._fid(),
            title="Storage encryption disabled",
            severity="critical",
            category="encryption",
            description=(
                "Without credential-bound storage encryption (file-based "
                "encryption on Android, Data Protection on iOS), data at rest "
                "can be read by removing or imaging the storage, making the "
                "lock screen largely cosmetic."
            ),
            evidence="storage_encrypted = False",
            recommendation=(
                "Enable and verify storage encryption. On modern devices it is "
                "on by default and tied to the user credential; ensure it has "
                "not been disabled on this build."
            ),
            references=reference_for("encryption"),
        )]

    def _check_keystore(self, d: VirtualDevice) -> List[Finding]:
        if d.hardware_keystore:
            return []
        return [Finding(
            id=self._fid(),
            title="No hardware-backed key storage",
            severity="high",
            category="key-storage",
            description=(
                "Keys derived from the user credential are not protected by a "
                "secure element (TEE/StrongBox or Secure Enclave). This removes "
                "hardware rate-limiting and makes offline brute force of the "
                "credential far more feasible."
            ),
            evidence="hardware_keystore = False",
            recommendation=(
                "Use devices with a hardware security module and bind "
                "credential-derived keys to it so guessing is throttled in "
                "hardware."
            ),
            references=reference_for("key-storage"),
        )]

    def _check_auto_lock(self, d: VirtualDevice) -> List[Finding]:
        if d.auto_lock_seconds <= 60:
            return []
        sev = "medium" if d.auto_lock_seconds <= 300 else "high"
        return [Finding(
            id=self._fid(),
            title="Long auto-lock timeout",
            severity=sev,
            category="lock-screen",
            description=(
                "A long idle timeout leaves the device unlocked and unattended "
                "for an extended window, widening the opportunity for misuse."
            ),
            evidence=f"auto_lock_seconds = {d.auto_lock_seconds}",
            recommendation=(
                "Set auto-lock to 30-60 seconds (shorter for high-risk "
                "contexts) and enforce it by policy."
            ),
            references=reference_for("lock-screen"),
        )]

    def _check_notifications(self, d: VirtualDevice) -> List[Finding]:
        if not d.lockscreen_shows_sensitive_notifications:
            return []
        return [Finding(
            id=self._fid(),
            title="Sensitive notification content on lock screen",
            severity="low",
            category="privacy",
            description=(
                "Full notification content is shown while locked, which can "
                "leak one-time codes, messages and other sensitive data without "
                "unlocking the device."
            ),
            evidence="lockscreen_shows_sensitive_notifications = True",
            recommendation=(
                "Hide sensitive content on the lock screen, or show only "
                "when unlocked. Disable OTP previews for authenticator apps."
            ),
            references=reference_for("privacy"),
        )]

    def _check_usb_debugging(self, d: VirtualDevice) -> List[Finding]:
        if not d.usb_debugging_enabled:
            return []
        return [Finding(
            id=self._fid(),
            title="USB debugging / developer mode enabled",
            severity="high",
            category="attack-surface",
            description=(
                "Developer debugging interfaces expand the attack surface on a "
                "locked device and can weaken the isolation the lock screen "
                "relies on."
            ),
            evidence="usb_debugging_enabled = True",
            recommendation=(
                "Disable developer options and USB debugging on devices not "
                "actively used for development; block via policy on managed "
                "fleets."
            ),
            references=reference_for("attack-surface"),
        )]

    def _check_usb_data_locked(self, d: VirtualDevice) -> List[Finding]:
        if not d.allow_usb_data_while_locked:
            return []
        return [Finding(
            id=self._fid(),
            title="USB data accessible while locked",
            severity="medium",
            category="attack-surface",
            description=(
                "Allowing USB data connections while locked exposes services to "
                "a physically-present party and has historically been a path "
                "to lock-screen attacks."
            ),
            evidence="allow_usb_data_while_locked = True",
            recommendation=(
                "Restrict USB to charging-only while locked (e.g. USB "
                "Restricted Mode / equivalent accessory restrictions)."
            ),
            references=reference_for("attack-surface"),
        )]

    def _check_patch_level(self, d: VirtualDevice) -> List[Finding]:
        if d.security_patch_age_days <= 90:
            return []
        sev = "high" if d.security_patch_age_days > 365 else "medium"
        return [Finding(
            id=self._fid(),
            title="Outdated security patch level",
            severity=sev,
            category="patching",
            description=(
                "The device is behind on security patches, so publicly-known "
                "lock-screen and privilege-escalation issues may be unpatched."
            ),
            evidence=f"security_patch_age_days = {d.security_patch_age_days}",
            recommendation=(
                "Keep devices on a supported OS version with current security "
                "patches; retire devices past end-of-support."
            ),
            references=reference_for("patching"),
        )]

    def _check_has_credential(self, d: VirtualDevice) -> List[Finding]:
        knowledge_based = [m for m in d.mechanisms
                           if m.enabled and m.kind in ("pin", "password", "pattern")]
        if knowledge_based or not d.screen_lock_enabled:
            return []
        return [Finding(
            id=self._fid(),
            title="Biometric unlock without a knowledge-factor backstop",
            severity="medium",
            category="biometric",
            description=(
                "A biometric is configured but no PIN/password/pattern is "
                "present. Biometrics require a strong knowledge factor as the "
                "fallback and for events like reboot or timeout."
            ),
            evidence="no enabled pin/password/pattern mechanism",
            recommendation=(
                "Always pair biometrics with a strong PIN or password; it is "
                "the real security boundary."
            ),
            references=reference_for("biometric"),
        )]

    # ------------------------------------------------ mechanism-level checks

    def _check_mechanism(self, d: VirtualDevice, m: AuthMechanism) -> List[Finding]:
        out: List[Finding] = []
        if not m.enabled:
            return out
        label = m.label or m.kind

        # Shared anti-guessing checks for knowledge-based factors.
        if isinstance(m, (PinMechanism, PasswordMechanism, PatternMechanism)):
            if not m.rate_limited and not m.lockout_enabled:
                out.append(Finding(
                    id=self._fid(),
                    title="No rate limiting or lockout on interactive guessing",
                    severity="critical",
                    category="rate-limiting",
                    description=(
                        "Neither rate limiting nor lockout is enforced, so an "
                        "attacker with the device can try secrets as fast as "
                        "the UI allows. Modelled worst-case exhaustion time: "
                        f"{m.estimates()['online_human']}."
                    ),
                    evidence="rate_limited = False, lockout_enabled = False",
                    recommendation=(
                        "Enforce escalating delays and a lockout after a small "
                        "number of failures; optionally wipe after a high "
                        "threshold on high-risk devices."
                    ),
                    references=reference_for("rate-limiting"),
                    mechanism=label,
                ))
            elif not m.escalating_delay and not m.lockout_enabled:
                out.append(Finding(
                    id=self._fid(),
                    title="Weak throttling (no escalating delay or lockout)",
                    severity="high",
                    category="rate-limiting",
                    description=(
                        "Basic rate limiting is present but there is no "
                        "escalating delay or lockout, so sustained guessing is "
                        "only mildly slowed."
                    ),
                    evidence="escalating_delay = False, lockout_enabled = False",
                    recommendation=(
                        "Add escalating delays and a hard lockout threshold."
                    ),
                    references=reference_for("rate-limiting"),
                    mechanism=label,
                ))

            # Storage checks.
            out.extend(self._check_storage(m, label))

        # Type-specific checks.
        if isinstance(m, PinMechanism):
            out.extend(self._check_pin(m, label))
        elif isinstance(m, PasswordMechanism):
            out.extend(self._check_password(m, label))
        elif isinstance(m, PatternMechanism):
            out.extend(self._check_pattern(m, label))
        elif isinstance(m, BiometricMechanism):
            out.extend(self._check_biometric(d, m, label))

        return out

    def _check_storage(self, m: AuthMechanism, label: str) -> List[Finding]:
        out: List[Finding] = []
        sm = m.storage_model
        if sm in ("plaintext", "reversible"):
            out.append(Finding(
                id=self._fid(),
                title="Credential stored in a recoverable form",
                severity="critical",
                category="storage",
                description=(
                    f"The {label.lower()} is stored as '{sm}', so anyone who "
                    "reads the stored material recovers the secret directly. "
                    "Modelled offline recovery: "
                    f"{m.estimates()['offline_human']}."
                ),
                evidence=f"storage_model = {sm}",
                recommendation=(
                    "Never store the secret or a reversible form of it. Store "
                    "only a verifier derived with a slow KDF and, ideally, "
                    "bound to secure hardware."
                ),
                references=reference_for("storage"),
                mechanism=label,
            ))
        elif sm == "fast_hash_unsalted":
            out.append(Finding(
                id=self._fid(),
                title="Verifier uses an unsalted fast hash",
                severity="high",
                category="storage",
                description=(
                    "A fast, unsalted hash is vulnerable to precomputation "
                    "(rainbow tables) and high-speed offline brute force. "
                    f"Modelled offline recovery: {m.estimates()['offline_human']}."
                ),
                evidence=f"storage_model = {sm}",
                recommendation=(
                    "Use a per-credential salt and a slow, memory-hard KDF "
                    "(Argon2/scrypt) or a hardware-bound key."
                ),
                references=reference_for("storage"),
                mechanism=label,
            ))
        elif sm == "fast_hash_salted":
            out.append(Finding(
                id=self._fid(),
                title="Verifier uses a fast (salted) hash",
                severity="medium",
                category="storage",
                description=(
                    "Salting prevents precomputation but a fast hash is still "
                    "brute-forced quickly offline for low-entropy secrets like "
                    "PINs."
                ),
                evidence=f"storage_model = {sm}",
                recommendation=(
                    "Replace the fast hash with a slow KDF and bind to secure "
                    "hardware where available."
                ),
                references=reference_for("storage"),
                mechanism=label,
            ))
        return out

    def _check_pin(self, m: PinMechanism, label: str) -> List[Finding]:
        out: List[Finding] = []
        if m.length < 6:
            out.append(Finding(
                id=self._fid(),
                title=f"Short PIN ({m.length} digits)",
                severity="high" if m.length <= 4 else "medium",
                category="credential-strength",
                description=(
                    f"A {m.length}-digit PIN has only {m.keyspace():,} "
                    "combinations. Current guidance is 6 digits minimum, and "
                    "more for high-risk use."
                ),
                evidence=f"length = {m.length}",
                recommendation="Require at least a 6-digit PIN; prefer alphanumeric.",
                references=reference_for("credential-strength"),
                mechanism=label,
            ))
        if m.allows_common_pins:
            out.append(Finding(
                id=self._fid(),
                title="Common/sequential PINs not blocked",
                severity="medium",
                category="credential-strength",
                description=(
                    "Trivial PINs (0000, 1234, repeated digits, years) are "
                    "accepted. A large share of real PINs come from a tiny set, "
                    "so these dominate real-world guessing."
                ),
                evidence="allows_common_pins = True",
                recommendation="Reject a blocklist of common and sequential PINs.",
                references=reference_for("credential-strength"),
                mechanism=label,
            ))
        return out

    def _check_password(self, m: PasswordMechanism, label: str) -> List[Finding]:
        out: List[Finding] = []
        if m.min_length < 8:
            out.append(Finding(
                id=self._fid(),
                title=f"Short minimum password length ({m.min_length})",
                severity="medium",
                category="credential-strength",
                description=(
                    "Short minimum length allows low-entropy passwords. Modern "
                    "guidance favours length and a blocklist over forced "
                    "complexity."
                ),
                evidence=f"min_length = {m.min_length}",
                recommendation="Require 8+ characters (longer is better).",
                references=reference_for("credential-strength"),
                mechanism=label,
            ))
        if not m.blocklist_common:
            out.append(Finding(
                id=self._fid(),
                title="Common passwords not blocked",
                severity="medium",
                category="credential-strength",
                description=(
                    "Without a blocklist, breached and trivial passwords are "
                    "accepted and dominate guessing attacks."
                ),
                evidence="blocklist_common = False",
                recommendation="Screen new passwords against a breach/common-password list.",
                references=reference_for("credential-strength"),
                mechanism=label,
            ))
        return out

    def _check_pattern(self, m: PatternMechanism, label: str) -> List[Finding]:
        out: List[Finding] = []
        if m.min_nodes < 5:
            out.append(Finding(
                id=self._fid(),
                title=f"Pattern allows very short paths ({m.min_nodes} nodes)",
                severity="medium",
                category="credential-strength",
                description=(
                    "Short patterns drastically shrink the usable space and are "
                    "highly guessable. Patterns are also prone to smudge and "
                    "shoulder-surfing attacks."
                ),
                evidence=f"min_nodes = {m.min_nodes}, keyspace = {m.keyspace():,}",
                recommendation=(
                    "Require longer patterns, or prefer a 6+ digit PIN or "
                    "password which resist smudge/observation better."
                ),
                references=reference_for("credential-strength"),
                mechanism=label,
            ))
        else:
            out.append(Finding(
                id=self._fid(),
                title="Pattern unlock in use",
                severity="low",
                category="credential-strength",
                description=(
                    "Even strong patterns are susceptible to smudge analysis "
                    "and shoulder-surfing because the gesture is visible."
                ),
                evidence=f"keyspace = {m.keyspace():,}",
                recommendation=(
                    "Prefer a 6+ digit PIN or password for sensitive devices."
                ),
                references=reference_for("credential-strength"),
                mechanism=label,
            ))
        return out

    def _check_biometric(
        self, d: VirtualDevice, m: BiometricMechanism, label: str
    ) -> List[Finding]:
        out: List[Finding] = []
        if not m.presentation_attack_detection:
            out.append(Finding(
                id=self._fid(),
                title="Biometric lacks presentation-attack detection",
                severity="high",
                category="biometric",
                description=(
                    f"The {m.modality} sensor has no liveness / anti-spoof "
                    "detection, so photos, masks or lifted prints may be "
                    "accepted."
                ),
                evidence="presentation_attack_detection = False",
                recommendation=(
                    "Use sensors with robust presentation-attack detection and "
                    "keep them updated."
                ),
                references=reference_for("biometric"),
                mechanism=label,
            ))
        if not m.secure_enclave_bound:
            out.append(Finding(
                id=self._fid(),
                title="Biometric template/key not bound to secure hardware",
                severity="high",
                category="biometric",
                description=(
                    "Templates and the keys they release should live in a "
                    "secure element. Without that, templates may be extracted "
                    "or the match bypassed in software."
                ),
                evidence="secure_enclave_bound = False",
                recommendation=(
                    "Require hardware-backed biometric storage (Secure Enclave "
                    "/ TEE-backed template store)."
                ),
                references=reference_for("biometric"),
                mechanism=label,
            ))
        if m.false_accept_rate > 1.0 / 50_000:
            out.append(Finding(
                id=self._fid(),
                title="Permissive biometric false-accept rate",
                severity="medium",
                category="biometric",
                description=(
                    f"A false-accept rate of {m.false_accept_rate:.1e} is "
                    "permissive; strangers are more likely to be accepted."
                ),
                evidence=f"false_accept_rate = {m.false_accept_rate:.1e}",
                recommendation="Target a stringent FAR (e.g. 1e-6 class) for unlock.",
                references=reference_for("biometric"),
                mechanism=label,
            ))
        # Inherited fallback weakness.
        fb = m.fallback_kind
        fallbacks = [mm for mm in d.mechanisms if mm.kind == fb and mm.enabled]
        if fallbacks:
            weak = [mm for mm in fallbacks
                    if not mm.rate_limited and not mm.lockout_enabled]
            if weak:
                out.append(Finding(
                    id=self._fid(),
                    title="Biometric falls back to a weakly-protected credential",
                    severity="high",
                    category="biometric",
                    description=(
                        "Biometrics only gate access to the underlying "
                        f"{fb}; if that fallback is weak, the biometric adds "
                        "convenience but not security."
                    ),
                    evidence=f"fallback_kind = {fb} (weak throttling)",
                    recommendation=(
                        "Harden the fallback credential; it is the true "
                        "security boundary behind any biometric."
                    ),
                    references=reference_for("biometric"),
                    mechanism=label,
                ))
        return out
