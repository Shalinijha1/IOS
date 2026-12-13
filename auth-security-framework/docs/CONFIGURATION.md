# Configuration & Custom Devices

Everything you configure in AuthSim describes a **simulated** device. None of
these settings touch real hardware.

## Environment variables

| Variable | What it does | Default |
|---|---|---|
| `AUTHSIM_HOST` | Address the dashboard listens on | `127.0.0.1` |
| `AUTHSIM_PORT` | Port the dashboard listens on | `8733` |
| `AUTHSIM_DATA_DIR` | Where logs and reports are written | `workspace/` |

Set one in PowerShell before starting, for example:

```powershell
$env:AUTHSIM_PORT = "9000"
python run.py
```

## Building a custom simulated device (dashboard)

On the **Assessment** tab, after authorizing, open **Build a custom device**.
You can set:

- **Device name / platform / OS version** — labels for the report.
- **Auto-lock (seconds)** — how long before the screen locks when idle.
- **Security patch age (days)** — how far behind on patches the device is.
- **Credential type** — PIN, password, or pattern.
- **Length / minimum length / minimum nodes** — the strength of the credential.
- **Credential storage** — how the verifier is stored (see below).
- **Checkboxes** — encryption, hardware keystore, rate limiting, lockout,
  lock-screen notifications, USB debugging, and whether to add a biometric.

Click **Assess custom device** to run the checks.

### Storage models (worst to best)

| Value | Meaning |
|---|---|
| `plaintext` | The secret is stored as-is. Catastrophic. |
| `reversible` | Encrypted with a recoverable key. Bad. |
| `fast_hash_unsalted` | Raw fast hash, no salt. Vulnerable to precomputation. |
| `fast_hash_salted` | Salted fast hash. Still fast to brute force. |
| `slow_kdf` | A tuned, slow KDF (Argon2/scrypt/PBKDF2). Good. |
| `hardware_backed` | Key bound to a secure element with throttling. Best. |

## Building a device in Python

The framework is a library too. You can script assessments:

```python
from authsim.core.authorization import AuthorizationManager
from authsim.core.devices import VirtualDevice
from authsim.core.mechanisms import PinMechanism, BiometricMechanism
from authsim.core.engine import VulnerabilityEngine
from authsim.core import reporting

# 1. Authorize (simulation gate).
auth = AuthorizationManager()
auth.authorize(scope="my lab VM", authorized_by="me",
               target_type="simulated", confirmed=True)

# 2. Describe a simulated device.
device = VirtualDevice(name="Test phone", platform="android",
                       os_version="Android 14")
device.add_mechanism(PinMechanism(length=6, rate_limited=True,
                                   lockout_enabled=True,
                                   storage_model="hardware_backed"))
device.add_mechanism(BiometricMechanism(modality="fingerprint"))

# 3. Assess and report.
result = VulnerabilityEngine().assess(device, authorization=auth.record.to_dict())
print(f"Score: {result.score}/100 ({result.grade})")
path = reporting.save_report(result, fmt="html")
print("Report:", path)
```

## Loading/saving device definitions as JSON

`VirtualDevice.to_dict()` and `VirtualDevice.from_dict()` round-trip a device to
plain data, so you can keep a library of simulated profiles in `.json` files and
load them in your own scripts.
