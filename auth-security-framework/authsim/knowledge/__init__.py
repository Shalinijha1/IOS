"""Educational knowledge base: platform architecture and mitigations."""

from .mitigations import reference_for, MITIGATIONS
from .architecture import ANDROID_ARCHITECTURE, IOS_ARCHITECTURE, get_architecture

__all__ = [
    "reference_for",
    "MITIGATIONS",
    "ANDROID_ARCHITECTURE",
    "IOS_ARCHITECTURE",
    "get_architecture",
]
