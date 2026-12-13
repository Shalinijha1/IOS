"""Tests for the AuthSim assessment engine.

Run with:  python -m unittest discover -s tests   (from the project folder)
or:        python -m pytest   (if pytest is installed)
"""

import os
import sys
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), os.pardir))

from authsim.core import scenarios
from authsim.core.authorization import AuthorizationManager, AuthorizationError
from authsim.core.engine import VulnerabilityEngine
from authsim.core.devices import VirtualDevice
from authsim.core.mechanisms import PinMechanism, PatternMechanism


class AuthorizationTests(unittest.TestCase):
    def setUp(self):
        self.mgr = AuthorizationManager()

    def test_requires_confirmation(self):
        with self.assertRaises(AuthorizationError):
            self.mgr.authorize(scope="lab", authorized_by="me",
                               target_type="simulated", confirmed=False)

    def test_rejects_real_device_hints(self):
        with self.assertRaises(AuthorizationError):
            self.mgr.authorize(scope="unlock my wife's phone",
                               authorized_by="me", target_type="simulated",
                               confirmed=True)

    def test_rejects_unknown_target_type(self):
        with self.assertRaises(AuthorizationError):
            self.mgr.authorize(scope="x", authorized_by="me",
                               target_type="production-phone", confirmed=True)

    def test_accepts_valid(self):
        rec = self.mgr.authorize(scope="lab VM", authorized_by="me",
                                 target_type="simulated", confirmed=True)
        self.assertTrue(self.mgr.is_authorized)
        self.assertEqual(rec.target_type, "simulated")


class EngineTests(unittest.TestCase):
    def setUp(self):
        self.engine = VulnerabilityEngine()

    def test_legacy_is_worse_than_hardened(self):
        legacy = self.engine.assess(scenarios.build("legacy-android"))
        hardened = self.engine.assess(scenarios.build("hardened-ios"))
        self.assertLess(legacy.score, hardened.score)
        self.assertGreater(len(legacy.findings), 0)

    def test_legacy_flags_critical(self):
        res = self.engine.assess(scenarios.build("legacy-android"))
        sevs = {f.severity for f in res.findings}
        self.assertIn("critical", sevs)

    def test_hardened_ios_is_strong(self):
        res = self.engine.assess(scenarios.build("hardened-ios"))
        self.assertGreaterEqual(res.score, 75)

    def test_no_lockout_flags_rate_limiting(self):
        d = VirtualDevice(name="t", platform="android")
        d.add_mechanism(PinMechanism(length=4, rate_limited=False,
                                     lockout_enabled=False,
                                     storage_model="plaintext"))
        res = self.engine.assess(d)
        titles = [f.title for f in res.findings]
        self.assertTrue(any("rate limiting" in t.lower() for t in titles))
        self.assertTrue(any("recoverable form" in t.lower() for t in titles))

    def test_score_bounds(self):
        res = self.engine.assess(scenarios.build("legacy-android"))
        self.assertGreaterEqual(res.score, 0)
        self.assertLessEqual(res.score, 100)


class MechanismTests(unittest.TestCase):
    def test_pin_keyspace(self):
        self.assertEqual(PinMechanism(length=4).keyspace(), 10000)
        self.assertEqual(PinMechanism(length=6).keyspace(), 1000000)

    def test_pattern_keyspace_3x3(self):
        # Well-known public figure: 389112 patterns on a 3x3 grid, 4+ nodes.
        self.assertEqual(PatternMechanism(grid_size=3, min_nodes=4).keyspace(),
                         389112)

    def test_offline_estimate_plaintext_is_instant(self):
        m = PinMechanism(length=6, storage_model="plaintext")
        self.assertEqual(m.offline_estimate_seconds(), 0.0)


if __name__ == "__main__":
    unittest.main()
