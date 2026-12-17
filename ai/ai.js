(function () {
  const SETTINGS_KEY = "migas-ai-settings-v1";
  const CACHE_KEY = "migas-ai-cache-v1";

  const DEFAULTS = {
    provider: "demo",
    model: "demo-local",
    apiKey: "",
    endpoint: "",
    vpsUrl: ""
  };

  const PROVIDER_ENDPOINTS = {
    demo: "",
    openai: "https://api.openai.com/v1/chat/completions",
    openrouter: "https://openrouter.ai/api/v1/chat/completions",
    deepseek: "https://api.deepseek.com/chat/completions",
    grok: "https://api.x.ai/v1/chat/completions",
    custom: ""
  };

  const PROVIDER_MODELS = {
    demo: "demo-local",
    openai: "gpt-4o-mini",
    openrouter: "openai/gpt-4o-mini",
    deepseek: "deepseek-chat",
    grok: "grok-2-latest",
    custom: ""
  };

  let settings = loadSettingsLocal();
  let cache = loadCache();

  function loadSettingsLocal() {
    try {
      const raw = localStorage.getItem(SETTINGS_KEY);
      if (!raw) return Object.assign({}, DEFAULTS);
      const loaded = Object.assign({}, DEFAULTS, JSON.parse(raw));
      // Belum punya key → default ke Demo supaya Generate bisa diuji
      if (!loaded.apiKey && loaded.provider !== "demo" && loaded.provider !== "custom") {
        loaded.provider = "demo";
        loaded.model = "demo-local";
      }
      return loaded;
    } catch (e) {
      return Object.assign({}, DEFAULTS);
    }
  }

  function saveSettingsLocal() {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  }

  function loadCache() {
    try {
      const raw = localStorage.getItem(CACHE_KEY);
      return raw ? JSON.parse(raw) : { summaries: {}, casingSuggestion: null, mudSuggestion: null };
    } catch (e) {
      return { summaries: {}, casingSuggestion: null, mudSuggestion: null };
    }
  }

  function saveCache() {
    localStorage.setItem(CACHE_KEY, JSON.stringify(cache));
  }

  function validateAi(config) {
    return window.MigasAIConnection.validate(config, PROVIDER_ENDPOINTS, PROVIDER_MODELS);
  }

  function setStatus(id, text) {
    const el = document.getElementById(id);
    if (el) el.textContent = text || "";
  }

  function collectProjectSnapshot() {
    const snap = {
      casing: window.CasingSetting && window.CasingSetting.snapshot ? window.CasingSetting.snapshot() : null,
      drilling: window.DrillingSummary && window.DrillingSummary.snapshot ? window.DrillingSummary.snapshot() : null,
      azimuth: window.AzimuthChart && window.AzimuthChart.snapshot ? window.AzimuthChart.snapshot() : null,
      boxplot: window.BoxWhisker && window.BoxWhisker.snapshot ? window.BoxWhisker.snapshot() : null
    };
    return snap;
  }

  function wellNamesFromSnapshot(snap) {
    const names = new Set();
    if (snap.casing && Array.isArray(snap.casing.wells)) {
      snap.casing.wells.forEach((w) => { if (w.name) names.add(w.name); });
    }
    if (snap.drilling) {
      if (Array.isArray(snap.drilling.wells)) {
        snap.drilling.wells.forEach((w) => { if (w.name) names.add(w.name); });
      } else if (snap.drilling.well) {
        names.add(snap.drilling.well);
      }
    }
    return Array.from(names);
  }

  function renderWellPicks() {
    const host = document.getElementById("ai-well-picks");
    if (!host) return;
    const snap = collectProjectSnapshot();
    const names = wellNamesFromSnapshot(snap);
    if (!names.length) {
      host.innerHTML = '<p class="micro">Belum ada sumur di proyek.</p>';
      return;
    }
    host.innerHTML = names.map((name) => {
      return '<label class="check-line"><input type="checkbox" data-ai-well="' +
        name.replace(/"/g, "&quot;") + '" checked /> ' + name + "</label>";
    }).join("");
  }

  function selectedWellNames() {
    const mode = (document.getElementById("ai-summary-mode") || {}).value || "one";
    const boxes = Array.from(document.querySelectorAll("#ai-well-picks input[data-ai-well]"));
    if (mode === "all") return boxes.map((b) => b.getAttribute("data-ai-well"));
    if (mode === "selected") return boxes.filter((b) => b.checked).map((b) => b.getAttribute("data-ai-well"));
    // one = first checked or first
    const checked = boxes.filter((b) => b.checked);
    if (checked.length) return [checked[0].getAttribute("data-ai-well")];
    return boxes[0] ? [boxes[0].getAttribute("data-ai-well")] : [];
  }

  function renderSummaryResults() {
    const host = document.getElementById("ai-summary-results");
    if (!host) return;
    const keys = Object.keys(cache.summaries || {});
    if (!keys.length) {
      host.innerHTML = '<div class="empty-state"><strong>Belum ada ringkasan</strong><span>Generate dari panel kiri untuk melihat hasil di sini.</span></div>';
      return;
    }
    host.innerHTML = keys.map((k) => {
      const item = cache.summaries[k];
      return '<article class="ai-card"><h3>' + k + '</h3><p>' + (item.text || "") +
        '</p><p class="micro">Disimpan: ' + (item.savedAt || "") + "</p></article>";
    }).join("");
  }

  function escHtml(value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function uidLocal() {
    return "ai-" + Math.random().toString(36).slice(2, 10);
  }

  function numOrNull(value) {
    if (value == null || value === "") return null;
    const n = Number(String(value).replace(",", "."));
    return Number.isFinite(n) ? n : null;
  }

  function ensureCasingDraftShape(item) {
    if (!item || typeof item !== "object") return null;
    const unit = item.unit === "m" ? "m" : "ft";
    const casings = Array.isArray(item.casings)
      ? item.casings.map(function (c, i) {
          const shoeTvd = numOrNull(c.shoeTvd != null ? c.shoeTvd : c.tvd);
          let shoeMd = numOrNull(c.shoeMd != null ? c.shoeMd : c.md);
          if (shoeMd == null && shoeTvd != null) shoeMd = shoeTvd;
          return {
            id: c.id || uidLocal(),
            name: (c.name || ("Casing " + (i + 1))).trim(),
            shoeMd: shoeMd,
            shoeTvd: shoeTvd,
            kind: c.kind === "liner" ? "liner" : "casing",
            topTvd: numOrNull(c.topTvd),
            style: c.style === "openhole" || c.style === "perforated" ? c.style : "solid",
            reason: String(c.reason || "").trim()
          };
        })
      : [];
    return {
      wellName: (item.wellName || item.name || "Proposed well").trim(),
      text: item.text || item.summary || "",
      savedAt: item.savedAt || new Date().toISOString(),
      unit: unit,
      tdMd: numOrNull(item.tdMd),
      tdTvd: numOrNull(item.tdTvd),
      color: item.color || "#F2D11A",
      includeOffsets: item.includeOffsets !== false,
      analysisMeta: item.analysisMeta || null,
      casings: casings
    };
  }

  function parseCasingProposal(rawText, fallbackName, unit) {
    const blob = tryParseJsonBlob(rawText);
    if (blob) {
      const draft = ensureCasingDraftShape({
        wellName: blob.wellName || blob.proposedWell || fallbackName,
        text: blob.summary || blob.text || "",
        unit: blob.unit || unit,
        tdMd: blob.tdMd,
        tdTvd: blob.tdTvd,
        casings: blob.casings || blob.shoes || []
      });
      if (draft && draft.casings.length) {
        if (!draft.text) draft.text = String(rawText || "").trim();
        return draft;
      }
    }
    // Fallback: parse "1. name @ 1234" lines from prose
    const shoes = [];
    String(rawText || "").split(/\r?\n/).forEach(function (line) {
      const m = line.match(/^\s*\d+[\).\]]\s*(.+?)\s*@\s*([\d.,]+)/i)
        || line.match(/^\s*[-*]\s*(.+?)\s*@\s*([\d.,]+)/i);
      if (!m) return;
      const tvd = numOrNull(m[2]);
      if (tvd == null) return;
      shoes.push({
        name: m[1].replace(/\s*\(.*\)\s*$/, "").trim(),
        shoeTvd: tvd,
        shoeMd: tvd,
        kind: "casing",
        reason: "Diambil dari daftar usulan AI; validasi ulang terhadap offset wells."
      });
    });
    if (!shoes.length) return null;
    return ensureCasingDraftShape({
      wellName: fallbackName,
      text: String(rawText || "").trim(),
      unit: unit,
      casings: shoes
    });
  }

  function buildPreviewData() {
    const draft = ensureCasingDraftShape(cache.casingSuggestion);
    if (!draft) return null;
    const snap = (window.CasingSetting && window.CasingSetting.snapshot)
      ? window.CasingSetting.snapshot()
      : { formations: [], wells: [], unit: "ft", title: "", endLabel: "End of Well" };
    const proposed = {
      id: "ai-proposed",
      name: draft.wellName,
      color: draft.color || "#F2D11A",
      tdMd: draft.tdMd,
      tdTvd: draft.tdTvd,
      selected: true,
      casings: draft.casings.map(function (c) {
        return {
          id: c.id,
          name: c.name,
          shoeMd: c.shoeMd,
          shoeTvd: c.shoeTvd,
          kind: c.kind,
          topTvd: c.topTvd,
          style: c.style
        };
      }),
      pp: [],
      fg: []
    };
    const offsets = draft.includeOffsets
      ? (snap.wells || [])
          .filter(function (w) {
            return ((w.name || "").trim().toLowerCase() !== draft.wellName.toLowerCase());
          })
          .map(function (w) {
            return Object.assign({}, w, { selected: true });
          })
      : [];
    return {
      title: "Usulan casing: " + draft.wellName,
      unit: draft.unit || snap.unit || "ft",
      decimalComma: !!snap.decimalComma,
      tvdMax: snap.tvdMax,
      endLabel: snap.endLabel || "End of Well",
      formations: snap.formations || [],
      wells: offsets.concat([proposed]),
      viewMode: "selected",
      showPpfg: false
    };
  }

  function redrawAiCasingPreview() {
    const canvas = document.getElementById("ai-csg-chart");
    if (!canvas || !window.CasingSetting || !window.CasingSetting.renderPreview) return;
    const data = buildPreviewData();
    if (!data) return;
    try {
      window.CasingSetting.renderPreview(canvas, data, { viewMode: "selected", scale: 2, showPpfg: false });
      // Fit canvas CSS width to container
      const sheet = document.getElementById("ai-csg-sheet");
      if (sheet && canvas.width && canvas.height) {
        const avail = Math.max(280, sheet.clientWidth - 16);
        const cssW = Math.min(avail, canvas.width / 2);
        canvas.style.width = cssW + "px";
        canvas.style.height = (canvas.height / canvas.width) * cssW + "px";
      }
    } catch (err) {
      setStatus("ai-casing-status", "Pratinjau gagal: " + (err.message || err));
    }
  }

  function readDraftFromDom() {
    const draft = ensureCasingDraftShape(cache.casingSuggestion);
    if (!draft) return null;
    const nameEl = document.getElementById("ai-csg-name");
    const tdMdEl = document.getElementById("ai-csg-td-md");
    const tdTvdEl = document.getElementById("ai-csg-td-tvd");
    const offsetEl = document.getElementById("ai-csg-include-offsets");
    if (nameEl) draft.wellName = nameEl.value.trim() || draft.wellName;
    if (tdMdEl) draft.tdMd = numOrNull(tdMdEl.value);
    if (tdTvdEl) draft.tdTvd = numOrNull(tdTvdEl.value);
    if (offsetEl) draft.includeOffsets = !!offsetEl.checked;
    const rows = Array.from(document.querySelectorAll("#ai-csg-rows .ai-csg-row"));
    draft.casings = rows.map(function (row, i) {
      const shoeTvd = numOrNull((row.querySelector('[data-f="shoeTvd"]') || {}).value);
      let shoeMd = numOrNull((row.querySelector('[data-f="shoeMd"]') || {}).value);
      if (shoeMd == null && shoeTvd != null) shoeMd = shoeTvd;
      return {
        id: row.getAttribute("data-id") || uidLocal(),
        name: ((row.querySelector('[data-f="name"]') || {}).value || ("Casing " + (i + 1))).trim(),
        shoeMd: shoeMd,
        shoeTvd: shoeTvd,
        kind: ((row.querySelector('[data-f="kind"]') || {}).value || "casing") === "liner" ? "liner" : "casing",
        topTvd: numOrNull((row.querySelector('[data-f="topTvd"]') || {}).value),
        style: "solid",
        reason: ((row.querySelector('[data-f="reason"]') || {}).value || "").trim()
      };
    });
    return draft;
  }

  function persistDraftFromDom() {
    const draft = readDraftFromDom();
    if (!draft) return null;
    draft.savedAt = (cache.casingSuggestion && cache.casingSuggestion.savedAt) || new Date().toISOString();
    draft.text = (cache.casingSuggestion && cache.casingSuggestion.text) || draft.text;
    draft.analysisMeta = (cache.casingSuggestion && cache.casingSuggestion.analysisMeta) || draft.analysisMeta || null;
    cache.casingSuggestion = draft;
    saveCache();
    return draft;
  }

  function casingRowHtml(c, unit) {
    const u = unit || "ft";
    return (
      '<div class="ai-csg-row" data-id="' + escHtml(c.id) + '">' +
        '<div class="ai-csg-row-main">' +
          '<label>Nama<input data-f="name" type="text" value="' + escHtml(c.name) + '" spellcheck="false" /></label>' +
          '<label>MD (' + u + ')<input data-f="shoeMd" type="text" inputmode="decimal" value="' + escHtml(c.shoeMd == null ? "" : c.shoeMd) + '" /></label>' +
          '<label>TVD (' + u + ')<input data-f="shoeTvd" type="text" inputmode="decimal" value="' + escHtml(c.shoeTvd == null ? "" : c.shoeTvd) + '" /></label>' +
          '<label>Jenis<select data-f="kind"><option value="casing"' + (c.kind !== "liner" ? " selected" : "") +
            '>Casing</option><option value="liner"' + (c.kind === "liner" ? " selected" : "") +
            ">Liner</option></select></label>" +
          '<label class="ai-csg-top">Top liner TVD<input data-f="topTvd" type="text" inputmode="decimal" value="' +
            escHtml(c.topTvd == null ? "" : c.topTvd) + '" placeholder="opsional" /></label>' +
          '<button type="button" class="btn ghost ai-csg-del" title="Hapus string">Hapus</button>' +
        "</div>" +
        '<label class="ai-csg-reason-label">Alasan usulan' +
          '<textarea data-f="reason" rows="3" placeholder="Sebut offset, masalah di sekitar kedalaman, formasi, dan PP/FG bila ada">' +
            escHtml(c.reason || "") +
          "</textarea>" +
        "</label>" +
      "</div>"
    );
  }

  function renderCasingResults() {
    const host = document.getElementById("ai-casing-results");
    if (!host) return;
    const draft = ensureCasingDraftShape(cache.casingSuggestion);
    if (!draft || !draft.casings.length) {
      const legacy = cache.casingSuggestion;
      if (legacy && legacy.text && !(legacy.casings && legacy.casings.length)) {
        host.innerHTML =
          '<article class="ai-card"><h3>' + escHtml(legacy.wellName || "Proposed") +
          "</h3><p>" + escHtml(legacy.text) +
          '</p><p class="micro">Hasil lama (teks saja). Generate ulang untuk mendapatkan angka yang bisa diedit dan dipratinjau.</p></article>';
        return;
      }
      host.innerHTML =
        '<div class="empty-state"><strong>Belum ada usulan casing</strong>' +
        "<span>Isi nama sumur proposed, lalu generate. Hasil angka bisa diedit di sini sebelum disalin ke tab Casing.</span></div>";
      return;
    }
    cache.casingSuggestion = draft;
    const unit = draft.unit || "ft";
    host.innerHTML =
      '<div class="ai-csg-workbench">' +
        '<section class="ai-csg-editor">' +
          "<h3>" + escHtml(draft.wellName) + "</h3>" +
          '<p class="micro">Angka usulan memakai rumus gambar yang sama dengan tab Casing Setting Depth. Alasan tiap shoe mengacu offset, sebaran masalah, formasi, dan PP/FG bila ada. Edit di sini dulu; tab Casing belum berubah sampai Anda menyalin.</p>' +
          (draft.analysisMeta
            ? '<p class="micro">Cakupan analisis: ' +
              (draft.analysisMeta.offsetWellCount || 0) + " offset, " +
              (draft.analysisMeta.totalProblems || 0) + " masalah, PP di " +
              (draft.analysisMeta.wellsWithPorePressure || 0) + " sumur, FG di " +
              (draft.analysisMeta.wellsWithFractureGradient || 0) + " sumur.</p>"
            : "") +
          '<div class="ai-csg-meta">' +
            '<label>Nama sumur<input id="ai-csg-name" type="text" value="' + escHtml(draft.wellName) + '" spellcheck="false" /></label>' +
            '<label>TD MD (' + unit + ')<input id="ai-csg-td-md" type="text" inputmode="decimal" value="' +
              escHtml(draft.tdMd == null ? "" : draft.tdMd) + '" /></label>' +
            '<label>TD TVD (' + unit + ')<input id="ai-csg-td-tvd" type="text" inputmode="decimal" value="' +
              escHtml(draft.tdTvd == null ? "" : draft.tdTvd) + '" /></label>' +
            '<label class="check-line"><input id="ai-csg-include-offsets" type="checkbox"' +
              (draft.includeOffsets !== false ? " checked" : "") +
              " /> Tampilkan offset wells di pratinjau</label>" +
          "</div>" +
          '<div id="ai-csg-rows" class="ai-csg-rows">' +
            draft.casings.map(function (c) { return casingRowHtml(c, unit); }).join("") +
          "</div>" +
          '<div class="row-actions">' +
            '<button type="button" class="btn ghost" id="ai-csg-add">+ String casing</button>' +
          "</div>" +
          (draft.text
            ? '<article class="ai-card ai-csg-narrative"><h4>Ringkasan AI</h4><p>' + escHtml(draft.text) + "</p></article>"
            : "") +
          '<p class="micro">Disimpan: ' + escHtml(draft.savedAt || "") + "</p>" +
        "</section>" +
        '<section class="ai-csg-preview">' +
          "<h3>Pratinjau (rumus Casing Setting Depth)</h3>" +
          '<div id="ai-csg-sheet" class="ai-csg-sheet"><canvas id="ai-csg-chart" aria-label="Pratinjau usulan casing"></canvas></div>' +
          '<div class="row-actions">' +
            '<button type="button" class="btn ghost" id="ai-csg-png">Export PNG</button>' +
            '<button type="button" class="btn ghost" id="ai-csg-jpg">Export JPG</button>' +
            '<button type="button" class="btn ghost" id="ai-csg-pdf">Export PDF</button>' +
            '<button type="button" class="btn" id="ai-csg-to-tab">Tambah ke Casing Setting Depth</button>' +
          "</div>" +
        "</section>" +
      "</div>";
    wireCasingEditor(host);
    requestAnimationFrame(redrawAiCasingPreview);
  }

  function wireCasingEditor(host) {
    if (!host || host._aiCsgWired) return;
    host._aiCsgWired = true;
    host.addEventListener("input", function (e) {
      const t = e.target;
      if (!t || !t.getAttribute) return;
      if (t.id === "ai-csg-name" || t.id === "ai-csg-td-md" || t.id === "ai-csg-td-tvd" || t.id === "ai-csg-include-offsets" || t.getAttribute("data-f")) {
        persistDraftFromDom();
        redrawAiCasingPreview();
      }
    });
    host.addEventListener("change", function (e) {
      const t = e.target;
      if (!t) return;
      if (t.id === "ai-csg-include-offsets" || (t.getAttribute && t.getAttribute("data-f") === "kind")) {
        persistDraftFromDom();
        redrawAiCasingPreview();
      }
    });
    host.addEventListener("click", async function (e) {
      const t = e.target;
      if (!t || !t.id && !t.classList) return;
      if (t.id === "ai-csg-add") {
        const draft = persistDraftFromDom() || ensureCasingDraftShape(cache.casingSuggestion);
        if (!draft) return;
        draft.casings.push({
          id: uidLocal(),
          name: "Casing " + (draft.casings.length + 1),
          shoeMd: null,
          shoeTvd: null,
          kind: "casing",
          topTvd: null,
          style: "solid",
          reason: ""
        });
        cache.casingSuggestion = draft;
        saveCache();
        renderCasingResults();
        return;
      }
      if (t.classList.contains("ai-csg-del")) {
        const row = t.closest(".ai-csg-row");
        if (!row) return;
        const id = row.getAttribute("data-id");
        const draft = persistDraftFromDom() || ensureCasingDraftShape(cache.casingSuggestion);
        if (!draft) return;
        draft.casings = draft.casings.filter(function (c) { return c.id !== id; });
        cache.casingSuggestion = draft;
        saveCache();
        renderCasingResults();
        return;
      }
      if (t.id === "ai-csg-png" || t.id === "ai-csg-jpg" || t.id === "ai-csg-pdf") {
        try {
          persistDraftFromDom();
          const data = buildPreviewData();
          if (!data || !window.CasingSetting || !window.CasingSetting.exportFromData) {
            throw new Error("Modul casing belum siap.");
          }
          const kind = t.id === "ai-csg-jpg" ? "jpg" : t.id === "ai-csg-pdf" ? "pdf" : "png";
          await window.CasingSetting.exportFromData(data, kind, data.title);
          setStatus("ai-casing-status", "Export " + kind.toUpperCase() + " berhasil.");
        } catch (err) {
          setStatus("ai-casing-status", err.message || String(err));
        }
        return;
      }
      if (t.id === "ai-csg-to-tab") {
        try {
          const draft = persistDraftFromDom();
          if (!draft || !draft.casings.length) throw new Error("Belum ada usulan untuk disalin.");
          if (!window.CasingSetting || !window.CasingSetting.addOrReplaceWell) {
            throw new Error("Modul casing belum siap.");
          }
          const existing = (window.CasingSetting.wells() || []).some(function (w) {
            return ((w.name || "").trim().toLowerCase() === draft.wellName.toLowerCase());
          });
          let replace = false;
          if (existing) {
            replace = window.confirm(
              'Sumur "' + draft.wellName + '" sudah ada di tab Casing Setting Depth.\n\nOK = ganti data sumur itu.\nCancel = batalkan.'
            );
            if (!replace) return;
          }
          window.CasingSetting.addOrReplaceWell(
            {
              name: draft.wellName,
              color: draft.color,
              tdMd: draft.tdMd,
              tdTvd: draft.tdTvd,
              casings: draft.casings
            },
            { replaceByName: true }
          );
          setStatus(
            "ai-casing-status",
            existing
              ? 'Sumur "' + draft.wellName + '" di tab Casing sudah diperbarui.'
              : 'Sumur "' + draft.wellName + '" ditambahkan ke tab Casing Setting Depth.'
          );
        } catch (err) {
          setStatus("ai-casing-status", err.message || String(err));
        }
      }
    });
  }

  function tryParseJsonBlob(text) {
    if (!text) return null;
    const s = String(text);
    const start = s.indexOf("{");
    const end = s.lastIndexOf("}");
    if (start < 0 || end <= start) return null;
    try {
      return JSON.parse(s.slice(start, end + 1));
    } catch (e) {
      return null;
    }
  }

  function sampleCurve(points, maxN) {
    const list = Array.isArray(points) ? points : [];
    const cleaned = list
      .map(function (p) {
        return {
          depthTvd: numOrNull(p.depthTvd != null ? p.depthTvd : p.depth),
          value: numOrNull(p.value != null ? p.value : p.ppg)
        };
      })
      .filter(function (p) { return p.depthTvd != null && p.value != null; })
      .sort(function (a, b) { return a.depthTvd - b.depthTvd; });
    if (cleaned.length <= maxN) return cleaned;
    const out = [];
    for (let i = 0; i < maxN; i += 1) {
      const idx = Math.round((i * (cleaned.length - 1)) / (maxN - 1));
      out.push(cleaned[idx]);
    }
    return out;
  }

  function interpolateCurve(points, depthTvd) {
    const pts = sampleCurve(points, 200);
    if (!pts.length || depthTvd == null) return null;
    if (depthTvd <= pts[0].depthTvd) return pts[0].value;
    if (depthTvd >= pts[pts.length - 1].depthTvd) return pts[pts.length - 1].value;
    for (let i = 0; i < pts.length - 1; i += 1) {
      const a = pts[i];
      const b = pts[i + 1];
      if (depthTvd < a.depthTvd || depthTvd > b.depthTvd) continue;
      if (b.depthTvd === a.depthTvd) return a.value;
      const t = (depthTvd - a.depthTvd) / (b.depthTvd - a.depthTvd);
      return a.value + t * (b.value - a.value);
    }
    return null;
  }

  function drillingByWellName(snap) {
    const map = {};
    if (!snap || !snap.drilling) return map;
    let wells = [];
    if (Array.isArray(snap.drilling.wells) && snap.drilling.wells.length) {
      wells = snap.drilling.wells;
    } else if (snap.drilling.well || (snap.drilling.events && snap.drilling.events.length)) {
      wells = [{
        name: snap.drilling.well || "Well",
        td: snap.drilling.td,
        tdTvd: snap.drilling.tdTvd,
        formations: snap.drilling.formations,
        events: snap.drilling.events
      }];
    }
    wells.forEach(function (w) {
      const key = String(w.name || "").trim().toLowerCase();
      if (!key) return;
      const problems = (w.events || [])
        .map(function (e) {
          const depthTvd = numOrNull(e.depthTvd);
          const depthMd = numOrNull(e.depth);
          return {
            day: numOrNull(e.day),
            depthMd: depthMd,
            depthTvd: depthTvd,
            category: String(e.category || "").trim() || "Masalah",
            description: String(e.description || "").trim().slice(0, 240)
          };
        })
        .filter(function (e) { return e.depthTvd != null || e.depthMd != null; })
        .sort(function (a, b) {
          return (a.depthTvd != null ? a.depthTvd : 0) - (b.depthTvd != null ? b.depthTvd : 0);
        });
      map[key] = {
        id: w.id,
        casingWellId: w.casingWellId,
        name: w.name,
        tdMd: numOrNull(w.td),
        tdTvd: numOrNull(w.tdTvd),
        formations: (w.formations || []).map(function (f) {
          return {
            name: f.name || "",
            topMd: numOrNull(f.topMd != null ? f.topMd : f.top),
            baseMd: numOrNull(f.baseMd != null ? f.baseMd : f.base),
            topTvd: numOrNull(f.topTvd),
            baseTvd: numOrNull(f.baseTvd)
          };
        }),
        problems: problems,
        problemCount: problems.length
      };
    });
    return map;
  }

  function buildProblemBands(offsetWells, unit) {
    const bandSize = unit === "m" ? 150 : 500;
    const bands = {};
    (offsetWells || []).forEach(function (w) {
      (w.problems || []).forEach(function (p) {
        const d = p.depthTvd != null ? p.depthTvd : p.depthMd;
        if (d == null) return;
        const top = Math.floor(d / bandSize) * bandSize;
        const key = String(top);
        if (!bands[key]) {
          bands[key] = {
            bandTopTvd: top,
            bandBaseTvd: top + bandSize,
            count: 0,
            categories: {},
            wells: {}
          };
        }
        bands[key].count += 1;
        bands[key].categories[p.category] = (bands[key].categories[p.category] || 0) + 1;
        bands[key].wells[w.name] = (bands[key].wells[w.name] || 0) + 1;
      });
    });
    return Object.keys(bands)
      .map(function (k) {
        const b = bands[k];
        return {
          bandTopTvd: b.bandTopTvd,
          bandBaseTvd: b.bandBaseTvd,
          count: b.count,
          categories: b.categories,
          wells: Object.keys(b.wells),
          wellCounts: b.wells
        };
      })
      .sort(function (a, b) { return b.count - a.count || a.bandTopTvd - b.bandTopTvd; })
      .slice(0, 24);
  }

  function problemsNearDepth(offsetWells, depthTvd, window) {
    const win = window || 400;
    const hits = [];
    (offsetWells || []).forEach(function (w) {
      (w.problems || []).forEach(function (p) {
        const d = p.depthTvd != null ? p.depthTvd : p.depthMd;
        if (d == null || Math.abs(d - depthTvd) > win) return;
        hits.push({
          well: w.name,
          depthTvd: d,
          category: p.category,
          description: p.description
        });
      });
    });
    hits.sort(function (a, b) { return Math.abs(a.depthTvd - depthTvd) - Math.abs(b.depthTvd - depthTvd); });
    return hits;
  }

  function slimBoxplot(snap) {
    if (!snap || !snap.boxplot) return null;
    const plots = Array.isArray(snap.boxplot.plots) && snap.boxplot.plots.length
      ? snap.boxplot.plots
      : [snap.boxplot];
    return plots.slice(0, 4).map(function (p) {
      return {
        title: p.title || p.name || "",
        yLabel: p.yLabel || "",
        columns: (p.columns || []).slice(0, 12).map(function (c) {
          const vals = (c.values || []).filter(function (v) { return v != null && Number.isFinite(Number(v)); }).map(Number);
          if (!vals.length) return { name: c.name || "", n: 0 };
          vals.sort(function (a, b) { return a - b; });
          const q = function (f) {
            const pos = (vals.length - 1) * f;
            const lo = Math.floor(pos);
            const hi = Math.ceil(pos);
            return lo === hi ? vals[lo] : vals[lo] + (vals[hi] - vals[lo]) * (pos - lo);
          };
          return {
            name: c.name || "",
            n: vals.length,
            min: vals[0],
            q1: q(0.25),
            median: q(0.5),
            q3: q(0.75),
            max: vals[vals.length - 1]
          };
        })
      };
    });
  }

  function buildCasingAnalysisPayload(snap, wellName, notes, unit) {
    const drillMap = drillingByWellName(snap);
    const formations = (snap.casing && Array.isArray(snap.casing.formations) ? snap.casing.formations : [])
      .map(function (f) {
        return {
          name: f.name || "",
          topTvd: numOrNull(f.topTvd),
          baseTvd: numOrNull(f.baseTvd),
          color: f.color || null
        };
      })
      .filter(function (f) { return f.name || f.topTvd != null || f.baseTvd != null; });

    const offsets = (snap.casing && Array.isArray(snap.casing.wells) ? snap.casing.wells : [])
      .filter(function (w) {
        return ((w.name || "").trim().toLowerCase() !== String(wellName || "").trim().toLowerCase());
      })
      .map(function (w) {
        const key = String(w.name || "").trim().toLowerCase();
        const drill = drillMap[key] || null;
        const pp = sampleCurve(w.pp, 60);
        const fg = sampleCurve(w.fg, 60);
        return {
          name: w.name,
          tdMd: numOrNull(w.tdMd),
          tdTvd: numOrNull(w.tdTvd),
          casings: (w.casings || []).map(function (c) {
            return {
              name: c.name || "",
              shoeMd: numOrNull(c.shoeMd),
              shoeTvd: numOrNull(c.shoeTvd),
              kind: c.kind === "liner" ? "liner" : "casing",
              topTvd: numOrNull(c.topTvd),
              style: c.style || "solid"
            };
          }),
          porePressurePpg: pp,
          fractureGradientPpg: fg,
          hasPpFg: !!(pp.length || fg.length),
          problems: drill ? drill.problems.slice(0, 80) : [],
          problemCount: drill ? drill.problemCount : 0,
          drillingFormations: drill ? drill.formations : [],
          drillingTdMd: drill ? drill.tdMd : null,
          drillingTdTvd: drill ? drill.tdTvd : null
        };
      });

    const problemBands = buildProblemBands(offsets, unit);
    const withPp = offsets.filter(function (w) { return w.porePressurePpg.length; }).length;
    const withFg = offsets.filter(function (w) { return w.fractureGradientPpg.length; }).length;
    const totalProblems = offsets.reduce(function (n, w) { return n + (w.problemCount || 0); }, 0);

    return {
      proposedWell: wellName,
      designNotes: notes,
      unit: unit,
      analysisGoals: [
        "Usulkan shoe casing/liner yang praktis untuk sumur baru berdasarkan seluruh offset.",
        "Manfaatkan persebaran masalah drilling per kedalaman (losses, kick, stuck, dll).",
        "Jika PP/FG tersedia, pakai untuk menjustifikasi kedalaman shoe (cover PP, margin ke FG).",
        "PP/FG bersifat opsional: jika kosong, jelaskan keterbatasan dan andalkan offset shoe + masalah + formasi."
      ],
      formations: formations,
      offsetWells: offsets,
      problemDepthBands: problemBands,
      mudOrPropertyDistributions: slimBoxplot(snap),
      dataCoverage: {
        offsetWellCount: offsets.length,
        wellsWithProblems: offsets.filter(function (w) { return w.problemCount > 0; }).length,
        totalProblems: totalProblems,
        wellsWithPorePressure: withPp,
        wellsWithFractureGradient: withFg,
        formationCount: formations.length
      }
    };
  }

  // ---- Drilling mud suggestion -------------------------------------------
  // Mirrors the casing flow: same snapshot, same provider plumbing, same
  // persist/render pattern. Mud properties come from the Box Plot tab.

  function renderMudWellOptions() {
    const select = document.getElementById("ai-mud-name");
    if (!select) return;
    const snap = collectProjectSnapshot();
    const wells = snap.casing && Array.isArray(snap.casing.wells) ? snap.casing.wells : [];
    const named = wells.filter(function (well) { return String(well.name || "").trim(); });
    const current = cache.mudInputs?.wellId;
    const active = snap.casing && named.find(function (well) { return well.id === snap.casing.activeWellId; });
    const preferred = named.find(well => well.id === current) || active || named[0] || null;
    select.replaceChildren(...named.map(well => new Option(well.name.trim(), well.id)));
    select.disabled = !named.length;
    if (preferred) select.value = preferred.id;
    if (!named.length) {
      select.add(new Option("Belum ada sumur terdaftar", ""));
      setStatus("ai-mud-status", "Tambahkan nama sumur pada tab Casing Setting Depth terlebih dahulu.");
    }
    const source = document.getElementById("ai-mud-source");
    if (!source) return;
    const chosen = String(cache.mudInputs?.source || "auto");
    source.replaceChildren(new Option("Otomatis · sumur target", "auto"),
      new Option("Casing Setting Depth · tabel formasi", "casing"),
      ...mudDrillingWells(snap).map(well => new Option("Drilling Summary · " + well.name, "drilling:" + well.id)));
    if (chosen.startsWith("drilling:") && !Array.from(source.options).some(option => option.value === chosen)) {
      source.add(new Option("Drilling Summary · sumur sumber tidak ditemukan", chosen));
    }
    source.value = Array.from(source.options).some(option => option.value === chosen) ? chosen : "auto";
    source.disabled = !preferred;
    const formation = mudFormationSource(snap, preferred, source.value);
    setStatus("ai-mud-source-status", formation.label + " · " + formation.rows.length + " formasi.");
  }

  function mudDrillingWells(snap) {
    const drilling = snap.drilling;
    if (drilling?.wells?.length) return drilling.wells;
    return drilling?.well ? [{ id: "legacy", name: drilling.well, formations: drilling.formations }] : [];
  }

  function mudFormationSource(snap, target, mode) {
    const wells = mudDrillingWells(snap);
    const key = name => String(name || "").trim().toLowerCase();
    const drilling = mode.startsWith("drilling:") ? wells.find(well => "drilling:" + well.id === mode) :
      mode === "auto" && target ? wells.find(well => well.casingWellId === target.id && well.formations?.length) ||
        wells.find(well => !well.casingWellId && key(well.name) === key(target.name) && well.formations?.length) : null;
    const casing = !drilling && (mode === "auto" || mode === "casing");
    const rows = (drilling ? drilling.formations || [] : casing ? snap.casing?.formations || [] : [])
      .map(f => ({
        name: String(f.name || "").trim(), color: f.color,
        lithology: window.Lithology.normalize(f.lithology),
        topMd: numOrNull(f.topMd), baseMd: numOrNull(f.baseMd),
        topTvd: numOrNull(f.topTvd), baseTvd: numOrNull(f.baseTvd)
      })).filter(f => f.name || f.baseMd != null || f.baseTvd != null);
    const label = drilling ? "Drilling Summary · " + drilling.name :
      casing ? "Casing Setting Depth · tabel formasi" : "Sumur sumber Drilling Summary tidak ditemukan";
    return { label, rows, missing: !drilling && !casing };
  }

  function mudSnapshotInFeet(snap) {
    if (snap.casing?.unit !== "m") return snap;
    const feet = value => value == null ? null : value / 0.3048;
    const casing = {
      ...snap.casing, unit: "ft",
      formations: (snap.casing.formations || []).map(f => ({
        ...f, topTvd: feet(f.topTvd), baseTvd: feet(f.baseTvd),
        topMd: feet(f.topMd), baseMd: feet(f.baseMd)
      })),
      wells: (snap.casing.wells || []).map(well => ({
        ...well, tdMd: feet(well.tdMd), tdTvd: feet(well.tdTvd),
        casings: (well.casings || []).map(c => ({ ...c, shoeMd: feet(c.shoeMd), shoeTvd: feet(c.shoeTvd), topTvd: feet(c.topTvd) }))
      }))
    };
    // PP/FG and the Drilling Summary are already stored in feet.
    return { ...snap, casing };
  }

  function mudColumns(snap) {
    const plots = (snap && snap.boxplot && Array.isArray(snap.boxplot.plots) && snap.boxplot.plots.length)
      ? snap.boxplot.plots
      : (snap && snap.boxplot ? [snap.boxplot] : []);
    const cols = [];
    plots.forEach(function (p, pi) {
      (p.columns || []).forEach(function (c) {
        const vals = (c.values || []).filter(function (v) { return v != null && Number.isFinite(Number(v)); }).map(Number);
        if (!vals.length) return;
        vals.sort(function (a, b) { return a - b; });
        const q = function (f) {
          const pos = (vals.length - 1) * f;
          const lo = Math.floor(pos);
          const hi = Math.ceil(pos);
          return lo === hi ? vals[lo] : vals[lo] + (vals[hi] - vals[lo]) * (pos - lo);
        };
        cols.push({
          plot: p.title || p.name || ("Plot " + (pi + 1)),
          name: (c.name || "").trim() || ("Kolom " + (cols.length + 1)),
          n: vals.length,
          min: vals[0], q1: q(0.25), median: q(0.5), q3: q(0.75), max: vals[vals.length - 1],
          values: vals.slice()
        });
      });
    });
    return cols;
  }

  function mudPropertyName(name) {
    return String(name || "").trim().toLowerCase();
  }

  function isMudWeight(name) {
    return /(mud\s*weight|\bmw\b|densit|ppg|sg\b|kg\/m|mud\s*density)/i.test(mudPropertyName(name));
  }

  // Hole sections: casing strings of the target well if present, else offset
  // casing, else formations, else one full-hole section. Never invented.
  function holeSections(casingWell, drill, formationRows) {
    const casingRows = (casingWell && Array.isArray(casingWell.casings) ? casingWell.casings : [])
      .map(function (c) {
        return { name: (c.name || "Casing").trim(),
          shoeTvd: numOrNull(c.shoeTvd), shoeMd: numOrNull(c.shoeMd) };
      })
      .filter(function (c) { return (c.shoeTvd != null && c.shoeTvd > 0) || (c.shoeMd != null && c.shoeMd > 0); });
    const allMd = casingRows.every(c => c.shoeMd > 0);
    const casings = casingRows.sort((a, b) => allMd ? a.shoeMd - b.shoeMd : a.shoeTvd - b.shoeTvd);
    const increasing = field => casings.every((c, i) => c[field] > (i ? casings[i - 1][field] : 0) && c[field] != null);
    const casingUsesTvd = increasing("shoeTvd");
    const casingUsesMd = increasing("shoeMd");

    if (casings.length && (casingUsesTvd || casingUsesMd)) {
      let prevTvd = 0, prevMd = 0;
      return casings.map(function (c, i) {
        const section = { section: c.name + (i === 0 ? " section" : ""),
          topTvd: casingUsesTvd ? prevTvd : null,
          baseTvd: casingUsesTvd ? c.shoeTvd : null,
          topMd: casingUsesMd ? prevMd : null,
          baseMd: casingUsesMd ? c.shoeMd : null,
          source: "casing strings" };
        if (casingUsesTvd) prevTvd = c.shoeTvd;
        if (casingUsesMd) prevMd = c.shoeMd;
        return section;
      });
    }

    const formations = formationRows.filter(function (f) {
      return f.baseTvd > (f.topTvd ?? 0) || f.baseMd > (f.topMd ?? 0);
    }).sort(function (a, b) {
      return (a.baseTvd != null ? a.baseTvd : a.baseMd || 0) -
        (b.baseTvd != null ? b.baseTvd : b.baseMd || 0);
    });
    if (formations.length) {
      return formations.map(f => ({ section: f.name || "Formasi",
        topTvd: f.baseTvd != null ? f.topTvd ?? 0 : null, baseTvd: f.baseTvd,
        topMd: f.baseMd != null ? f.topMd ?? 0 : null, baseMd: f.baseMd, source: "selected formation source" }));
    }

    const tdTvd = numOrNull(casingWell.tdTvd) ?? drill?.tdTvd;
    const tdMd = numOrNull(casingWell.tdMd) ?? drill?.tdMd;
    if (tdTvd != null || tdMd != null) {
      return [{ section: "Full hole", topTvd: 0, baseTvd: tdTvd,
        topMd: 0, baseMd: tdMd, source: "well TD" }];
    }
    return [];
  }

  function hazardsInSection(drillMap, section) {
    const out = [];
    const seen = {};
    Object.keys(drillMap || {}).forEach(function (key) {
      const w = drillMap[key];
      (w.problems || []).forEach(function (p) {
        // Do not compare MD against TVD: use only matching depth references.
        let depth = null, reference = "";
        if (p.depthTvd != null && section.topTvd != null && section.baseTvd != null) {
          depth = p.depthTvd; reference = "TVD";
          if (depth < section.topTvd || depth > section.baseTvd) return;
        } else if (p.depthMd != null && section.topMd != null && section.baseMd != null) {
          depth = p.depthMd; reference = "MD";
          if (depth < section.topMd || depth > section.baseMd) return;
        } else return;
        const cat = (p.category || "Masalah").trim();
        seen[cat] = (seen[cat] || 0) + 1;
        out.push({ well: w.name || key, depth: depth, depthReference: reference,
          category: cat, description: p.description || "" });
      });
    });
    const counts = Object.keys(seen).map(function (cat) { return { category: cat, count: seen[cat] }; })
      .sort(function (a, b) { return b.count - a.count; });
    return { events: out.slice(0, 100), counts: counts, total: out.length };
  }

  function casingPpFgEvidence(snap, section) {
    // PP/FG curves are stored in Casing Setting Depth per offset well.
    // They are TVD-referenced; never compare them with an MD-only interval.
    const wells = snap && snap.casing && Array.isArray(snap.casing.wells) ? snap.casing.wells : [];
    const top = numOrNull(section.topTvd);
    const base = numOrNull(section.baseTvd);
    if (top == null || base == null) {
      return { available: false, depthReference: "TVD", reason: "Hole section has no complete TVD interval", wells: [] };
    }
    const evidence = wells.map(function (w) {
      const pp = sampleCurve(w.pp, 500).filter(function (p) { return p.depthTvd >= top && p.depthTvd <= base; });
      const fg = sampleCurve(w.fg, 500).filter(function (p) { return p.depthTvd >= top && p.depthTvd <= base; });
      const mid = (top + base) / 2;
      const ppMid = interpolateCurve(w.pp, mid);
      const fgMid = interpolateCurve(w.fg, mid);
      if (!pp.length && !fg.length && ppMid == null && fgMid == null) return null;
      return {
        well: w.name || "Unnamed offset",
        porePressurePoints: pp,
        fractureGradientPoints: fg,
        porePressureAtMidTvd: ppMid,
        fractureGradientAtMidTvd: fgMid,
        ppPointCount: pp.length,
        fgPointCount: fg.length
      };
    }).filter(Boolean);
    return {
      available: evidence.length > 0,
      depthReference: "TVD",
      topTvd: top,
      baseTvd: base,
      midpointTvd: (top + base) / 2,
      wells: evidence,
      wellsWithPp: evidence.filter(function (w) { return w.ppPointCount || w.porePressureAtMidTvd != null; }).length,
      wellsWithFg: evidence.filter(function (w) { return w.fgPointCount || w.fractureGradientAtMidTvd != null; }).length
    };
  }

  function buildMudAnalysisPayload(snap, targetCasing, formation, notes) {
    const wellName = targetCasing.name.trim();
    const drillMap = drillingByWellName(snap);
    const targetDrill = Object.values(drillMap).find(w => w.casingWellId === targetCasing.id) ||
      Object.values(drillMap).find(w => !w.casingWellId && w.name.trim().toLowerCase() === wellName.toLowerCase());
    const offsetMap = Object.fromEntries(Object.entries(drillMap).filter(([, well]) => well !== targetDrill));
    const sections = holeSections(targetCasing, targetDrill, formation.rows).map(function (s) {
      const hz = hazardsInSection(offsetMap, s);
      const ppfg = casingPpFgEvidence(snap, s);
      return {
        section: s.section,
        topTvd: s.topTvd,
        baseTvd: s.baseTvd,
        topMd: s.topMd,
        baseMd: s.baseMd,
        depthSource: s.source,
        porePressureFractureGradient: ppfg,
        hazardCounts: hz.counts.slice(0, 10),
        hazardEvents: hz.events,
        hazardTotal: hz.total
      };
    });

    const columns = mudColumns(snap);
    const mudWeights = columns.filter(function (c) { return isMudWeight(c.name); });
    const offsetWells = Object.entries(offsetMap).map(function ([k, w]) {
      return {
        name: w.name || k,
        tdMd: w.tdMd,
        tdTvd: w.tdTvd,
        problemCount: w.problemCount || 0,
        formations: (w.formations || []),
        events: (w.problems || []).map(function (p) {
          return { day: p.day, depthMd: p.depthMd, depthTvd: p.depthTvd,
            category: p.category, description: p.description };
        })
      };
    });
    return {
      proposedWell: wellName,
      targetWell: {
        name: wellName,
        casingSettingDepthAvailable: !!targetCasing,
        casingStrings: targetCasing && Array.isArray(targetCasing.casings) ? targetCasing.casings.map(function (c) {
          return { name: c.name || "", kind: c.kind, style: c.style,
            shoeMd: numOrNull(c.shoeMd), shoeTvd: numOrNull(c.shoeTvd), topTvd: numOrNull(c.topTvd) };
        }) : [],
        drillingSummaryAvailable: !!targetDrill,
        tdMd: numOrNull(targetCasing.tdMd) ?? targetDrill?.tdMd ?? null,
        tdTvd: numOrNull(targetCasing.tdTvd) ?? targetDrill?.tdTvd ?? null,
        problemCount: targetDrill ? targetDrill.problemCount : 0,
        formations: formation.rows,
        events: targetDrill ? targetDrill.problems : []
      },
      designNotes: notes,
      unit: "ft",
      analysisGoals: [
        "Usulkan sistem lumpur dan properti lumpur per seksi lubang berdasarkan seluruh data proyek.",
        "Gunakan sebaran masalah drilling per kedalaman (loss, kick, stuck, pack off, dll) sebagai bukti utama.",
        "Gunakan statistik properti lumpur historis dari tab Box Plot sebagai rentang acuan; sebutkan median dan sebarannya.",
        "Baca juga kurva Pore Pressure (PP) dan Fracture Gradient (FG) yang diinput user pada tab Casing Setting Depth untuk setiap offset well, lalu korelasikan dengan interval hole section berdasarkan TVD.",
        "Gunakan PP/FG untuk menilai mud-weight operating window dan margin terhadap influx/losses; pertimbangkan ECD, surge/swab, uncertainty, dan kick/loss tolerance. Jangan menganggap MW harus tepat di tengah PP-FG atau memberi angka target yang tidak didukung data.",
        "Jika PP atau FG tidak tersedia pada interval, nyatakan keterbatasan itu dan jangan mengarang kurva atau nilai.",
        "Jika properti tertentu tidak tersedia, katakan tidak tersedia dan jangan mengarang angka."
      ],
      holeSections: sections,
      formationSource: formation.label,
      formations: formation.rows,
      offsetWells,
      mudPropertyDistributions: columns,
      mudWeightDistributions: mudWeights,
      dataCoverage: {
        sectionCount: sections.length,
        offsetWellCount: offsetWells.length,
        targetDrillingSummaryAvailable: !!targetDrill,
        totalProblems: offsetWells.reduce(function (n, w) { return n + w.problemCount; }, 0) + (targetDrill?.problemCount || 0),
        totalMudSamples: columns.reduce(function (n, c) { return n + c.n; }, 0),
        mudPropertyCount: columns.length,
        mudWeightPropertyCount: mudWeights.length,
        formationCount: formation.rows.length
      }
    };
  }

  function ensureMudDraftShape(item) {
    if (!item || typeof item !== "object") return null;
    const sections = Array.isArray(item.sections) ? item.sections.map(function (s) {
      return {
        section: String(s.section || s.name || "Section").trim(),
        topTvd: numOrNull(s.topTvd),
        baseTvd: numOrNull(s.baseTvd),
        topMd: numOrNull(s.topMd),
        baseMd: numOrNull(s.baseMd),
        hazards: Array.isArray(s.hazards) ? s.hazards.map(String) : (s.hazards ? [String(s.hazards)] : []),
        mudPerformance: String(s.mudPerformance || "").trim(),
        system: String(s.system || s.mudSystem || "").trim(),
        properties: Array.isArray(s.properties) ? s.properties.map(function (p) {
          return { name: String(p.name || "").trim(), value: String(p.value == null ? "" : p.value).trim(), note: String(p.note || "").trim() };
        }) : [],
        justification: String(s.justification || s.reason || "").trim()
      };
    }) : [];
    return {
      wellName: (item.wellName || item.proposedWell || "Proposed well").trim(),
      unit: item.unit === "m" ? "m" : "ft",
      text: String(item.text || item.summary || "").trim(),
      savedAt: item.savedAt || new Date().toISOString(),
      analysisMeta: item.analysisMeta || null,
      reportData: item.reportData || null,
      sections: sections
    };
  }

  function parseMudProposal(rawText, fallbackName, unit) {
    // Providers do not always follow the exact JSON formatting requested: some
    // wrap JSON in markdown, prepend a short sentence, or use snake_case keys.
    // Extract the first complete JSON object rather than relying on first/last braces.
    function extractObject(source) {
      const s = String(source || "").replace(/```(?:json)?/gi, "").replace(/```/g, "").trim();
      const start = s.indexOf("{");
      if (start < 0) return null;
      let depth = 0, quoted = false, escaped = false;
      for (let i = start; i < s.length; i += 1) {
        const ch = s[i];
        if (quoted) {
          if (escaped) escaped = false;
          else if (ch === "\\") escaped = true;
          else if (ch === '"') quoted = false;
          continue;
        }
        if (ch === '"') quoted = true;
        else if (ch === "{") depth += 1;
        else if (ch === "}") {
          depth -= 1;
          if (depth === 0) {
            try { return JSON.parse(s.slice(start, i + 1)); } catch (e) { return null; }
          }
        }
      }
      return null;
    }
    const blob = extractObject(rawText) || tryParseJsonBlob(rawText);
    if (!blob || typeof blob !== "object") return null;
    const rawSections = blob.sections || blob.holeSections || blob.hole_sections || blob.recommendations || blob.mudProgram || [];
    const normalized = Array.isArray(rawSections) ? rawSections.map(function (s) {
      s = s || {};
      return {
        section: s.section || s.sectionName || s.section_name || s.holeSection || s.hole_section || s.name,
        topTvd: s.topTvd != null ? s.topTvd : s.top_tvd,
        baseTvd: s.baseTvd != null ? s.baseTvd : (s.base_tvd != null ? s.base_tvd : s.bottomTvd),
        topMd: s.topMd != null ? s.topMd : s.top_md,
        baseMd: s.baseMd != null ? s.baseMd : (s.base_md != null ? s.base_md : s.bottomMd),
        hazards: s.hazards || s.risks || s.drillingHazards || [],
        mudPerformance: s.mudPerformance || s.mud_performance || s.historicalMudPerformance || "",
        system: s.system || s.mudSystem || s.mud_system || s.recommendedMudSystem || s.recommended_mud_system || "",
        properties: s.properties || s.mudProperties || s.mud_properties || s.recommendedProperties || [],
        justification: s.justification || s.reason || s.rationale || ""
      };
    }) : [];
    const draft = ensureMudDraftShape({
      wellName: blob.wellName || blob.well_name || blob.proposedWell || blob.proposed_well || fallbackName,
      unit: blob.unit || unit,
      text: blob.summary || blob.overallSummary || blob.overall_summary || blob.text || "",
      sections: normalized
    });
    return draft && draft.sections.length ? draft : null;
  }

  function fmtNum(value, digits) {
    const n = numOrNull(value);
    if (n == null) return "–";
    const d = digits == null ? 1 : digits;
    return d === 0 ? String(Math.round(n)) : n.toFixed(d);
  }

  function demoMudCompletion(payload) {
    const unit = (payload && payload.unit) === "m" ? "m" : "ft";
    const sections = (payload && payload.holeSections) || [];
    const cols = (payload && payload.mudPropertyDistributions) || [];
    const mw = (payload && payload.mudWeightDistributions) || [];
    const coverage = (payload && payload.dataCoverage) || {};

    const propText = function (c) {
      return c.name + ": median " + fmtNum(c.median, 2) + " (" + fmtNum(c.q1, 2) + "–" + fmtNum(c.q3, 2) + ", n=" + c.n + ")";
    };

    const out = sections.map(function (s) {
      const hz = (s.hazardCounts || []).slice(0, 4).map(function (h) { return h.category + "×" + h.count; });
      const hasLoss = (s.hazardCounts || []).some(function (h) { return /loss|hilang/i.test(h.category); });
      const hasKick = (s.hazardCounts || []).some(function (h) { return /kick|influx|gas/i.test(h.category); });
      const hasStuck = (s.hazardCounts || []).some(function (h) { return /stuck|pack|tight|overpull/i.test(h.category); });

      const system = hasLoss && hasKick
        ? "Lumpur inhibitive dengan LCM siap pakai; pertimbangkan MW bertahap"
        : hasLoss
          ? "Lumpur loss-preventive (LCM, viskositas terkontrol)"
          : hasKick
            ? "Lumpur weighted dengan margin kick tolerance"
            : hasStuck
              ? "Lumpur low-solids, lubricity tinggi, filtrasi rendah"
              : "Lumpur water-based standar sesuai program";

      const props = [];
      if (mw.length) {
        props.push({
          name: mw[0].name,
          value: fmtNum(mw[0].q1, 2) + "–" + fmtNum(mw[0].q3, 2),
          note: "rentang antar-kuartil historis; median " + fmtNum(mw[0].median, 2) + " (" + mw[0].n + " data)"
        });
      }
      cols.filter(function (c) { return !isMudWeight(c.name); }).slice(0, 3).forEach(function (c) {
        props.push({ name: c.name, value: fmtNum(c.q1, 2) + "–" + fmtNum(c.q3, 2), note: "median " + fmtNum(c.median, 2) + " (n=" + c.n + ")" });
      });

      const perf = cols.length
        ? cols.slice(0, 3).map(propText).join("; ")
        : "Belum ada data properti lumpur di tab Box Plot.";

      const just = "Seksi " + s.section + " (" + fmtNum(s.topTvd, 0) + "–" + fmtNum(s.baseTvd, 0) + " " + unit + ")" +
        (s.hazardTotal ? ": " + s.hazardTotal + " masalah offset tercatat" + (hz.length ? " (" + hz.join(", ") + ")" : "") : ": tidak ada masalah offset tercatat") +
        ". Rekomendasi mengikuti pola masalah dominan" +
        (mw.length ? " dan rentang MW historis" : " (tanpa data MW historis)") + ".";

      return {
        section: s.section,
        topTvd: s.topTvd,
        baseTvd: s.baseTvd,
        hazards: hz,
        mudPerformance: perf,
        system: system,
        properties: props,
        justification: just
      };
    });

    return JSON.stringify({
      wellName: (payload && payload.proposedWell) || "Proposed well",
      unit: unit,
      summary: "[DEMO · tanpa API key] " + out.length + " seksi dianalisis dari " +
        (coverage.offsetWellCount || 0) + " sumur offset, " + (coverage.totalProblems || 0) +
        " masalah drilling, dan " + (coverage.mudPropertyCount || 0) + " properti lumpur historis" +
        (coverage.mudPropertyCount ? "" : " (data Box Plot kosong)") +
        ". Angka properti adalah statistik historis, bukan rekomendasi engineering final.",
      sections: out
    });
  }

  function renderMudResults() {
    const host = document.getElementById("ai-mud-results");
    if (!host) return;
    const draft = ensureMudDraftShape(cache.mudSuggestion);
    if (!draft || !draft.sections.length) {
      host.innerHTML =
        '<div class="empty-state"><strong>Belum ada usulan lumpur</strong>' +
        "<span>Isi nama sumur (opsional), lalu Generate. Data drilling dan properti lumpur dari Box Plot dipakai otomatis.</span></div>";
      return;
    }
    cache.mudSuggestion = draft;
    const unit = draft.unit || "ft";
    const meta = draft.analysisMeta || {};
    const formations = Array.isArray(draft.reportData?.formations) ? draft.reportData.formations.filter(Boolean) : [];
    host.innerHTML =
      '<div data-mud-report></div><details class="ai-mud-text"><summary>Lihat laporan sebagai teks</summary>' +
      '<article class="ai-card ai-mud-summary">' +
        "<h3>Usulan lumpur — " + escHtml(draft.wellName) + "</h3>" +
        (draft.reportData?.source ? '<p class="micro">Sumber formasi: ' + escHtml(draft.reportData.source) + "</p>" : "") +
        '<p class="micro">Cakupan: ' + (meta.sectionCount || draft.sections.length) + " seksi, " +
          (meta.offsetWellCount || 0) + " sumur offset, " + (meta.totalProblems || 0) + " masalah drilling, " +
          (meta.mudPropertyCount || 0) + " properti lumpur historis, " +
          (meta.totalMudSamples || 0) + " sampel" +
          (meta.mudPropertyCount ? "" : " — data Box Plot belum diisi") + ".</p>" +
        (draft.text ? "<p>" + escHtml(draft.text) + "</p>" : "") +
      "</article>" +
      (formations.length ? '<table class="ai-mud-formation-table" aria-label="Formasi yang digunakan">' +
        '<thead><tr><th>Formasi</th><th>Litologi</th><th>Interval</th></tr></thead><tbody>' +
        formations.map(f => "<tr><td>" + escHtml(f.name || "Formasi") + "</td><td>" +
          escHtml(window.Lithology.TYPES.find(type => type.id === f.lithology)?.label || "Belum diisi") +
          "</td><td>" + ["Tvd", "Md"].filter(key => f["top" + key] != null || f["base" + key] != null)
            .map(key => escHtml(fmtNum(f["top" + key], 1) + "–" + fmtNum(f["base" + key], 1) + " " + unit + " " + key.toUpperCase()))
            .join(" · ") + "</td></tr>").join("") + "</tbody></table>" : "") +
      draft.sections.map(function (s) {
        const hasTvd = s.topTvd != null || s.baseTvd != null;
        const top = hasTvd ? s.topTvd : s.topMd;
        const base = hasTvd ? s.baseTvd : s.baseMd;
        const range = (top == null ? "0" : fmtNum(top, 0)) + " – " + fmtNum(base, 0) + " " + unit +
          (hasTvd ? " TVD" : " MD");
        return '<article class="ai-card ai-mud-section">' +
          "<h4>" + escHtml(s.section) + ' <span class="ai-mud-range">' + escHtml(range) + "</span></h4>" +
          '<dl class="ai-mud-dl">' +
            "<dt>Bahaya drilling</dt><dd>" + (s.hazards.length ? escHtml(s.hazards.join(", ")) : "<em>tidak tercatat</em>") + "</dd>" +
            "<dt>Kinerja lumpur historis</dt><dd>" + (s.mudPerformance ? escHtml(s.mudPerformance) : "<em>data tidak tersedia</em>") + "</dd>" +
            "<dt>Sistem lumpur disarankan</dt><dd>" + escHtml(s.system || "–") + "</dd>" +
            "<dt>Properti disarankan</dt><dd>" +
              (s.properties.length
                ? '<ul class="ai-mud-props">' + s.properties.map(function (p) {
                    return "<li><b>" + escHtml(p.name) + ":</b> " + escHtml(p.value) +
                      (p.note ? ' <span class="micro">(' + escHtml(p.note) + ")</span>" : "") + "</li>";
                  }).join("") + "</ul>"
                : "<em>tidak tersedia</em>") +
            "</dd>" +
            "<dt>Justifikasi</dt><dd>" + escHtml(s.justification || "–") + "</dd>" +
          "</dl>" +
        "</article>";
      }).join("") +
      '<p class="micro">Disimpan: ' + escHtml(draft.savedAt || "") + ". Rekomendasi bersifat indikatif; validasi dengan program lumpur dan standar perusahaan.</p></details>";
    window.MigasMudReport.render(host.querySelector("[data-mud-report]"), draft);
  }

  function rememberMudInputs() {
    cache.mudInputs = {
      wellId: document.getElementById("ai-mud-name").value,
      source: document.getElementById("ai-mud-source").value
    };
    saveCache();
    renderMudWellOptions();
  }

  async function generateMudSuggestion() {
    renderMudWellOptions();
    const wellId = document.getElementById("ai-mud-name").value;
    const source = document.getElementById("ai-mud-source").value;
    const notes = ((document.getElementById("ai-mud-notes") || {}).value || "").trim();
    const snap = mudSnapshotInFeet(collectProjectSnapshot());
    const well = snap.casing?.wells?.find(item => item.id === wellId);
    if (!well?.name?.trim()) {
      setStatus("ai-mud-status", "Pilih nama sumur proposed dari daftar Casing Setting Depth.");
      return;
    }
    const formation = mudFormationSource(snap, well, source);
    if (formation.missing) {
      setStatus("ai-mud-status", "Pilih sumber formasi yang tersedia.");
      return;
    }
    const wellName = well.name.trim();
    const activeCache = cache;
    const demo = settings.provider === "demo";
    const button = document.getElementById("ai-generate-mud");
    button.disabled = true;
    setStatus("ai-mud-status", "Menganalisis " + wellName + " dengan sumber formasi " + formation.label + "…");
    try {
      const analysis = buildMudAnalysisPayload(snap, well, formation, notes);
      if (!analysis.holeSections.length) {
        throw new Error("Belum ada seksi lubang. Isi casing/TD di tab Casing atau Formasi di tab Drilling.");
      }
      const text = await chatCompletion(
        [
          {
            role: "system",
            content:
              "You are a senior drilling fluids engineer designing a mud program. " +
               "Use ALL supplied project evidence, including every available numeric mud sample in each Box Plot property column. " +
              "Use the explicitly selected formations and lithology as the formation track source. Other wells' formations are offset context only. Do not infer missing lithology. All supplied depths are in feet. " +
              "The selected proposedWell and targetWell object identify the design target. Use targetWell.casingStrings for target hole sections; use targetWell drilling data only when drillingSummaryAvailable is true. " +
              "Treat offsetWells only as offset/reference evidence; never silently substitute an offset as the target if the selected well has no Drilling Summary. State clearly when target drilling data is unavailable. " +
              "Use available PP (pore pressure) / FG (fracture gradient) curves from Casing Setting Depth and clearly distinguish target-well data from offset-well data. " +
              "For each section, correlate PP/FG curve points from every available offset well against the section TVD interval; these curves are TVD-referenced. Match TVD only to TVD and MD only to MD; never infer a depth reference when it is absent. " +
              "Use PP and FG to assess the mud-weight operating window, influx/loss risk, ECD and uncertainty; do not invent PP/FG values or claim a safe window if the evidence does not support one. " +
              "and historical mud property distributions (count, min, q1, median, q3, max) from the Box Plot data. " +
              "Correlate problems with depth to justify each mud system (e.g. losses -> LCM/loss-preventive, " +
              "kick/influx -> higher MW with kick-tolerance margin, stuck pipe/tight hole -> low-solids, lubricity, low filtrate). " +
               "Never invent mud property numbers: quote ranges and medians from the provided distributions only. " +
              "The values arrays are the complete recorded samples; use them to assess spread and outliers, not just the quartiles. " +
              "If a property family is missing, state that it is unavailable. " +
              "Reply with ONLY valid JSON (no markdown) matching: " +
              '{"wellName":string,"unit":"ft"|"m","summary":string,"sections":[{"section":string,"topTvd":number|null,"baseTvd":number|null,"topMd":number|null,"baseMd":number|null,' +
              '"hazards":[string],"mudPerformance":string,"system":string,' +
              '"properties":[{"name":string,"value":string,"note":string}],"justification":string}]}. ' +
              "One entry per hole section, in increasing depth order, using the section names supplied. " +
              "All prose fields must be Indonesian, specific, and cite the evidence (well names, counts, depths, property medians/ranges). " +
              "summary: 2-4 Indonesian sentences on the overall mud philosophy and the main risk drivers. " +
              "properties values should be ranges or single values with units as they appear in the data."
          },
          {
            role: "user",
            content: "Analisis dataset proyek berikut dan susun usulan lumpur drilling per seksi lubang.\n" +
              JSON.stringify(analysis)
          }
        ],
        { temperature: 0.2, maxTokens: 12000, fallbackMaxTokens: 7000, statusId: "ai-mud-status" }
      );
      if (cache !== activeCache) return;
      const draft = parseMudProposal(text, wellName, analysis.unit);
      if (!draft || !draft.sections.length) {
        throw new Error("AI tidak mengembalikan seksi lumpur yang bisa diparse. Coba lagi atau ganti provider.");
      }
      draft.savedAt = new Date().toISOString();
      draft.wellName = wellName;
      if (!draft.text) draft.text = String(text || "").trim();
      draft.analysisMeta = analysis.dataCoverage;
      draft.reportData = { source: formation.label, formations: formation.rows, casings: analysis.targetWell.casingStrings,
        tdMd: analysis.targetWell.tdMd, tdTvd: analysis.targetWell.tdTvd, demo };
      cache.mudSuggestion = draft;
      saveCache();
      renderMudResults();
      const cov = analysis.dataCoverage || {};
      setStatus(
        "ai-mud-status",
        "Usulan siap. Seksi: " + (cov.sectionCount || 0) +
          ", masalah: " + (cov.totalProblems || 0) +
          ", properti lumpur: " + (cov.mudPropertyCount || 0) +
          ", sampel lumpur: " + (cov.totalMudSamples || 0) +
          ", dengan data PP/FG: " + (analysis.holeSections.reduce(function (n, section) { return n + ((section.porePressureFractureGradient && section.porePressureFractureGradient.available) ? 1 : 0); }, 0)) + "/" + (analysis.holeSections.length) + " seksi."
      );
    } catch (err) {
      setStatus("ai-mud-status", err.message || String(err));
    } finally {
      button.disabled = false;
    }
  }

  function demoReasonForShoe(name, mid, arr, unit, offsets, formations) {
    const wells = Array.from(new Set(arr.map(function (x) { return x.from; }).filter(Boolean)));
    const vals = arr.map(function (x) { return x.tvd; });
    const min = vals[0];
    const max = vals[vals.length - 1];
    const near = problemsNearDepth(offsets, mid.tvd, unit === "m" ? 120 : 400).slice(0, 6);
    const catCount = {};
    near.forEach(function (p) {
      catCount[p.category] = (catCount[p.category] || 0) + 1;
    });
    const catText = Object.keys(catCount)
      .sort(function (a, b) { return catCount[b] - catCount[a]; })
      .slice(0, 4)
      .map(function (c) { return c + "×" + catCount[c]; })
      .join(", ");

    let fmHit = null;
    (formations || []).forEach(function (f) {
      if (f.topTvd == null || f.baseTvd == null) return;
      if (mid.tvd >= f.topTvd && mid.tvd <= f.baseTvd) fmHit = f.name || fmHit;
    });

    let ppVals = [];
    let fgVals = [];
    (offsets || []).forEach(function (w) {
      const pp = interpolateCurve(w.porePressurePpg, mid.tvd);
      const fg = interpolateCurve(w.fractureGradientPpg, mid.tvd);
      if (pp != null) ppVals.push(pp);
      if (fg != null) fgVals.push(fg);
    });
    ppVals.sort(function (a, b) { return a - b; });
    fgVals.sort(function (a, b) { return a - b; });

    let reason =
      "Median shoe TVD " + Math.round(mid.tvd) + " " + unit + " dari " + arr.length +
      " string sejenis di offset" +
      (wells.length ? " (" + wells.slice(0, 5).join(", ") + (wells.length > 5 ? ", …" : "") + ")" : "") +
      "; rentang " + Math.round(min) + "–" + Math.round(max) + " " + unit + ".";
    if (fmHit) reason += " Berada di/sekitar formasi " + fmHit + ".";
    if (near.length) {
      reason +=
        " Di sekitar kedalaman ini ada " + near.length + " masalah offset" +
        (catText ? " (" + catText + ")" : "") +
        " — shoe dipilih agar interval bermasalah bisa diisolasi sebelum lanjut pengeboran.";
    } else {
      reason += " Tidak ada konsentrasi masalah signifikan di sekitar shoe ini pada data offset yang tersedia.";
    }
    if (ppVals.length || fgVals.length) {
      const ppMid = ppVals.length ? ppVals[Math.floor(ppVals.length / 2)].toFixed(2) : null;
      const fgMid = fgVals.length ? fgVals[Math.floor(fgVals.length / 2)].toFixed(2) : null;
      reason += " PP/FG opsional di kedalaman ini";
      if (ppMid) reason += ": PP≈" + ppMid + " ppg";
      if (fgMid) reason += (ppMid ? ", " : ": ") + "FG≈" + fgMid + " ppg";
      reason += " (estimasi dari kurva offset) — pastikan MW window dan kick tolerance tetap aman.";
    } else {
      reason += " PP/FG belum tersedia di offset; justifikasi utama dari analogi shoe + sebaran masalah/formasi.";
    }
    return reason;
  }

  /** Local demo replies — no API key / no internet LLM needed (uji UI saja). */
  function demoCompletion(messages) {
    const user = (messages || []).filter(function (m) { return m.role === "user"; }).pop();
    const system = (messages || []).filter(function (m) { return m.role === "system"; }).pop();
    const userText = (user && user.content) || "";
    const sysText = ((system && system.content) || "").toLowerCase();
    const payload = tryParseJsonBlob(userText);

    // Mud proposal — same local demo path, different payload shape
    if (payload && Array.isArray(payload.holeSections)) {
      return demoMudCompletion(payload);
    }

    // Casing proposal — return structured JSON for editable draft + chart
    if (sysText.indexOf("casing") >= 0 || (payload && payload.proposedWell)) {
      const name = (payload && payload.proposedWell) || "Proposed Well";
      const notes = (payload && payload.designNotes) || "";
      const offsets = (payload && payload.offsetWells) || [];
      const formations = (payload && payload.formations) || [];
      const unit = (payload && payload.unit) === "m" ? "m" : "ft";
      const coverage = (payload && payload.dataCoverage) || {};
      const shoes = [];
      const tdCandidates = [];
      offsets.forEach(function (w) {
        if (Number.isFinite(Number(w.tdTvd))) tdCandidates.push(Number(w.tdTvd));
        (w.casings || []).forEach(function (c) {
          const tvd = Number(c.shoeTvd != null ? c.shoeTvd : c.shoeMd);
          const md = Number(c.shoeMd != null ? c.shoeMd : c.shoeTvd);
          if (!Number.isFinite(tvd)) return;
          shoes.push({
            name: c.name || "Casing",
            tvd: tvd,
            md: Number.isFinite(md) ? md : tvd,
            kind: c.kind === "liner" ? "liner" : "casing",
            from: w.name || ""
          });
        });
      });
      const byKind = {};
      shoes.forEach(function (s) {
        const key = String(s.name).toLowerCase();
        if (!byKind[key]) byKind[key] = [];
        byKind[key].push(s);
      });
      let suggested = Object.keys(byKind)
        .map(function (k) {
          const arr = byKind[k].slice().sort(function (a, b) { return a.tvd - b.tvd; });
          const mid = arr[Math.floor(arr.length / 2)];
          return {
            name: arr[0].name || k,
            shoeTvd: Math.round(mid.tvd),
            shoeMd: Math.round(mid.md),
            kind: mid.kind || "casing",
            reason: demoReasonForShoe(arr[0].name || k, mid, arr, unit, offsets, formations)
          };
        })
        .sort(function (a, b) { return a.shoeTvd - b.shoeTvd; })
        .slice(0, 8);
      if (!suggested.length) {
        suggested = [
          { name: "Conductor", shoeTvd: 300, shoeMd: 300, kind: "casing", reason: "Nilai demo default (tidak ada offset); ganti dengan data proyek." },
          { name: "Surface", shoeTvd: 1500, shoeMd: 1500, kind: "casing", reason: "Nilai demo default untuk uji antarmuka." },
          { name: "Intermediate", shoeTvd: 4500, shoeMd: 4500, kind: "casing", reason: "Nilai demo default untuk uji antarmuka." },
          { name: "Production", shoeTvd: 7500, shoeMd: 7500, kind: "casing", reason: "Nilai demo default untuk uji antarmuka." }
        ];
      }
      tdCandidates.sort(function (a, b) { return a - b; });
      const tdTvd = tdCandidates.length
        ? Math.round(tdCandidates[Math.floor(tdCandidates.length / 2)])
        : (suggested[suggested.length - 1].shoeTvd + 200);
      const bands = (payload && payload.problemDepthBands) || [];
      const hot = bands.slice(0, 3).map(function (b) {
        return b.bandTopTvd + "–" + b.bandBaseTvd + " " + unit + " (" + b.count + " masalah)";
      }).join("; ");
      return JSON.stringify({
        wellName: name,
        unit: unit,
        tdTvd: tdTvd,
        tdMd: tdTvd,
        summary:
          "[DEMO · tanpa API key] Usulan casing untuk " + name +
          " memakai analogi shoe offset" +
          (coverage.offsetWellCount ? " (" + coverage.offsetWellCount + " sumur)" : "") +
          ", sebaran masalah drilling" +
          (coverage.totalProblems != null ? " (" + coverage.totalProblems + " event)" : "") +
          (hot ? "; hotspot: " + hot : "") +
          (coverage.wellsWithPorePressure || coverage.wellsWithFractureGradient
            ? ", serta PP/FG pada " + (coverage.wellsWithPorePressure || 0) + "/" + (coverage.wellsWithFractureGradient || 0) + " sumur"
            : ", tanpa PP/FG lengkap") +
          (notes ? ". Catatan desain: " + notes : ".") +
          " Bukan rekomendasi engineering final — validasi kick tolerance dan standar perusahaan.",
        casings: suggested
      });
    }

    // Well summary
    const well = payload || {};
    const wname = well.name || "sumur";
    const td =
      (well.drilling && (well.drilling.tdTvd || well.drilling.td)) ||
      (well.casing && (well.casing.tdTvd || well.casing.tdMd)) ||
      null;
    const nCsg = well.casing && Array.isArray(well.casing.casings) ? well.casing.casings.length : 0;
    const nEvt = well.drilling && well.drilling.eventCount != null ? well.drilling.eventCount : 0;
    const forms =
      (well.drilling && well.drilling.formations) ||
      [];
    return (
      "[DEMO · tanpa API key] Sumur " + wname +
      (td != null ? " mencapai sekitar " + td + " (MD/TVD sesuai data proyek)" : "") +
      (nCsg ? ", dengan " + nCsg + " string casing tercatat" : "") +
      (nEvt ? " dan " + nEvt + " event drilling ringkas" : "") +
      (forms && forms.length ? ". Formasi terkait: " + forms.slice(0, 6).join(", ") : "") +
      ". Ringkasan ini dibuat lokal untuk uji fitur AI Suggestion; ganti provider ke OpenRouter/DeepSeek/OpenAI bila ingin jawaban model sungguhan."
    );
  }

  function migasApiRoot(override = localStorage.getItem("migas-api-base")) {
    const stored = (override || "").trim().replace(/\/+$/, "");
    if (stored) return stored;
    if (typeof location !== "undefined" && location.protocol && location.protocol !== "file:") {
      return location.origin;
    }
    return "http://127.0.0.1:5055";
  }

  function transport(apiBase, apiToken = localStorage.getItem("migas-api-token"), upstreamTimeout = 900) {
    const root = migasApiRoot(apiBase);
    let parsed;
    try { parsed = new URL(root); } catch { throw new Error("API base URL server Migas tidak valid."); }
    if (!["http:", "https:"].includes(parsed.protocol) || parsed.username || parsed.password ||
        parsed.search || parsed.hash) throw new Error("API base URL server Migas harus berupa URL HTTP(S) tanpa kredensial atau parameter.");
    const token = String(apiToken || "").trim();
    const timeout = (upstreamTimeout + (upstreamTimeout <= 20 ? 5 : 30)) * 1000;
    return { root, token: token.toLowerCase() === "shared secret" ? "" : token, timeout, upstreamTimeout };
  }

  async function chatCompletion(messages, options) {
    const opts = options || {};
    if (settings.provider === "demo") {
      // slight delay so UI status feels real
      await new Promise(function (r) { setTimeout(r, 350); });
      return demoCompletion(messages);
    }
    const connection = validateAi(settings);
    const body = { model: connection.model, messages };
    if (opts.temperature != null) body.temperature = opts.temperature;
    if (opts.maxTokens) body.max_tokens = opts.maxTokens;
    const route = transport();
    const startedAt = Date.now();
    let retryAt = 0;
    let retryLabel = "";
    let progressTimer;
    function updateStatus() {
      if (!opts.statusId) return;
      const elapsed = Math.floor((Date.now() - startedAt) / 1000);
      const duration = `${Math.floor(elapsed / 60)}:${String(elapsed % 60).padStart(2, "0")}`;
      const remaining = Math.max(0, Math.ceil((retryAt - Date.now()) / 1000));
      setStatus(opts.statusId, remaining ? `${retryLabel} Percobaan ulang dalam ${remaining} detik.` :
        `Menunggu hasil analisis AI (${duration} berlalu). Batas ${route.upstreamTimeout / 60} menit per percobaan.`);
    }
    try {
      if (opts.statusId) progressTimer = setInterval(updateStatus, 1000);
      const reply = await window.MigasAIConnection.request(connection, body, {
        ...route,
        providerRetries: 2,
        fallbackMaxTokens: opts.fallbackMaxTokens,
        onAttempt() {
          retryAt = 0;
          updateStatus();
        },
        onRetry({ attempt, delay, gatewayError }) {
          const reason = gatewayError ? "Gateway AI menerima respons gagal dari model." : "Penyedia AI sedang sibuk.";
          retryLabel = `${reason} Percobaan ${attempt}/2.`;
          retryAt = Date.now() + delay;
          updateStatus();
        }
      });
      return reply.text;
    } finally {
      clearInterval(progressTimer);
    }
  }

  function slimWellData(snap, wellName) {
    const out = { name: wellName, casing: null, drilling: null };
    if (snap.casing && Array.isArray(snap.casing.wells)) {
      const w = snap.casing.wells.find((x) => (x.name || "") === wellName);
      if (w) {
        out.casing = {
          tdMd: w.tdMd,
          tdTvd: w.tdTvd,
          casings: (w.casings || []).map((c) => ({ name: c.name, shoeMd: c.shoeMd, shoeTvd: c.shoeTvd, kind: c.kind })),
          ppPoints: (w.pp || []).length,
          fgPoints: (w.fg || []).length
        };
      }
    }
    if (snap.drilling) {
      if (Array.isArray(snap.drilling.wells)) {
        const w = snap.drilling.wells.find((x) => (x.name || "") === wellName);
        if (w) {
          out.drilling = {
            td: w.td,
            tdTvd: w.tdTvd,
            endDay: w.endDay,
            eventCount: (w.events || []).length,
            events: (w.events || []).slice(0, 40).map((e) => ({ day: e.day, depth: e.depth, depthTvd: e.depthTvd, category: e.category })),
            formations: (w.formations || []).map((f) => f.name)
          };
        }
      } else if ((snap.drilling.well || "") === wellName) {
        out.drilling = {
          td: snap.drilling.td,
          tdTvd: snap.drilling.tdTvd,
          endDay: snap.drilling.endDay,
          eventCount: (snap.drilling.events || []).length,
          events: (snap.drilling.events || []).slice(0, 40).map((e) => ({ day: e.day, depth: e.depth, depthTvd: e.depthTvd, category: e.category })),
          formations: (snap.drilling.formations || []).map((f) => f.name)
        };
      }
    }
    return out;
  }

  async function generateSummaries() {
    const names = selectedWellNames();
    if (!names.length) {
      setStatus("ai-summary-status", "Pilih minimal satu sumur.");
      return;
    }
    const button = document.getElementById("ai-generate-summary");
    const snap = collectProjectSnapshot();
    button.disabled = true;
    setStatus("ai-summary-status", "Menghasilkan ringkasan...");
    try {
      let generated = 0;
      let skipped = 0;
      for (const name of names) {
        if (cache.summaries[name] && cache.summaries[name].text) {
          skipped += 1;
          continue;
        }
        const payload = slimWellData(snap, name);
        const text = await chatCompletion([
          { role: "system", content: "You are a petroleum drilling engineer. Write exactly one concise paragraph summary in Indonesian about the well from the JSON data. No bullet points." },
          { role: "user", content: "Ringkas sumur berikut dalam 1 paragraf:\n" + JSON.stringify(payload) }
        ], { statusId: "ai-summary-status" });
        cache.summaries[name] = { text, savedAt: new Date().toISOString() };
        saveCache();
        generated += 1;
        renderSummaryResults();
      }
      setStatus("ai-summary-status", "Selesai. Baru: " + generated + ", dari cache: " + skipped + ".");
      renderSummaryResults();
    } catch (err) {
      setStatus("ai-summary-status", err.message || String(err));
    } finally {
      button.disabled = false;
    }
  }

  async function generateCasingSuggestion() {
    const wellName = ((document.getElementById("ai-proposed-name") || {}).value || "").trim() || "Proposed well";
    const notes = ((document.getElementById("ai-proposed-notes") || {}).value || "").trim();
    const snap = collectProjectSnapshot();
    const unit = (snap.casing && snap.casing.unit) === "m" ? "m" : "ft";
    const button = document.getElementById("ai-generate-casing");
    button.disabled = true;
    setStatus("ai-casing-status", "Menganalisis offset, masalah drilling, formasi, dan PP/FG...");
    try {
      const analysis = buildCasingAnalysisPayload(snap, wellName, notes, unit);
      if (!analysis.offsetWells.length) {
        throw new Error("Belum ada sumur offset di tab Casing Setting Depth untuk dianalisis.");
      }
      const text = await chatCompletion(
        [
          {
            role: "system",
            content:
              "You are a principal drilling / well design engineer with strong casing-seat judgment. " +
              "Use ALL provided project evidence: offset casing shoes, drilling problem events by depth and category, " +
              "formation tops/bases, optional pore pressure (PP) and fracture gradient (FG), and any mud/property distributions. " +
              "PP/FG are optional enhancers — if missing, say so and rely on offset shoes + problem clustering + formations; do not invent PP/FG numbers. " +
              "Think like a design review: isolate problem-prone intervals, set shoes where offsets repeatedly set casing, " +
              "and when PP/FG exist justify that the seat covers pore pressure with a workable margin to fracture gradient / kick tolerance. " +
              "Reply with ONLY valid JSON (no markdown, no commentary outside JSON) matching: " +
              '{"wellName":string,"unit":"ft"|"m","tdMd":number|null,"tdTvd":number|null,"summary":string,' +
              '"casings":[{"name":string,"shoeMd":number,"shoeTvd":number,"kind":"casing"|"liner","topTvd":number|null,"reason":string}]}. ' +
              "summary: 2–4 Indonesian sentences covering overall design logic, key problem depth bands, and whether PP/FG informed the seats. " +
              "Each reason MUST be Indonesian, specific, and evidence-based: cite offset well names, shoe ranges, nearby problem categories/depths, " +
              "formation names when relevant, and PP/FG values only if present in the JSON. Avoid generic filler. " +
              "Propose a complete practical string set (typically conductor/surface/intermediate/production or matching offset naming). " +
              "Assume vertical well (shoeMd≈shoeTvd) unless offsets clearly show otherwise. Units must match input unit."
          },
          {
            role: "user",
            content:
              "Analisis dataset proyek berikut dan usulkan casing setting depth untuk sumur proposed. " +
              "Manfaatkan persebaran masalah di tiap sumur/kedalaman dan PP/FG bila ada.\n" +
              JSON.stringify(analysis)
          }
        ],
        { temperature: 0.25, maxTokens: 6500, fallbackMaxTokens: 3500, statusId: "ai-casing-status" }
      );
      const draft = parseCasingProposal(text, wellName, unit);
      if (!draft || !draft.casings.length) {
        throw new Error("AI tidak mengembalikan angka casing yang bisa diparse. Coba lagi atau ganti provider.");
      }
      draft.savedAt = new Date().toISOString();
      if (!draft.text) draft.text = String(text || "").trim();
      draft.includeOffsets = true;
      draft.analysisMeta = analysis.dataCoverage;
      cache.casingSuggestion = draft;
      saveCache();
      renderCasingResults();
      const cov = analysis.dataCoverage || {};
      setStatus(
        "ai-casing-status",
        "Usulan siap. Offset: " + (cov.offsetWellCount || 0) +
          ", masalah: " + (cov.totalProblems || 0) +
          ", PP/FG: " + (cov.wellsWithPorePressure || 0) + "/" + (cov.wellsWithFractureGradient || 0) + " sumur."
      );
    } catch (err) {
      setStatus("ai-casing-status", err.message || String(err));
    } finally {
      button.disabled = false;
    }
  }

  function syncProviderFields() {
    const prov = document.getElementById("set-provider");
    const model = document.getElementById("set-model");
    const key = document.getElementById("set-apikey");
    const ep = document.getElementById("set-endpoint");
    const hint = document.getElementById("set-ai-hint");
    if (!prov) return;
    const p = prov.value || "demo";
    const demo = p === "demo";
    if (model) {
      model.disabled = demo;
      model.placeholder = PROVIDER_MODELS[p] || "Model ID dari penyedia";
    }
    if (key) {
      key.disabled = demo;
      key.placeholder = demo ? "(tidak perlu — mode Demo)" : "sk-...";
    }
    if (ep) {
      ep.disabled = demo;
      const full = PROVIDER_ENDPOINTS[p] || "";
      ep.placeholder = demo
        ? "(tidak perlu — jawaban dibuat lokal)"
        : (full.replace(/\/chat\/completions$/, "") || "https://nama-penyedia/v1");
    }
    if (hint) {
      hint.textContent = demo
        ? "Mode Demo: uji Generate tanpa beli API. Jawaban dilabeli [DEMO] dan memakai data sumur lokal."
        : "Isi API key dan Model ID resmi. Base URL atau /chat/completions dapat diuji melalui tombol Uji koneksi AI.";
    }
  }

  function openSettings() {
    const modal = document.getElementById("settings-modal");
    if (!modal) return;
    const set = (id, val) => { const el = document.getElementById(id); if (el) el.value = val || ""; };
    set("set-provider", settings.provider || "demo");
    set("set-model", settings.model || PROVIDER_MODELS[settings.provider] || "");
    set("set-apikey", settings.apiKey || "");
    set("set-endpoint", settings.endpoint || "");
    set("set-vps-url", settings.vpsUrl || "");
    syncProviderFields();
    modal.hidden = false;
    modal.setAttribute("aria-hidden", "false");
    document.body.classList.add("settings-open");
  }

  function closeSettings() {
    const modal = document.getElementById("settings-modal");
    if (!modal) return;
    modal.hidden = true;
    modal.setAttribute("aria-hidden", "true");
    document.body.classList.remove("settings-open");
  }

  function readAiSettings() {
    const provider = document.getElementById("set-provider").value || "demo";
    return {
      provider,
      model: provider === "demo" ? "demo-local" : document.getElementById("set-model").value.trim() || PROVIDER_MODELS[provider] || "",
      apiKey: provider === "demo" ? "" : document.getElementById("set-apikey").value.trim(),
      endpoint: provider === "demo" ? "" : document.getElementById("set-endpoint").value.trim(),
      vpsUrl: document.getElementById("set-vps-url").value.trim()
    };
  }

  async function saveSettings() {
    const draft = readAiSettings();
    const apiBaseEl = document.getElementById("set-api-base");
    const apiTokEl = document.getElementById("set-api-token");
    try {
      validateAi(draft);
      transport(apiBaseEl?.value, apiTokEl?.value);
    } catch (err) {
      setStatus("settings-status", err.message || String(err));
      return;
    }
    settings = draft;
    if (apiBaseEl && window.MigasStorage) window.MigasStorage.setApiBase(apiBaseEl.value.trim());
    else if (apiBaseEl) localStorage.setItem("migas-api-base", apiBaseEl.value.trim().replace(/\/$/, ""));
    if (apiTokEl) localStorage.setItem("migas-api-token", apiTokEl.value.trim());
    saveSettingsLocal();
    setStatus(
      "settings-status",
      settings.provider === "demo"
        ? "Demo aktif — Generate AI Suggestion tanpa API key."
        : "Settings disimpan di browser."
    );
    if (settings.vpsUrl) {
      try {
        const res = await fetch(settings.vpsUrl, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(settings)
        });
        if (!res.ok) {
          // try POST
          const res2 = await fetch(settings.vpsUrl, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(settings)
          });
          if (!res2.ok) throw new Error("VPS respond " + res2.status);
        }
        setStatus("settings-status", "Settings disimpan di browser dan VPS.");
      } catch (err) {
        setStatus("settings-status", "Browser OK, VPS gagal: " + (err.message || err));
      }
    }
  }

  async function loadSettingsFromVps() {
    const url = (document.getElementById("set-vps-url").value || settings.vpsUrl || "").trim();
    if (!url) {
      setStatus("settings-status", "Isi VPS Settings URL dulu.");
      return;
    }
    try {
      const res = await fetch(url, { method: "GET" });
      if (!res.ok) throw new Error("HTTP " + res.status);
      const data = await res.json();
      const draft = Object.assign({}, DEFAULTS, data);
      validateAi(draft);
      settings = draft;
      saveSettingsLocal();
      openSettings();
      setStatus("settings-status", "Settings dimuat dari VPS.");
    } catch (err) {
      setStatus("settings-status", "Gagal muat VPS: " + (err.message || err));
    }
  }

  // Patch project snapshot to include AI cache
  function patchProjectSaveLoad() {
    // Prefer extending drilling's project pack if present
    const originalSave = window.__migasProjectSnapshot;
  }

  function getAiSnapshot() {
    return { settingsMeta: { provider: settings.provider, model: settings.model, hasKey: !!settings.apiKey }, cache };
  }

  function loadAiSnapshot(data) {
    if (!data || !data.cache) return;
    cache = data.cache;
    saveCache();
    renderSummaryResults();
    renderCasingResults();
    renderMudWellOptions();
    renderMudResults();
  }

  function bind() {
    const btnSet = document.getElementById("btn-settings");
    if (btnSet) btnSet.addEventListener("click", (e) => { e.preventDefault(); openSettings(); });
    const modal = document.getElementById("settings-modal");
    if (modal) {
      modal.addEventListener("click", (event) => {
        if (event.target && event.target.getAttribute && event.target.getAttribute("data-settings-close")) {
          closeSettings();
        }
      });
    }
    const close = document.getElementById("settings-close");
    if (close) close.addEventListener("click", (e) => { e.preventDefault(); closeSettings(); });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") closeSettings();
    });
    const save = document.getElementById("settings-save");
    if (save) save.addEventListener("click", saveSettings);
    const loadVps = document.getElementById("settings-load-vps");
    if (loadVps) loadVps.addEventListener("click", loadSettingsFromVps);
    const applyDataDir = document.getElementById("settings-apply-data-dir");
    if (applyDataDir) applyDataDir.addEventListener("click", async () => {
      try {
        const input = document.getElementById("set-data-dir");
        const path = (input && input.value || "").trim();
        if (!path) {
          setStatus("settings-data-dir-status", "Enter a full folder path first.");
          return;
        }
        const base = (localStorage.getItem("migas-api-base") || location.origin || "").replace(/\/$/, "");
        const res = await fetch(base + "/api/portable/set-data-dir", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ path }),
        });
        const data = await res.json();
        if (!data.ok) throw new Error(data.error || "Failed");
        setStatus("settings-data-dir-status", "Data folder set to: " + data.path);
      } catch (err) {
        setStatus("settings-data-dir-status", "Error: " + (err.message || err));
      }
    });
    // load current data dir
    (async () => {
      try {
        const base = (localStorage.getItem("migas-api-base") || location.origin || "").replace(/\/$/, "");
        const res = await fetch(base + "/api/portable/data-dir");
        const data = await res.json();
        if (data.ok) {
          const input = document.getElementById("set-data-dir");
          if (input && data.save_dir) {
            // show parent of savefile
            const p = data.save_dir.replace(/[/\\]savefile[/\\]?$/, "");
            input.placeholder = p || data.save_dir;
          }
        }
      } catch (e) { /* offline */ }
    })();
    const provSel = document.getElementById("set-provider");
    if (provSel) provSel.addEventListener("change", () => {
      const provider = provSel.value;
      const saved = provider === settings.provider;
      document.getElementById("set-model").value = saved ? settings.model : PROVIDER_MODELS[provider] || "";
      document.getElementById("set-apikey").value = saved ? settings.apiKey : "";
      document.getElementById("set-endpoint").value = saved ? settings.endpoint : "";
      setStatus("settings-status", "");
      syncProviderFields();
    });
    const testApi = document.getElementById("settings-test-api");
    if (testApi) testApi.addEventListener("click", async () => {
      testApi.disabled = true;
      try {
        const connection = validateAi(readAiSettings());
        if (!connection) {
          setStatus("settings-status", "Demo siap. Mode ini memakai jawaban lokal.");
          return;
        }
        const route = transport(document.getElementById("set-api-base")?.value,
          document.getElementById("set-api-token")?.value, 20);
        const destination = connection.url.origin + connection.url.pathname;
        setStatus("settings-status", `Menguji ${connection.model} di ${destination}…`);
        const result = await window.MigasAIConnection.request(connection, {
          model: connection.model,
          messages: [{ role: "user", content: "Reply with only OK." }]
        }, route);
        setStatus("settings-status", `Koneksi AI berhasil. Model: ${connection.model}. Endpoint: ${destination}. Jalur: ${result.route}.`);
      } catch (err) {
        setStatus("settings-status", "Uji AI gagal. " + (err.message || err));
      } finally {
        testApi.disabled = false;
      }
    });
    const genSum = document.getElementById("ai-generate-summary");
    if (genSum) genSum.addEventListener("click", generateSummaries);
    const genCsg = document.getElementById("ai-generate-casing");
    if (genCsg) genCsg.addEventListener("click", generateCasingSuggestion);
    const genMud = document.getElementById("ai-generate-mud");
    if (genMud) genMud.addEventListener("click", generateMudSuggestion);
    document.getElementById("ai-mud-name")?.addEventListener("change", rememberMudInputs);
    document.getElementById("ai-mud-source")?.addEventListener("change", rememberMudInputs);
    const mode = document.getElementById("ai-summary-mode");
    if (mode) mode.addEventListener("change", renderWellPicks);

    async function exportAiCasing(kind) {
      try {
        if (cache.casingSuggestion) persistDraftFromDom();
        const data = buildPreviewData();
        if (!data || !window.CasingSetting || !window.CasingSetting.exportFromData) {
          throw new Error("Generate usulan casing dulu, atau modul casing belum siap.");
        }
        await window.CasingSetting.exportFromData(data, kind, data.title);
        setStatus("ai-casing-status", "Export " + kind.toUpperCase() + " berhasil.");
      } catch (err) {
        setStatus("ai-casing-status", err.message || String(err));
      }
    }
    [
      ["ai-hdr-csg-png", "png"],
      ["ai-hdr-csg-jpg", "jpg"],
      ["ai-hdr-csg-pdf", "pdf"]
    ].forEach(function (pair) {
      const btn = document.getElementById(pair[0]);
      if (btn) btn.addEventListener("click", function () { exportAiCasing(pair[1]); });
    });

    const tab = document.getElementById("tab-ai");
    if (tab) {
      tab.addEventListener("click", () => {
        // Also force panel visible in case tab switcher missed it
        const panel = document.getElementById("panel-ai");
        if (panel) panel.hidden = false;
        renderWellPicks();
        renderMudWellOptions();
        renderSummaryResults();
        renderCasingResults();
        renderMudResults();
      });
    }
    window.addEventListener("resize", function () {
      if (!document.getElementById("ai-csg-chart")) return;
      redrawAiCasingPreview();
    });
  }

  function init() {
    bind();
    renderWellPicks();
    renderMudWellOptions();
    renderSummaryResults();
    renderCasingResults();
    renderMudResults();
    // Auto-load VPS settings if URL already known
    if (settings.vpsUrl) {
      loadSettingsFromVps().catch(() => {});
    }
  }

  window.MigasAI = {
    snapshot: getAiSnapshot,
    load: loadAiSnapshot,
    getSettings: () => Object.assign({}, settings)
  };

  document.addEventListener("DOMContentLoaded", init);
})();
