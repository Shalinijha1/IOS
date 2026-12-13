"""Framework-wide configuration constants.

Everything here is static metadata and illustrative modelling parameters.
None of these values are used to attack anything; they drive the simulation
and the educational risk estimates only.
"""

from __future__ import annotations

import os

FRAMEWORK_NAME = "AuthSim"
VERSION = "1.0.0"
TAGLINE = "Mobile Authentication Security Assessment (simulation only)"

# Default host/port for the local dashboard.
DEFAULT_HOST = "127.0.0.1"
DEFAULT_PORT = 8733

# Where logs and generated reports are written (relative to the project root,
# unless AUTHSIM_DATA_DIR is set).
_DATA_DIR = os.environ.get("AUTHSIM_DATA_DIR")
if _DATA_DIR:
    DATA_DIR = os.path.abspath(_DATA_DIR)
else:
    DATA_DIR = os.path.abspath(
        os.path.join(os.path.dirname(__file__), os.pardir, "workspace")
    )

LOG_DIR = os.path.join(DATA_DIR, "logs")
REPORT_DIR = os.path.join(DATA_DIR, "reports")

# ---------------------------------------------------------------------------
# Illustrative modelling parameters.
#
# These are ROUGH, PUBLIC, ORDER-OF-MAGNITUDE figures used only to illustrate
# *why* a given configuration is strong or weak (e.g. "a 4-digit PIN with no
# rate limiting is weak"). They are deliberately approximate and are never used
# to attack a real device. They operate purely on the simulated config.
# ---------------------------------------------------------------------------

# Approx. attempts/second an *online* guesser gets against an interactive lock
# screen when NO rate limiting or lockout is enforced. Real hardware is far
# slower; this is a worst-case teaching figure.
ONLINE_GUESS_RATE_NO_LIMIT = 10.0

# Approx. guesses/second for an *offline* attack against stored material,
# used only to contrast weak vs strong storage. Illustrative public figures:
#   - plaintext/reversible:    effectively instant
#   - unsalted fast hash:      very high (GPU-class)
#   - strong KDF, no HW:       deliberately slow
#   - hardware-backed:         throttled by a secure element (see note)
OFFLINE_RATE = {
    "plaintext": float("inf"),
    "reversible": float("inf"),
    "fast_hash_unsalted": 1.0e10,   # e.g. a single modern GPU on a raw hash
    "fast_hash_salted": 1.0e10,     # salting stops precomputation, not speed
    "slow_kdf": 1.0e4,              # a tuned password-hashing KDF
    "hardware_backed": 10.0,        # throttled by a secure element's rate limit
}

# Human-friendly severity ordering (worst first).
SEVERITY_ORDER = ["critical", "high", "medium", "low", "info"]

# Points deducted from a 100-point baseline per finding, by severity.
SEVERITY_WEIGHTS = {
    "critical": 35,
    "high": 20,
    "medium": 10,
    "low": 4,
    "info": 0,
}
