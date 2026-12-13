#!/usr/bin/env python3
"""One-step launcher for the AuthSim dashboard.

Run this file to start the local web dashboard and open it in your browser:

    python run.py

Everything AuthSim does is a simulation. It never touches a real device.
"""

import os
import sys

# Make sure the package is importable when run from this folder.
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from authsim import config  # noqa: E402
from authsim.server import run_server  # noqa: E402


def main():
    host = os.environ.get("AUTHSIM_HOST", config.DEFAULT_HOST)
    port = int(os.environ.get("AUTHSIM_PORT", str(config.DEFAULT_PORT)))
    print("=" * 64)
    print(f" {config.FRAMEWORK_NAME} {config.VERSION} — {config.TAGLINE}")
    print(" Simulation only. No real device is ever accessed.")
    print("=" * 64)
    run_server(host=host, port=port, open_browser=True)


if __name__ == "__main__":
    main()
