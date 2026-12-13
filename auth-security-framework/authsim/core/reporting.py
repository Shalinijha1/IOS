"""Report generation.

Turns an AssessmentResult into shareable reports in three formats:
JSON (machine-readable), Markdown (readable/diffable), and a self-contained
HTML page (for printing or sharing). All content is derived from the
synthetic assessment.
"""

from __future__ import annotations

import html
import json
import os
import datetime as _dt
from typing import Union

from .. import config
from .engine import AssessmentResult

_ResultLike = Union[AssessmentResult, dict]


def _as_dict(result: _ResultLike) -> dict:
    if isinstance(result, AssessmentResult):
        return result.to_dict()
    return result


# --------------------------------------------------------------------------- JSON

def to_json(result: _ResultLike, indent: int = 2) -> str:
    return json.dumps(_as_dict(result), indent=indent, default=str)


# ----------------------------------------------------------------------- Markdown

def to_markdown(result: _ResultLike) -> str:
    r = _as_dict(result)
    dev = r.get("device", {})
    lines = []
    lines.append(f"# Authentication Security Assessment — {dev.get('name','device')}")
    lines.append("")
    lines.append(f"- **Framework:** {r.get('framework')}")
    lines.append(f"- **Generated (UTC):** {r.get('generated_utc')}")
    lines.append(f"- **Platform:** {dev.get('platform')} ({dev.get('os_version','')})")
    lines.append(f"- **Security score:** {r.get('score')}/100 (grade {r.get('grade')})")
    auth = r.get("authorization")
    if auth:
        lines.append(f"- **Authorized by:** {auth.get('authorized_by')} "
                     f"(scope: {auth.get('scope')}, target: {auth.get('target_type')})")
    lines.append("")
    lines.append("> Simulation-only assessment. All devices and credentials are "
                 "synthetic; no real device was accessed.")
    lines.append("")

    summary = r.get("summary", {})
    lines.append("## Findings summary")
    lines.append("")
    lines.append("| Severity | Count |")
    lines.append("|---|---|")
    for sev in config.SEVERITY_ORDER:
        lines.append(f"| {sev.capitalize()} | {summary.get(sev, 0)} |")
    lines.append("")

    lines.append("## Findings")
    lines.append("")
    findings = r.get("findings", [])
    if not findings:
        lines.append("_No findings. Configuration matches the checks in this engine._")
    for f in findings:
        lines.append(f"### [{f['severity'].upper()}] {f['title']}")
        if f.get("mechanism"):
            lines.append(f"*Mechanism:* {f['mechanism']}  ")
        lines.append(f"*Category:* {f['category']}  ·  *ID:* {f['id']}")
        lines.append("")
        lines.append(f"{f['description']}")
        lines.append("")
        lines.append(f"- **Evidence:** `{f['evidence']}`")
        lines.append(f"- **Recommendation:** {f['recommendation']}")
        if f.get("references"):
            lines.append(f"- **References:** {'; '.join(f['references'])}")
        lines.append("")

    # Mechanism estimates appendix.
    mechs = dev.get("mechanisms", [])
    if mechs:
        lines.append("## Appendix: modelled credential strength")
        lines.append("")
        lines.append("Illustrative, order-of-magnitude figures over the simulated "
                     "configuration only.")
        lines.append("")
        lines.append("| Mechanism | Keyspace | Online (no limit) | Offline (storage) |")
        lines.append("|---|---|---|---|")
        for m in mechs:
            est = m.get("estimates", {})
            ks = est.get("keyspace", 0)
            ks_disp = f"{ks:,}" if isinstance(ks, int) else str(ks)
            lines.append(
                f"| {m.get('label', m.get('kind'))} | {ks_disp} | "
                f"{est.get('online_human','-')} | {est.get('offline_human','-')} |"
            )
        lines.append("")
    return "\n".join(lines)


# --------------------------------------------------------------------------- HTML

_SEV_COLORS = {
    "critical": "#b00020",
    "high": "#e65100",
    "medium": "#f9a825",
    "low": "#2e7d32",
    "info": "#607d8b",
}


def to_html(result: _ResultLike) -> str:
    r = _as_dict(result)
    dev = r.get("device", {})
    e = html.escape

    def badge(sev):
        c = _SEV_COLORS.get(sev, "#607d8b")
        return (f'<span style="background:{c};color:#fff;padding:2px 8px;'
                f'border-radius:10px;font-size:12px;">{e(sev.upper())}</span>')

    findings_html = []
    for f in r.get("findings", []):
        refs = ""
        if f.get("references"):
            refs = ("<div class='refs'><b>References:</b> "
                    + e("; ".join(f["references"])) + "</div>")
        mech = (f"<span class='mech'>{e(f['mechanism'])}</span>"
                if f.get("mechanism") else "")
        findings_html.append(f"""
        <div class="finding">
          <div class="fh">{badge(f['severity'])} <span class="ftitle">{e(f['title'])}</span> {mech}</div>
          <div class="meta">{e(f['category'])} · {e(f['id'])}</div>
          <p>{e(f['description'])}</p>
          <div class="ev"><b>Evidence:</b> <code>{e(f['evidence'])}</code></div>
          <div class="rec"><b>Recommendation:</b> {e(f['recommendation'])}</div>
          {refs}
        </div>""")

    summary = r.get("summary", {})
    summary_rows = "".join(
        f"<tr><td>{badge(s)}</td><td>{summary.get(s,0)}</td></tr>"
        for s in config.SEVERITY_ORDER
    )

    mech_rows = ""
    for m in dev.get("mechanisms", []):
        est = m.get("estimates", {})
        ks = est.get("keyspace", 0)
        ks_disp = f"{ks:,}" if isinstance(ks, int) else e(str(ks))
        mech_rows += (
            f"<tr><td>{e(str(m.get('label', m.get('kind'))))}</td>"
            f"<td>{ks_disp}</td>"
            f"<td>{e(str(est.get('online_human','-')))}</td>"
            f"<td>{e(str(est.get('offline_human','-')))}</td></tr>"
        )

    score = r.get("score", 0)
    grade = r.get("grade", "?")
    generated = e(str(r.get("generated_utc", "")))

    return f"""<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>AuthSim Report — {e(str(dev.get('name','device')))}</title>
<style>
 body {{ font-family: -apple-system, Segoe UI, Roboto, sans-serif; margin: 0;
         background:#f5f6f8; color:#1a1a2e; }}
 .wrap {{ max-width: 920px; margin: 0 auto; padding: 24px; }}
 header {{ background:#12143a; color:#fff; padding:24px; border-radius:14px; }}
 header h1 {{ margin:0 0 6px; font-size:22px; }}
 .scorebox {{ display:inline-block; background:#1f2b6b; padding:14px 20px;
              border-radius:12px; margin-top:12px; }}
 .scorebox b {{ font-size:28px; }}
 .note {{ background:#eef2ff; border-left:4px solid #3949ab; padding:10px 14px;
          border-radius:6px; margin:16px 0; font-size:14px; }}
 table {{ border-collapse:collapse; width:100%; background:#fff;
          border-radius:10px; overflow:hidden; }}
 th,td {{ text-align:left; padding:8px 12px; border-bottom:1px solid #eee; }}
 .finding {{ background:#fff; border-radius:10px; padding:14px 16px; margin:12px 0;
             box-shadow:0 1px 3px rgba(0,0,0,.08); }}
 .fh {{ display:flex; align-items:center; gap:10px; }}
 .ftitle {{ font-weight:600; }}
 .mech {{ margin-left:auto; font-size:12px; color:#555; background:#eee;
          padding:2px 8px; border-radius:8px; }}
 .meta {{ color:#888; font-size:12px; margin:4px 0 8px; }}
 code {{ background:#f0f0f4; padding:1px 5px; border-radius:4px; }}
 .refs {{ font-size:12px; color:#555; margin-top:6px; }}
 h2 {{ margin-top:28px; }}
</style></head>
<body><div class="wrap">
 <header>
   <h1>Authentication Security Assessment</h1>
   <div>{e(str(dev.get('name','device')))} — {e(str(dev.get('platform','')))} {e(str(dev.get('os_version','')))}</div>
   <div class="scorebox">Security score <b>{score}</b>/100 · Grade {e(str(grade))}</div>
 </header>
 <div class="note"><b>Simulation only.</b> This report assesses a synthetic
   device configuration. No real device, credential or personal data was
   accessed. Generated {generated} by {e(str(r.get('framework','')))}.</div>

 <h2>Findings summary</h2>
 <table><tr><th>Severity</th><th>Count</th></tr>{summary_rows}</table>

 <h2>Findings</h2>
 {''.join(findings_html) if findings_html else '<p>No findings.</p>'}

 <h2>Appendix: modelled credential strength</h2>
 <p style="font-size:13px;color:#555">Illustrative, order-of-magnitude figures
   over the simulated configuration only — not measurements of a real device.</p>
 <table><tr><th>Mechanism</th><th>Keyspace</th><th>Online (no limit)</th>
   <th>Offline (storage)</th></tr>{mech_rows}</table>
</div></body></html>"""


# ------------------------------------------------------------------ file output

def save_report(result: _ResultLike, fmt: str = "html", path: str = "") -> str:
    """Write a report to disk and return the path.

    fmt: "html" | "md" | "json".
    """
    fmt = fmt.lower()
    renderers = {"html": to_html, "md": to_markdown, "markdown": to_markdown,
                 "json": to_json}
    if fmt not in renderers:
        raise ValueError(f"Unknown format: {fmt}")
    content = renderers[fmt](result)

    if not path:
        os.makedirs(config.REPORT_DIR, exist_ok=True)
        r = _as_dict(result)
        name = (r.get("device", {}).get("name", "device")
                .lower().replace(" ", "-").replace("(", "").replace(")", ""))
        stamp = _dt.datetime.now().strftime("%Y%m%d-%H%M%S")
        ext = "md" if fmt in ("md", "markdown") else fmt
        path = os.path.join(config.REPORT_DIR, f"{name}-{stamp}.{ext}")

    with open(path, "w", encoding="utf-8") as fh:
        fh.write(content)
    return path
