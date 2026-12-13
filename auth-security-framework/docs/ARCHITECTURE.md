# Framework Architecture

AuthSim is deliberately modular so it can grow as a research sandbox. This page
describes how the pieces fit together.

## High-level flow

```
         ┌──────────────┐
         │  Dashboard   │  (browser SPA: HTML/CSS/JS)
         │  or  CLI     │
         └──────┬───────┘
                │  JSON API / function calls
         ┌──────▼───────────────────────────────┐
         │          Authorization gate           │  core/authorization.py
         │  (refuses anything but sim/lab targets)│
         └──────┬───────────────────────────────┘
                │ authorized
         ┌──────▼───────┐    ┌─────────────────┐
         │ VirtualDevice│───►│ VulnerabilityEngine │  core/engine.py
         │  + Mechanisms│    │  runs all checks     │
         └──────────────┘    └────────┬────────────┘
           core/devices.py            │ findings + score
           core/mechanisms.py         ▼
                              ┌─────────────────┐
                              │   Reporting     │  core/reporting.py
                              │ JSON / MD / HTML │
                              └─────────────────┘
                              + diagnostic logs (core/logs.py)
```

## Modules

### `authsim/config.py`
Framework metadata and the illustrative modelling constants (guess rates,
severity weights). These constants drive the *educational* estimates only.

### `authsim/core/authorization.py`
`AuthorizationManager` validates and stores an `AuthorizationRecord`. It refuses
any target that is not `simulated`, `emulator`, or `lab-test-device`, and blocks
free-text that describes a real or third-party device. Nothing downstream runs
until authorization is granted.

### `authsim/core/devices.py`
`VirtualDevice` is a dataclass describing a synthetic phone: platform, OS
version, encryption/keystore flags, auto-lock, patch age, attack-surface
toggles, and a list of mechanisms. It serialises to/from plain dicts.

### `authsim/core/mechanisms.py`
One class per credential type — `PinMechanism`, `PasswordMechanism`,
`PatternMechanism`, `BiometricMechanism` — each carrying its configuration and
able to compute its own keyspace and illustrative guessing-time estimates. The
pattern keyspace is computed with the real Android move rules (no node reuse;
you cannot skip an unvisited node).

### `authsim/core/engine.py`
`VulnerabilityEngine` holds a catalogue of **checks**. Each check reads the
synthetic configuration and emits `Finding` objects (severity, category,
description, evidence, recommendation, references). The engine aggregates them
into an `AssessmentResult` with a 0–100 score and a letter grade.

Checks are plain methods, so adding one is easy:

```python
def _check_my_rule(self, d: VirtualDevice) -> List[Finding]:
    if d.some_setting_ok:
        return []
    return [Finding(id=self._fid(), title="...", severity="high",
                    category="...", description="...", evidence="...",
                    recommendation="...", references=reference_for("..."))]
```

then register it in `self._device_checks` in `__init__`.

### `authsim/core/scenarios.py`
Ready-made `VirtualDevice` builders (vulnerable, baseline, hardened) so there is
always something to assess and compare — the WebGoat/DVWA pattern.

### `authsim/core/reporting.py`
Renders an `AssessmentResult` to JSON, Markdown, or a self-contained HTML page,
and can write it to the `workspace/reports` folder.

### `authsim/core/logs.py`
Sets up console + file logging and appends a one-line JSON record per
assessment to `workspace/logs/assessments.jsonl` for auditability.

### `authsim/knowledge/`
- `architecture.py` — structured, descriptive background on how Android and iOS
  lock-screen security works (for the dashboard and learning).
- `mitigations.py` — maps finding categories to fixes and public references
  (NIST SP 800-63B, OWASP MASVS, platform security guides).

### `authsim/server/`
A standard-library `http.server` that serves the single-page dashboard
(`static/`) and a small JSON API (`/api/...`). No web framework is required.

### `authsim/cli.py` and `run.py`
A command-line entry point and a one-step launcher for the dashboard.

## Design principles

1. **Simulation only.** No module has any code path that reaches real hardware,
   real credentials, or a real unlock attempt.
2. **No third-party dependencies.** Standard library only, so it runs anywhere
   Python runs and is easy to audit.
3. **Checks are data + small functions.** Easy to read, extend, and test.
4. **Authorization first.** The gate is a real guard and a teaching artifact.
