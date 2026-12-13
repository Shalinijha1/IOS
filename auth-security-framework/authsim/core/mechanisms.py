"""Authentication mechanism models.

Each class models one *type* of lock-screen credential as a configuration:
how long it is, how it is stored, whether rate limiting and lockout are
enforced, and so on. Everything is synthetic configuration data.

Each mechanism can describe its own keyspace and produce illustrative
guessing-time estimates. Those estimates are pure arithmetic over the
simulated configuration (keyspace / rate) and exist only to make the risk of
a weak configuration tangible. They never touch, and cannot be pointed at, a
real device.
"""

from __future__ import annotations

import math
from dataclasses import dataclass, field, asdict
from typing import Dict, Optional

from .. import config

# Recognised storage models, worst to best.
STORAGE_MODELS = (
    "plaintext",            # stored as-is (catastrophic)
    "reversible",           # encrypted with a recoverable key (bad)
    "fast_hash_unsalted",   # e.g. raw SHA-256, no salt (bad)
    "fast_hash_salted",     # salted fast hash (still fast to brute force)
    "slow_kdf",             # tuned KDF (scrypt/argon2/PBKDF2 high cost)
    "hardware_backed",      # key bound to a secure element with throttling
)


def _humanise_seconds(seconds: float) -> str:
    if seconds == float("inf"):
        return "effectively never (within the modelled limits)"
    if seconds < 1:
        return "under a second"
    units = [
        ("year", 365 * 24 * 3600),
        ("day", 24 * 3600),
        ("hour", 3600),
        ("minute", 60),
        ("second", 1),
    ]
    for name, size in units:
        if seconds >= size:
            value = seconds / size
            if value >= 1000:
                return f"~{value:,.0f} {name}s"
            return f"~{value:.1f} {name}s"
    return "under a second"


@dataclass
class AuthMechanism:
    """Base class for a simulated authentication mechanism."""

    kind: str = "generic"
    enabled: bool = True

    # Anti-guessing controls.
    rate_limited: bool = True            # online guessing is throttled
    lockout_enabled: bool = True         # lock after N failures
    max_attempts_before_lockout: int = 5
    escalating_delay: bool = True        # delays grow with failures (iOS-style)
    wipe_after_attempts: Optional[int] = 10  # None = never wipe

    # Storage of the secret / its verifier.
    storage_model: str = "hardware_backed"

    label: str = ""

    def keyspace(self) -> int:
        """Total number of possible secrets. Overridden by subclasses."""
        return 0

    # -- illustrative estimates -------------------------------------------

    def online_estimate_seconds(self) -> float:
        """Rough worst-case time for an *interactive* guesser.

        If rate limiting or lockout is enforced, interactive guessing is
        modelled as effectively infeasible. Otherwise it is keyspace/2 divided
        by an un-throttled attempt rate. Teaching figure only.
        """
        if not self.enabled:
            return float("inf")
        if self.rate_limited or self.lockout_enabled:
            return float("inf")
        ks = self.keyspace()
        if ks <= 0:
            return float("inf")
        avg_guesses = ks / 2.0
        return avg_guesses / config.ONLINE_GUESS_RATE_NO_LIMIT

    def offline_estimate_seconds(self) -> float:
        """Rough time to recover the secret from stored material offline.

        Depends entirely on the storage model. Teaching figure only; it
        assumes an attacker already has a copy of the stored verifier, which
        is itself a separate (and serious) failure.
        """
        if not self.enabled:
            return float("inf")
        rate = config.OFFLINE_RATE.get(self.storage_model, 1.0e4)
        if rate == float("inf"):
            return 0.0
        ks = self.keyspace()
        if ks <= 0:
            return float("inf")
        return (ks / 2.0) / rate

    def estimates(self) -> Dict[str, object]:
        ks = self.keyspace()
        online = self.online_estimate_seconds()
        offline = self.offline_estimate_seconds()
        return {
            "keyspace": ks,
            "keyspace_log10": round(math.log10(ks), 1) if ks > 0 else None,
            "online_seconds": online,
            "online_human": _humanise_seconds(online),
            "offline_seconds": offline,
            "offline_human": _humanise_seconds(offline),
            "storage_model": self.storage_model,
        }

    def to_dict(self) -> dict:
        d = asdict(self)
        d["estimates"] = self.estimates()
        return d


@dataclass
class PinMechanism(AuthMechanism):
    kind: str = "pin"
    length: int = 6
    allows_common_pins: bool = False      # e.g. 0000, 1234 not blocked
    label: str = "Numeric PIN"

    def keyspace(self) -> int:
        return 10 ** max(self.length, 0)


@dataclass
class PasswordMechanism(AuthMechanism):
    kind: str = "password"
    min_length: int = 8
    requires_mixed_charset: bool = True   # letters + digits (+ symbols)
    blocklist_common: bool = True         # common passwords rejected
    label: str = "Alphanumeric password"

    def keyspace(self) -> int:
        # Illustrative charset size based on required complexity.
        charset = 10 + 26 + 26  # digits + lower + upper
        if self.requires_mixed_charset:
            charset += 30        # symbols
        else:
            charset = 10 + 26    # assume lowercase + digits if not enforced
        return charset ** max(self.min_length, 1)


@dataclass
class PatternMechanism(AuthMechanism):
    kind: str = "pattern"
    grid_size: int = 3                    # NxN grid (Android default 3)
    min_nodes: int = 4
    label: str = "Swipe pattern"

    def keyspace(self) -> int:
        """Count valid Android-style patterns.

        Models the real constraints: no node reused, and a move between two
        nodes may require an intermediate node to already be visited. This is
        a well-studied public combinatorial figure (e.g. ~389,112 patterns on
        a 3x3 grid using 4+ nodes). Pure maths over the simulated config.
        """
        n = self.grid_size
        total_nodes = n * n
        coords = [(r, c) for r in range(n) for c in range(n)]

        def midpoint(a, b):
            (r1, c1), (r2, c2) = a, b
            if (r1 + r2) % 2 == 0 and (c1 + c2) % 2 == 0:
                return ((r1 + r2) // 2, (c1 + c2) // 2)
            return None

        count = 0

        def walk(current, visited):
            nonlocal count
            if len(visited) >= self.min_nodes:
                count += 1
            for nxt in coords:
                if nxt in visited:
                    continue
                mid = midpoint(current, nxt)
                if mid is not None and mid not in visited:
                    continue  # must cross an unvisited node -> illegal move
                visited.add(nxt)
                walk(nxt, visited)
                visited.discard(nxt)

        if total_nodes > 16:
            # Guard against runaway recursion on exotic grids.
            return 0
        for start in coords:
            walk(start, {start})
        return count


@dataclass
class BiometricMechanism(AuthMechanism):
    kind: str = "biometric"
    modality: str = "face"                # "face" or "fingerprint"
    presentation_attack_detection: bool = True   # liveness / anti-spoof
    secure_enclave_bound: bool = True     # template + key in secure hardware
    # The credential biometrics fall back to; drives inherited risk.
    fallback_kind: str = "pin"
    # FAR = false accept rate (chance a random stranger is accepted).
    false_accept_rate: float = 1.0 / 1_000_000
    label: str = "Biometric unlock"

    def keyspace(self) -> int:
        # Biometrics don't have a keyspace in the same sense; approximate the
        # effective strength as 1 / FAR for the online estimate.
        if self.false_accept_rate <= 0:
            return 0
        return int(1.0 / self.false_accept_rate)

    def offline_estimate_seconds(self) -> float:
        # Biometric templates are not "guessed" offline like a PIN; the risk is
        # presentation attacks and template extraction, assessed by rules, not
        # by this number.
        return float("inf")


# ---------------------------------------------------------------------------
# (De)serialisation helper.
# ---------------------------------------------------------------------------

_KIND_MAP = {
    "pin": PinMechanism,
    "password": PasswordMechanism,
    "pattern": PatternMechanism,
    "biometric": BiometricMechanism,
}


def mechanism_from_dict(data: dict) -> AuthMechanism:
    data = dict(data)
    data.pop("estimates", None)  # computed, not an input field
    kind = (data.get("kind") or "generic").lower()
    cls = _KIND_MAP.get(kind, AuthMechanism)
    known = set(cls.__dataclass_fields__)
    kwargs = {k: v for k, v in data.items() if k in known}
    return cls(**kwargs)
