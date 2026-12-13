"""Core simulation and assessment engine for AuthSim."""

from .authorization import AuthorizationManager, AuthorizationRecord, AuthorizationError
from .devices import VirtualDevice
from .mechanisms import (
    PinMechanism,
    PasswordMechanism,
    PatternMechanism,
    BiometricMechanism,
)
from .engine import VulnerabilityEngine, Finding, AssessmentResult
from . import scenarios

__all__ = [
    "AuthorizationManager",
    "AuthorizationRecord",
    "AuthorizationError",
    "VirtualDevice",
    "PinMechanism",
    "PasswordMechanism",
    "PatternMechanism",
    "BiometricMechanism",
    "VulnerabilityEngine",
    "Finding",
    "AssessmentResult",
    "scenarios",
]
