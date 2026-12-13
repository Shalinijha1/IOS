"""Virtual device model.

A VirtualDevice is a *synthetic* description of a phone and its security
posture. It holds no real data and talks to no real hardware. It is the unit
the vulnerability engine assesses.
"""

from __future__ import annotations

from dataclasses import dataclass, field, asdict
from typing import Dict, List, Optional

from .mechanisms import AuthMechanism, mechanism_from_dict


@dataclass
class VirtualDevice:
    """A simulated phone and its (simulated) security configuration."""

    name: str
    platform: str                       # "android" or "ios"
    os_version: str = ""                 # e.g. "Android 14", "iOS 17.4"

    # Device-level security posture (all simulated settings).
    screen_lock_enabled: bool = True
    storage_encrypted: bool = True       # FDE/FBE (Android) or Data Protection (iOS)
    hardware_keystore: bool = True       # TEE/StrongBox or Secure Enclave present
    auto_lock_seconds: int = 30          # time to auto-lock when idle
    lockscreen_shows_sensitive_notifications: bool = False
    usb_debugging_enabled: bool = False  # ADB / developer mode exposed
    security_patch_age_days: int = 30    # how stale the security patch level is
    allow_usb_data_while_locked: bool = False  # data over USB without unlock

    # Authentication mechanisms configured on the device.
    mechanisms: List[AuthMechanism] = field(default_factory=list)

    # Free-form notes for the report.
    notes: str = ""

    def add_mechanism(self, mech: AuthMechanism) -> "VirtualDevice":
        self.mechanisms.append(mech)
        return self

    def primary_knowledge_fragment(self) -> Dict[str, str]:
        return {"platform": self.platform, "os_version": self.os_version}

    def to_dict(self) -> dict:
        d = asdict(self)
        d["mechanisms"] = [m.to_dict() for m in self.mechanisms]
        return d

    @classmethod
    def from_dict(cls, data: dict) -> "VirtualDevice":
        data = dict(data)
        mechs = [mechanism_from_dict(m) for m in data.pop("mechanisms", [])]
        # Only keep known fields, so a slightly different payload won't crash.
        known = {f for f in cls.__dataclass_fields__ if f != "mechanisms"}
        kwargs = {k: v for k, v in data.items() if k in known}
        dev = cls(**kwargs)
        dev.mechanisms = mechs
        return dev


def normalise_platform(platform: str) -> str:
    p = (platform or "").strip().lower()
    if p in ("ios", "ipados", "apple"):
        return "ios"
    return "android"
