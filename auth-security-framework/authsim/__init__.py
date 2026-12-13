"""
AuthSim - Mobile Authentication Security Assessment Framework
=============================================================

A simulation-only, educational framework for studying smartphone
lock-screen authentication security (Android and iOS).

AuthSim models *virtual* devices and their authentication configuration,
evaluates those configurations against published security best practices,
and produces diagnostic logs, vulnerability findings and mitigation reports.

IMPORTANT - SCOPE AND INTENT
----------------------------
AuthSim is a closed-world simulation, comparable to OWASP WebGoat or DVWA.
It does NOT, and is not designed to:

  * interact with, unlock, bypass or brute-force any real device;
  * read, extract or modify anyone's PIN, password, pattern or biometric data;
  * drive attacks over ADB/USB, spoof biometrics, or weaponise exploits.

Every "device", "credential" and "attack" in this framework is synthetic.
The goal is defensive: to teach how mobile authentication is designed and
what secure configuration looks like.

See docs/RESPONSIBLE_USE.md before use.
"""

from .config import VERSION, FRAMEWORK_NAME

__all__ = ["VERSION", "FRAMEWORK_NAME"]
__version__ = VERSION
