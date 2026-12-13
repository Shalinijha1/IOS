"""Explicit authorization gate.

Responsible security work begins with authorization. Even though AuthSim only
ever touches *simulated* devices, the framework enforces an explicit
authorization step before any assessment can run. This both:

  1. models the real-world process (you must have written permission to test),
     making the framework a teaching tool for that process; and
  2. acts as a hard guard so the engine refuses to run against anything that
     is described as a real / production device.

The gate is intentionally conservative: if a caller declares a target that is
not clearly simulated or an explicitly-authorised test device, it is refused.
"""

from __future__ import annotations

import datetime as _dt
import uuid
from dataclasses import dataclass, field, asdict
from typing import Optional


class AuthorizationError(RuntimeError):
    """Raised when an assessment is attempted without valid authorization."""


# Target classes AuthSim will operate on. All are non-production.
ALLOWED_TARGET_TYPES = {
    "simulated": "A fully synthetic device modelled inside AuthSim.",
    "emulator": "An Android/iOS emulator or virtual device image.",
    "lab-test-device": "A dedicated, wiped lab device you own and control.",
}

# Phrases that indicate someone is trying to point this at a real person's
# phone. Presence of any of these in the free-text target description blocks
# authorization outright.
_BLOCKED_HINTS = (
    "my wife", "my husband", "my girlfriend", "my boyfriend", "my ex",
    "someone else", "her phone", "his phone", "their phone", "stolen",
    "found phone", "locked out of my", "forgot my passcode", "without permission",
    "real victim", "target's personal",
)


@dataclass
class AuthorizationRecord:
    """A record that an authorised person approved a scope of testing."""

    scope: str                      # what is in scope (e.g. "lab Android 14 VM")
    authorized_by: str              # who signed off (name / role)
    target_type: str                # one of ALLOWED_TARGET_TYPES
    target_description: str = ""     # free text about the target
    confirmed: bool = False          # explicit "I am authorised" confirmation
    token: str = field(default_factory=lambda: uuid.uuid4().hex)
    created_utc: str = field(
        default_factory=lambda: _dt.datetime.now(_dt.timezone.utc).isoformat()
    )

    def to_dict(self) -> dict:
        return asdict(self)


class AuthorizationManager:
    """Validates and holds the active authorization for a session."""

    def __init__(self) -> None:
        self._record: Optional[AuthorizationRecord] = None

    @property
    def record(self) -> Optional[AuthorizationRecord]:
        return self._record

    @property
    def is_authorized(self) -> bool:
        return self._record is not None

    def authorize(
        self,
        *,
        scope: str,
        authorized_by: str,
        target_type: str,
        target_description: str = "",
        confirmed: bool = False,
    ) -> AuthorizationRecord:
        """Validate and store an authorization record.

        Raises AuthorizationError if the request is incomplete, unconfirmed,
        or points at anything that is not clearly a simulated / authorised
        test target.
        """
        scope = (scope or "").strip()
        authorized_by = (authorized_by or "").strip()
        target_type = (target_type or "").strip().lower()
        target_description = (target_description or "").strip()

        if not confirmed:
            raise AuthorizationError(
                "Authorization not confirmed. You must explicitly confirm that "
                "you are authorised to assess the stated target."
            )
        if not scope:
            raise AuthorizationError("A test scope is required.")
        if not authorized_by:
            raise AuthorizationError("The authorising party must be named.")
        if target_type not in ALLOWED_TARGET_TYPES:
            raise AuthorizationError(
                "Target type must be one of: "
                + ", ".join(sorted(ALLOWED_TARGET_TYPES))
                + ". AuthSim only operates on simulated or explicitly "
                "authorised lab targets."
            )

        haystack = f"{scope} {target_description}".lower()
        for hint in _BLOCKED_HINTS:
            if hint in haystack:
                raise AuthorizationError(
                    "Refused: the described target appears to be a real or "
                    "third-party device. AuthSim is a simulation-only, "
                    "educational tool and will not assist with accessing a "
                    "device you are not clearly authorised to test."
                )

        record = AuthorizationRecord(
            scope=scope,
            authorized_by=authorized_by,
            target_type=target_type,
            target_description=target_description,
            confirmed=True,
        )
        self._record = record
        return record

    def require(self) -> AuthorizationRecord:
        """Return the active record or raise if none is present."""
        if self._record is None:
            raise AuthorizationError(
                "No active authorization. Call authorize(...) before running "
                "an assessment."
            )
        return self._record

    def revoke(self) -> None:
        self._record = None
