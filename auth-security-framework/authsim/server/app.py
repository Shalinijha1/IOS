"""A small, dependency-free web server for the AuthSim dashboard.

Uses only the Python standard library (http.server). It serves the static
single-page dashboard and a small JSON API that drives the simulation.

The server binds to localhost by default and is intended to be run locally by
a single user. The authorization gate is enforced in-process: assessments are
refused until an authorization record has been created this session.
"""

from __future__ import annotations

import json
import os
import threading
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse

from .. import config
from ..core.authorization import AuthorizationManager, AuthorizationError
from ..core.devices import VirtualDevice
from ..core.engine import VulnerabilityEngine
from ..core import scenarios, reporting
from ..core.logs import get_logger, log_assessment
from ..knowledge.architecture import all_architectures
from ..knowledge.mitigations import mitigation_catalogue

_STATIC_DIR = os.path.join(os.path.dirname(__file__), "static")

# Shared, process-wide state for this local single-user tool.
_AUTH = AuthorizationManager()
_ENGINE = VulnerabilityEngine()
_LOG = get_logger()

_CONTENT_TYPES = {
    ".html": "text/html; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".js": "application/javascript; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".svg": "image/svg+xml",
}


class Handler(BaseHTTPRequestHandler):
    server_version = f"{config.FRAMEWORK_NAME}/{config.VERSION}"

    # -- logging ------------------------------------------------------------
    def log_message(self, fmt, *args):  # route http logs into our logger
        _LOG.debug("http %s - %s", self.address_string(), fmt % args)

    # -- helpers ------------------------------------------------------------
    def _send_json(self, obj, status=200):
        body = json.dumps(obj, default=str).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def _read_json(self):
        length = int(self.headers.get("Content-Length", 0) or 0)
        if length <= 0:
            return {}
        raw = self.rfile.read(length)
        try:
            return json.loads(raw.decode("utf-8"))
        except (ValueError, UnicodeDecodeError):
            return {}

    def _send_static(self, path):
        # Resolve within static dir only (no traversal).
        rel = path.lstrip("/")
        if rel in ("", "/"):
            rel = "index.html"
        full = os.path.normpath(os.path.join(_STATIC_DIR, rel))
        if not full.startswith(_STATIC_DIR) or not os.path.isfile(full):
            self.send_error(404, "Not found")
            return
        ext = os.path.splitext(full)[1].lower()
        ctype = _CONTENT_TYPES.get(ext, "application/octet-stream")
        with open(full, "rb") as fh:
            body = fh.read()
        self.send_response(200)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    # -- routes -------------------------------------------------------------
    def do_GET(self):
        route = urlparse(self.path).path
        if route == "/api/health":
            return self._send_json({
                "name": config.FRAMEWORK_NAME,
                "version": config.VERSION,
                "authorized": _AUTH.is_authorized,
            })
        if route == "/api/scenarios":
            return self._send_json({"scenarios": scenarios.list_scenarios()})
        if route == "/api/knowledge":
            return self._send_json({
                "architectures": all_architectures(),
                "mitigations": mitigation_catalogue(),
            })
        if route == "/api/auth/status":
            rec = _AUTH.record
            return self._send_json({
                "authorized": _AUTH.is_authorized,
                "record": rec.to_dict() if rec else None,
            })
        if route.startswith("/api/"):
            return self._send_json({"error": "Unknown endpoint"}, 404)
        return self._send_static(route)

    def do_POST(self):
        route = urlparse(self.path).path
        if route == "/api/authorize":
            return self._handle_authorize()
        if route == "/api/revoke":
            _AUTH.revoke()
            _LOG.info("Authorization revoked.")
            return self._send_json({"authorized": False})
        if route == "/api/assess":
            return self._handle_assess()
        if route == "/api/report":
            return self._handle_report()
        return self._send_json({"error": "Unknown endpoint"}, 404)

    # -- handlers -----------------------------------------------------------
    def _handle_authorize(self):
        data = self._read_json()
        try:
            rec = _AUTH.authorize(
                scope=data.get("scope", ""),
                authorized_by=data.get("authorized_by", ""),
                target_type=data.get("target_type", ""),
                target_description=data.get("target_description", ""),
                confirmed=bool(data.get("confirmed", False)),
            )
        except AuthorizationError as exc:
            _LOG.warning("Authorization refused: %s", exc)
            return self._send_json({"error": str(exc)}, 400)
        _LOG.info("Authorization granted by '%s' for scope '%s' (%s).",
                  rec.authorized_by, rec.scope, rec.target_type)
        return self._send_json({"authorized": True, "record": rec.to_dict()})

    def _build_device(self, data) -> VirtualDevice:
        if data.get("scenario_id"):
            return scenarios.build(data["scenario_id"])
        if data.get("device"):
            return VirtualDevice.from_dict(data["device"])
        raise ValueError("Provide a 'scenario_id' or a 'device' configuration.")

    def _handle_assess(self):
        if not _AUTH.is_authorized:
            return self._send_json({
                "error": "Not authorized. Complete the authorization step first."
            }, 403)
        data = self._read_json()
        try:
            device = self._build_device(data)
        except (KeyError, ValueError) as exc:
            return self._send_json({"error": str(exc)}, 400)

        rec = _AUTH.record
        result = _ENGINE.assess(device, authorization=rec.to_dict() if rec else None)
        result_dict = result.to_dict()
        diary = log_assessment(result_dict)
        _LOG.info("Assessed '%s': score %s/%s, %d findings.",
                  device.name, result.score, result.grade,
                  len(result.findings))
        if diary:
            _LOG.debug("Assessment logged to %s", diary)
        return self._send_json(result_dict)

    def _handle_report(self):
        if not _AUTH.is_authorized:
            return self._send_json({"error": "Not authorized."}, 403)
        data = self._read_json()
        result = data.get("assessment")
        fmt = (data.get("format") or "html").lower()
        if not result:
            return self._send_json({"error": "Missing 'assessment'."}, 400)
        try:
            path = reporting.save_report(result, fmt=fmt)
        except ValueError as exc:
            return self._send_json({"error": str(exc)}, 400)
        _LOG.info("Report saved: %s", path)
        return self._send_json({"saved": path, "format": fmt})


def run_server(host: str = config.DEFAULT_HOST, port: int = config.DEFAULT_PORT,
               open_browser: bool = True) -> None:
    os.makedirs(config.DATA_DIR, exist_ok=True)
    httpd = ThreadingHTTPServer((host, port), Handler)
    url = f"http://{host}:{port}/"
    _LOG.info("%s %s dashboard running at %s", config.FRAMEWORK_NAME,
              config.VERSION, url)
    _LOG.info("Press Ctrl+C to stop.")
    if open_browser:
        threading.Timer(0.6, lambda: webbrowser.open(url)).start()
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        _LOG.info("Shutting down.")
    finally:
        httpd.server_close()
