"""Mitigation guidance and references, keyed by finding category.

References are to public, defensive standards and vendor security
documentation. They are provided for learning and remediation.
"""

from __future__ import annotations

from typing import Dict, List

# Short, stable reference labels. These point to well-known public guidance.
_REFS = {
    "nist-800-63b": "NIST SP 800-63B - Digital Identity Guidelines (Authentication)",
    "owasp-masvs-auth": "OWASP MASVS - Authentication & Session Management (MASVS-AUTH)",
    "owasp-masvs-storage": "OWASP MASVS - Storage (MASVS-STORAGE)",
    "owasp-masvs-crypto": "OWASP MASVS - Cryptography (MASVS-CRYPTO)",
    "android-security": "Android Platform Security / Authentication (source.android.com)",
    "android-keystore": "Android Keystore & StrongBox (developer.android.com)",
    "android-biometric": "Android Biometric authentication guidance (developer.android.com)",
    "apple-platform-security": "Apple Platform Security Guide (support.apple.com)",
    "fido-pad": "ISO/IEC 30107 - Biometric Presentation Attack Detection",
}

MITIGATIONS: Dict[str, Dict[str, object]] = {
    "lock-screen": {
        "summary": "Require and enforce a strong screen lock with short auto-lock.",
        "references": ["nist-800-63b", "owasp-masvs-auth",
                       "android-security", "apple-platform-security"],
    },
    "encryption": {
        "summary": "Ensure credential-bound storage encryption is enabled.",
        "references": ["owasp-masvs-storage", "android-security",
                       "apple-platform-security"],
    },
    "key-storage": {
        "summary": "Bind credential-derived keys to a secure element.",
        "references": ["android-keystore", "apple-platform-security",
                       "owasp-masvs-crypto"],
    },
    "rate-limiting": {
        "summary": "Enforce escalating delays and lockout on guessing.",
        "references": ["nist-800-63b", "owasp-masvs-auth",
                       "apple-platform-security"],
    },
    "storage": {
        "summary": "Store only a slow-KDF verifier; never a recoverable secret.",
        "references": ["owasp-masvs-storage", "owasp-masvs-crypto",
                       "nist-800-63b"],
    },
    "credential-strength": {
        "summary": "Require sufficient length/entropy and block common secrets.",
        "references": ["nist-800-63b", "owasp-masvs-auth"],
    },
    "biometric": {
        "summary": "Use hardware-bound biometrics with liveness and a strong fallback.",
        "references": ["android-biometric", "apple-platform-security",
                       "fido-pad", "owasp-masvs-auth"],
    },
    "attack-surface": {
        "summary": "Minimise exposed interfaces on a locked device.",
        "references": ["android-security", "apple-platform-security"],
    },
    "patching": {
        "summary": "Keep the OS supported and security-patched.",
        "references": ["android-security", "apple-platform-security"],
    },
    "privacy": {
        "summary": "Hide sensitive content on the lock screen.",
        "references": ["apple-platform-security", "android-security"],
    },
}


def reference_for(category: str) -> List[str]:
    """Return human-readable references for a finding category."""
    entry = MITIGATIONS.get(category)
    if not entry:
        return []
    return [_REFS.get(r, r) for r in entry.get("references", [])]


def mitigation_catalogue() -> Dict[str, Dict[str, object]]:
    """Return the full catalogue with references expanded, for the dashboard."""
    out = {}
    for cat, entry in MITIGATIONS.items():
        out[cat] = {
            "summary": entry["summary"],
            "references": [_REFS.get(r, r) for r in entry.get("references", [])],
        }
    return out
