"""Diagnostic logging for assessment runs.

Writes structured, timestamped diagnostic logs to the workspace log directory.
Logs record what the framework did (which checks ran, what was found) so a run
is auditable. They contain only synthetic configuration data.
"""

from __future__ import annotations

import json
import logging
import os
import datetime as _dt
from typing import Optional

from .. import config

_LOGGER_NAME = "authsim"
_configured = False


def _ensure_dirs() -> None:
    os.makedirs(config.LOG_DIR, exist_ok=True)


def get_logger() -> logging.Logger:
    global _configured
    logger = logging.getLogger(_LOGGER_NAME)
    if _configured:
        return logger

    _ensure_dirs()
    logger.setLevel(logging.DEBUG)

    fmt = logging.Formatter(
        "%(asctime)s | %(levelname)-7s | %(message)s",
        datefmt="%Y-%m-%dT%H:%M:%S",
    )

    console = logging.StreamHandler()
    console.setLevel(logging.INFO)
    console.setFormatter(fmt)
    logger.addHandler(console)

    logfile = os.path.join(config.LOG_DIR, "authsim.log")
    fileh = logging.FileHandler(logfile, encoding="utf-8")
    fileh.setLevel(logging.DEBUG)
    fileh.setFormatter(fmt)
    logger.addHandler(fileh)

    _configured = True
    logger.debug("Logging initialised; log file at %s", logfile)
    return logger


def log_assessment(result_dict: dict) -> Optional[str]:
    """Append a machine-readable record of an assessment to a JSONL diary.

    Returns the path written, or None on failure.
    """
    try:
        _ensure_dirs()
        diary = os.path.join(config.LOG_DIR, "assessments.jsonl")
        record = {
            "ts": _dt.datetime.now(_dt.timezone.utc).isoformat(),
            "device": result_dict.get("device", {}).get("name"),
            "platform": result_dict.get("device", {}).get("platform"),
            "score": result_dict.get("score"),
            "grade": result_dict.get("grade"),
            "summary": result_dict.get("summary"),
            "finding_count": len(result_dict.get("findings", [])),
        }
        with open(diary, "a", encoding="utf-8") as fh:
            fh.write(json.dumps(record) + "\n")
        return diary
    except OSError:
        return None
