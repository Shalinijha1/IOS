"use strict";

const SEV = ["critical", "high", "medium", "low", "info"];
const SEV_COLOR = {
  critical: "#b00020", high: "#e65100", medium: "#f9a825",
  low: "#2e7d32", info: "#607d8b",
};

let lastAssessment = null;

// --------------------------------------------------------------- utilities
function $(sel) { return document.querySelector(sel); }
function el(tag, cls, html) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (html !== undefined) n.innerHTML = html;
  return n;
}
function esc(s) {
  return String(s === undefined || s === null ? "" : s)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
async function api(path, method, body) {
  const opts = { method: method || "GET", headers: {} };
  if (body !== undefined) {
    opts.headers["Content-Type"] = "application/json";
    opts.body = JSON.stringify(body);
  }
  const res = await fetch(path, opts);
  const data = await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, data };
}

// --------------------------------------------------------------- tabs
document.querySelectorAll(".tab").forEach(t => {
  t.addEventListener("click", () => {
    document.querySelectorAll(".tab").forEach(x => x.classList.remove("active"));
    document.querySelectorAll(".tabpane").forEach(x => x.classList.remove("active"));
    t.classList.add("active");
    $("#tab-" + t.dataset.tab).classList.add("active");
    if (t.dataset.tab === "knowledge") loadKnowledge();
  });
});

// --------------------------------------------------------------- auth state
function setAuthState(authorized) {
  $("#authDot").classList.toggle("on", authorized);
  $("#authText").textContent = authorized ? "Authorized" : "Not authorized";
  $("#scenarioCard").classList.toggle("locked", !authorized);
  $("#btnRevoke").style.display = authorized ? "inline-block" : "none";
  if (!authorized) {
    $("#resultCard").style.display = "none";
  }
}

async function refreshAuth() {
  const { data } = await api("/api/auth/status");
  setAuthState(!!data.authorized);
}

$("#btnAuthorize").addEventListener("click", async () => {
  const msg = $("#authMsg");
  msg.textContent = ""; msg.className = "formmsg";
  const body = {
    scope: $("#f_scope").value,
    authorized_by: $("#f_by").value,
    target_type: $("#f_type").value,
    target_description: $("#f_desc").value,
    confirmed: $("#f_confirm").checked,
  };
  const { ok, data } = await api("/api/authorize", "POST", body);
  if (!ok) {
    msg.textContent = data.error || "Authorization failed.";
    msg.className = "formmsg err";
    return;
  }
  msg.textContent = "Authorized. You can now run assessments.";
  msg.className = "formmsg ok";
  setAuthState(true);
});

$("#btnRevoke").addEventListener("click", async () => {
  await api("/api/revoke", "POST", {});
  setAuthState(false);
  $("#authMsg").textContent = "Authorization revoked.";
  $("#authMsg").className = "formmsg";
});

// --------------------------------------------------------------- scenarios
async function loadScenarios() {
  const { data } = await api("/api/scenarios");
  const list = $("#scenarioList");
  list.innerHTML = "";
  (data.scenarios || []).forEach(s => {
    const card = el("div", "scenario");
    card.innerHTML = `
      <div class="pillrow">
        <span class="pill ${esc(s.platform)}">${esc(s.platform)}</span>
        <span class="pill ${esc(s.intent)}">${esc(s.intent)}</span>
      </div>
      <div class="sname">${esc(s.name)}</div>
      <div class="sdesc">${esc(s.description)}</div>`;
    card.addEventListener("click", () => assess({ scenario_id: s.id }));
    list.appendChild(card);
  });
}

// --------------------------------------------------------------- custom builder
function buildBuilder() {
  const b = $("#builder");
  b.innerHTML = `
    <div class="grid2">
      <label>Device name <input id="c_name" value="My custom device"></label>
      <label>Platform
        <select id="c_platform">
          <option value="android">Android</option>
          <option value="ios">iOS</option>
        </select>
      </label>
      <label>OS version <input id="c_os" value="Android 14"></label>
      <label>Auto-lock (seconds) <input id="c_autolock" type="number" value="30"></label>
      <label>Security patch age (days) <input id="c_patch" type="number" value="30"></label>
      <label>Credential type
        <select id="c_mech">
          <option value="pin">Numeric PIN</option>
          <option value="password">Alphanumeric password</option>
          <option value="pattern">Swipe pattern</option>
        </select>
      </label>
    </div>
    <div class="grid2">
      <label>PIN length / min password length / min pattern nodes
        <input id="c_len" type="number" value="6"></label>
      <label>Credential storage
        <select id="c_storage">
          <option value="hardware_backed">Hardware-backed (best)</option>
          <option value="slow_kdf">Slow KDF</option>
          <option value="fast_hash_salted">Fast hash, salted</option>
          <option value="fast_hash_unsalted">Fast hash, unsalted</option>
          <option value="reversible">Reversible (bad)</option>
          <option value="plaintext">Plaintext (worst)</option>
        </select>
      </label>
    </div>
    <div class="chk"><input type="checkbox" id="c_enc" checked> Storage encrypted</div>
    <div class="chk"><input type="checkbox" id="c_hw" checked> Hardware keystore / secure enclave</div>
    <div class="chk"><input type="checkbox" id="c_rate" checked> Rate limiting on guessing</div>
    <div class="chk"><input type="checkbox" id="c_lock" checked> Lockout after failed attempts</div>
    <div class="chk"><input type="checkbox" id="c_notif"> Show sensitive notifications on lock screen</div>
    <div class="chk"><input type="checkbox" id="c_usb"> USB debugging enabled</div>
    <div class="chk"><input type="checkbox" id="c_bio" checked> Add biometric (hardware-bound, with liveness)</div>
  `;
}

function readCustomDevice() {
  const mechKind = $("#c_mech").value;
  const len = parseInt($("#c_len").value || "6", 10);
  const storage = $("#c_storage").value;
  const rate = $("#c_rate").checked, lock = $("#c_lock").checked;

  const mech = { kind: mechKind, enabled: true, storage_model: storage,
                 rate_limited: rate, lockout_enabled: lock,
                 escalating_delay: lock };
  if (mechKind === "pin") { mech.length = len; mech.allows_common_pins = true; }
  else if (mechKind === "password") { mech.min_length = len; }
  else if (mechKind === "pattern") { mech.grid_size = 3; mech.min_nodes = Math.min(len, 9); }

  const mechs = [mech];
  if ($("#c_bio").checked) {
    mechs.push({ kind: "biometric", enabled: true, modality: "face",
      presentation_attack_detection: true, secure_enclave_bound: true,
      fallback_kind: mechKind, false_accept_rate: 0.000001 });
  }

  return {
    name: $("#c_name").value || "Custom device",
    platform: $("#c_platform").value,
    os_version: $("#c_os").value,
    screen_lock_enabled: true,
    storage_encrypted: $("#c_enc").checked,
    hardware_keystore: $("#c_hw").checked,
    auto_lock_seconds: parseInt($("#c_autolock").value || "30", 10),
    lockscreen_shows_sensitive_notifications: $("#c_notif").checked,
    usb_debugging_enabled: $("#c_usb").checked,
    security_patch_age_days: parseInt($("#c_patch").value || "30", 10),
    allow_usb_data_while_locked: false,
    mechanisms: mechs,
  };
}

$("#btnAssessCustom").addEventListener("click", () => {
  assess({ device: readCustomDevice() });
});

// --------------------------------------------------------------- assess + render
async function assess(payload) {
  const { ok, data } = await api("/api/assess", "POST", payload);
  if (!ok) {
    alert(data.error || "Assessment failed.");
    return;
  }
  lastAssessment = data;
  renderResult(data);
}

function renderResult(r) {
  $("#resultCard").style.display = "block";
  $("#resultCard").classList.remove("locked");

  // gauge
  const score = r.score;
  const color = score >= 75 ? "#2e7d32" : score >= 50 ? "#f9a825" : "#b00020";
  $("#gauge").style.background =
    `conic-gradient(${color} ${score * 3.6}deg, #e6e8ef 0deg)`;
  $("#gauge").style.boxShadow = "inset 0 0 0 10px #fff";
  $("#scoreVal").textContent = score;
  $("#scoreVal").style.color = color;
  $("#gradeVal").textContent = "grade " + r.grade;
  $("#gradeVal").style.color = color;

  $("#resDevName").textContent = r.device.name;
  $("#resDevPlat").textContent =
    `${r.device.platform} ${r.device.os_version || ""}`;

  // severity chips
  const chips = $("#sevChips"); chips.innerHTML = "";
  SEV.forEach(s => {
    const n = (r.summary && r.summary[s]) || 0;
    if (n === 0 && s === "info") return;
    const chip = el("span", "sevchip", `${n} ${s}`);
    chip.style.background = SEV_COLOR[s];
    chips.appendChild(chip);
  });

  // findings
  const fwrap = $("#findings"); fwrap.innerHTML = "";
  if (!r.findings.length) {
    fwrap.appendChild(el("p", "muted",
      "No findings — this configuration matches the engine's checks."));
  }
  r.findings.forEach(f => {
    const node = el("div", "finding");
    node.style.borderLeftColor = SEV_COLOR[f.severity] || "#607d8b";
    const mech = f.mechanism ? `<span class="mechtag">${esc(f.mechanism)}</span>` : "";
    const refs = (f.references && f.references.length)
      ? `<div class="kv"><b>References:</b> ${esc(f.references.join("; "))}</div>` : "";
    node.innerHTML = `
      <div class="fhead">
        <span class="sevtag" style="background:${SEV_COLOR[f.severity]}">${esc(f.severity.toUpperCase())}</span>
        <span class="ftitle">${esc(f.title)}</span>${mech}
      </div>
      <div class="fmeta">${esc(f.category)} · ${esc(f.id)}</div>
      <p>${esc(f.description)}</p>
      <div class="kv"><b>Evidence:</b> <code>${esc(f.evidence)}</code></div>
      <div class="kv"><b>Recommendation:</b> ${esc(f.recommendation)}</div>
      ${refs}`;
    fwrap.appendChild(node);
  });

  // estimates
  const tbl = $("#estimates");
  tbl.innerHTML = `<tr><th>Mechanism</th><th>Keyspace</th>
    <th>Online (no limit)</th><th>Offline (storage)</th></tr>`;
  (r.device.mechanisms || []).forEach(m => {
    const e = m.estimates || {};
    const ks = typeof e.keyspace === "number"
      ? e.keyspace.toLocaleString() : esc(e.keyspace);
    const row = el("tr");
    row.innerHTML = `<td>${esc(m.label || m.kind)}</td><td>${ks}</td>
      <td>${esc(e.online_human || "-")}</td><td>${esc(e.offline_human || "-")}</td>`;
    tbl.appendChild(row);
  });

  $("#resultCard").scrollIntoView({ behavior: "smooth", block: "start" });
}

// report download buttons
document.querySelectorAll("[data-fmt]").forEach(btn => {
  btn.addEventListener("click", async () => {
    if (!lastAssessment) return;
    const msg = $("#reportMsg"); msg.textContent = "Saving…"; msg.className = "formmsg";
    const { ok, data } = await api("/api/report", "POST",
      { assessment: lastAssessment, format: btn.dataset.fmt });
    if (ok) {
      msg.textContent = "Saved: " + data.saved;
      msg.className = "formmsg ok";
    } else {
      msg.textContent = data.error || "Save failed.";
      msg.className = "formmsg err";
    }
  });
});

// --------------------------------------------------------------- knowledge
let knowledgeLoaded = false;
async function loadKnowledge() {
  if (knowledgeLoaded) return;
  const { data } = await api("/api/knowledge");
  const arch = $("#arch"); arch.innerHTML = "";
  (data.architectures || []).forEach(a => {
    const comps = (a.components || []).map(c =>
      `<div class="comp"><b>${esc(c.name)}</b> — ${esc(c.role)}</div>`).join("");
    const flow = (a.credential_flow || []).map(s => `<li>${esc(s)}</li>`).join("");
    const block = el("div", "archblock");
    block.innerHTML = `
      <h3>${esc(a.platform)}</h3>
      <div class="ov">${esc(a.overview)}</div>
      <h4>Key components</h4>${comps}
      <h4>Unlock flow</h4><ol class="flow">${flow}</ol>
      <div class="ov"><b>Why brute force is hard:</b> ${esc(a.why_it_resists_brute_force)}</div>`;
    arch.appendChild(block);
  });

  const mit = $("#mitigations"); mit.innerHTML = "";
  const m = data.mitigations || {};
  Object.keys(m).forEach(cat => {
    const node = el("div", "mitig");
    node.innerHTML = `<div class="cat">${esc(cat)}</div>
      <div>${esc(m[cat].summary)}</div>
      <div class="refs">${esc((m[cat].references || []).join(" · "))}</div>`;
    mit.appendChild(node);
  });
  knowledgeLoaded = true;
}

// --------------------------------------------------------------- init
async function init() {
  const { data } = await api("/api/health");
  $("#ver").textContent = `${data.name} ${data.version}`;
  buildBuilder();
  await loadScenarios();
  await refreshAuth();
}
init();
