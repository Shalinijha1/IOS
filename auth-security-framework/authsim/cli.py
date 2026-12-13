"""Command-line interface for AuthSim.

Examples
--------
  python -m authsim.cli dashboard
  python -m authsim.cli scenarios
  python -m authsim.cli assess --scenario legacy-android
  python -m authsim.cli assess --scenario hardened-ios --format md --save
"""

from __future__ import annotations

import argparse
import sys

from . import config
from .core import scenarios, reporting
from .core.authorization import AuthorizationManager, AuthorizationError
from .core.engine import VulnerabilityEngine
from .core.logs import get_logger, log_assessment


def _cmd_scenarios(args) -> int:
    print(f"{config.FRAMEWORK_NAME} {config.VERSION} — available scenarios:\n")
    for s in scenarios.list_scenarios():
        print(f"  {s['id']:<18} [{s['platform']}/{s['intent']}]  {s['name']}")
        print(f"  {'':<18} {s['description']}\n")
    return 0


def _authorize(args) -> AuthorizationManager:
    mgr = AuthorizationManager()
    mgr.authorize(
        scope=args.scope,
        authorized_by=args.by,
        target_type=args.target_type,
        target_description=args.target_desc,
        confirmed=args.i_am_authorized,
    )
    return mgr


def _cmd_assess(args) -> int:
    log = get_logger()
    try:
        mgr = _authorize(args)
    except AuthorizationError as exc:
        print(f"Authorization error: {exc}", file=sys.stderr)
        print("\nRe-run with --i-am-authorized and a valid --target-type "
              "(simulated/emulator/lab-test-device).", file=sys.stderr)
        return 2

    if not args.scenario:
        print("Provide --scenario <id>. See 'scenarios' for the list.",
              file=sys.stderr)
        return 2
    try:
        device = scenarios.build(args.scenario)
    except KeyError as exc:
        print(f"Error: {exc}", file=sys.stderr)
        return 2

    engine = VulnerabilityEngine()
    result = engine.assess(device, authorization=mgr.record.to_dict())
    log_assessment(result.to_dict())
    log.info("Assessed '%s': score %d/100 (grade %s), %d findings.",
             device.name, result.score, result.grade, len(result.findings))

    fmt = args.format
    if fmt == "json":
        text = reporting.to_json(result)
    elif fmt in ("md", "markdown"):
        text = reporting.to_markdown(result)
    elif fmt == "html":
        text = reporting.to_html(result)
    else:  # summary
        text = _summary(result)
    print(text)

    if args.save:
        save_fmt = "summary" if fmt == "summary" else fmt
        if save_fmt == "summary":
            save_fmt = "md"
        path = reporting.save_report(result, fmt=save_fmt)
        print(f"\n[saved report: {path}]", file=sys.stderr)
    return 0


def _summary(result) -> str:
    r = result.to_dict()
    lines = [
        f"\n{r['device']['name']}  ({r['device']['platform']} "
        f"{r['device'].get('os_version','')})",
        f"Score: {r['score']}/100  grade {r['grade']}",
        "Findings: " + ", ".join(
            f"{v} {k}" for k, v in r["summary"].items() if v),
        "-" * 60,
    ]
    for f in r["findings"]:
        mech = f" [{f['mechanism']}]" if f.get("mechanism") else ""
        lines.append(f"[{f['severity'].upper():<8}] {f['title']}{mech}")
        lines.append(f"           fix: {f['recommendation']}")
    if not r["findings"]:
        lines.append("No findings.")
    return "\n".join(lines)


def _cmd_dashboard(args) -> int:
    from .server import run_server
    run_server(host=args.host, port=args.port, open_browser=not args.no_browser)
    return 0


def build_parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(
        prog="authsim",
        description=f"{config.FRAMEWORK_NAME} — {config.TAGLINE}",
    )
    sub = p.add_subparsers(dest="command", required=True)

    sub.add_parser("scenarios", help="List available simulated scenarios")

    a = sub.add_parser("assess", help="Assess a simulated scenario")
    a.add_argument("--scenario", help="Scenario id (see 'scenarios')")
    a.add_argument("--format", default="summary",
                   choices=["summary", "md", "markdown", "html", "json"])
    a.add_argument("--save", action="store_true", help="Also write a report file")
    # Authorization flags (required to run an assessment).
    a.add_argument("--i-am-authorized", action="store_true",
                   help="Confirm you are authorized to assess this target")
    a.add_argument("--scope", default="CLI simulated assessment")
    a.add_argument("--by", default="cli-user")
    a.add_argument("--target-type", default="simulated",
                   choices=["simulated", "emulator", "lab-test-device"])
    a.add_argument("--target-desc", default="")

    d = sub.add_parser("dashboard", help="Launch the local web dashboard")
    d.add_argument("--host", default=config.DEFAULT_HOST)
    d.add_argument("--port", type=int, default=config.DEFAULT_PORT)
    d.add_argument("--no-browser", action="store_true")

    return p


def main(argv=None) -> int:
    args = build_parser().parse_args(argv)
    if args.command == "scenarios":
        return _cmd_scenarios(args)
    if args.command == "assess":
        return _cmd_assess(args)
    if args.command == "dashboard":
        return _cmd_dashboard(args)
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
