"""Educational reference: how Android and iOS lock-screen security works.

This is descriptive background material for the dashboard and reports. It
explains the defensive architecture so users understand *why* the engine's
checks matter. It contains no exploit information.
"""

from __future__ import annotations

from typing import Dict, List


ANDROID_ARCHITECTURE: Dict[str, object] = {
    "platform": "Android",
    "overview": (
        "Android protects the lock screen with a layered design: the user "
        "credential is combined with hardware-held secrets so that both the "
        "credential and the device are required to derive the keys that "
        "decrypt user data."
    ),
    "components": [
        {
            "name": "Trusted Execution Environment (TEE) / StrongBox",
            "role": (
                "A secure area of the main processor (TEE) or a dedicated "
                "secure chip (StrongBox) that stores keys and enforces rate "
                "limits outside the reach of the normal OS."
            ),
        },
        {
            "name": "Gatekeeper",
            "role": (
                "Runs in the TEE to verify PIN/password/pattern. It throttles "
                "attempts in hardware, so guessing cannot be sped up by "
                "attacking the OS."
            ),
        },
        {
            "name": "Weaver (on supported devices)",
            "role": (
                "Stores secret tokens in tamper-resistant storage with "
                "hardware-enforced throttling, strengthening resistance to "
                "offline attacks."
            ),
        },
        {
            "name": "Keystore / KeyMint",
            "role": (
                "Hardware-backed key management. Keys can be bound to user "
                "authentication so they are only usable after a successful "
                "unlock."
            ),
        },
        {
            "name": "File-Based Encryption (FBE)",
            "role": (
                "Encrypts files with keys tied to the user credential, so data "
                "stays protected until the correct credential is entered."
            ),
        },
        {
            "name": "BiometricPrompt / BiometricManager",
            "role": (
                "Standard APIs for biometric auth with defined strength "
                "classes; strong biometrics can gate hardware-backed keys."
            ),
        },
    ],
    "credential_flow": [
        "User enters PIN/password/pattern at the lock screen.",
        "Gatekeeper (in the TEE) verifies it against a hardware-held secret.",
        "Hardware enforces escalating delays / lockout on failures.",
        "On success, keys bound to authentication are released by Keystore.",
        "FBE keys are derived and user data becomes readable.",
    ],
    "why_it_resists_brute_force": (
        "Because verification and throttling happen in secure hardware, an "
        "attacker cannot simply copy the stored verifier and guess it at full "
        "speed on a PC; each attempt must go through the rate-limited secure "
        "element."
    ),
}


IOS_ARCHITECTURE: Dict[str, object] = {
    "platform": "iOS / iPadOS",
    "overview": (
        "iOS ties the passcode to a dedicated security subsystem (the Secure "
        "Enclave). The passcode is entangled with a hardware UID that never "
        "leaves the chip, so decryption keys can only be derived on that exact "
        "device, at a hardware-limited rate."
    ),
    "components": [
        {
            "name": "Secure Enclave (SEP)",
            "role": (
                "A separate, isolated processor with its own secure boot and "
                "memory. It handles passcode verification, key derivation and "
                "biometric matching."
            ),
        },
        {
            "name": "Hardware UID & key entanglement",
            "role": (
                "A per-device key fused into the hardware is mixed with the "
                "passcode so keys are bound to that one device."
            ),
        },
        {
            "name": "Data Protection classes",
            "role": (
                "Files are assigned protection classes; many keys are wrapped "
                "by a passcode-derived key and are unavailable until first "
                "unlock."
            ),
        },
        {
            "name": "Escalating passcode delays",
            "role": (
                "The Secure Enclave enforces growing delays between failed "
                "attempts, and optionally wipes after 10 failures (Erase "
                "Data)."
            ),
        },
        {
            "name": "Face ID / Touch ID",
            "role": (
                "Biometric data is converted to a mathematical template stored "
                "only in the Secure Enclave; it gates access to keys but the "
                "passcode remains the fallback and is required after reboot, "
                "timeouts and other events."
            ),
        },
        {
            "name": "Effaceable Storage",
            "role": (
                "A region used to store keys that can be wiped quickly, "
                "enabling near-instant cryptographic erase."
            ),
        },
    ],
    "credential_flow": [
        "User enters the passcode.",
        "The Secure Enclave entangles it with the hardware UID.",
        "Hardware enforces escalating delays on failures.",
        "On success, the class keys protecting user data are unwrapped.",
        "Biometrics, when enabled, release these keys for convenience but the "
        "passcode remains the root of trust.",
    ],
    "why_it_resists_brute_force": (
        "Key derivation is locked to the Secure Enclave and the device's "
        "hardware UID, with hardware-enforced delays, so offline guessing on "
        "other hardware is not possible and on-device guessing is slow and "
        "optionally self-wiping."
    ),
}


def get_architecture(platform: str) -> Dict[str, object]:
    p = (platform or "").strip().lower()
    if p in ("ios", "ipados", "apple"):
        return IOS_ARCHITECTURE
    return ANDROID_ARCHITECTURE


def all_architectures() -> List[Dict[str, object]]:
    return [ANDROID_ARCHITECTURE, IOS_ARCHITECTURE]
