"""Predefined simulated scenarios.

These are ready-made VirtualDevice configurations, in the spirit of OWASP
WebGoat / DVWA: some are deliberately weak so the engine has something to
find and users can see the contrast with a hardened build. All are synthetic.
"""

from __future__ import annotations

from typing import Callable, Dict, List

from .devices import VirtualDevice
from .mechanisms import (
    BiometricMechanism,
    PasswordMechanism,
    PatternMechanism,
    PinMechanism,
)


def _legacy_android() -> VirtualDevice:
    d = VirtualDevice(
        name="Legacy Android (intentionally vulnerable)",
        platform="android",
        os_version="Android 8.0",
        screen_lock_enabled=True,
        storage_encrypted=False,
        hardware_keystore=False,
        auto_lock_seconds=600,
        lockscreen_shows_sensitive_notifications=True,
        usb_debugging_enabled=True,
        security_patch_age_days=1400,
        allow_usb_data_while_locked=True,
        notes="Represents an old, unpatched device with weak settings.",
    )
    d.add_mechanism(PinMechanism(
        length=4, allows_common_pins=True,
        rate_limited=False, lockout_enabled=False, escalating_delay=False,
        wipe_after_attempts=None, storage_model="fast_hash_unsalted",
    ))
    return d


def _default_android() -> VirtualDevice:
    d = VirtualDevice(
        name="Modern Android (default settings)",
        platform="android",
        os_version="Android 14",
        screen_lock_enabled=True,
        storage_encrypted=True,
        hardware_keystore=True,
        auto_lock_seconds=30,
        lockscreen_shows_sensitive_notifications=True,
        usb_debugging_enabled=False,
        security_patch_age_days=45,
        allow_usb_data_while_locked=False,
        notes="A typical consumer device out of the box.",
    )
    d.add_mechanism(PinMechanism(
        length=6, allows_common_pins=True,
        rate_limited=True, lockout_enabled=True, escalating_delay=True,
        storage_model="hardware_backed",
    ))
    d.add_mechanism(BiometricMechanism(
        modality="fingerprint", presentation_attack_detection=True,
        secure_enclave_bound=True, fallback_kind="pin",
        false_accept_rate=1.0 / 50_000,
    ))
    return d


def _hardened_android() -> VirtualDevice:
    d = VirtualDevice(
        name="Hardened Android (best practice)",
        platform="android",
        os_version="Android 14",
        screen_lock_enabled=True,
        storage_encrypted=True,
        hardware_keystore=True,
        auto_lock_seconds=30,
        lockscreen_shows_sensitive_notifications=False,
        usb_debugging_enabled=False,
        security_patch_age_days=10,
        allow_usb_data_while_locked=False,
        notes="Configured to current guidance.",
    )
    d.add_mechanism(PasswordMechanism(
        min_length=10, requires_mixed_charset=True, blocklist_common=True,
        rate_limited=True, lockout_enabled=True, escalating_delay=True,
        storage_model="hardware_backed",
    ))
    d.add_mechanism(BiometricMechanism(
        modality="fingerprint", presentation_attack_detection=True,
        secure_enclave_bound=True, fallback_kind="password",
        false_accept_rate=1.0 / 1_000_000,
    ))
    return d


def _default_ios() -> VirtualDevice:
    d = VirtualDevice(
        name="Modern iPhone (default settings)",
        platform="ios",
        os_version="iOS 17.4",
        screen_lock_enabled=True,
        storage_encrypted=True,
        hardware_keystore=True,
        auto_lock_seconds=30,
        lockscreen_shows_sensitive_notifications=True,
        usb_debugging_enabled=False,
        security_patch_age_days=20,
        allow_usb_data_while_locked=False,
        notes="A typical iPhone with Face ID and a 6-digit passcode.",
    )
    d.add_mechanism(PinMechanism(
        length=6, allows_common_pins=False,
        rate_limited=True, lockout_enabled=True, escalating_delay=True,
        wipe_after_attempts=None, storage_model="hardware_backed",
    ))
    d.add_mechanism(BiometricMechanism(
        modality="face", presentation_attack_detection=True,
        secure_enclave_bound=True, fallback_kind="pin",
        false_accept_rate=1.0 / 1_000_000,
    ))
    return d


def _hardened_ios() -> VirtualDevice:
    d = _default_ios()
    d.name = "Hardened iPhone (best practice)"
    d.lockscreen_shows_sensitive_notifications = False
    d.security_patch_age_days = 5
    d.mechanisms = []
    d.add_mechanism(PasswordMechanism(
        min_length=10, requires_mixed_charset=True, blocklist_common=True,
        rate_limited=True, lockout_enabled=True, escalating_delay=True,
        wipe_after_attempts=10, storage_model="hardware_backed",
    ))
    d.add_mechanism(BiometricMechanism(
        modality="face", presentation_attack_detection=True,
        secure_enclave_bound=True, fallback_kind="password",
        false_accept_rate=1.0 / 1_000_000,
    ))
    d.notes = "Custom alphanumeric passcode, Erase Data on, notifications hidden."
    return d


def _pattern_demo() -> VirtualDevice:
    d = VirtualDevice(
        name="Android with weak pattern (demo)",
        platform="android",
        os_version="Android 13",
        storage_encrypted=True,
        hardware_keystore=True,
        auto_lock_seconds=120,
        security_patch_age_days=200,
    )
    d.add_mechanism(PatternMechanism(
        grid_size=3, min_nodes=4,
        rate_limited=True, lockout_enabled=False, escalating_delay=False,
        storage_model="fast_hash_salted",
    ))
    return d


# id -> (builder, metadata)
_SCENARIOS: Dict[str, Dict[str, object]] = {
    "legacy-android": {
        "builder": _legacy_android,
        "platform": "android",
        "intent": "vulnerable",
        "description": "Old, unpatched Android with a 4-digit PIN, no lockout, "
                       "weak storage and encryption off.",
    },
    "default-android": {
        "builder": _default_android,
        "platform": "android",
        "intent": "baseline",
        "description": "Modern Android with default settings and a 6-digit PIN.",
    },
    "hardened-android": {
        "builder": _hardened_android,
        "platform": "android",
        "intent": "hardened",
        "description": "Android configured to best practice with a strong password.",
    },
    "default-ios": {
        "builder": _default_ios,
        "platform": "ios",
        "intent": "baseline",
        "description": "Modern iPhone with Face ID and a 6-digit passcode.",
    },
    "hardened-ios": {
        "builder": _hardened_ios,
        "platform": "ios",
        "intent": "hardened",
        "description": "iPhone with a custom alphanumeric passcode and Erase Data.",
    },
    "pattern-demo": {
        "builder": _pattern_demo,
        "platform": "android",
        "intent": "vulnerable",
        "description": "Android relying on a short swipe pattern with no lockout.",
    },
}


def list_scenarios() -> List[Dict[str, str]]:
    out = []
    for sid, meta in _SCENARIOS.items():
        out.append({
            "id": sid,
            "name": meta["builder"]().name,
            "platform": meta["platform"],
            "intent": meta["intent"],
            "description": meta["description"],
        })
    return out


def build(scenario_id: str) -> VirtualDevice:
    meta = _SCENARIOS.get(scenario_id)
    if not meta:
        raise KeyError(f"Unknown scenario: {scenario_id}")
    builder: Callable[[], VirtualDevice] = meta["builder"]  # type: ignore
    return builder()
