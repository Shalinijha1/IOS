# AuthSim — Mobile Authentication Security Assessment Framework

**A simulation-only, educational tool for studying how smartphone lock screens
(Android and iOS) stay secure — and what makes a configuration weak.**

AuthSim models *virtual* devices and their authentication settings (PIN,
password, pattern, biometric), checks those settings against published security
best practice, explains the underlying architecture, and produces reports and
mitigation advice.

It is built in the same spirit as [OWASP WebGoat](https://owasp.org/www-project-webgoat/)
and [DVWA](https://github.com/digininja/DVWA): a safe, intentionally-vulnerable
teaching sandbox.

---

## ⚠️ Scope — please read first

AuthSim is a **closed-world simulation**. Everything in it is synthetic.

**What it does**
- Models virtual Android/iOS devices and credential settings.
- Runs configuration checks and scores the security posture.
- Explains how Gatekeeper, the Secure Enclave, Keystore, etc. protect you.
- Generates diagnostic logs and vulnerability reports.

**What it does NOT do, and is not designed to do**
- It never unlocks, bypasses, or brute-forces a real device.
- It never reads, extracts, or changes anyone's real PIN, password, pattern,
  or biometric data.
- It does not drive attacks over USB/ADB and does not spoof biometrics.

Use it only on simulated or clearly-authorized lab targets. See
[`docs/RESPONSIBLE_USE.md`](docs/RESPONSIBLE_USE.md).

---

## What you need

- **Python 3.8 or newer.** Nothing else — AuthSim uses only the Python
  standard library, so there is nothing to `pip install`.

To check whether you already have Python, open **Windows PowerShell** and run:

```powershell
python --version
```

If that prints a version number (3.8 or higher), you are ready. If not, install
Python from the Microsoft Store or from python.org, then try again.

---

## Run it (the easy way: the dashboard)

1. Open **Windows PowerShell**.

2. Go into this folder:

```powershell
cd auth-security-framework
```

3. Start the dashboard:

```powershell
python run.py
```

4. Your web browser opens automatically at `http://127.0.0.1:8733`.
   (If it doesn't, open that address in your browser yourself.)

5. In the page: fill in the short **authorization** box and tick the confirm
   box, click **Authorize**, then click any **simulated device** to assess it.

6. To stop the tool, go back to PowerShell and press **Ctrl + C**.

---

## Run it from the command line (optional)

List the built-in simulated devices:

```powershell
python -m authsim.cli scenarios
```

Assess one of them (the `--i-am-authorized` flag is the command-line version of
ticking the confirm box):

```powershell
python -m authsim.cli assess --scenario legacy-android --i-am-authorized
```

Save a full HTML report for a hardened iPhone:

```powershell
python -m authsim.cli assess --scenario hardened-ios --format html --save --i-am-authorized
```

Reports and logs are written to the `workspace\` folder.

---

## The built-in scenarios

| id | Platform | Kind | What it shows |
|---|---|---|---|
| `legacy-android` | Android | vulnerable | Old, unpatched, 4-digit PIN, no lockout |
| `default-android` | Android | baseline | A typical modern Android |
| `hardened-android` | Android | hardened | Best-practice Android |
| `default-ios` | iOS | baseline | A typical modern iPhone |
| `hardened-ios` | iOS | hardened | Best-practice iPhone |
| `pattern-demo` | Android | vulnerable | A weak swipe pattern |

Compare a *vulnerable* and a *hardened* scenario to see the difference the
settings make.

---

## How it is organised (modular, for future research)

```
auth-security-framework/
├─ run.py                     One-step launcher for the dashboard
├─ authsim/
│  ├─ config.py               Settings and modelling constants
│  ├─ cli.py                  Command-line interface
│  ├─ core/
│  │  ├─ authorization.py     The "are you authorized?" gate
│  │  ├─ devices.py           Virtual device model
│  │  ├─ mechanisms.py        PIN / password / pattern / biometric models
│  │  ├─ engine.py            The vulnerability check engine
│  │  ├─ scenarios.py         Ready-made simulated devices
│  │  ├─ reporting.py         JSON / Markdown / HTML reports
│  │  └─ logs.py              Diagnostic logging
│  ├─ knowledge/
│  │  ├─ architecture.py      How Android & iOS lock screens work
│  │  └─ mitigations.py       Fixes and references
│  └─ server/                 The web dashboard (standard-library server)
├─ docs/                      Full documentation
└─ tests/                     Automated tests
```

To add a new check, add a method to `VulnerabilityEngine` in
`authsim/core/engine.py`. To add a new credential type, add a class in
`authsim/core/mechanisms.py`. See [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).

---

## Documentation

- [`docs/INSTALL.md`](docs/INSTALL.md) — install and run, step by step
- [`docs/CONFIGURATION.md`](docs/CONFIGURATION.md) — options and custom devices
- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) — how the framework is built
- [`docs/METHODOLOGY.md`](docs/METHODOLOGY.md) — what the checks mean
- [`docs/RESPONSIBLE_USE.md`](docs/RESPONSIBLE_USE.md) — the rules of the road

---

## Tests

```powershell
python -m unittest discover -s tests
```

---

*Part of the Nexora project. Simulation only — no real device is ever accessed.*
