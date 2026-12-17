(function () {
  const STORAGE_KEY = "drilling-summary-v2";
  // Restrained, colour-blind-friendlier series palette: distinct without competing
  // with the drilling-depth curve or event annotations.
  const WELL_COLORS = ["#365F7D", "#66849A", "#687C70", "#8A7868", "#69738A", "#8B8790", "#527D7A", "#9A8061", "#65758B", "#7D8B80"];
  const FONT = "12px Arial, Helvetica, sans-serif";
  const FONT_BOLD = "700 12px Arial, Helvetica, sans-serif";
  const TITLE_FONT = '700 22px "Segoe UI", Arial, Helvetica, sans-serif';
  const SUB_FONT = '13px "Segoe UI", Arial, Helvetica, sans-serif';
  const CASING_FONT = '700 13px "Segoe UI", Arial, Helvetica, sans-serif';
  const CAT_FONT = "700 11px Arial, Helvetica, sans-serif";
  const DEPTH_COLOR = "#2563eb";
  const TITLE_COLOR = "#1d4ed8";
  const AXIS = "#334155";
  const MUTED = "#64748b";
  const GRID = "#e5eaf0";
  const PALETTE = ["#8A6F3D", "#8B6262", "#557B73", "#687B91", "#806D8C", "#8A765F", "#5F7E8A", "#7C8062", "#8B6F7B", "#66758A"];
  const FM_COLORS = ["#8B9AA8", "#A6B0A4", "#B5A99B", "#8EA7A2", "#A6A0B2", "#9BA8B5", "#B5A68E", "#9BA99A"];
  const CATEGORIES = [
    { name: "Tight Spot/Overpull/Stall", color: "#d1a400" },
    { name: "Stuck Pipe", color: "#dc2626" },
    { name: "Loss", color: "#08bf26" },
    { name: "Pack Off", color: "#7c3aed" },
    { name: "Tool Failure", color: "#0f766e" }
  ];
  const PREVIOUS_CATEGORY_COLORS = {
    "tight spot/overpull/stall": ["#d946ef"],
    "loss": ["#ea580c"]
  };

  // Chart appearance. Every value is explicit so a saved project stays stable
  // even when a preset is later edited.
  const DEFAULT_CHART_STYLE = {
    preset: "professional",
    line: "#1f3a5f",
    lineWidth: 2.2,
    dash: "solid",
    grid: "#eef1f5",
    bg: "#ffffff",
    axis: "#334155",
    title: "#0f172a",
    frame: "#d6dde6",
    legend: true,
    legendText: "#334155",
    legendSize: 12,
    markers: "muted"
  };

  const CHART_STYLE_PRESETS = {
    professional: { ...DEFAULT_CHART_STYLE },
    grayscale: {
      preset: "grayscale",
      line: "#1f2937", lineWidth: 2.2, dash: "solid",
      grid: "#eeeeee", bg: "#ffffff", axis: "#374151", title: "#111827",
      frame: "#cbd5e1", legend: true, legendText: "#374151", legendSize: 12,
      markers: "muted"
    },
    soft: {
      preset: "soft",
      line: "#3f5d7d", lineWidth: 2, dash: "solid",
      grid: "#f1f4f8", bg: "#fcfdfe", axis: "#475569", title: "#1e293b",
      frame: "#dbe3ec", legend: true, legendText: "#475569", legendSize: 12,
      markers: "muted"
    },
    vivid: {
      preset: "vivid",
      line: DEPTH_COLOR, lineWidth: 2.6, dash: "dashed",
      grid: GRID, bg: "#ffffff", axis: AXIS, title: TITLE_COLOR,
      frame: "#cbd5e1", legend: true, legendText: AXIS, legendSize: 12,
      markers: "original"
    }
  };

  const CHART_STYLE_FIELDS = ["preset", "line", "lineWidth", "dash", "grid", "bg",
    "axis", "title", "frame", "legend", "legendText", "legendSize", "markers"];

  function normalizeChartStyle(raw) {
    const next = { ...DEFAULT_CHART_STYLE };
    if (raw && typeof raw === "object") {
      CHART_STYLE_FIELDS.forEach((key) => {
        if (raw[key] != null && raw[key] !== "") next[key] = raw[key];
      });
      next.legend = raw.legend !== false;
      next.lineWidth = Math.min(8, Math.max(0.5, Number(next.lineWidth) || DEFAULT_CHART_STYLE.lineWidth));
      next.legendSize = Math.min(20, Math.max(8, Number(next.legendSize) || DEFAULT_CHART_STYLE.legendSize));
      if (next.dash !== "dashed") next.dash = "solid";
      if (next.markers !== "original") next.markers = "muted";
      if (!CHART_STYLE_PRESETS[next.preset]) next.preset = "custom";
    }
    return next;
  }

  function chartStyle() {
    return normalizeChartStyle(state.chartStyle);
  }

  function hexRgb(value) {
    const match = /^#?([0-9a-f]{6})$/i.exec(String(value || "").trim());
    if (!match) return null;
    const n = parseInt(match[1], 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }

  // Blend a saturated category colour toward slate so markers read as
  // annotations rather than competing with the curve.
  function mutedColor(value) {
    const rgb = hexRgb(value);
    const base = [100, 116, 139];
    if (!rgb) return value;
    const mix = rgb.map((c, i) => Math.round(c * 0.30 + base[i] * 0.70));
    return `rgb(${mix[0]}, ${mix[1]}, ${mix[2]})`;
  }

  function styleColor(value) {
    if (chartStyle().markers !== "muted") return value;
    return mutedColor(value);
  }

  const state = {
    title: "Time vs Depth",
    well: "",
    subtitle: "",
    td: null,
    tdTvd: null,
    endDay: null,
    dayMode: "interval",
    dayStep: null,
    decimalComma: true,
    depthMode: "md",
    casingWellId: "",
    casingWellName: "",
    showCasing: true,
    showFormations: true,
    symbolSize: 9,
    colorRevision: 0,
    chartStyle: { ...DEFAULT_CHART_STYLE },
    legendOff: { depth: false, categories: {} },
    spread: false,
    spreadOrder: [],
    spreadSort: "",
    formations: [],
    progress: [],
    events: [],
    customCategories: [],
    // multi-well
    viewMode: "single", // single | compare
    activeWellId: "",
    wells: []
  };

  const AUTO_CATEGORY_SHAPES = ["diamond", "hexagon", "triangle", "square", "star", "circle"];

  function categoryCatalog() {
    const custom = Array.isArray(state.customCategories) ? state.customCategories : [];
    return CATEGORIES.concat(custom.filter((item) => item && String(item.name || "").trim()).map((item, index) => ({
      name: String(item.name).trim(),
      color: normalizeColor(item.color),
      icon: item.icon || AUTO_CATEGORY_SHAPES[index % AUTO_CATEGORY_SHAPES.length],
      custom: true
    })));
  }

  const selectedEvents = new Set();
  let categoryPicker;
  let categoryTrigger = null;
  let selectAnchor = -1;
  let eventDrag = null;
  let focusAfter = null;
  let measureCtx = null;
  const ZOOM_MIN = 0.5;
  const ZOOM_MAX = 8;
  const ZOOM_STEP = 0.25;
  let viewZoom = 1;
  let zoomAnchor = null;
  let zoomWheel = 0;
  let panGesture = null;
  let spreadDrag = null;
  let spreadDragId = null;
  let lastScene = null;
  let drawQueued = false;
  let hadStored = false;

  function uid() {
    return "d" + Math.random().toString(36).slice(2, 10);
  }

  function wellUid() {
    return "dw" + Math.random().toString(36).slice(2, 10);
  }

  function emptyWell(name, color) {
    return {
      id: wellUid(),
      name: name || "Sumur baru",
      color: color || WELL_COLORS[state.wells.length % WELL_COLORS.length],
      td: null,
      tdTvd: null,
      endDay: null,
      casingWellId: "",
      casingWellName: "",
      formations: [],
      progress: [],
      events: [],
      visible: true
    };
  }

  function cloneDeep(value) {
    return JSON.parse(JSON.stringify(value));
  }

  function activeWell() {
    if (!state.wells.length) return null;
    let w = state.wells.find((item) => item.id === state.activeWellId);
    if (!w) {
      w = state.wells[0];
      state.activeWellId = w.id;
    }
    return w;
  }

  function pullActiveFromState() {
    const w = activeWell();
    if (!w) return;
    w.name = (state.well || "").trim() || w.name || "Sumur";
    w.td = state.td;
    w.tdTvd = state.tdTvd;
    w.endDay = state.endDay;
    w.casingWellId = state.casingWellId || "";
    w.casingWellName = state.casingWellName || "";
    w.formations = cloneDeep(state.formations || []);
    w.progress = cloneDeep(state.progress || []);
    w.events = cloneDeep(state.events || []);
  }

  function pushActiveToState() {
    const w = activeWell();
    if (!w) {
      state.well = "";
      state.td = null;
      state.tdTvd = null;
      state.endDay = null;
      state.casingWellId = "";
      state.casingWellName = "";
      state.formations = [];
      state.progress = [];
      state.events = [];
      return;
    }
    state.well = w.name || "";
    state.td = w.td;
    state.tdTvd = w.tdTvd;
    state.endDay = w.endDay;
    state.casingWellId = w.casingWellId || "";
    state.casingWellName = w.casingWellName || "";
    state.formations = cloneDeep(w.formations || []);
    state.progress = cloneDeep(w.progress || []);
    state.events = cloneDeep(w.events || []);
  }

  function ensureWellsFromLegacy() {
    if (Array.isArray(state.wells) && state.wells.length) {
      if (!state.activeWellId || !state.wells.some((w) => w.id === state.activeWellId)) {
        state.activeWellId = state.wells[0].id;
      }
      return;
    }
    const w = emptyWell(state.well || "Sumur 1", WELL_COLORS[0]);
    w.td = state.td;
    w.tdTvd = state.tdTvd;
    w.endDay = state.endDay;
    w.casingWellId = state.casingWellId || "";
    w.casingWellName = state.casingWellName || "";
    w.formations = cloneDeep(state.formations || []);
    w.progress = cloneDeep(state.progress || []);
    w.events = cloneDeep(state.events || []);
    state.wells = [w];
    state.activeWellId = w.id;
  }

  function switchWell(id) {
    if (!id || id === state.activeWellId) return;
    pullActiveFromState();
    if (!state.wells.some((w) => w.id === id)) return;
    state.activeWellId = id;
    selectedEvents.clear();
    selectAnchor = -1;
    pushActiveToState();
    applyChrome();
    renderAll();
    renderWellList();
    requestDraw();
    persist();
  }

  function addWell(name) {
    pullActiveFromState();
    const w = emptyWell(name || ("Sumur " + (state.wells.length + 1)));
    state.wells.push(w);
    state.activeWellId = w.id;
    selectedEvents.clear();
    pushActiveToState();
    applyChrome();
    renderAll();
    renderWellList();
    requestDraw();
    persist();
    setStatus("Sumur baru ditambahkan. Isi progress dan masalah untuk sumur ini.");
  }

  function duplicateActiveWell() {
    pullActiveFromState();
    const srcWell = activeWell();
    if (!srcWell) return;
    const w = emptyWell((srcWell.name || "Sumur") + " copy", srcWell.color);
    w.td = srcWell.td;
    w.tdTvd = srcWell.tdTvd;
    w.endDay = srcWell.endDay;
    w.casingWellId = srcWell.casingWellId;
    w.casingWellName = srcWell.casingWellName;
    w.formations = cloneDeep(srcWell.formations);
    w.progress = cloneDeep(srcWell.progress).map((item) => Object.assign({}, item, { id: uid() }));
    w.events = cloneDeep(srcWell.events).map((item) => Object.assign({}, item, { id: uid() }));
    state.wells.push(w);
    state.activeWellId = w.id;
    selectedEvents.clear();
    pushActiveToState();
    applyChrome();
    renderAll();
    renderWellList();
    requestDraw();
    persist();
    setStatus("Sumur diduplikasi.");
  }

  function deleteWell(id) {
    if (state.wells.length <= 1) {
      setStatus("Minimal satu sumur harus ada.");
      return;
    }
    pullActiveFromState();
    state.wells = state.wells.filter((w) => w.id !== id);
    if (state.activeWellId === id) {
      state.activeWellId = state.wells[0].id;
      selectedEvents.clear();
      pushActiveToState();
      applyChrome();
      renderAll();
    }
    renderWellList();
    requestDraw();
    persist();
  }

  function renameActiveWell(name) {
    state.well = name;
    const w = activeWell();
    if (w) w.name = (name || "").trim() || w.name;
    renderWellList();
  }

  function renameWellById(id, name) {
    const w = state.wells.find((item) => item.id === id);
    if (!w) return;
    const next = (name || "").trim() || w.name || "Sumur";
    w.name = next;
    if (id === state.activeWellId) {
      state.well = next;
      const input = document.getElementById("ds-well");
      if (input && document.activeElement !== input) input.value = next;
    }
    renderWellList();
    persist();
    requestDraw();
  }

  function setViewMode(mode) {
    pullActiveFromState();
    state.viewMode = mode === "compare" ? "compare" : "single";
    const single = document.getElementById("ds-view-single");
    const compare = document.getElementById("ds-view-compare");
    if (single) single.setAttribute("aria-pressed", state.viewMode === "single" ? "true" : "false");
    if (compare) compare.setAttribute("aria-pressed", state.viewMode === "compare" ? "true" : "false");
    // hide spread in compare for clarity
    if (state.viewMode === "compare" && state.spread) {
      state.spread = false;
      syncDepthMode();
    }
    renderWellList();
    requestDraw();
    persist();
  }

  function renderWellList() {
    const root = document.getElementById("ds-wells");
    const count = document.getElementById("ds-well-count");
    if (count) count.textContent = String(state.wells.length);
    if (!root) return;
    if (!state.wells.length) {
      root.innerHTML = "<p class=\"micro\">Belum ada sumur.</p>";
      return;
    }
    root.innerHTML = state.wells.map((w) => {
      const active = w.id === state.activeWellId;
      const visChecked = w.visible !== false ? "checked" : "";
      return (
        "<div class=\"ds-well-row" + (active ? " active" : "") + "\" data-well=\"" + esc(w.id) + "\">" +
          "<button type=\"button\" class=\"ds-well-select\" data-well-select=\"" + esc(w.id) + "\" title=\"Pilih sumur\">" +
            "<span class=\"ds-well-swatch\" style=\"background:" + esc(w.color || "#888") + "\"></span>" +
            (active ? "<span class=\"ds-well-badge\">aktif</span>" : "") +
          "</button>" +
          "<input type=\"text\" class=\"ds-well-rename\" data-well-rename=\"" + esc(w.id) + "\" value=\"" + esc(w.name || "Sumur") + "\" spellcheck=\"false\" autocomplete=\"off\" title=\"Ganti nama sumur\" />" +
          "<input type=\"color\" class=\"ds-well-color\" data-well-color=\"" + esc(w.id) + "\" value=\"" + esc(normalizeColor(w.color || "#365F7D")) + "\" aria-label=\"Warna garis sumur " + esc(w.name || "Sumur") + "\" title=\"Warna garis sumur\" />" +
          "<label class=\"ds-well-vis\" title=\"Tampilkan di mode Bandingkan\">" +
            "<input type=\"checkbox\" data-well-vis=\"" + esc(w.id) + "\" " + visChecked + " />" +
          "</label>" +
          "<button type=\"button\" class=\"ds-well-del\" data-well-del=\"" + esc(w.id) + "\" title=\"Hapus\">×</button>" +
        "</div>"
      );
    }).join("");
  }

  function visibleCompareWells() {
    return state.wells.filter((w) => w.visible !== false);
  }


  function esc(value) {
    return String(value ?? "").replace(/[&<>"']/g, (ch) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    }[ch]));
  }

  function measurer() {
    if (!measureCtx) measureCtx = document.createElement("canvas").getContext("2d");
    return measureCtx;
  }

  function textWidth(font, text) {
    const ctx = measurer();
    ctx.font = font;
    return ctx.measureText(String(text || "")).width;
  }

  function wrapText(text, font, maxWidth) {
    const ctx = measurer();
    ctx.font = font;
    const lines = [];
    String(text || "").split(/\n/).forEach((block) => {
      const words = block.trim().split(/\s+/).filter(Boolean);
      if (!words.length) return;
      let line = words[0];
      for (let i = 1; i < words.length; i += 1) {
        const next = `${line} ${words[i]}`;
        if (ctx.measureText(next).width <= maxWidth) line = next;
        else {
          lines.push(line);
          line = words[i];
        }
      }
      lines.push(line);
    });
    return lines;
  }

  function parseNum(value) {
    let text = String(value ?? "").trim().toLowerCase();
    if (!text) return null;
    text = text.replace(/\s+/g, "").replace(/[a-z°'"”]/g, "");
    if (!text || text === "-" || text === "." || text === ",") return NaN;
    const comma = text.lastIndexOf(",");
    const dot = text.lastIndexOf(".");
    if (comma >= 0 && dot >= 0) {
      if (comma > dot) text = text.replace(/\./g, "").replace(",", ".");
      else text = text.replace(/,/g, "");
    } else if (comma >= 0) {
      text = text.replace(",", ".");
    }
    const n = Number(text);
    if (!Number.isFinite(n) || n < 0) return NaN;
    return n;
  }

  function fmt(value) {
    const n = Number(value);
    if (!Number.isFinite(n)) return "–";
    const neg = n < 0;
    const rounded = Math.round(Math.abs(n) * 100) / 100;
    let [intPart, frac] = rounded.toFixed(2).split(".");
    if (frac === "00") frac = "";
    else if (frac[1] === "0") frac = frac[0];
    const thou = state.decimalComma ? "." : ",";
    const dec = state.decimalComma ? "," : ".";
    intPart = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, thou);
    const body = frac ? intPart + dec + frac : intPart;
    return neg ? "-" + body : body;
  }

  function numToInput(value) {
    if (value == null || Number.isNaN(value)) return "";
    const text = String(value);
    return state.decimalComma ? text.replace(".", ",") : text;
  }

  function numberOrNull(value) {
    if (value == null || value === "") return null;
    const n = Number(value);
    return Number.isFinite(n) ? n : null;
  }

  function positiveOrNull(value) {
    const n = numberOrNull(value);
    return n != null && n > 0 ? n : null;
  }

  function dayOrNull(value) {
    const n = numberOrNull(value);
    return n != null && n >= 1 ? n : null;
  }

  function nptOrNull(value) {
    const n = numberOrNull(value);
    return n != null && n >= 0 ? n : null;
  }

  function niceStep(max) {
    const raw = max / 8;
    if (!(raw > 0)) return 1;
    const pow = Math.pow(10, Math.floor(Math.log10(raw)));
    const fraction = raw / pow;
    const nice = fraction <= 1 ? 1 : fraction <= 2 ? 2 : fraction <= 2.5 ? 2.5 : fraction <= 5 ? 5 : 10;
    return nice * pow;
  }

  function scaleMax(value) {
    if (!Number.isFinite(value) || value <= 0) return 1000;
    const step = niceStep(value);
    return Math.ceil((value - 1e-9) / step) * step;
  }

  function crisp(value) {
    return Math.round(value) + 0.5;
  }

  function normalizeColor(value) {
    const text = String(value || "").trim();
    return /^#[0-9a-fA-F]{6}$/.test(text) ? text.toLowerCase() : "#ea580c";
  }

  function textOn(hex) {
    const c = String(hex || "").replace("#", "");
    if (c.length !== 6) return "#ffffff";
    const r = parseInt(c.slice(0, 2), 16);
    const g = parseInt(c.slice(2, 4), 16);
    const b = parseInt(c.slice(4, 6), 16);
    return (r * 299 + g * 587 + b * 114) / 1000 > 170 ? "#1c1915" : "#ffffff";
  }

  function normCat(value) {
    return String(value || "").trim().toLowerCase().replace(/\s+/g, " ");
  }

  function categoryKey(name) {
    return normCat(name) || "__none__";
  }

  function categoryShown(name) {
    return !state.legendOff.categories[categoryKey(name)];
  }

  function emptyLegendOff() {
    return { depth: false, categories: {} };
  }

  function normalizeLegendOff(raw) {
    const categories = {};
    const source = raw && raw.categories && typeof raw.categories === "object" ? raw.categories : {};
    Object.keys(source).forEach((key) => {
      if (source[key]) categories[String(key)] = true;
    });
    return { depth: !!(raw && raw.depth), categories };
  }

  function roundRect(ctx, x, y, w, h, r) {
    const radius = Math.max(0, Math.min(r, w / 2, h / 2));
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.arcTo(x + w, y, x + w, y + h, radius);
    ctx.arcTo(x + w, y + h, x, y + h, radius);
    ctx.arcTo(x, y + h, x, y, radius);
    ctx.arcTo(x, y, x + w, y, radius);
    ctx.closePath();
  }

  function figureTitle() {
    const title = (state.title || "").trim() || "Time vs Depth";
    if (state.viewMode === "compare") {
      const names = visibleCompareWells().map((w) => w.name).filter(Boolean);
      if (!names.length) return title + " — Compare";
      return title + " — " + names.join(" / ");
    }
    const well = (state.well || "").trim();
    if (!well || title.toLowerCase().includes(well.toLowerCase())) return title;
    return `${title} — ${well}`;
  }

  function depthMode() {
    return state.depthMode === "tvd" ? "tvd" : "md";
  }

  function depthUnitLabel() {
    return depthMode() === "tvd" ? "ft-TVD" : "ft-MD";
  }

  function chartDepth(item) {
    return depthMode() === "tvd" ? item.depthTvd : item.depth;
  }

  function curveSource() {
    const progress = state.progress
      .filter((item) => item.day != null && chartDepth(item) != null)
      .map((item) => ({ day: item.day, depth: chartDepth(item) }));
    if (progress.length) return { fromEvents: false, points: progress };
    const points = state.events
      .filter((item) => item.day != null && chartDepth(item) != null)
      .map((item) => ({ day: item.day, depth: chartDepth(item) }));
    return { fromEvents: true, points };
  }

  // Sort chronologically by day, but preserve the user's row order when
  // multiple records share the same day. Depth is never a tie-breaker.
  function sortByDayPreservingInputOrder(points) {
    return points
      .map((point, index) => ({ point, index }))
      .sort((a, b) => a.point.day - b.point.day || a.index - b.index)
      .map((entry) => entry.point);
  }

  function depthAt(day, points) {
    if (!points.length || day == null) return null;
    const sorted = sortByDayPreservingInputOrder(points);
    if (day <= sorted[0].day) return sorted[0].depth;
    const last = sorted[sorted.length - 1];
    if (day >= last.day) return last.depth;
    for (let i = 1; i < sorted.length; i += 1) {
      const left = sorted[i - 1];
      const right = sorted[i];
      if (day <= right.day) {
        const span = right.day - left.day;
        const t = span === 0 ? 0 : (day - left.day) / span;
        return left.depth + (right.depth - left.depth) * t;
      }
    }
    return last.depth;
  }

  function domainDay() {
    if (state.viewMode !== "compare" && state.endDay != null && state.endDay >= 1) return state.endDay;
    let max = 1;
    const consider = (day) => {
      if (day != null && day >= 1) max = Math.max(max, day);
    };
    if (state.viewMode === "compare") {
      visibleCompareWells().forEach((w) => {
        if (w.endDay != null && w.endDay >= 1) max = Math.max(max, w.endDay);
        (w.progress || []).forEach((item) => consider(item.day));
        (w.events || []).forEach((item) => consider(item.day));
      });
    } else {
      if (state.endDay != null && state.endDay >= 1) return state.endDay;
      state.progress.forEach((item) => consider(item.day));
      state.events.forEach((item) => consider(item.day));
    }
    return Math.max(max, 2);
  }

  function dayAxisValues(dayMax) {
    const end = Math.max(dayMax, 1);
    if (state.dayMode === "all") {
      const values = [];
      const whole = Math.floor(end + 1e-9);
      for (let day = 1; day <= whole; day += 1) values.push(day);
      if (end - whole > 0.01) values.push(Math.round(end * 1000) / 1000);
      return values.length ? values : [1];
    }
    const step = state.dayStep != null && state.dayStep >= 1 ? state.dayStep : niceStep(Math.max(end - 1, 1));
    const values = [1];
    if (end > 1) {
      for (let day = 1 + step; day < end - step * 0.35; day += step) {
        values.push(Math.round(day * 1000) / 1000);
      }
      const last = values[values.length - 1];
      if (Math.abs(last - end) > 0.01) values.push(Math.round(end * 1000) / 1000);
    }
    return values;
  }

  function casingApi() {
    return window.CasingSetting || null;
  }

  function casingWells() {
    const api = casingApi();
    if (!api || typeof api.wells !== "function") return [];
    try {
      const wells = api.wells();
      return Array.isArray(wells) ? wells : [];
    } catch (err) {
      return [];
    }
  }

  function casingMeta() {
    const api = casingApi();
    if (!api || typeof api.meta !== "function") return { unit: "ft", endLabel: "End of Well" };
    try {
      return api.meta() || { unit: "ft", endLabel: "End of Well" };
    } catch (err) {
      return { unit: "ft", endLabel: "End of Well" };
    }
  }

  function resolveCasingWell() {
    const wells = casingWells();
    if (state.casingWellId && wells.some((well) => well.id === state.casingWellId)) {
      const found = wells.find((well) => well.id === state.casingWellId);
      state.casingWellName = (found.name || "").trim();
      return;
    }
    const wanted = (state.casingWellName || "").trim().toLowerCase();
    if (!wanted) return;
    const match = wells.find((well) => (well.name || "").trim().toLowerCase() === wanted);
    if (!match) return;
    state.casingWellId = match.id;
    state.casingWellName = (match.name || "").trim();
  }

  function selectedCasing() {
    resolveCasingWell();
    if (!state.casingWellId) return null;
    return casingWells().find((well) => well.id === state.casingWellId) || null;
  }

  function applyTdFromCasing(well) {
    if (!well) return false;
    const unit = casingMeta().unit;
    const tdMd = positiveOrNull(toChartFt(well.tdMd, unit));
    const tdTvd = positiveOrNull(toChartFt(well.tdTvd, unit));
    let changed = false;
    if (tdMd != null) {
      state.td = tdMd;
      changed = true;
    }
    if (tdTvd != null) {
      state.tdTvd = tdTvd;
      changed = true;
    }
    const td = document.getElementById("ds-td");
    const tdTvdInput = document.getElementById("ds-td-tvd");
    if (td && tdMd != null) {
      td.value = numToInput(state.td);
      td.classList.remove("bad");
    }
    if (tdTvdInput && tdTvd != null) {
      tdTvdInput.value = numToInput(state.tdTvd);
      tdTvdInput.classList.remove("bad");
    }
    return changed;
  }

  function toChartFt(value, unit) {
    if (value == null || Number.isNaN(Number(value))) return null;
    const n = Number(value);
    return unit === "m" ? n * 3.280839895 : n;
  }

  function mdFromTvd(well, tvd, unit) {
    if (tvd == null) return null;
    const pairs = [[0, 0]];
    (well.casings || []).forEach((casing) => {
      if (casing.shoeTvd != null && casing.shoeMd != null) pairs.push([casing.shoeTvd, casing.shoeMd]);
    });
    if (well.tdTvd != null && well.tdMd != null) pairs.push([well.tdTvd, well.tdMd]);
    pairs.sort((a, b) => a[0] - b[0]);
    const clean = [];
    pairs.forEach((pair) => {
      const prev = clean[clean.length - 1];
      if (!prev || pair[0] > prev[0] + 0.01) clean.push(pair);
    });
    let raw = clean[clean.length - 1][1];
    if (tvd <= clean[0][0]) raw = clean[0][1];
    else {
      for (let i = 1; i < clean.length; i += 1) {
        const left = clean[i - 1];
        const right = clean[i];
        if (tvd <= right[0]) {
          const span = right[0] - left[0];
          const t = span === 0 ? 0 : (tvd - left[0]) / span;
          raw = left[1] + (right[1] - left[1]) * t;
          break;
        }
      }
    }
    return toChartFt(raw, unit);
  }

  function deepestCasingMd(well, exceptId, unit) {
    let best = null;
    (well.casings || []).forEach((casing) => {
      if (casing.id === exceptId || casing.kind === "liner" || casing.shoeMd == null) return;
      const md = toChartFt(casing.shoeMd, unit);
      if (md == null) return;
      if (best == null || md > best) best = md;
    });
    return best;
  }

  function deepestCasingTvd(well, exceptId, unit) {
    let best = null;
    (well.casings || []).forEach((casing) => {
      if (casing.id === exceptId || casing.kind === "liner" || casing.shoeTvd == null) return;
      const tvd = toChartFt(casing.shoeTvd, unit);
      if (tvd == null) return;
      if (best == null || tvd > best) best = tvd;
    });
    return best;
  }

  function linerTopTvdFt(casing, well, unit) {
    const shoe = toChartFt(casing.shoeTvd, unit);
    if (casing.topTvd != null) {
      const top = toChartFt(casing.topTvd, unit);
      if (top != null && shoe != null && top < shoe) return top;
    }
    const host = deepestCasingTvd(well, casing.id, unit);
    const base = host == null ? shoe : host;
    if (base == null) return 0;
    const overlap = Math.max(100, Math.min(base * 0.12, base * 0.45));
    let top = Math.max(0, base - overlap);
    if (shoe != null && top >= shoe) top = Math.max(0, shoe * 0.85);
    return top;
  }

  function linerTopFt(casing, well, unit) {
    const shoe = toChartFt(casing.shoeMd, unit);
    if (casing.topTvd != null) {
      const top = mdFromTvd(well, casing.topTvd, unit);
      if (top != null && shoe != null && top < shoe) return top;
    }
    const host = deepestCasingMd(well, casing.id, unit);
    const base = host == null ? shoe : host;
    if (base == null) return 0;
    const overlap = Math.max(unit === "m" ? 100 : 100, Math.min(base * 0.12, base * 0.45));
    let top = Math.max(0, base - overlap);
    if (shoe != null && top >= shoe) top = Math.max(0, shoe * 0.85);
    return top;
  }

  function casingStrings(well, unit) {
    const tvdMode = depthMode() === "tvd";
    const tag = tvdMode ? "TVD" : "MD";
    return (well.casings || []).map((casing) => {
      const shoeRaw = tvdMode ? casing.shoeTvd : casing.shoeMd;
      if (shoeRaw == null) return null;
      const liner = casing.kind === "liner";
      const shoeMd = toChartFt(shoeRaw, unit);
      const topMd = liner ? (tvdMode ? linerTopTvdFt(casing, well, unit) : linerTopFt(casing, well, unit)) : 0;
      if (shoeMd == null || (liner && topMd >= shoeMd)) return null;
      return {
        name: (casing.name || "").trim() || (liner ? "Liner" : "Casing"),
        shoeMd,
        shoeLabel: shoeRaw,
        caption: `at ${fmt(shoeRaw)} ${tag}-${unit}`,
        topMd,
        liner,
        style: casing.style === "openhole" || casing.style === "perforated" ? casing.style : "solid"
      };
    }).filter(Boolean).sort((a, b) => a.shoeMd - b.shoeMd);
  }

  function formationSpan(item) {
    const tvdMode = depthMode() === "tvd";
    const topRaw = tvdMode ? item.topTvd : item.topMd;
    const base = tvdMode ? item.baseTvd : item.baseMd;
    const top = topRaw == null ? 0 : topRaw;
    if (base == null || base <= top) return null;
    return { top, base };
  }

  function validFormations() {
    return state.formations
      .map((item) => {
        const span = formationSpan(item);
        if (!span) return null;
        return {
          name: (item.name || "").trim(),
          color: normalizeColor(item.color),
          top: span.top,
          base: span.base
        };
      })
      .filter(Boolean)
      .sort((a, b) => a.top - b.top || a.base - b.base);
  }

  function sideSpec(trackLeft) {
    const formations = validFormations();
    const well = selectedCasing();
    const meta = casingMeta();
    const unit = meta.unit;
    let x = trackLeft;
    let fm = null;
    if (state.showFormations && formations.length) {
      let nameW = 88;
      formations.forEach((item) => {
        nameW = Math.max(nameW, textWidth(FONT, item.name || "Formasi") + 16);
      });
      nameW = Math.min(200, nameW);
      fm = {
        left: x,
        colorX: x + 14,
        colorW: 24,
        nameX: x + 56,
        right: x + 56 + nameW,
        items: formations.map((item) => ({ ...item, color: styleColor(item.color) }))
      };
      x = fm.right;
    }
    let casing = null;
    if (state.showCasing && well) {
      const items = casingStrings(well, unit);
      const name = (well.name || "").trim() || "Sumur";
      let textW = textWidth(FONT_BOLD, name);
      items.forEach((item) => {
        textW = Math.max(textW, textWidth(FONT_BOLD, item.name), textWidth(FONT, item.caption));
      });
      const tdRaw = depthMode() === "tvd" ? well.tdTvd : well.tdMd;
      const tdLine = depthMode() === "tvd"
        ? (well.tdTvd != null ? `TD ${fmt(well.tdTvd)} TVD-${unit}` : "")
        : (well.tdMd == null
          ? ""
          : (well.tdTvd != null
            ? `TD ${fmt(well.tdMd)} MD-${unit} / ${fmt(well.tdTvd)} TVD-${unit}`
            : `TD ${fmt(well.tdMd)} MD-${unit}`));
      if (tdLine) textW = Math.max(textW, textWidth(FONT, tdLine), textWidth(FONT_BOLD, meta.endLabel));
      textW = Math.ceil(textW) + 8;
      const stick = 12 + Math.max(items.length - 1, 0) * 14;
      const labelX = x + 2 * stick + 35;
      casing = {
        left: x,
        center: x + stick + 6,
        name,
        items,
        labelX,
        right: labelX + textW + 16,
        endLabel: meta.endLabel,
        tdMd: toChartFt(tdRaw, unit),
        tdLine,
      };
      x = casing.right;
    }
    return { fm, casing, right: x };
  }

  function placeTrackLabels(labels, top, bottom, gap) {
    labels.sort((a, b) => a.y - b.y);
    let nextTop = top + 3;
    labels.forEach((label) => {
      label.top = Math.max(nextTop, label.y - label.h / 2);
      nextTop = label.top + label.h + gap;
    });
    let nextBottom = bottom - 3;
    for (let i = labels.length - 1; i >= 0; i -= 1) {
      const label = labels[i];
      label.top = Math.min(label.top, nextBottom - label.h);
      nextBottom = label.top - gap;
    }
    return labels;
  }

  function placeCasing(casing, yOf, plotTop, plotBottom) {
    const pitch = 14;
    const ranked = casing.items.slice().sort((a, b) => b.shoeMd - a.shoeMd);
    const stickLeft = casing.center + 7;
    casing.placed = casing.items.map((item) => {
      const index = Math.max(0, ranked.indexOf(item));
      const x = stickLeft + index * pitch;
      return {
        ...item,
        x,
        yTop: yOf(item.topMd),
        yShoe: yOf(item.shoeMd),
        anchorX: x + (item.style === "openhole" ? 6 : 14)
      };
    });
    const deepest = casing.placed.reduce((best, item) => (best == null || item.shoeMd > best.shoeMd ? item : best), null);
    casing.openHole = null;
    if (deepest && casing.tdMd != null && casing.tdMd > deepest.shoeMd + 0.5) {
      casing.openHole = { x: casing.center, y1: deepest.yShoe, y2: yOf(casing.tdMd) };
    } else if (!casing.placed.length && casing.tdMd != null) {
      casing.openHole = { x: casing.center, y1: yOf(0), y2: yOf(casing.tdMd) };
    }
    const packs = [];
    casing.placed.forEach((item) => {
      packs.push({
        lines: [item.name, item.caption],
        y: item.yShoe,
        anchorX: item.anchorX
      });
    });
    if (casing.tdMd != null && casing.tdLine) {
      const anchorX = casing.openHole ? casing.openHole.x + 6 : (deepest ? deepest.anchorX : stickLeft + 6);
      packs.push({ lines: [casing.endLabel, casing.tdLine], y: yOf(casing.tdMd), anchorX });
    }
    packs.forEach((pack) => { pack.h = pack.lines.length * 15; });
    casing.labels = placeTrackLabels(packs, plotTop, plotBottom, 6);
  }

  function domainDepth() {
    let max = 0;
    const considerItem = (item) => {
      const depth = chartDepth(item);
      if (depth != null) max = Math.max(max, depth);
    };
    if (state.viewMode === "compare") {
      visibleCompareWells().forEach((w) => {
        const manualTd = depthMode() === "tvd" ? w.tdTvd : w.td;
        if (manualTd != null) max = Math.max(max, manualTd);
        (w.progress || []).forEach(considerItem);
        (w.events || []).forEach(considerItem);
        if (state.showFormations) {
          (w.formations || []).forEach((fm) => {
            const top = depthMode() === "tvd" ? fm.topTvd : fm.topMd;
            const base = depthMode() === "tvd" ? fm.baseTvd : fm.baseMd;
            if (top != null) max = Math.max(max, top);
            if (base != null) max = Math.max(max, base);
          });
        }
      });
    } else {
      const manualTd = depthMode() === "tvd" ? state.tdTvd : state.td;
      if (manualTd != null) max = Math.max(max, manualTd);
      state.progress.forEach(considerItem);
      state.events.forEach(considerItem);
    }
    if (state.showFormations) {
      state.formations.forEach((item) => {
        const span = formationSpan(item);
        if (span) max = Math.max(max, span.top, span.base);
      });
    }
    const well = state.showCasing ? selectedCasing() : null;
    if (well) {
      const unit = casingMeta().unit;
      const tvdMode = depthMode() === "tvd";
      const td = toChartFt(tvdMode ? well.tdTvd : well.tdMd, unit);
      if (td != null) max = Math.max(max, td);
      (well.casings || []).forEach((casing) => {
        const shoe = toChartFt(tvdMode ? casing.shoeTvd : casing.shoeMd, unit);
        if (shoe != null) max = Math.max(max, shoe);
      });
    }
    return scaleMax(max);
  }

  function viewEvents() {
    if (state.viewMode === "compare") {
      const list = [];
      visibleCompareWells().forEach((well) => {
        (well.events || []).forEach((item) => list.push(item));
      });
      return list;
    }
    return state.events;
  }

  function plottedEvents() {
    return sortByDayPreservingInputOrder(viewEvents()
      .filter((item) => item.day != null && chartDepth(item) != null)
      .map((item) => ({ ...item, depth: chartDepth(item) })));
  }

  function dayLabel(day) {
    if (day == null) return "—";
    return Number.isInteger(day) ? String(day) : fmt(day);
  }

  function categoryIcon(name) {
    const key = normCat(name);
    if (!key) return "";
    const definition = categoryCatalog().find((entry) => normCat(entry.name) === key);
    if (definition && definition.custom && definition.icon) return definition.icon;
    if (key.includes("stuck")) return "stuck";
    if (key.includes("pack")) return "pack";
    if (key.includes("loss") || key.includes("lost")) return "loss";
    if (key.includes("tight") || key.includes("overpull") || key.includes("stall")) return "overpull";
    if (key.includes("tool")) return "tool";
    return definition && definition.icon ? definition.icon : "";
  }

  function paintProblemIcon(ctx, x, y, radius, color, icon) {
    ctx.save();
    ctx.fillStyle = color;
    ctx.strokeStyle = "#ffffff";
    ctx.lineJoin = "round";
    ctx.lineWidth = Math.max(1.5, radius * 0.18);
    if (icon === "stuck") {
      const arm = radius * 0.95;
      ctx.strokeStyle = color;
      ctx.lineCap = "round";
      ctx.lineWidth = Math.max(2.4, radius * 0.5);
      ctx.beginPath();
      ctx.moveTo(x - arm, y - arm);
      ctx.lineTo(x + arm, y + arm);
      ctx.moveTo(x + arm, y - arm);
      ctx.lineTo(x - arm, y + arm);
      ctx.stroke();
      ctx.restore();
      return;
    }
    if (icon === "tool") {
      const outer = radius * 1.2;
      const inner = outer * 0.46;
      ctx.beginPath();
      for (let i = 0; i < 10; i += 1) {
        const angle = -Math.PI / 2 + (i * Math.PI) / 5;
        const r = i % 2 ? inner : outer;
        const px = x + Math.cos(angle) * r;
        const py = y + Math.sin(angle) * r;
        if (i) ctx.lineTo(px, py);
        else ctx.moveTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
      return;
    }
    ctx.beginPath();
    if (icon === "loss") {
      const h = radius * 2.05;
      ctx.moveTo(x, y - h * 0.62);
      ctx.lineTo(x + h * 0.55, y + h * 0.38);
      ctx.lineTo(x - h * 0.55, y + h * 0.38);
      ctx.closePath();
    } else if (icon === "pack" || icon === "square") {
      const s = radius * 0.9;
      ctx.rect(x - s, y - s, s * 2, s * 2);
    } else if (icon === "diamond" || icon === "triangle" || icon === "hexagon" || icon === "star") {
      const sides = icon === "triangle" ? 3 : icon === "hexagon" ? 6 : icon === "star" ? 10 : 4;
      ctx.beginPath();
      for (let i = 0; i < sides; i += 1) {
        const angle = -Math.PI / 2 + (i * Math.PI * 2) / sides;
        const r = icon === "star" && i % 2 ? radius * 0.48 : radius * 1.12;
        const px = x + Math.cos(angle) * r;
        const py = y + Math.sin(angle) * r;
        if (i) ctx.lineTo(px, py); else ctx.moveTo(px, py);
      }
      ctx.closePath();
    } else {
      ctx.arc(x, y, radius, 0, Math.PI * 2);
    }
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  function clampSymbolSize(value) {
    const n = numberOrNull(value);
    if (n == null) return 9;
    return Math.min(28, Math.max(4, Math.round(n)));
  }

  function symbolRadius() {
    const n = Number(state.symbolSize);
    if (!Number.isFinite(n)) return 9;
    return Math.min(28, Math.max(4, Math.round(n)));
  }

  function legendMetrics() {
    const radius = Math.max(6, Math.round(symbolRadius() * 0.78));
    const swatch = Math.max(28, Math.ceil(radius * 2.3) + 6);
    const pitch = Math.max(22, Math.ceil(radius * 2.4) + 8);
    return { radius, swatch, pitch };
  }

  function placeMarkers(markers) {
    const pad = Math.max(22, symbolRadius() * 2.2);
    const step = Math.max(16, Math.round(symbolRadius() * 1.6));
    const placed = markers.slice().sort((a, b) => a.x - b.x || a.y - b.y);
    const taken = [];
    placed.forEach((marker) => {
      let shift = 0;
      for (let guard = 0; guard < 8; guard += 1) {
        const x = marker.x + shift;
        const hit = taken.some((point) => Math.hypot(point.x - x, point.y - marker.y) < pad);
        if (!hit) {
          marker.x = x;
          break;
        }
        shift = shift === 0 ? step : shift > 0 ? -shift : -shift + step;
      }
      taken.push({ x: marker.x, y: marker.y });
    });
    return placed;
  }

  function legendTextFont() {
    return String(chartStyle().legendSize) + "px Arial, Helvetica, sans-serif";
  }

  function legendLayout(items, left, width) {
    const gap = 18;
    const metrics = legendMetrics();
    const font = legendTextFont();
    const rows = [[]];
    let used = 0;
    const centerRow = (row) => {
      if (!row.length) return;
      const rowWidth = row.reduce((sum, item, index) => sum + item.w + (index ? gap : 0), 0);
      const shift = Math.max(0, (width - rowWidth) / 2);
      row.forEach((item) => { item.x += shift; });
    };
    items.forEach((item) => {
      const w = metrics.swatch + 4 + textWidth(font, item.label);
      const row = rows[rows.length - 1];
      if (row.length && used + gap + w > width) {
        centerRow(row);
        rows.push([]);
        used = 0;
      }
      const current = rows[rows.length - 1];
      const x = left + used + (current.length ? gap : 0);
      current.push({ ...item, x, w });
      used = x - left + w;
    });
    centerRow(rows[rows.length - 1]);
    if (!items.length) return { rows: [], height: 0, pitch: metrics.pitch, swatch: metrics.swatch, radius: metrics.radius };
    return { rows, height: rows.length * metrics.pitch, pitch: metrics.pitch, swatch: metrics.swatch, radius: metrics.radius };
  }

  function scene() {
    const curveInfo = curveSource();
    const markersAll = plottedEvents();
    const markersIn = markersAll.filter((item) => categoryShown(item.category));
    let drawable = curveInfo.points.length || markersAll.length;
    if (!drawable && state.viewMode === "compare") {
      drawable = visibleCompareWells().some((w) => (w.progress && w.progress.length) || (w.events && w.events.length));
    }
    const dayMax = domainDay();
    const depthMax = domainDepth();
    const depthStep = niceStep(depthMax);
    const depthValues = [];
    const depthCount = Math.round(depthMax / depthStep);
    for (let i = 0; i <= depthCount; i += 1) depthValues.push(Math.round(i * depthStep * 1000) / 1000);

    const plotW = 980;

    let axisText = 0;
    depthValues.forEach((depth) => {
      axisText = Math.max(axisText, textWidth(FONT, fmt(depth)));
    });
    const trackLeft = Math.ceil(Math.max(axisText, textWidth(FONT_BOLD, depthUnitLabel()))) + 36;
    const side = sideSpec(trackLeft);
    if (!drawable && !side.fm && !side.casing) return { empty: true, w: 920, h: 480 };
    const plotLeft = side.right;
    const marginR = 24;
    const width = plotLeft + plotW + marginR;
    const span = Math.max(dayMax - 1, 1);
    const xOf = (day) => plotLeft + 12 + ((day - 1) / span) * (plotW - 24);
    const dayValues = dayAxisValues(dayMax);
    const dayGaps = [];
    for (let i = 1; i < dayValues.length; i += 1) dayGaps.push(xOf(dayValues[i]) - xOf(dayValues[i - 1]));
    const widestDay = dayValues.reduce((max, day) => Math.max(max, textWidth(FONT, dayLabel(day))), 12);
    const rotateDays = dayGaps.length > 0 && Math.min(...dayGaps) < widestDay + 8;
    const dayTicks = [];
    dayValues.forEach((day, index) => {
      const x = xOf(day);
      const label = dayLabel(day);
      const textW = textWidth(FONT, label);
      const last = index === dayValues.length - 1;
      if (!rotateDays) {
        if (!last && dayTicks.length && x - dayTicks[dayTicks.length - 1].x < textW + 10) return;
        if (last && dayTicks.length > 1 && x - dayTicks[dayTicks.length - 1].x < textW * 0.65) dayTicks.pop();
      }
      const labelX = rotateDays ? x : Math.min(plotLeft + plotW - textW / 2, Math.max(plotLeft + textW / 2, x));
      dayTicks.push({ day, x, label, labelX, rotate: rotateDays });
    });
    const dayNumberExtent = rotateDays
      ? dayTicks.reduce((max, tick) => Math.max(max, textWidth(FONT, tick.label)), 12)
      : 16;
    const dayLabelDrop = 8 + dayNumberExtent + 22;

    const totals = [
      { label: "TD sumur (MD)", value: state.td },
      { label: "TD sumur (TVD)", value: state.tdTvd }
    ].filter((item) => item.value != null).map((item) => ({
      label: item.label,
      value: `${fmt(item.value)} ft`
    }));
    const totalsWidth = totals.reduce((sum, item) => sum + Math.max(textWidth(FONT, item.label), textWidth(FONT_BOLD, item.value)) + 24, 0);
    const titleWidth = width - 48 - totalsWidth;
    const titleLines = wrapText(figureTitle(), TITLE_FONT, titleWidth);
    const subLines = wrapText((state.subtitle || "").trim(), SUB_FONT, titleWidth);
    const headerHeight = Math.max(56, 16 + titleLines.length * 28 + subLines.length * 18 + 8);
    const plotTop = headerHeight + 30;
    const plotH = Math.max(480, (side.fm?.items.length || 0) * 18 + 12, ((side.casing?.items.length || 0) + 1) * 36 + 12);
    const plotBottom = plotTop + plotH;
    const yOf = (depth) => plotTop + (Math.max(0, depth) / depthMax) * plotH;
    if (side.fm) {
      side.fm.bands = side.fm.items.map((item) => ({
        name: item.name,
        color: item.color,
        y1: yOf(item.top),
        y2: yOf(item.base)
      }));
      side.fm.labels = placeTrackLabels(side.fm.bands.filter((band) => band.name).map((band) => ({
        name: band.name, y: (band.y1 + band.y2) / 2, h: 13
      })), plotTop, plotBottom, 4);
    }
    if (side.casing) placeCasing(side.casing, yOf, plotTop, plotBottom);

    const curve = sortByDayPreservingInputOrder(curveInfo.points)
      .map((item) => ({ x: xOf(item.day), y: yOf(item.depth) }));
    const multiCurves = [];
    if (state.viewMode === "compare") {
      visibleCompareWells().forEach((w) => {
        const pts = (w.progress || [])
          .filter((item) => item.day != null && chartDepth(item) != null)
          .map((item) => ({ day: item.day, depth: chartDepth(item) }));
        if (!pts.length) {
          (w.events || []).filter((item) => item.day != null && chartDepth(item) != null)
            .forEach((item) => pts.push({ day: item.day, depth: chartDepth(item) }));
        }
        const orderedPts = sortByDayPreservingInputOrder(pts);
        multiCurves.push({
          name: w.name || "Sumur",
          color: w.color || DEPTH_COLOR,
          points: orderedPts.map((item) => ({ x: xOf(item.day), y: yOf(item.depth) }))
        });
      });
    }
    const markers = placeMarkers(markersIn.map((item) => ({
      x: xOf(item.day),
      y: yOf(item.depth),
      color: styleColor(normalizeColor(item.color)),
      icon: categoryIcon(item.category)
    })));

    const categories = [];
    const seen = new Set();
    markersIn.forEach((item) => {
      const key = normCat(item.category) || item.id;
      if (seen.has(key)) return;
      seen.add(key);
      categories.push({
        label: (item.category || "").trim() || "Masalah",
        color: styleColor(normalizeColor(item.color)),
        icon: categoryIcon(item.category)
      });
    });
    const showDepth = state.viewMode === "compare"
      ? (multiCurves.some((item) => item.points && item.points.length) && !state.legendOff.depth)
      : (curve.length > 0 && !state.legendOff.depth);
    const legendItems = [];
    if (showDepth) {
      if (state.viewMode === "compare") {
        multiCurves.forEach((item) => {
          if (!item.points || !item.points.length) return;
          legendItems.push({
            type: "depth",
            label: item.name || "Sumur",
            color: styleColor(item.color || DEPTH_COLOR)
          });
        });
      } else {
        const well = (state.well || "").trim();
        legendItems.push({
          type: "depth",
          label: curveInfo.fromEvents ? "Kedalaman masalah" : (well ? `Depth ${well}` : "Kedalaman sumur")
        });
      }
    }
    categories.forEach((item) => legendItems.push({
      type: "event",
      label: item.label,
      color: item.color,
      icon: item.icon
    }));

    const legendOffByStyle = !chartStyle().legend;
    const legend = legendOffByStyle
      ? { rows: [], height: 0, pitch: 22, swatch: 28, radius: 7 }
      : legendLayout(legendItems, 24, width - 48);
    const legendTop = plotBottom + dayLabelDrop + 8;

    return {
      empty: false,
      w: width,
      h: Math.ceil(legendTop + legend.height + 14),
      totals,
      totalsWidth,
      headerHeight,
      titleLines,
      subLines,
      side,
      trackLeft,
      plotLeft,
      plotTop,
      plotW,
      plotH,
      plotBottom,
      depthTicks: depthValues.map((depth) => ({ depth, y: yOf(depth), label: fmt(depth) })),
      dayTicks,
      dayNumberExtent,
      curve,
      multiCurves: typeof multiCurves !== "undefined" ? multiCurves : [],
      showDepth,
      markers,
      legend,
      legendTop
    };
  }

  function paintLegend(ctx, figure) {
    const skin = chartStyle();
    const pitch = figure.legend.pitch || 22;
    const swatch = figure.legend.swatch || 28;
    const radius = figure.legend.radius || 7;
    const legendFont = String(skin.legendSize) + "px Arial, Helvetica, sans-serif";
    figure.legend.rows.forEach((row, rowIndex) => {
      const y = figure.legendTop + rowIndex * pitch + pitch / 2;
      row.forEach((item) => {
        ctx.save();
        if (item.type === "depth") {
          ctx.strokeStyle = item.color || skin.line;
          ctx.lineWidth = Math.max(1.4, skin.lineWidth - 0.4);
          ctx.setLineDash(item.color ? [] : (skin.dash === "dashed" ? [7, 4] : []));
          ctx.beginPath();
          ctx.moveTo(item.x, y);
          ctx.lineTo(item.x + Math.min(22, swatch - 6), y);
          ctx.stroke();
        } else {
          paintProblemIcon(ctx, item.x + swatch / 2, y, radius, item.color, item.icon);
        }
        ctx.restore();
        ctx.fillStyle = skin.legendText;
        ctx.font = legendFont;
        ctx.textAlign = "left";
        ctx.textBaseline = "middle";
        ctx.fillText(item.label, item.x + swatch + 4, y);
      });
    });
  }

  function casingHosts(placed) {
    const hosts = new Map();
    placed.forEach((item) => {
      if (!item.liner) return;
      const host = placed
        .filter((other) => other !== item && other.x > item.x + 0.5)
        .sort((a, b) => a.x - b.x)[0];
      if (host) hosts.set(item, host);
    });
    return hosts;
  }

  function shoeTipX(item, host) {
    const pipeW = 1.8;
    const x = Math.round(item.x);
    const left = x - pipeW / 2;
    if (item.style === "openhole") return x + 2.6;
    const hostLeft = host ? Math.round(host.x) - pipeW / 2 : left + pipeW + 12;
    return Math.max(left + pipeW + 6, Math.min(left + pipeW + 10, hostLeft - 1));
  }

  function paintPipe(ctx, item, host, color) {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = 1.8;
    ctx.lineCap = "butt";
    const x = Math.round(item.x);
    const y1 = Math.round(item.yTop);
    const y2 = Math.round(item.yShoe);
    const pipeW = 1.8;
    const left = x - pipeW / 2;
    const hangH = Math.min(8, Math.max(0, y2 - y1));
    const shoeH = Math.min(7, Math.max(0, y2 - y1));
    const pipeTop = item.liner ? y1 + hangH : y1;
    if (item.style === "openhole" || item.style === "perforated") {
      ctx.setLineDash(item.style === "openhole" ? [10, 6] : [6, 5]);
      ctx.beginPath();
      ctx.moveTo(x, pipeTop);
      ctx.lineTo(x, item.style === "perforated" ? y2 - shoeH : y2);
      ctx.stroke();
      ctx.setLineDash([]);
    } else if (y2 > pipeTop) {
      ctx.fillRect(left, pipeTop, pipeW, y2 - pipeTop);
    }
    if (item.liner) {
      const hostRight = host ? Math.round(host.x) + pipeW / 2 : left + pipeW + 10;
      ctx.fillRect(left, y1, Math.max(pipeW, hostRight - left), hangH);
    }
    if (item.style === "openhole") {
      ctx.beginPath();
      ctx.arc(x, y2, 2.6, 0, Math.PI * 2);
      ctx.fill();
    } else {
      const tip = shoeTipX(item, host);
      ctx.beginPath();
      ctx.moveTo(left, y2 - shoeH);
      ctx.lineTo(left + pipeW, y2 - shoeH);
      ctx.lineTo(tip, y2);
      ctx.lineTo(left, y2);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  function paintSide(ctx, figure, skin) {
    const side = figure.side;
    ctx.save();
    if (side.fm) {
      const fm = side.fm;
      fm.bands.forEach((band) => {
        ctx.fillStyle = band.color;
        ctx.fillRect(fm.colorX, band.y1, fm.colorW, Math.max(1, band.y2 - band.y1));
        ctx.fillStyle = skin.bg;
        ctx.fillRect(fm.colorX, band.y2 - 1, fm.colorW, 1);
      });
      ctx.font = FONT_BOLD;
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      fm.labels.forEach((label) => {
        const center = label.top + label.h / 2;
        paintTrackLeader(ctx, skin.frame, fm.colorX + fm.colorW, label.y, fm.nameX - 5, center);
        ctx.fillStyle = skin.axis;
        ctx.fillText(label.name, fm.nameX, center, fm.right - fm.nameX - 10);
      });
    }
    if (side.casing) {
      const casing = side.casing;
      const hosts = casingHosts(casing.placed);
      casing.placed.forEach((item) => paintPipe(ctx, item, hosts.get(item), skin.axis));
      ctx.save();
      ctx.translate(casing.center * 2, 0);
      ctx.scale(-1, 1);
      casing.placed.forEach((item) => paintPipe(ctx, item, hosts.get(item), skin.axis));
      ctx.restore();
      if (casing.openHole) {
        ctx.save();
        ctx.strokeStyle = skin.axis;
        ctx.fillStyle = skin.axis;
        ctx.lineWidth = 1.4;
        ctx.setLineDash([4, 4]);
        const x = Math.round(casing.openHole.x);
        const yStart = Math.round(casing.openHole.y1);
        const yEnd = Math.round(casing.openHole.y2);
        if (yEnd > yStart + 1) {
          ctx.beginPath();
          ctx.moveTo(x, yStart);
          ctx.lineTo(x, yEnd);
          ctx.stroke();
        }
        ctx.setLineDash([]);
        ctx.beginPath();
        ctx.arc(x, yEnd, 2.4, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      casing.labels.forEach((label) => {
        paintTrackLeader(ctx, skin.frame, label.anchorX, label.y, casing.labelX - 6, label.top + 13);
        label.lines.forEach((line, index) => {
          ctx.fillStyle = index === 0 ? skin.title : skin.axis;
          ctx.font = index === 0 ? FONT_BOLD : FONT;
          ctx.textAlign = "left";
          ctx.textBaseline = "top";
          ctx.fillText(line, casing.labelX, label.top + index * 15);
        });
      });
    }
    ctx.restore();
  }

  function paintTrackLeader(ctx, color, x, y, endX, endY) {
    ctx.strokeStyle = color;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x, crisp(y));
    ctx.lineTo(Math.max(x, endX - 10), crisp(y));
    ctx.lineTo(endX, crisp(endY));
    ctx.stroke();
  }

  function paint(ctx, figure) {
    const skin = chartStyle();
    ctx.fillStyle = skin.bg;
    ctx.fillRect(0, 0, figure.w, figure.h);
    if (figure.empty) {
      ctx.fillStyle = skin.axis;
      ctx.font = "16px Arial, Helvetica, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("Isi hari dan kedalaman untuk melihat drilling summary.", figure.w / 2, figure.h / 2);
      return;
    }

    ctx.fillStyle = skin.title;
    ctx.font = TITLE_FONT;
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    figure.titleLines.forEach((line, index) => ctx.fillText(line, 24, 14 + index * 28));
    ctx.fillStyle = skin.axis;
    ctx.font = SUB_FONT;
    const subTop = 14 + figure.titleLines.length * 28;
    figure.subLines.forEach((line, index) => ctx.fillText(line, 24, subTop + index * 18));
    let statX = figure.w - 24 - figure.totalsWidth;
    figure.totals.forEach(({ label, value }) => {
      ctx.fillStyle = skin.frame;
      ctx.fillRect(statX, 14, 2, 33);
      ctx.fillStyle = skin.axis;
      ctx.font = FONT;
      ctx.fillText(label, statX + 9, 14);
      ctx.fillStyle = skin.title;
      ctx.font = FONT_BOLD;
      ctx.fillText(value, statX + 9, 32);
      statX += Math.max(textWidth(FONT, label), textWidth(FONT_BOLD, value)) + 24;
    });

    const plotRight = figure.plotLeft + figure.plotW;
    ctx.save();
    ctx.fillStyle = skin.axis;
    ctx.globalAlpha = 0.065;
    ctx.fillRect(24, figure.headerHeight, plotRight - 24, figure.plotTop - figure.headerHeight);
    ctx.globalAlpha = 0.027;
    ctx.fillRect(figure.trackLeft, figure.plotTop, figure.plotLeft - figure.trackLeft, figure.plotH);
    ctx.restore();
    ctx.fillStyle = skin.title;
    ctx.font = FONT_BOLD;
    ctx.textBaseline = "middle";
    const headingY = (figure.headerHeight + figure.plotTop) / 2;
    ctx.textAlign = "right";
    ctx.fillText(depthUnitLabel(), figure.trackLeft - 10, headingY);
    ctx.textAlign = "left";
    const { fm, casing } = figure.side;
    if (fm) ctx.fillText("Formasi", fm.left + 14, headingY);
    if (casing) ctx.fillText(`Casing · ${casing.name}`, casing.left + 14, headingY, casing.right - casing.left - 28);
    ctx.fillText("Profil pemboran", figure.plotLeft + 14, headingY);

    ctx.strokeStyle = skin.grid;
    ctx.lineWidth = 1;
    figure.depthTicks.forEach((tick) => {
      ctx.beginPath();
      ctx.moveTo(figure.trackLeft - 5, crisp(tick.y));
      ctx.lineTo(plotRight, crisp(tick.y));
      ctx.stroke();
    });
    ctx.strokeStyle = skin.frame;
    for (const x of new Set([figure.trackLeft, casing?.left ?? figure.plotLeft, figure.plotLeft, plotRight])) {
      ctx.beginPath();
      ctx.moveTo(crisp(x), figure.headerHeight);
      ctx.lineTo(crisp(x), figure.plotBottom);
      ctx.stroke();
    }
    paintSide(ctx, figure, skin);

    ctx.save();
    ctx.beginPath();
    ctx.rect(figure.plotLeft, figure.plotTop, figure.plotW, figure.plotH);
    ctx.clip();
    ctx.strokeStyle = skin.grid;
    ctx.lineWidth = 1;
    figure.dayTicks.forEach((tick) => {
      if (tick.x <= figure.plotLeft + 1 || tick.x >= figure.plotLeft + figure.plotW - 1) return;
      ctx.beginPath();
      ctx.moveTo(crisp(tick.x), figure.plotTop);
      ctx.lineTo(crisp(tick.x), figure.plotTop + figure.plotH);
      ctx.stroke();
    });
    if (figure.showDepth && figure.multiCurves && figure.multiCurves.length) {
      figure.multiCurves.forEach((curve) => {
        if (!curve.points || !curve.points.length) return;
        ctx.beginPath();
        curve.points.forEach((point, index) => (index ? ctx.lineTo(point.x, point.y) : ctx.moveTo(point.x, point.y)));
        ctx.setLineDash(skin.dash === "dashed" ? [8, 5] : []);
        ctx.lineWidth = skin.lineWidth;
        ctx.strokeStyle = skin.markers === "muted" ? mutedColor(curve.color || DEPTH_COLOR) : (curve.color || DEPTH_COLOR);
        ctx.lineJoin = "round";
        ctx.lineCap = "round";
        ctx.stroke();
      });
    } else if (figure.showDepth && figure.curve.length >= 2) {
      ctx.beginPath();
      figure.curve.forEach((point, index) => (index ? ctx.lineTo(point.x, point.y) : ctx.moveTo(point.x, point.y)));
      ctx.setLineDash(skin.dash === "dashed" ? [8, 5] : []);
      ctx.lineWidth = skin.lineWidth;
      ctx.strokeStyle = skin.line;
      ctx.lineJoin = "round";
      ctx.lineCap = "round";
      ctx.stroke();
    } else if (figure.showDepth && figure.curve.length === 1) {
      const point = figure.curve[0];
      ctx.setLineDash(skin.dash === "dashed" ? [8, 5] : []);
      ctx.lineWidth = skin.lineWidth;
      ctx.strokeStyle = skin.line;
      ctx.beginPath();
      ctx.moveTo(point.x - 10, point.y);
      ctx.lineTo(point.x + 10, point.y);
      ctx.stroke();
    }
    ctx.restore();

    ctx.strokeStyle = skin.frame;
    ctx.lineWidth = 1;
    ctx.setLineDash([]);
    ctx.strokeRect(crisp(figure.trackLeft), crisp(figure.plotTop), plotRight - figure.trackLeft, figure.plotH);

    figure.markers.forEach((marker) => {
      if (marker.x < figure.plotLeft - 8 || marker.x > figure.plotLeft + figure.plotW + 8) return;
      paintProblemIcon(ctx, marker.x, marker.y, symbolRadius(), marker.color, marker.icon);
    });

    ctx.fillStyle = skin.axis;
    ctx.font = FONT;
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    figure.depthTicks.forEach((tick) => ctx.fillText(tick.label, figure.trackLeft - 10, tick.y));

    ctx.fillStyle = skin.axis;
    ctx.font = FONT;
    figure.dayTicks.forEach((tick) => {
      if (tick.rotate) {
        ctx.save();
        ctx.translate(tick.x, figure.plotBottom + 8);
        ctx.rotate(-Math.PI / 2);
        ctx.textAlign = "right";
        ctx.textBaseline = "middle";
        ctx.fillText(tick.label, 0, 0);
        ctx.restore();
        return;
      }
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      ctx.fillText(tick.label, tick.labelX, figure.plotBottom + 8);
    });
    ctx.font = FONT_BOLD;
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    ctx.fillText("Day", figure.plotLeft + figure.plotW / 2, figure.plotBottom + 8 + (figure.dayNumberExtent || 16) + 6);

    if (figure.legend.rows.length) {
      ctx.strokeStyle = skin.frame;
      ctx.beginPath();
      ctx.moveTo(24, crisp(figure.legendTop - 3));
      ctx.lineTo(plotRight, crisp(figure.legendTop - 3));
      ctx.stroke();
      paintLegend(ctx, figure);
    }
  }

  function formationIndex(depth, formations) {
    for (let i = 0; i < formations.length; i += 1) {
      const band = formations[i];
      const last = i === formations.length - 1;
      if (depth + 1e-9 >= band.top && (last ? depth <= band.base + 1e-9 : depth < band.base - 1e-9)) return i;
    }
    return -1;
  }

  function percentShares(counts) {
    const total = counts.reduce((sum, n) => sum + n, 0);
    const shares = counts.map(() => 0);
    if (!total) return shares;
    const raw = counts.map((n) => (n * 100) / total);
    const floors = raw.map((n) => Math.floor(n));
    let left = 100 - floors.reduce((sum, n) => sum + n, 0);
    raw.map((n, index) => ({ index, frac: n - Math.floor(n) }))
      .sort((a, b) => b.frac - a.frac || a.index - b.index)
      .forEach((item) => {
        if (left > 0) {
          floors[item.index] += 1;
          left -= 1;
        }
      });
    return floors;
  }

  function spreadCategories() {
    const present = new Map();
    state.events.forEach((item) => {
      const name = (item.category || "").trim();
      if (!name || !categoryShown(name)) return;
      const key = categoryKey(name);
      if (!present.has(key)) {
        present.set(key, {
          key,
          name,
          color: officialColor(name) || normalizeColor(item.color)
        });
      }
    });
    const ordered = [];
    categoryCatalog().forEach((entry) => {
      const found = present.get(normCat(entry.name));
      if (found) ordered.push(found);
    });
    present.forEach((entry) => {
      if (!ordered.includes(entry)) ordered.push(entry);
    });
    return ordered;
  }

  function spreadFormations() {
    const items = [];
    state.formations.forEach((item) => {
      const span = formationSpan(item);
      if (!span) return;
      items.push({
        id: item.id,
        name: (item.name || "").trim() || "Formasi",
        top: span.top,
        base: span.base
      });
    });
    items.sort((a, b) => a.top - b.top || a.base - b.base);
    const order = Array.isArray(state.spreadOrder) ? state.spreadOrder : [];
    if (!order.length) return items;
    const rank = new Map(order.map((id, index) => [id, index]));
    const known = [];
    const unknown = [];
    items.forEach((item) => {
      if (rank.has(item.id)) known.push(item);
      else unknown.push(item);
    });
    known.sort((a, b) => rank.get(a.id) - rank.get(b.id));
    return known.concat(unknown);
  }

  function spreadOrderChanged() {
    const depthIds = [];
    state.formations.forEach((item) => {
      if (formationSpan(item)) depthIds.push(item.id);
    });
    const order = (Array.isArray(state.spreadOrder) ? state.spreadOrder : []).filter((id) => depthIds.includes(id));
    if (!order.length) return false;
    const depthRank = depthIds.slice().sort((a, b) => {
      const left = state.formations.find((item) => item.id === a);
      const right = state.formations.find((item) => item.id === b);
      const leftSpan = formationSpan(left);
      const rightSpan = formationSpan(right);
      return leftSpan.top - rightSpan.top || leftSpan.base - rightSpan.base;
    });
    return order.join("\0") !== depthRank.filter((id) => order.includes(id)).join("\0");
  }

  function syncSpreadReset() {
    const button = document.getElementById("ds-spread-reset");
    if (!button) return;
    button.hidden = !state.spread;
    button.disabled = !spreadOrderChanged();
  }

  function spreadModel() {
    let formations = spreadFormations();
    const byDepth = formations.slice().sort((a, b) => a.top - b.top || a.base - b.base);
    const categories = spreadCategories();
    if (!formations.length || !categories.length) {
      return {
        empty: true,
        message: !formations.length
          ? "Isi batas atas dan bawah formasi. Masalah dikelompokkan menurut rentang itu."
          : "Nyalakan minimal satu jenis masalah yang punya kedalaman."
      };
    }
    const depthCounts = byDepth.map(() => categories.map(() => 0));
    let outside = 0;
    let used = 0;
    state.events.forEach((item) => {
      const name = (item.category || "").trim();
      if (!name || !categoryShown(name)) return;
      const depth = chartDepth(item);
      if (depth == null) return;
      const catIndex = categories.findIndex((entry) => entry.key === categoryKey(name));
      if (catIndex < 0) return;
      const fmIndex = formationIndex(depth, byDepth);
      if (fmIndex < 0) outside += 1;
      else {
        depthCounts[fmIndex][catIndex] += 1;
        used += 1;
      }
    });
    const depthIndex = new Map(byDepth.map((item, index) => [item.id, index]));
    if (state.spreadSort === "asc" || state.spreadSort === "desc") {
      const dir = state.spreadSort === "asc" ? 1 : -1;
      formations = formations.slice().sort((a, b) => {
        const left = depthCounts[depthIndex.get(a.id)].reduce((sum, count) => sum + count, 0);
        const right = depthCounts[depthIndex.get(b.id)].reduce((sum, count) => sum + count, 0);
        return (left - right) * dir;
      });
    }
    const counts = formations.map((item) => depthCounts[depthIndex.get(item.id)].slice());
    const shares = categories.map((_, catIndex) => percentShares(counts.map((row) => row[catIndex])));
    let peak = 0;
    shares.forEach((row) => row.forEach((value) => { if (value > peak) peak = value; }));
    const axisMax = Math.min(100, Math.max(10, Math.ceil(peak / 10) * 10));
    return { empty: false, formations, categories, counts, shares, outside, used, axisMax };
  }

  function wrapLines(text, font, maxWidth, limit) {
    const words = String(text || "").split(/\s+/).filter(Boolean);
    if (!words.length) return [""];
    const lines = [];
    let line = "";
    words.forEach((word) => {
      const next = line ? `${line} ${word}` : word;
      if (line && textWidth(font, next) > maxWidth) {
        lines.push(line);
        line = word;
      } else line = next;
    });
    if (line) lines.push(line);
    return lines.slice(0, limit);
  }

  function renderSpreadCanvas(canvas, scale) {
    const model = spreadModel();
    if (model.empty) {
      const w = 1080;
      const h = 420;
      canvas.width = Math.round(w * scale);
      canvas.height = Math.round(h * scale);
      const ctx = canvas.getContext("2d");
      ctx.setTransform(scale, 0, 0, scale, 0, 0);
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = MUTED;
      ctx.font = FONT;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(model.message, w / 2, h / 2);
      return { w, h, empty: true };
    }
    const barH = 12;
    const barGap = 4;
    const groupH = Math.max(46, model.categories.length * (barH + barGap) + 16);
    const plotH = model.formations.length * groupH;
    const tableHead = 46;
    const tableRow = 26;
    const labelW = Math.min(260, Math.max(188, 36 + model.categories.reduce((max, cat) => Math.max(max, textWidth(FONT, cat.name)), 0)));
    const w = Math.max(1080, 48 + labelW + model.formations.length * 96);
    const h = 86 + plotH + 36 + tableHead + model.categories.length * tableRow + 52;
    canvas.width = Math.round(w * scale);
    canvas.height = Math.round(h * scale);
    const ctx = canvas.getContext("2d");
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, w, h);

    const nameW = Math.min(240, Math.max(150, model.formations.reduce((max, fm) => Math.max(max, textWidth(FONT, fm.name)), 0) + 24));
    const plotLeft = nameW + 20;
    const plotRight = w - 28;
    const plotW = plotRight - plotLeft;
    const plotTop = 78;
    const title = "Analisa Persebaran Masalah Per Formasi";
    ctx.fillStyle = "#1e3a5f";
    ctx.font = '700 22px "Segoe UI", Arial, Helvetica, sans-serif';
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    ctx.fillText(title, w / 2, 18);

    ctx.strokeStyle = GRID;
    ctx.lineWidth = 1;
    ctx.fillStyle = MUTED;
    ctx.font = FONT;
    ctx.textAlign = "center";
    ctx.textBaseline = "bottom";
    for (let tick = 0; tick <= model.axisMax; tick += 10) {
      const x = plotLeft + (tick / model.axisMax) * plotW;
      ctx.beginPath();
      ctx.moveTo(crisp(x), plotTop);
      ctx.lineTo(crisp(x), plotTop + plotH);
      ctx.stroke();
      ctx.fillText(`${tick}%`, x, plotTop - 8);
    }
    ctx.strokeStyle = "#cbd5e1";
    ctx.strokeRect(plotLeft + 0.5, plotTop + 0.5, plotW - 1, plotH - 1);

    const bands = [];
    model.formations.forEach((fm, index) => {
      const y0 = plotTop + index * groupH;
      bands.push({ id: fm.id, y0, y1: y0 + groupH });
      if (fm.id === spreadDragId) {
        ctx.fillStyle = "#e8eef8";
        ctx.fillRect(6, y0 + 2, plotLeft - 14, groupH - 4);
      }
      ctx.fillStyle = "#94a3b8";
      const gripY = y0 + groupH / 2 - 6;
      for (let grip = 0; grip < 3; grip += 1) ctx.fillRect(8, gripY + grip * 5, 12, 2);
      ctx.strokeStyle = "#eef2f6";
      ctx.beginPath();
      ctx.moveTo(plotLeft, crisp(y0 + groupH));
      ctx.lineTo(plotRight, crisp(y0 + groupH));
      ctx.stroke();
      ctx.fillStyle = AXIS;
      ctx.font = FONT;
      ctx.textAlign = "right";
      ctx.textBaseline = "middle";
      const lines = wrapLines(fm.name, FONT, nameW - 8, 2);
      const block = lines.length * 15;
      lines.forEach((line, lineIndex) => {
        ctx.fillText(line, plotLeft - 12, y0 + groupH / 2 - block / 2 + 7 + lineIndex * 15);
      });
      model.categories.forEach((cat, catIndex) => {
        const share = model.shares[catIndex][index];
        if (!share) return;
        const y = y0 + 10 + catIndex * (barH + barGap);
        const width = Math.max(2, (share / model.axisMax) * plotW);
        ctx.fillStyle = cat.color;
        ctx.fillRect(plotLeft, y, width, barH);
      });
    });

    if (model.outside) {
      ctx.fillStyle = MUTED;
      ctx.font = FONT;
      ctx.textAlign = "left";
      ctx.textBaseline = "top";
      ctx.fillText(`${model.outside} masalah di luar batas formasi tidak masuk hitungan.`, plotLeft, plotTop + plotH + 8);
    }

    const columns = model.formations.slice().reverse();
    const tableTop = plotTop + plotH + 28;
    const colW = (w - 36 - labelW) / columns.length;
    const tableLeft = 18;
    ctx.font = FONT;
    ctx.textBaseline = "middle";
    ctx.strokeStyle = "#d5dde6";
    ctx.lineWidth = 1;
    ctx.fillStyle = "#f8fafc";
    ctx.fillRect(tableLeft, tableTop, labelW + colW * columns.length, tableHead);
    columns.forEach((fm, index) => {
      const x = tableLeft + labelW + index * colW;
      ctx.fillStyle = AXIS;
      ctx.font = FONT_BOLD;
      ctx.textAlign = "center";
      const lines = wrapLines(fm.name, FONT_BOLD, colW - 8, 2);
      lines.forEach((line, lineIndex) => {
        ctx.fillText(line, x + colW / 2, tableTop + 16 + lineIndex * 15);
      });
    });
    model.categories.forEach((cat, catIndex) => {
      const y = tableTop + tableHead + catIndex * tableRow;
      ctx.fillStyle = catIndex % 2 ? "#f8fafc" : "#ffffff";
      ctx.fillRect(tableLeft, y, labelW + colW * columns.length, tableRow);
      ctx.fillStyle = cat.color;
      ctx.fillRect(tableLeft + 10, y + 7, 12, 12);
      ctx.fillStyle = AXIS;
      ctx.font = FONT;
      ctx.textAlign = "left";
      ctx.fillText(cat.name, tableLeft + 28, y + tableRow / 2);
      columns.forEach((fm, colIndex) => {
        const fmIndex = model.formations.indexOf(fm);
        const share = model.shares[catIndex][fmIndex];
        ctx.textAlign = "center";
        ctx.fillText(`${share}%`, tableLeft + labelW + colIndex * colW + colW / 2, y + tableRow / 2);
      });
    });
    const tableH = tableHead + model.categories.length * tableRow;
    const tableW = labelW + colW * columns.length;
    ctx.strokeStyle = "#d5dde6";
    ctx.strokeRect(tableLeft + 0.5, tableTop + 0.5, tableW - 1, tableH - 1);
    for (let i = 1; i <= columns.length; i += 1) {
      const x = tableLeft + labelW + (i - 1) * colW;
      ctx.beginPath();
      ctx.moveTo(crisp(x), tableTop);
      ctx.lineTo(crisp(x), tableTop + tableH);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(tableLeft, crisp(tableTop + tableHead));
    ctx.lineTo(tableLeft + tableW, crisp(tableTop + tableHead));
    ctx.stroke();

    const legendY = tableTop + tableH + 22;
    ctx.font = FONT;
    const pieces = model.categories.map((cat) => ({ cat, width: 18 + textWidth(FONT, cat.name) }));
    const legendW = pieces.reduce((sum, piece) => sum + piece.width, 0) + (pieces.length - 1) * 16;
    let lx = (w - legendW) / 2;
    pieces.forEach((piece) => {
      ctx.fillStyle = piece.cat.color;
      ctx.fillRect(lx, legendY - 6, 12, 12);
      ctx.fillStyle = AXIS;
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillText(piece.cat.name, lx + 16, legendY);
      lx += piece.width + 16;
    });
    return { w, h, empty: false, plotLeft, bands };
  }

  function renderCanvas(canvas, scale) {
    if (state.spread) return renderSpreadCanvas(canvas, scale);
    const figure = scene();
    canvas.width = Math.max(1, Math.round(figure.w * scale));
    canvas.height = Math.max(1, Math.round(figure.h * scale));
    const ctx = canvas.getContext("2d");
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    paint(ctx, figure);
    return figure;
  }

  function setStatus(text) {
    const el = document.getElementById("ds-status");
    if (el) el.textContent = text || "";
  }

  function fittedWidth(sheet) {
    if (!sheet || !lastScene) return 0;
    const available = sheet.clientWidth - 24;
    if (available < 80) return 0;
    return Math.min(lastScene.w, available);
  }

  function updateZoomUi() {
    const label = document.getElementById("ds-zoom-label");
    if (label) label.textContent = `${Math.round(viewZoom * 100)}%`;
    const zoomOut = document.getElementById("ds-zoom-out");
    const zoomIn = document.getElementById("ds-zoom-in");
    if (zoomOut) zoomOut.disabled = viewZoom <= ZOOM_MIN + 0.001;
    if (zoomIn) zoomIn.disabled = viewZoom >= ZOOM_MAX - 0.001;
  }

  function applyZoom() {
    const canvas = document.getElementById("ds-chart");
    const sheet = document.getElementById("ds-sheet");
    const base = fittedWidth(sheet);
    if (!canvas || !base) return;
    const cssW = base * viewZoom;
    const cssH = lastScene.h * (cssW / lastScene.w);
    canvas.style.width = `${cssW}px`;
    canvas.style.height = `${cssH}px`;
    if (zoomAnchor) {
      sheet.scrollLeft = zoomAnchor.rx * cssW - zoomAnchor.viewX + canvas.offsetLeft;
      sheet.scrollTop = zoomAnchor.ry * cssH - zoomAnchor.viewY + canvas.offsetTop;
      zoomAnchor = null;
    }
    updateZoomUi();
  }

  function setViewZoom(next, event) {
    const zoom = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, Math.round(next / ZOOM_STEP) * ZOOM_STEP));
    if (Math.abs(zoom - viewZoom) < 0.001) return;
    const sheet = document.getElementById("ds-sheet");
    const canvas = document.getElementById("ds-chart");
    if (sheet && canvas && canvas.offsetWidth) {
      const rect = sheet.getBoundingClientRect();
      const viewX = event ? event.clientX - rect.left : sheet.clientWidth / 2;
      const viewY = event ? event.clientY - rect.top : sheet.clientHeight / 2;
      zoomAnchor = {
        rx: (sheet.scrollLeft + viewX - canvas.offsetLeft) / canvas.offsetWidth,
        ry: (sheet.scrollTop + viewY - canvas.offsetTop) / canvas.offsetHeight,
        viewX,
        viewY
      };
    }
    viewZoom = zoom;
    applyZoom();
  }

  function scenePoint(event) {
    const canvas = document.getElementById("ds-chart");
    if (!canvas || !lastScene) return null;
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    return {
      x: (event.clientX - rect.left) / rect.width * lastScene.w,
      y: (event.clientY - rect.top) / rect.height * lastScene.h
    };
  }

  function spreadBandAt(point) {
    if (!state.spread || state.spreadSort || !lastScene || !lastScene.bands || !point) return -1;
    if (point.x > lastScene.plotLeft) return -1;
    return lastScene.bands.findIndex((band) => point.y >= band.y0 && point.y < band.y1);
  }

  function moveSpreadFormation(formationId, targetIndex) {
    const ids = spreadFormations().map((item) => item.id);
    const from = ids.indexOf(formationId);
    if (from < 0 || targetIndex < 0 || targetIndex >= ids.length || from === targetIndex) return;
    ids.splice(from, 1);
    ids.splice(targetIndex, 0, formationId);
    state.spreadOrder = ids;
    requestDraw();
  }

  function bindChartView() {
    const canvas = document.getElementById("ds-chart");
    const sheet = document.getElementById("ds-sheet");
    if (!canvas || !sheet) return;
    canvas.addEventListener("pointerdown", (event) => {
      if (event.button !== 0) return;
      const bandIndex = spreadBandAt(scenePoint(event));
      if (bandIndex >= 0 && lastScene.bands[bandIndex]) {
        spreadDrag = { id: event.pointerId };
        spreadDragId = lastScene.bands[bandIndex].id;
        canvas.classList.add("ds-dragging");
        try { canvas.setPointerCapture(event.pointerId); } catch (err) { /* Pointer sudah lepas. */ }
        requestDraw();
        return;
      }
      panGesture = {
        id: event.pointerId,
        x: event.clientX,
        y: event.clientY,
        left: sheet.scrollLeft,
        top: sheet.scrollTop
      };
      canvas.classList.add("panning");
      try { canvas.setPointerCapture(event.pointerId); } catch (err) { /* Pointer sudah lepas. */ }
    });
    canvas.addEventListener("pointermove", (event) => {
      if (spreadDrag && event.pointerId === spreadDrag.id) {
        const point = scenePoint(event);
        if (!point || !lastScene || !lastScene.bands) return;
        let target = lastScene.bands.findIndex((band) => point.y >= band.y0 && point.y < band.y1);
        if (target < 0) target = point.y < lastScene.bands[0].y0 ? 0 : lastScene.bands.length - 1;
        moveSpreadFormation(spreadDragId, target);
        return;
      }
      if (!panGesture || event.pointerId !== panGesture.id) {
        const over = spreadBandAt(scenePoint(event)) >= 0;
        canvas.classList.toggle("ds-reorder", over);
        return;
      }
      sheet.scrollLeft = panGesture.left - (event.clientX - panGesture.x);
      sheet.scrollTop = panGesture.top - (event.clientY - panGesture.y);
    });
    const endPan = (event) => {
      if (spreadDrag && event && event.pointerId === spreadDrag.id) {
        spreadDrag = null;
        spreadDragId = null;
        canvas.classList.remove("ds-dragging");
        persist();
        requestDraw();
        return;
      }
      if (!panGesture || (event && event.pointerId !== panGesture.id)) return;
      panGesture = null;
      canvas.classList.remove("panning");
    };
    canvas.addEventListener("pointerup", endPan);
    canvas.addEventListener("pointercancel", endPan);
    sheet.addEventListener("wheel", (event) => {
      event.preventDefault();
      zoomWheel += -event.deltaY / 400;
      if (Math.abs(zoomWheel) < ZOOM_STEP) return;
      const steps = Math.trunc(zoomWheel / ZOOM_STEP);
      zoomWheel -= steps * ZOOM_STEP;
      setViewZoom(viewZoom + steps * ZOOM_STEP, event);
    }, { passive: false });
  }

  function depthLegendLabel() {
    const well = (state.well || "").trim();
    return curveSource().fromEvents ? "Kedalaman masalah" : (well ? `Depth ${well}` : "Kedalaman sumur");
  }

  function legendEntries() {
    const entries = [];
    const events = viewEvents();
    if (!state.spread && (state.viewMode === "compare"
      ? visibleCompareWells().some((well) => (well.progress || []).some((item) => item.day != null && chartDepth(item) != null)
        || (well.events || []).some((item) => item.day != null && chartDepth(item) != null))
      : curveSource().points.length)) {
      entries.push({
        kind: "depth",
        key: "depth",
        label: state.viewMode === "compare" ? "Kedalaman sumur" : depthLegendLabel(),
        on: !state.legendOff.depth
      });
    }
    const groups = new Map();
    events.forEach((item) => {
      const key = categoryKey(item.category);
      let group = groups.get(key);
      if (!group) {
        group = {
          kind: "event",
          key,
          label: (item.category || "").trim() || "Tanpa kategori",
          color: normalizeColor(item.color),
          icon: categoryIcon(item.category),
          count: 0
        };
        groups.set(key, group);
      }
      group.count += 1;
      group.color = normalizeColor(item.color);
      group.label = (item.category || "").trim() || "Tanpa kategori";
    });
    const ordered = [];
    categoryCatalog().forEach((entry) => {
      const group = groups.get(normCat(entry.name));
      if (group) ordered.push(group);
    });
    groups.forEach((group) => {
      if (!ordered.includes(group)) ordered.push(group);
    });
    ordered.forEach((group) => {
      entries.push({ ...group, on: !state.legendOff.categories[group.key] });
    });
    return entries;
  }

  function paintSwitchIcon(canvas, entry) {
    const scale = 2;
    const width = 22;
    const height = 16;
    canvas.width = width * scale;
    canvas.height = height * scale;
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    const ctx = canvas.getContext("2d");
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    if (entry.kind === "depth") {
      ctx.strokeStyle = DEPTH_COLOR;
      ctx.lineWidth = 2.4;
      ctx.setLineDash([5, 3]);
      ctx.beginPath();
      ctx.moveTo(1, height / 2);
      ctx.lineTo(width - 1, height / 2);
      ctx.stroke();
      return;
    }
    paintProblemIcon(ctx, width / 2, height / 2, 6, entry.color, entry.icon);
  }

  let legendSignature = "";

  function renderLegendPanel() {
    const panel = document.getElementById("ds-legend-panel");
    const host = document.getElementById("ds-legend-switches");
    const count = document.getElementById("ds-legend-count");
    if (!panel || !host || !count) return;
    const entries = legendEntries();
    const events = viewEvents();
    const shown = events.filter((item) => categoryShown(item.category)).length;
    const signature = JSON.stringify({
      shown,
      total: events.length,
      spread: state.spread,
      viewMode: state.viewMode,
      wells: visibleCompareWells().map((well) => well.id),
      entries
    });
    const note = document.getElementById("ds-legend-note");
    if (note) {
      note.textContent = state.spread
        ? `Masalah dikelompokkan menurut batas formasi pada ${depthUnitLabel()}. Seret nama formasi di kiri grafik untuk mengubah urutan, lalu Reset urutan untuk kembali ke susunan kedalaman. Matikan satu jenis untuk mengeluarkannya.`
        : state.viewMode === "compare"
          ? "Mode Bandingkan menampilkan semua masalah dari sumur yang dicentang. Angka ini di luar grafik dan tidak ikut terunduh."
          : "Angka ini di luar grafik dan tidak ikut terunduh. Garis kedalaman tidak dihitung sebagai masalah.";
    }
    if (signature === legendSignature) return;
    legendSignature = signature;
    panel.hidden = !entries.length;
    count.textContent = events.length ? `${shown} masalah` : "";
    host.innerHTML = entries.map((entry) => {
      const countHtml = entry.kind === "event" ? `<span class="ds-legend-n">${entry.count}</span>` : "";
      return `<button type="button" class="ds-legend-switch" data-legend="${esc(entry.kind)}" data-key="${esc(entry.key)}" aria-pressed="${entry.on ? "true" : "false"}">
        <canvas aria-hidden="true"></canvas>
        <span>${esc(entry.label)}</span>${countHtml}
      </button>`;
    }).join("");
    host.querySelectorAll(".ds-legend-switch").forEach((button, index) => {
      paintSwitchIcon(button.querySelector("canvas"), entries[index]);
    });
  }

  function toggleLegend(kind, key) {
    if (kind === "depth") state.legendOff.depth = !state.legendOff.depth;
    else if (state.legendOff.categories[key]) delete state.legendOff.categories[key];
    else state.legendOff.categories[key] = true;
    persist();
    renderLegendPanel();
    requestDraw();
  }

  function draw() {
    const canvas = document.getElementById("ds-chart");
    if (!canvas) return;
    pullActiveFromState();
    fillCasingSelect();
    try {
      lastScene = renderCanvas(canvas, 2);
      renderLegendPanel();
      syncSpreadReset();
      applyZoom();
      const empty = !!lastScene.empty;
      ["ds-png", "ds-jpg", "ds-pdf"].forEach((id) => {
        const button = document.getElementById(id);
        if (button) button.disabled = empty;
      });
    } catch (err) {
      setStatus("Gambar gagal dibuat.");
    }
  }

  function requestDraw() {
    if (drawQueued) return;
    drawQueued = true;
    requestAnimationFrame(() => {
      drawQueued = false;
      draw();
    });
  }

  function fileStem() {
    const raw = state.spread ? "Analisa Persebaran Masalah" : (figureTitle() || "drilling-summary");
    return raw.replace(/[\\/:*?"<>|]/g, "").replace(/\s+/g, " ").slice(0, 80);
  }

  function downloadBlob(blob, name) {
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = name;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href), 2500);
  }

  function canvasBlob(canvas, type, quality) {
    return new Promise((resolve) => canvas.toBlob(resolve, type, quality));
  }

  async function exportImage(kind) {
    if (!lastScene || lastScene.empty) {
      setStatus("Belum ada data untuk diunduh.");
      return;
    }
    const buttons = ["ds-png", "ds-jpg", "ds-pdf"].map((id) => document.getElementById(id));
    buttons.forEach((button) => { if (button) button.disabled = true; });
    try {
      const canvas = document.createElement("canvas");
      const figure = renderCanvas(canvas, 2);
      if (kind === "pdf") {
        await exportPdf(canvas, figure);
        return;
      }
      const type = kind === "jpg" ? "image/jpeg" : "image/png";
      const blob = await canvasBlob(canvas, type, 0.95);
      if (!blob) throw new Error("blob");
      downloadBlob(blob, `${fileStem()}.${kind === "jpg" ? "jpg" : "png"}`);
      setStatus(kind === "jpg" ? "JPG berhasil diunduh." : "PNG berhasil diunduh.");
    } catch (err) {
      setStatus("Berkas gagal dibuat. Coba lagi.");
    } finally {
      const empty = !lastScene || lastScene.empty;
      buttons.forEach((button) => { if (button) button.disabled = empty; });
    }
  }

  async function exportPdf(canvas, figure) {
    if (!window.jspdf || !window.jspdf.jsPDF) {
      setStatus("Pustaka PDF belum termuat. Buka ulang halaman ini.");
      return;
    }
    const { jsPDF } = window.jspdf;
    const aspect = figure.w / figure.h;
    const wide = figure.w > 1100;
    const format = wide ? "a3" : "a4";
    const orientation = aspect >= 1 ? "landscape" : "portrait";
    const pdf = new jsPDF({ orientation, unit: "mm", format });
    const pageW = pdf.internal.pageSize.getWidth();
    const pageH = pdf.internal.pageSize.getHeight();
    const margin = 8;
    const maxW = pageW - margin * 2;
    const maxH = pageH - margin * 2;
    const ratio = figure.w / figure.h;
    let w = maxW;
    let h = w / ratio;
    if (h > maxH) {
      h = maxH;
      w = h * ratio;
    }
    const x = (pageW - w) / 2;
    const y = (pageH - h) / 2;
    pdf.addImage(canvas.toDataURL("image/png"), "PNG", x, y, w, h);
    pdf.setProperties({
      title: figureTitle() || "Drilling Summary",
      subject: "Drilling summary"
    });
    pdf.save(`${fileStem()}.pdf`);
    setStatus("PDF berhasil diunduh.");
  }

  function numInput(field, value, placeholder) {
    return `<input data-field="${field}" type="text" inputmode="decimal" autocomplete="off" spellcheck="false" placeholder="${esc(placeholder || "")}" value="${esc(numToInput(value))}" />`;
  }

  function pointHtml(item, index, total) {
    return `<div class="ds-point" data-progress="${item.id}">
      <label>Day${numInput("day", item.day, "1")}</label>
      <label>ft-MD${numInput("depth", item.depth, "0")}</label>
      <label>ft-TVD${numInput("depthTvd", item.depthTvd, "0")}</label>
      <div class="well-actions">
        <button type="button" data-action="progress-up" aria-label="Naik" ${index === 0 ? "disabled" : ""}>↑</button>
        <button type="button" data-action="progress-down" aria-label="Turun" ${index === total - 1 ? "disabled" : ""}>↓</button>
        <button type="button" data-action="progress-delete" aria-label="Hapus">×</button>
      </div>
    </div>`;
  }

  function categoryLabel(item) {
    const name = item.category || "Pilih kategori";
    return `<span class="ds-category-dot" style="--ds-category-color:${item.category ? normalizeColor(item.color) : "#94a3b8"}" aria-hidden="true"></span><span>${esc(name)}</span>`;
  }

  function eventHtml(item, index, total) {
    const color = normalizeColor(item.color);
    return `<tr data-event="${item.id}">
      <td class="ds-pick"><input data-pick="1" type="checkbox" aria-label="Pilih masalah" /></td>
      <td>${numInput("day", item.day, "1")}</td>
      <td>${numInput("depth", item.depth, "0")}</td>
      <td>${numInput("depthTvd", item.depthTvd, "0")}</td>
      <td><button type="button" class="ds-category-trigger" data-action="event-category" aria-haspopup="dialog" aria-expanded="false" aria-controls="ds-category-picker" aria-label="Kategori, ${esc(item.category || "Pilih kategori")}">${categoryLabel(item)}</button></td>
      <td><input data-field="color" type="color" value="${color}" aria-label="Warna kategori" /></td>
      <td><input data-field="description" type="text" spellcheck="true" value="${esc(item.description)}" /></td>
      <td>
        <div class="well-actions">
          <button type="button" data-action="event-up" aria-label="Naik" ${index === 0 ? "disabled" : ""}>↑</button>
          <button type="button" data-action="event-down" aria-label="Turun" ${index === total - 1 ? "disabled" : ""}>↓</button>
          <button type="button" data-action="event-delete" aria-label="Hapus masalah">×</button>
        </div>
      </td>
    </tr>`;
  }

  function listHost(kind) {
    if (kind === "progress") return { host: "ds-progress", count: "ds-progress-count", items: state.progress, noun: "titik", empty: "Belum ada titik kedalaman." };
    return { host: "ds-events", count: "ds-event-count", items: state.events, noun: "masalah", empty: "Belum ada masalah." };
  }

  function renderList(kind) {
    const meta = listHost(kind);
    const count = document.getElementById(meta.count);
    const host = document.getElementById(meta.host);
    if (count) count.textContent = meta.items.length ? `· ${meta.items.length} ${meta.noun}` : "· kosong";
    if (!host) return;
    if (kind === "event") {
      closeCategoryPicker(false);
      document.getElementById("ds-event-status").textContent = "";
      const body = meta.items.length
        ? meta.items.map((item, index) => eventHtml(item, index, meta.items.length)).join("")
        : `<tr><td class="empty-cell" colspan="8">${meta.empty}</td></tr>`;
      host.innerHTML = `<table class="ds-problems">
        <thead><tr><th class="ds-pick"><input data-pick-all="1" type="checkbox" aria-label="Pilih semua masalah" /></th><th>Day</th><th>Depth (ft-MD)</th><th>Depth (ft-TVD)</th><th>Kategori</th><th>Warna</th><th>Deskripsi</th><th></th></tr></thead>
        <tbody>${body}</tbody>
      </table>`;
      pruneSelection();
      paintSelection();
      return;
    }
    host.innerHTML = meta.items.length
      ? meta.items.map((item, index) => pointHtml(item, index, meta.items.length)).join("")
      : `<p class="micro empty">${meta.empty}</p>`;
  }

  function pruneSelection() {
    const ids = new Set(state.events.map((item) => item.id));
    selectedEvents.forEach((id) => {
      if (!ids.has(id)) selectedEvents.delete(id);
    });
    if (selectAnchor >= state.events.length) selectAnchor = state.events.length - 1;
  }

  function paintSelection() {
    const rows = document.querySelectorAll("#ds-events [data-event]");
    rows.forEach((row) => {
      const on = selectedEvents.has(row.dataset.event);
      row.classList.toggle("is-selected", on);
      const box = row.querySelector("[data-pick]");
      if (box) box.checked = on;
    });
    const all = document.querySelector("#ds-events [data-pick-all]");
    if (all) {
      all.checked = state.events.length > 0 && selectedEvents.size === state.events.length;
      all.indeterminate = selectedEvents.size > 0 && selectedEvents.size < state.events.length;
    }
    const count = document.getElementById("ds-bulk-count");
    const apply = document.getElementById("ds-bulk-apply");
    const remove = document.getElementById("ds-bulk-delete");
    const category = document.getElementById("ds-bulk-category");
    if (count) {
      count.textContent = selectedEvents.size
        ? `${selectedEvents.size} masalah dipilih.`
        : "Belum ada masalah dipilih.";
    }
    if (apply) apply.disabled = !selectedEvents.size || !category || !category.value;
    if (remove) remove.disabled = !selectedEvents.size;
  }

  function eventIdsBetween(from, to) {
    const start = Math.min(from, to);
    const end = Math.max(from, to);
    const ids = [];
    for (let i = start; i <= end; i += 1) ids.push(state.events[i].id);
    return ids;
  }

  function replaceSelection(from, to, base) {
    selectedEvents.clear();
    if (base) base.forEach((id) => selectedEvents.add(id));
    eventIdsBetween(from, to).forEach((id) => selectedEvents.add(id));
  }

  function eventIndexFromPoint(x, y) {
    const el = document.elementFromPoint(x, y);
    const row = el && el.closest ? el.closest("[data-event]") : null;
    if (!row) return -1;
    return state.events.findIndex((item) => item.id === row.dataset.event);
  }

  function onEventPointerDown(event) {
    if (event.button != null && event.button !== 0) return;
    if (event.target.closest("thead .ds-pick")) {
      event.preventDefault();
      if (state.events.length && selectedEvents.size === state.events.length) selectedEvents.clear();
      else state.events.forEach((item) => selectedEvents.add(item.id));
      selectAnchor = 0;
      paintSelection();
      return;
    }
    const cell = event.target.closest("tbody .ds-pick");
    if (!cell) return;
    const row = cell.closest("[data-event]");
    if (!row) return;
    const index = state.events.findIndex((item) => item.id === row.dataset.event);
    if (index < 0) return;
    event.preventDefault();
    eventDrag = {
      start: index,
      pointerId: event.pointerId,
      moved: false,
      shift: event.shiftKey,
      base: new Set(selectedEvents),
      x: event.clientX,
      y: event.clientY
    };
    try { event.currentTarget.setPointerCapture(event.pointerId); } catch (err) { /* Pointer sudah lepas. */ }
  }

  function onEventPointerMove(event) {
    if (!eventDrag || event.pointerId !== eventDrag.pointerId) return;
    if (Math.hypot(event.clientX - eventDrag.x, event.clientY - eventDrag.y) > 4) eventDrag.moved = true;
    const panel = event.currentTarget;
    if (panel) {
      const rect = panel.getBoundingClientRect();
      if (event.clientY < rect.top + 36) panel.scrollTop -= 16;
      else if (event.clientY > rect.bottom - 36) panel.scrollTop += 16;
    }
    if (!eventDrag.moved) return;
    const index = eventIndexFromPoint(event.clientX, event.clientY);
    if (index < 0) return;
    replaceSelection(eventDrag.start, index, eventDrag.shift ? eventDrag.base : null);
    paintSelection();
  }

  function onEventPointerUp(event) {
    if (!eventDrag || event.pointerId !== eventDrag.pointerId) return;
    const drag = eventDrag;
    eventDrag = null;
    if (!drag.moved) {
      const id = state.events[drag.start].id;
      if (drag.shift && selectAnchor >= 0) replaceSelection(selectAnchor, drag.start, drag.base);
      else if (selectedEvents.has(id)) selectedEvents.delete(id);
      else selectedEvents.add(id);
      paintSelection();
    }
    selectAnchor = drag.start;
  }

  function onPickChange(event) {
    const input = event.target;
    if (!input.dataset) return;
    if (input.dataset.pickAll != null) {
      if (input.checked) state.events.forEach((item) => selectedEvents.add(item.id));
      else selectedEvents.clear();
      paintSelection();
      return;
    }
    if (input.dataset.pick == null) return;
    const row = input.closest("[data-event]");
    if (!row) return;
    if (input.checked) selectedEvents.add(row.dataset.event);
    else selectedEvents.delete(row.dataset.event);
    const index = state.events.findIndex((item) => item.id === row.dataset.event);
    if (index >= 0) selectAnchor = index;
    paintSelection();
  }

  function applyBulkCategory() {
    const select = document.getElementById("ds-bulk-category");
    const name = select ? select.value : "";
    if (!name || !selectedEvents.size) return;
    assignEventCategory(selectedEvents, name);
  }

  function assignEventCategory(ids, name) {
    const color = colorForCategory(name);
    const changed = new Map();
    state.events.forEach((item) => {
      if (!ids.has(item.id)) return;
      item.category = name;
      if (color) item.color = color;
      changed.set(item.id, item);
    });
    if (!changed.size) return;
    document.querySelectorAll("#ds-events [data-event]").forEach((row) => {
      const item = changed.get(row.dataset.event);
      if (!item) return;
      const button = row.querySelector(".ds-category-trigger");
      button.innerHTML = categoryLabel(item);
      button.setAttribute("aria-label", `Kategori, ${name || "Pilih kategori"}`);
      row.querySelector('[data-field="color"]').value = item.color;
    });
    persist();
    requestDraw();
    const message = name ? `${changed.size} masalah diubah ke ${name}.` : `Kategori dihapus dari ${changed.size} masalah.`;
    document.getElementById("ds-event-status").textContent = message;
    setStatus(message);
  }

  function closeCategoryPicker(restoreFocus = true) {
    if (!categoryTrigger) return;
    const button = categoryTrigger;
    categoryTrigger = null;
    button.setAttribute("aria-expanded", "false");
    categoryPicker.hidePopover?.();
    categoryPicker.hidden = true;
    if (restoreFocus) button.focus({ preventScroll: true });
  }

  function positionCategoryPicker() {
    if (!categoryTrigger) return;
    const anchor = categoryTrigger.getBoundingClientRect();
    const table = document.getElementById("ds-events").getBoundingClientRect();
    if (anchor.bottom <= Math.max(0, table.top) || anchor.top >= Math.min(innerHeight, table.bottom)
        || anchor.right <= Math.max(0, table.left) || anchor.left >= Math.min(innerWidth, table.right)) {
      closeCategoryPicker(false);
      return;
    }
    const width = categoryPicker.offsetWidth;
    const height = categoryPicker.offsetHeight;
    const below = anchor.bottom + 6;
    const above = anchor.top - height - 6;
    categoryPicker.style.left = Math.max(8, Math.min(anchor.left, innerWidth - width - 8)) + "px";
    categoryPicker.style.top = Math.max(8, Math.min(innerHeight - height - 8,
      below + height <= innerHeight - 8 ? below : above)) + "px";
  }

  function categoryTarget() {
    const id = categoryTrigger.closest("[data-event]").dataset.event;
    return selectedEvents.has(id) ? selectedEvents : new Set([id]);
  }

  function showCategoryChoices() {
    const search = categoryPicker.querySelector("input");
    const query = normCat(search.value);
    const id = categoryTrigger.closest("[data-event]").dataset.event;
    const current = state.events.find((item) => item.id === id);
    const catalog = categoryCatalog().map((item) => ({ ...item, color: colorForCategory(item.name) }));
    if (current?.category && !catalog.some((item) => normCat(item.name) === normCat(current.category))) {
      catalog.push({ name: current.category, color: current.color });
    }
    const choices = catalog.filter(({ name }) => normCat(name).includes(query));
    if (!query) choices.push({ name: "", color: "#94a3b8" });
    categoryPicker.querySelector(".ds-category-choices").innerHTML = choices.length
      ? choices.map(({ name, color }) =>
        `<button type="button" data-category="${esc(name)}">${categoryLabel({ category: name || "Tanpa kategori", color })}</button>`).join("")
      : '<p class="micro">Kategori tidak ditemukan.</p>';
  }

  function openCategoryPicker(button) {
    const wasOpen = categoryTrigger === button;
    closeCategoryPicker(false);
    if (wasOpen) return;
    categoryTrigger = button;
    const targets = categoryTarget();
    categoryPicker.querySelector("#ds-picker-scope").textContent = targets.size > 1
      ? `Kategori akan diterapkan ke ${targets.size} baris yang dipilih.`
      : "Kategori akan diterapkan ke baris ini.";
    const search = categoryPicker.querySelector("input");
    search.value = "";
    showCategoryChoices();
    categoryPicker.hidden = false;
    categoryPicker.showPopover?.();
    button.setAttribute("aria-expanded", "true");
    positionCategoryPicker();
    if (categoryTrigger) search.focus({ preventScroll: true });
  }

  function bindCategoryPicker() {
    categoryPicker = document.createElement("div");
    categoryPicker.id = "ds-category-picker";
    categoryPicker.hidden = true;
    categoryPicker.setAttribute("popover", "manual");
    categoryPicker.setAttribute("role", "dialog");
    categoryPicker.setAttribute("aria-labelledby", "ds-picker-title");
    categoryPicker.setAttribute("aria-describedby", "ds-picker-scope");
    categoryPicker.innerHTML = `<div class="ds-category-picker-head">
      <h3 id="ds-picker-title">Pilih kategori</h3>
      <p id="ds-picker-scope"></p>
      <input type="search" aria-label="Cari kategori" placeholder="Cari kategori" autocomplete="off">
    </div><div class="ds-category-choices"></div>`;
    document.body.append(categoryPicker);
    const search = categoryPicker.querySelector("input");
    search.addEventListener("input", () => {
      showCategoryChoices();
      positionCategoryPicker();
    });
    categoryPicker.addEventListener("click", (event) => {
      const choice = event.target.closest("[data-category]");
      if (!choice) return;
      const ids = categoryTarget();
      const name = choice.dataset.category;
      closeCategoryPicker();
      assignEventCategory(ids, name);
    });
    categoryPicker.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        closeCategoryPicker();
        return;
      }
      const buttons = [...categoryPicker.querySelectorAll("[data-category]")];
      if (event.key === "Enter" && event.target === search && buttons.length === 1) buttons[0].click();
      if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
      event.preventDefault();
      const index = buttons.indexOf(event.target) + (event.key === "ArrowDown" ? 1 : -1);
      (buttons[index] || search).focus();
    });
    document.addEventListener("pointerdown", (event) => {
      if (categoryTrigger && !categoryPicker.contains(event.target) && !event.target.closest(".ds-category-trigger")) {
        closeCategoryPicker(false);
      }
    });
    window.addEventListener("scroll", (event) => {
      if (!(event.target instanceof Node && categoryPicker.contains(event.target))) positionCategoryPicker();
    }, true);
    window.addEventListener("resize", positionCategoryPicker);
  }

  function deleteSelectedEvents() {
    if (!selectedEvents.size) return;
    const count = selectedEvents.size;
    const top = panelScroll();
    state.events = state.events.filter((item) => !selectedEvents.has(item.id));
    selectedEvents.clear();
    selectAnchor = -1;
    persist();
    renderList("event");
    panelScroll(top);
    requestDraw();
    setStatus(count === 1 ? "1 masalah dihapus." : `${count} masalah dihapus.`);
  }

  function formationHtml(item, index, total) {
    return `<div class="ds-fm" data-fm="${item.id}">
      <div class="ds-fm-top">
        <input data-field="name" type="text" spellcheck="false" autocomplete="off" placeholder="Nama formasi" value="${esc(item.name)}" />
        <input data-field="color" type="color" value="${normalizeColor(item.color)}" aria-label="Warna formasi" />
        <div class="well-actions">
          <button type="button" data-action="fm-up" aria-label="Naik" ${index === 0 ? "disabled" : ""}>↑</button>
          <button type="button" data-action="fm-down" aria-label="Turun" ${index === total - 1 ? "disabled" : ""}>↓</button>
          <button type="button" data-action="fm-delete" aria-label="Hapus formasi">×</button>
        </div>
      </div>
      <div class="ds-fm-depths">
        <label>MD atas (ft-MD)${numInput("topMd", item.topMd == null ? 0 : item.topMd, "0")}</label>
        <label>MD bawah (ft-MD)${numInput("baseMd", item.baseMd, "0")}</label>
        <label>TVD atas (ft-TVD)${numInput("topTvd", item.topTvd == null ? 0 : item.topTvd, "0")}</label>
        <label>TVD bawah (ft-TVD)${numInput("baseTvd", item.baseTvd, "0")}</label>
      </div>
      <label>Litologi ${window.Lithology.selectorHtml(item.lithology)}</label>
    </div>`;
  }

  function renderFormations() {
    const count = document.getElementById("ds-fm-count");
    const host = document.getElementById("ds-formations");
    if (count) count.textContent = state.formations.length ? `· ${state.formations.length} lapisan` : "· kosong";
    if (!host) return;
    host.innerHTML = state.formations.length
      ? state.formations.map((item, index) => formationHtml(item, index, state.formations.length)).join("")
      : `<p class="micro empty">Belum ada formasi.</p>`;
  }

  function fillCasingSelect() {
    const select = document.getElementById("ds-casing-well");
    if (!select) return;
    resolveCasingWell();
    const wells = casingWells();
    const options = [`<option value="">Tidak ditampilkan</option>`];
    wells.forEach((well) => {
      const name = (well.name || "").trim() || "Tanpa nama";
      options.push(`<option value="${esc(well.id)}">${esc(name)}</option>`);
    });
    if (state.casingWellId && !wells.some((well) => well.id === state.casingWellId)) {
      options.push(`<option value="${esc(state.casingWellId)}">${esc(state.casingWellName || "Sumur tidak ada")}</option>`);
    }
    select.innerHTML = options.join("");
    select.value = state.casingWellId || "";
  }

  function renderAll() {
    renderList("progress");
    renderList("event");
    renderFormations();
    fillCasingSelect();
    renderWellList();
    renderProblemCategories();
  }

  function focusPending() {
    if (!focusAfter) return;
    const target = focusAfter;
    focusAfter = null;
    const root = document.querySelector(`[data-${target.kind}="${target.id}"]`);
    const input = root && root.querySelector(`[data-field="${target.field}"]`);
    if (input) input.focus();
  }

  function panelScroll(top) {
    const panel = document.querySelector("#panel-drilling .panel");
    if (!panel) return 0;
    if (top == null) return panel.scrollTop;
    panel.scrollTop = top;
    return top;
  }

  function readMeasured(input, minimum) {
    const raw = input.value.trim();
    if (!raw) {
      input.classList.remove("bad");
      return { ok: true, value: null };
    }
    const n = parseNum(raw);
    if (Number.isNaN(n) || n < minimum) {
      input.classList.add("bad");
      return { ok: false, value: null };
    }
    input.classList.remove("bad");
    return { ok: true, value: Math.round(n * 100) / 100 };
  }

  function officialColor(name) {
    const preset = categoryCatalog().find((entry) => normCat(entry.name) === normCat(name));
    return preset ? preset.color : "";
  }

  function colorForCategory(name) {
    const key = normCat(name);
    if (!key) return "";
    const official = officialColor(name);
    const previous = PREVIOUS_CATEGORY_COLORS[key] || [];
    const match = state.events.find((other) => {
      if (normCat(other.category) !== key) return false;
      const current = normalizeColor(other.color);
      return !previous.includes(current);
    });
    if (official && (!match || normalizeColor(match.color) === official)) return official;
    if (match) return match.color;
    return official;
  }

  function applyEventField(item, field, input, root) {
    if (field === "description") {
      item.description = input.value;
      return;
    }
    if (field === "color") {
      item.color = normalizeColor(input.value);
      const key = normCat(item.category);
      if (!key) return;
      root.querySelector(".ds-category-dot").style.setProperty("--ds-category-color", item.color);
      state.events.forEach((other) => {
        if (other.id === item.id || normCat(other.category) !== key) return;
        other.color = item.color;
        const otherRoot = document.querySelector(`[data-event="${other.id}"]`);
        if (!otherRoot) return;
        const colorInput = otherRoot.querySelector('[data-field="color"]');
        if (colorInput) colorInput.value = item.color;
        otherRoot.querySelector(".ds-category-dot").style.setProperty("--ds-category-color", item.color);
      });
      return;
    }
    const minimum = field === "day" ? 1 : 0;
    const read = readMeasured(input, minimum);
    if (!read.ok) return;
    item[field] = read.value;
  }

  function onField(event) {
    const input = event.target;
    const field = input.dataset ? input.dataset.field : "";
    if (!field) return;
    const progressEl = input.closest("[data-progress]");
    const eventEl = input.closest("[data-event]");
    if (progressEl) {
      const item = state.progress.find((entry) => entry.id === progressEl.dataset.progress);
      if (!item) return;
      if (field === "day" || field === "depth" || field === "depthTvd") {
        const read = readMeasured(input, field === "day" ? 1 : 0);
        if (read.ok) item[field] = read.value;
      }
    } else if (eventEl) {
      const item = state.events.find((entry) => entry.id === eventEl.dataset.event);
      if (!item) return;
      applyEventField(item, field, input, eventEl);
    } else {
      const fmEl = input.closest("[data-fm]");
      if (!fmEl) return;
      const item = state.formations.find((entry) => entry.id === fmEl.dataset.fm);
      if (!item) return;
      if (field === "name") item.name = input.value;
      else if (field === "color") item.color = normalizeColor(input.value);
      else if (field === "lithology") item.lithology = window.Lithology.normalize(input.value);
      else if (field === "topMd" || field === "baseMd" || field === "topTvd" || field === "baseTvd") {
        const read = readMeasured(input, 0);
        if (!read.ok) return;
        const topField = field === "topMd" || field === "topTvd";
        item[field] = topField && read.value == null ? 0 : read.value;
      } else return;
    }
    persist();
    requestDraw();
  }

  function swap(list, from, to) {
    const item = list[from];
    list[from] = list[to];
    list[to] = item;
  }

  function listByKind(kind) {
    return kind === "progress" ? state.progress : state.events;
  }

  function onClick(event) {
    const button = event.target.closest("button");
    if (!button || button.disabled) return;
    const action = button.dataset.action || "";
    if (action === "event-category") {
      openCategoryPicker(button);
      return;
    }
    const match = /^(progress|event)-(up|down|delete)$/.exec(action);
    if (!match) return;
    const kind = match[1];
    const list = listByKind(kind);
    const root = button.closest(`[data-${kind}]`);
    if (!root) return;
    const index = list.findIndex((item) => item.id === root.dataset[kind]);
    if (index < 0) return;
    if (match[2] === "delete") list.splice(index, 1);
    else if (match[2] === "up" && index > 0) swap(list, index, index - 1);
    else if (match[2] === "down" && index < list.length - 1) swap(list, index, index + 1);
    else return;
    const top = panelScroll();
    persist();
    renderList(kind);
    panelScroll(top);
    requestDraw();
  }

  function addItem(kind) {
    const list = listByKind(kind);
    let created;
    let field = "day";
    if (kind === "progress") created = { id: uid(), day: null, depth: null, depthTvd: null };
    else created = { id: uid(), day: null, depth: null, depthTvd: null, category: "", color: nextColor(), description: "" };
    list.push(created);
    focusAfter = { kind, id: created.id, field };
    const top = panelScroll();
    persist();
    renderList(kind);
    panelScroll(top);
    focusPending();
    requestDraw();
  }

  function nextColor() {
    const used = new Set(state.events.map((item) => normalizeColor(item.color)));
    return PALETTE.find((color) => !used.has(color)) || PALETTE[state.events.length % PALETTE.length];
  }

  function point(day, depth) {
    return { id: uid(), day, depth };
  }

  function problem(day, depth, category, color, description) {
    return { id: uid(), day, depth, category, color, description };
  }

  function layer(name, topMd, baseMd, color) {
    return { id: uid(), name, topMd, baseMd, color };
  }

  function sampleData() {
    const data = {
      title: "Time vs Depth",
      well: "Sumur 3",
      subtitle: "Contoh proyek | Rig contoh",
      td: 10303,
      tdTvd: 6824,
      endDay: 163,
      decimalComma: true,
      depthMode: "md",
      casingWellId: "",
      casingWellName: "Sumur 3",
      formations: [
        layer("Pre Parigi", 0, 1500, FM_COLORS[0]),
        layer("Parigi", 1500, 1900, FM_COLORS[1]),
        layer("Main", 1900, 4373, FM_COLORS[2]),
        layer("Baturaja", 4373, 8020, FM_COLORS[3]),
        layer("Lower", 8020, 10303, FM_COLORS[4])
      ],
      progress: [
        point(1, 280),
        point(8, 900),
        point(16, 1500),
        point(20, 1900),
        point(34, 1900),
        point(46, 4373),
        point(70, 4373),
        point(72, 4711),
        point(75, 6300),
        point(88, 8020),
        point(108, 8020),
        point(114, 10303),
        point(163, 10303)
      ],
      events: [
        problem(18, 1789, "Loss", "#08bf26", 'Dynamic losses saat enlarge 26" pilot hole. Combat loss berulang sebelum POOH.'),
        problem(51, 4330, "Tight Spot/Overpull/Stall", "#d1a400", 'Overpull 20 klbs saat POOH 17-1/2" BHA @2328 ft. Work string & jarring – berhasil.'),
        problem(70, 4330, "BOP / Equipment", "#9f1239", "BOP test plug bocor (drop 50 psi/min). Ganti plug seal, re-test hingga pass."),
        problem(72, 4711, "Stuck Pipe", "#dc2626", 'Stuck pipe mekanis di Upper 11-1/2" String Stab BHA. Jar down 30 klbs – string free.'),
        problem(74, 6300, "Stuck Pipe", "#dc2626", "Stuck pipe @5876 ft; string stall; high torque 25 klbs.ft; overpull 20–25 klbs. Jar down 3×; backream OOH."),
        problem(75, 6300, "Stuck Pipe", "#dc2626", "Stuck pipe berlanjut; overpull 20–25 klbs; string stall beberapa kali saat backream POOH."),
        problem(122, 7739, "Influx / Kick Indicator", "#0284c7", "Gain influx 2 bph saat POOH @7739 ft; overpull 20 klbs @6542 ft. Flow check – well static."),
        problem(125, 7739, "Cementing Issue", "#be123c", "Liner running tool bocor saat break circulation (110–125 psi). Replace running tool & re-test.")
      ]
    };
    const scale = (value) => value == null ? null : Math.round(value * 0.662);
    data.formations.forEach((item) => {
      item.topTvd = scale(item.topMd);
      item.baseTvd = scale(item.baseMd);
    });
    data.progress.forEach((item) => { item.depthTvd = scale(item.depth); });
    data.events.forEach((item) => { item.depthTvd = scale(item.depth); });
    return data;
  }

  function applyData(data) {
    state.title = data.title || "Time vs Depth";
    state.well = data.well || "";
    state.subtitle = data.subtitle || "";
    state.td = positiveOrNull(data.td);
    state.tdTvd = positiveOrNull(data.tdTvd);
    state.endDay = dayOrNull(data.endDay);
    state.dayMode = data.dayMode === "all" ? "all" : "interval";
    state.dayStep = dayOrNull(data.dayStep);
    state.decimalComma = data.decimalComma !== false;
    state.depthMode = data.depthMode === "tvd" ? "tvd" : "md";
    state.casingWellId = data.casingWellId || "";
    state.casingWellName = data.casingWellName || "";
    state.showCasing = data.showCasing !== false;
    state.showFormations = data.showFormations !== false;
    state.symbolSize = clampSymbolSize(data.symbolSize);
    state.colorRevision = Number(data.colorRevision) || 0;
    if (data.chartStyle) state.chartStyle = normalizeChartStyle(data.chartStyle);
    state.legendOff = normalizeLegendOff(data.legendOff);
    state.spread = data.spread === true;
    state.spreadOrder = Array.isArray(data.spreadOrder) ? data.spreadOrder.filter((id) => typeof id === "string" && id) : [];
    state.spreadSort = data.spreadSort === "asc" || data.spreadSort === "desc" ? data.spreadSort : "";
    state.formations = data.formations || [];
    state.progress = data.progress || [];
    state.customCategories = Array.isArray(data.customCategories) ? data.customCategories
      .filter((item) => item && String(item.name || "").trim() && !CATEGORIES.some((base) => normCat(base.name) === normCat(item.name)))
      .map((item, index) => ({ name: String(item.name).trim(), color: normalizeColor(item.color), icon: item.icon || AUTO_CATEGORY_SHAPES[index % AUTO_CATEGORY_SHAPES.length] })) : [];
    state.events = data.events || [];
    state.viewMode = data.viewMode === "compare" ? "compare" : "single";
    if (Array.isArray(data.wells) && data.wells.length) {
      state.wells = data.wells.map((raw, idx) => {
        const base = emptyWell(raw && raw.name, (raw && raw.color) || WELL_COLORS[idx % WELL_COLORS.length]);
        return {
          id: (raw && raw.id) || base.id,
          name: (raw && raw.name) || base.name,
          color: (raw && raw.color) || base.color,
          td: positiveOrNull(raw && raw.td),
          tdTvd: positiveOrNull(raw && raw.tdTvd),
          endDay: dayOrNull(raw && raw.endDay),
          casingWellId: (raw && raw.casingWellId) || "",
          casingWellName: (raw && raw.casingWellName) || "",
          formations: Array.isArray(raw && raw.formations) ? raw.formations.map(normalizeFormation) : [],
          progress: Array.isArray(raw && raw.progress) ? raw.progress.map(normalizeProgress) : [],
          events: Array.isArray(raw && raw.events) ? raw.events.map(normalizeEvent) : [],
          visible: !(raw && raw.visible === false)
        };
      });
      state.activeWellId = data.activeWellId && state.wells.some((w) => w.id === data.activeWellId)
        ? data.activeWellId
        : state.wells[0].id;
      pushActiveToState();
    } else {
      state.wells = [];
      state.activeWellId = "";
      ensureWellsFromLegacy();
      pullActiveFromState();
    }
  }

  function syncDepthMode() {
    const md = document.getElementById("ds-mode-md");
    const tvd = document.getElementById("ds-mode-tvd");
    const onTvd = depthMode() === "tvd";
    if (md) md.setAttribute("aria-pressed", onTvd ? "false" : "true");
    if (tvd) tvd.setAttribute("aria-pressed", onTvd ? "true" : "false");
    const spread = document.getElementById("ds-spread");
    if (spread) spread.setAttribute("aria-pressed", state.spread ? "true" : "false");
    syncSpreadReset();
    syncSpreadFilter();
  }

  function closeSpreadFilter() {
    const pop = document.getElementById("ds-filter-pop");
    const button = document.getElementById("ds-filter-btn");
    if (pop) pop.hidden = true;
    if (button) button.setAttribute("aria-expanded", "false");
  }

  function syncSpreadFilter() {
    const root = document.getElementById("ds-filter");
    const button = document.getElementById("ds-filter-btn");
    if (root) root.hidden = !state.spread;
    if (!state.spread) closeSpreadFilter();
    if (button) button.setAttribute("aria-pressed", state.spreadSort ? "true" : "false");
    document.querySelectorAll('input[name="ds-spread-sort"]').forEach((input) => {
      input.checked = input.value === state.spreadSort;
    });
  }

  function setDepthMode(mode) {
    state.depthMode = mode === "tvd" ? "tvd" : "md";
    syncDepthMode();
    persist();
    requestDraw();
  }

  function applyChrome() {
    const title = document.getElementById("ds-title");
    const well = document.getElementById("ds-well");
    const subtitle = document.getElementById("ds-subtitle");
    const td = document.getElementById("ds-td");
    const tdTvd = document.getElementById("ds-td-tvd");
    const endDay = document.getElementById("ds-end");
    const dayMode = document.getElementById("ds-day-mode");
    const dayStep = document.getElementById("ds-day-step");
    const dayStepWrap = document.getElementById("ds-day-step-wrap");
    const decimal = document.getElementById("ds-decimal");
    const showCasing = document.getElementById("ds-show-casing");
    const showFormations = document.getElementById("ds-show-fm");
    const symbolSize = document.getElementById("ds-symbol");
    if (title) title.value = state.title;
    if (well) well.value = state.well;
    if (subtitle) subtitle.value = state.subtitle;
    if (td) td.value = numToInput(state.td);
    if (tdTvd) tdTvd.value = numToInput(state.tdTvd);
    if (endDay) endDay.value = numToInput(state.endDay);
    if (dayMode) dayMode.value = state.dayMode === "all" ? "all" : "interval";
    if (dayStep) dayStep.value = numToInput(state.dayStep);
    if (dayStepWrap) dayStepWrap.hidden = state.dayMode === "all";
    if (decimal) decimal.value = state.decimalComma ? "comma" : "dot";
    if (showCasing) showCasing.checked = state.showCasing !== false;
    if (showFormations) showFormations.checked = state.showFormations !== false;
    if (symbolSize) symbolSize.value = numToInput(state.symbolSize);
    syncDepthMode();
    fillCasingSelect();
    const single = document.getElementById("ds-view-single");
    const compare = document.getElementById("ds-view-compare");
    if (single) single.setAttribute("aria-pressed", state.viewMode === "single" ? "true" : "false");
    if (compare) compare.setAttribute("aria-pressed", state.viewMode === "compare" ? "true" : "false");
    renderWellList();
    syncStylePanel();
  }

  // ---- chart appearance panel -------------------------------------------
  const STYLE_PANEL_HTML = `
    <h2>Gaya chart</h2>
    <p class="micro">Atur tampilan grafik: kurva, warna sumur, grid, latar, sumbu, judul, legenda, dan penanda masalah. Palet bawaan dibuat lebih tenang agar data utama lebih mudah dibaca. Semua pilihan disimpan bersama proyek.</p>
    <label>Preset
      <select id="ds-style-preset">
        <option value="professional">Professional</option>
        <option value="grayscale">Cetak abu-abu</option>
        <option value="soft">Lembut</option>
        <option value="vivid">Warna penuh (lama)</option>
        <option value="custom">Kustom</option>
      </select>
    </label>
    <div class="ds-style-grid">
      <label>Garis kurva
        <input type="color" id="ds-style-line" aria-label="Warna garis kurva" />
      </label>
      <label>Grid
        <input type="color" id="ds-style-grid" aria-label="Warna grid" />
      </label>
      <label>Latar
        <input type="color" id="ds-style-bg" aria-label="Warna latar" />
      </label>
      <label>Teks sumbu
        <input type="color" id="ds-style-axis" aria-label="Warna teks sumbu" />
      </label>
      <label>Judul
        <input type="color" id="ds-style-title" aria-label="Warna judul" />
      </label>
      <label>Bingkai
        <input type="color" id="ds-style-frame" aria-label="Warna bingkai plot" />
      </label>
      <label>Teks legenda
        <input type="color" id="ds-style-legend-text" aria-label="Warna teks legenda" />
      </label>
    </div>
    <label>Ketebalan garis <span class="ds-style-val" id="ds-style-width-val"></span>
      <input type="range" id="ds-style-width" min="0.5" max="6" step="0.1" />
    </label>
    <label>Gaya garis
      <select id="ds-style-dash">
        <option value="solid">Garis penuh</option>
        <option value="dashed">Garis putus-putus</option>
      </select>
    </label>
    <label>Ukuran teks legenda <span class="ds-style-val" id="ds-style-legend-size-val"></span>
      <input type="range" id="ds-style-legend-size" min="8" max="18" step="1" />
    </label>
    <label class="check-line">
      <input id="ds-style-legend" type="checkbox" checked />
      Tampilkan legenda
    </label>
    <label>Warna penanda masalah
      <select id="ds-style-markers">
        <option value="muted">Lembut (selaras)</option>
        <option value="original">Asli (kontras tinggi)</option>
      </select>
    </label>
    <button type="button" class="btn ghost wide" id="ds-style-reset">Kembalikan ke Professional</button>
  `;

  function mountStylePanel() {
    const panel = document.querySelector("#panel-drilling .panel");
    if (!panel || document.getElementById("ds-style")) return;
    const section = document.createElement("section");
    section.id = "ds-style";
    section.innerHTML = STYLE_PANEL_HTML;
    const sample = document.getElementById("ds-sample");
    const anchor = sample ? sample.closest("section") : null;
    if (anchor && anchor.parentNode === panel) panel.insertBefore(section, anchor);
    else panel.appendChild(section);

    const setStyle = (patch) => {
      state.chartStyle = normalizeChartStyle({ ...chartStyle(), ...patch });
      persist();
      requestDraw();
    };
    const onInput = (id, key, read) => {
      const el = document.getElementById(id);
      if (!el) return;
      el.addEventListener("input", () => setStyle({ [key]: read(el), preset: "custom" }));
      el.addEventListener("change", () => setStyle({ [key]: read(el), preset: "custom" }));
    };
    const preset = document.getElementById("ds-style-preset");
    preset.addEventListener("change", () => {
      const chosen = preset.value;
      if (chosen === "custom") { setStyle({ preset: "custom" }); return; }
      const base = CHART_STYLE_PRESETS[chosen];
      if (!base) return;
      state.chartStyle = normalizeChartStyle({ ...base, preset: chosen });
      persist();
      syncStylePanel();
      requestDraw();
    });
    onInput("ds-style-line", "line", (el) => el.value);
    onInput("ds-style-grid", "grid", (el) => el.value);
    onInput("ds-style-bg", "bg", (el) => el.value);
    onInput("ds-style-axis", "axis", (el) => el.value);
    onInput("ds-style-title", "title", (el) => el.value);
    onInput("ds-style-frame", "frame", (el) => el.value);
    onInput("ds-style-legend-text", "legendText", (el) => el.value);
    onInput("ds-style-width", "lineWidth", (el) => Number(el.value));
    onInput("ds-style-legend-size", "legendSize", (el) => Number(el.value));
    onInput("ds-style-dash", "dash", (el) => el.value);
    onInput("ds-style-markers", "markers", (el) => el.value);
    const legend = document.getElementById("ds-style-legend");
    if (legend) {
      legend.addEventListener("change", () => setStyle({ legend: legend.checked }));
    }
    const reset = document.getElementById("ds-style-reset");
    if (reset) {
      reset.addEventListener("click", () => {
        state.chartStyle = normalizeChartStyle({ ...CHART_STYLE_PRESETS.professional });
        persist();
        syncStylePanel();
        requestDraw();
      });
    }
    syncStylePanel();
  }

  function syncStylePanel() {
    const skin = chartStyle();
    const set = (id, value) => {
      const el = document.getElementById(id);
      if (el && el.value !== String(value)) el.value = String(value);
    };
    set("ds-style-preset", skin.preset);
    set("ds-style-line", skin.line);
    set("ds-style-grid", skin.grid);
    set("ds-style-bg", skin.bg);
    set("ds-style-axis", skin.axis);
    set("ds-style-title", skin.title);
    set("ds-style-frame", skin.frame);
    set("ds-style-legend-text", skin.legendText);
    set("ds-style-width", skin.lineWidth);
    set("ds-style-dash", skin.dash);
    set("ds-style-legend-size", skin.legendSize);
    set("ds-style-markers", skin.markers);
    const legend = document.getElementById("ds-style-legend");
    if (legend) legend.checked = skin.legend !== false;
    const widthVal = document.getElementById("ds-style-width-val");
    if (widthVal) widthVal.textContent = Number(skin.lineWidth).toFixed(1) + " px";
    const sizeVal = document.getElementById("ds-style-legend-size-val");
    if (sizeVal) sizeVal.textContent = skin.legendSize + " px";
  }

  function persist() {
    try {
      pullActiveFromState();
      localStorage.setItem(STORAGE_KEY, JSON.stringify(snapshot()));
    } catch (err) { /* storage unavailable */ }
  }

  function depthOrNull(value) {
    const n = numberOrNull(value);
    return n != null && n >= 0 ? n : null;
  }

  function normalizeProgress(raw) {
    return {
      id: raw.id || uid(),
      day: dayOrNull(raw.day),
      depth: depthOrNull(raw.depth),
      depthTvd: depthOrNull(raw.depthTvd)
    };
  }

  function canonicalCategory(value) {
    const name = String(value || "").trim();
    if (normCat(name) === "tight spot/overpull") return "Tight Spot/Overpull/Stall";
    return name;
  }

  function categoryColor(name, current) {
    const official = officialColor(name);
    if (!official) return current;
    const previous = PREVIOUS_CATEGORY_COLORS[normCat(name)] || [];
    if (previous.includes(current)) return official;
    return current;
  }

  function useOfficialCategoryColors(force) {
    state.events.forEach((item) => {
      const official = officialColor(item.category);
      if (!official) return;
      const current = normalizeColor(item.color);
      const previous = PREVIOUS_CATEGORY_COLORS[normCat(item.category)] || [];
      if (force || previous.includes(current)) item.color = official;
    });
  }

  function normalizeEvent(raw) {
    const category = canonicalCategory(raw.category);
    return {
      id: raw.id || uid(),
      day: dayOrNull(raw.day),
      depth: depthOrNull(raw.depth),
      depthTvd: depthOrNull(raw.depthTvd),
      category,
      color: categoryColor(category, normalizeColor(raw.color)),
      description: raw.description || ""
    };
  }

  function normalizeFormation(raw) {
    const top = numberOrNull(raw.topMd);
    const base = numberOrNull(raw.baseMd);
    const topTvd = numberOrNull(raw.topTvd);
    const baseTvd = numberOrNull(raw.baseTvd);
    return {
      id: raw.id || uid(),
      name: raw.name || "",
      color: normalizeColor(raw.color || FM_COLORS[0]),
      lithology: window.Lithology.normalize(raw.lithology),
      topMd: top == null ? 0 : (top >= 0 ? top : null),
      baseMd: base != null && base >= 0 ? base : null,
      topTvd: topTvd == null ? 0 : (topTvd >= 0 ? topTvd : null),
      baseTvd: baseTvd != null && baseTvd >= 0 ? baseTvd : null
    };
  }

  function ingest(data) {
    // Multi-well files may have empty flat progress/events for some states;
    // accept if wells[] exists OR classic progress/events arrays exist.
    const hasWells = Array.isArray(data && data.wells) && data.wells.length > 0;
    const hasFlat = data && Array.isArray(data.progress) && Array.isArray(data.events);
    if (!data || (!hasWells && !hasFlat)) return false;
    applyData({
      title: data.title || "Time vs Depth",
      well: data.well || "",
      subtitle: data.subtitle || "",
      td: positiveOrNull(data.td),
      tdTvd: positiveOrNull(data.tdTvd),
      endDay: dayOrNull(data.endDay),
      dayMode: data.dayMode,
      dayStep: data.dayStep,
      decimalComma: data.decimalComma !== false,
      depthMode: data.depthMode,
      casingWellId: data.casingWellId || "",
      casingWellName: data.casingWellName || "",
      showCasing: data.showCasing,
      showFormations: data.showFormations,
      symbolSize: data.symbolSize,
      colorRevision: data.colorRevision,
      chartStyle: normalizeChartStyle(data.chartStyle),
      legendOff: data.legendOff,
      spread: data.spread,
      spreadOrder: data.spreadOrder,
      spreadSort: data.spreadSort,
      formations: Array.isArray(data.formations) ? data.formations.map(normalizeFormation) : [],
      progress: Array.isArray(data.progress) ? data.progress.map(normalizeProgress) : [],
      events: Array.isArray(data.events) ? data.events.map(normalizeEvent) : [],
      customCategories: data.customCategories,
      // CRITICAL: preserve multi-well payload
      viewMode: data.viewMode,
      activeWellId: data.activeWellId,
      wells: data.wells
    });
    return true;
  }

  function loadStored() {
    try {
      let raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) raw = localStorage.getItem("drilling-summary-v1");
      if (!raw) return false;
      return ingest(JSON.parse(raw));
    } catch (err) {
      return false;
    }
  }

  function snapshot() {
    pullActiveFromState();
    return {
      title: state.title,
      well: state.well,
      subtitle: state.subtitle,
      td: state.td,
      tdTvd: state.tdTvd,
      endDay: state.endDay,
      dayMode: state.dayMode,
      dayStep: state.dayStep,
      decimalComma: state.decimalComma,
      depthMode: state.depthMode,
      casingWellId: state.casingWellId,
      casingWellName: state.casingWellName,
      showCasing: state.showCasing,
      showFormations: state.showFormations,
      symbolSize: state.symbolSize,
      colorRevision: state.colorRevision,
      chartStyle: chartStyle(),
      legendOff: normalizeLegendOff(state.legendOff),
      spread: state.spread,
      spreadOrder: state.spreadOrder.slice(),
      spreadSort: state.spreadSort,
      formations: state.formations,
      progress: state.progress,
      events: state.events,
      customCategories: state.customCategories.map((item) => ({ name: item.name, color: item.color, icon: item.icon })),
      viewMode: state.viewMode,
      activeWellId: state.activeWellId,
      wells: state.wells.map((w) => ({
        id: w.id,
        name: w.name,
        color: w.color,
        td: w.td,
        tdTvd: w.tdTvd,
        endDay: w.endDay,
        casingWellId: w.casingWellId,
        casingWellName: w.casingWellName,
        formations: w.formations,
        progress: w.progress,
        events: w.events,
        visible: w.visible !== false
      }))
    };
  }

  function loadProject(data) {
    if (!ingest(data)) return false;
    ensureWellsFromLegacy();
    pushActiveToState();
    applyChrome();
    persist();
    renderAll();
    renderWellList();
    requestDraw();
    return true;
  }

  function pad2(value) {
    return String(value).padStart(2, "0");
  }

  function projectStatus(text) {
    ["status", "csg-status", "ds-status", "bx-status"].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.textContent = text;
    });
  }

  function activeTab() {
    const selected = document.querySelector('.tab[aria-selected="true"]');
    if (!selected) return "azimuth";
    if (selected.id === "tab-casing") return "casing";
    if (selected.id === "tab-trajectory-profile") return "trajectory-profile";
    if (selected.id === "tab-drill-string") return "drill-string";
    if (selected.id === "tab-drilling") return "drilling";
    if (selected.id === "tab-boxplot") return "boxplot";
    if (selected.id === "tab-ai") return "ai";
    return "azimuth";
  }

  function saveProjectFile() {
    const now = new Date();
    const stamp = `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`;
    const payload = {
      kind: "gambar-sumur",
      version: 1,
      savedAt: now.toISOString(),
      tab: activeTab(),
      azimuth: window.AzimuthChart.snapshot(),
      casing: window.CasingSetting.snapshot(),
      drilling: snapshot(),
      drillString: window.DrillStringDiagram?.snapshot() ?? null,
      boxplot: window.BoxWhisker ? window.BoxWhisker.snapshot() : null,
      ai: window.MigasAI ? window.MigasAI.snapshot() : null
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = `gambar-sumur-${stamp}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href), 1500);
    projectStatus("Berkas disimpan. Buka berkas itu lagi setelah program ditutup.");
  }

  async function openProjectFile(file) {
    let data;
    try {
      data = JSON.parse(await file.text());
    } catch (err) {
      projectStatus("Berkas tidak bisa dibaca.");
      return;
    }
    if (!data || data.kind !== "gambar-sumur" || data.version !== 1) {
      projectStatus("Berkas ini bukan simpanan Gambar Sumur.");
      return;
    }
    const azimuthOk = data.azimuth ? window.AzimuthChart.load(data.azimuth) : false;
    const casingOk = data.casing ? window.CasingSetting.load(data.casing) : false;
    const drillingOk = data.drilling ? loadProject(data.drilling) : false;
    const boxOk = data.boxplot && window.BoxWhisker ? window.BoxWhisker.load(data.boxplot) : false;
    const aiOk = data.ai && window.MigasAI ? (window.MigasAI.load(data.ai), true) : false;
    const drillStringOk = !!(data.drillString && window.DrillStringDiagram);
    if (!azimuthOk && !casingOk && !drillingOk && !boxOk && !aiOk && !drillStringOk) {
      projectStatus("Berkas tidak berisi data yang bisa dibuka.");
      return;
    }
    window.DrillStringDiagram?.load(data.drillString);
    window.CasingSetting.activate(data.tab || activeTab());
    projectStatus("Data dibuka kembali dari berkas.");
  }

  function loadSample() {
    applyData(sampleData());
    applyChrome();
    persist();
    renderAll();
    requestDraw();
    setStatus("Contoh Sumur 3 dimuat. Formasi contoh hanya untuk tampilan. Casing mengikuti Sumur 3 bila sudah ada di Casing Setting Depth.");
  }

  function clearAll() {
    state.progress = [];
    state.events = [];
    state.formations = [];
    state.casingWellId = "";
    state.casingWellName = "";
    state.td = null;
    state.tdTvd = null;
    state.endDay = null;
    state.legendOff = emptyLegendOff();
    pullActiveFromState();
    persist();
    renderAll();
    renderWellList();
    requestDraw();
    setStatus("Data sumur aktif dikosongkan (sumur lain tetap aman).");
  }

  function pasteRow(line) {
    if (line.includes("\t")) return line.split("\t").map((cell) => cell.trim());
    if (line.includes(";")) return line.split(";").map((cell) => cell.trim());
    const trimmed = line.trim();
    const key = trimmed.split(/\s+/)[0].toLowerCase();
    if (key === "top" || key === "bottom" || key === "atas" || key === "bawah" || /^\d/.test(trimmed)) {
      return trimmed.split(/\s+/);
    }
    return [trimmed];
  }

  function cellNum(cell) {
    if (cell == null || String(cell).trim() === "") return null;
    const n = parseNum(cell);
    if (n == null || Number.isNaN(n)) return null;
    return Math.round(n * 100) / 100;
  }

  function parseDepthPaste(text) {
    const lines = String(text || "").split(/\r?\n/).map((line) => line.replace(/\s+$/g, "")).filter((line) => line.trim());
    const rows = lines.map(pasteRow).filter((cells) => cells.some((cell) => cell !== ""));
    const body = rows.length && rows[0].some((cell) => /[a-z]/i.test(cell)) ? rows.slice(1) : rows;
    const numericRows = body.map((cells) => cells.map(cellNum));
    const wide = numericRows.filter((values) => values.filter((value) => value != null).length > 2);
    if ((body.length === 2 || body.length === 3)
      && wide.length === body.length
      && wide[0].length > body.length
      && wide.every((row) => row.length === wide[0].length)) {
      return wide[0].map((day, index) => ({
        day,
        depth: wide[1][index],
        depthTvd: wide[2] ? wide[2][index] : null
      })).filter((item) => item.day != null);
    }
    const points = [];
    body.forEach((cells) => {
      const day = cellNum(cells[0]);
      if (day == null) return;
      points.push({
        day,
        depth: cells.length > 1 ? cellNum(cells[1]) : null,
        depthTvd: cells.length > 2 ? cellNum(cells[2]) : null
      });
    });
    return points;
  }

  function applyDepthPaste(text) {
    const source = text == null ? document.getElementById("ds-paste").value : text;
    const points = parseDepthPaste(source).filter((item) => {
      const dayOk = item.day != null && item.day >= 1;
      const mdOk = item.depth != null && item.depth >= 0;
      const tvdOk = item.depthTvd != null && item.depthTvd >= 0;
      return dayOk && (mdOk || tvdOk);
    });
    if (!points.length) {
      setStatus("Tidak ada baris Day, ft-MD, dan ft-TVD. Salin tiga kolom dari Excel.");
      return;
    }
    state.progress = points.map((item) => ({
      id: uid(),
      day: item.day,
      depth: item.depth != null && item.depth >= 0 ? item.depth : null,
      depthTvd: item.depthTvd != null && item.depthTvd >= 0 ? item.depthTvd : null
    }));
    const box = document.getElementById("ds-paste");
    if (box) box.value = "";
    persist();
    renderList("progress");
    requestDraw();
    setStatus(`${points.length} titik kedalaman ditempel.`);
  }

  function depthLabelKey(text) {
    return String(text || "").trim().toLowerCase().replace(/\s+/g, " ");
  }

  function parseFormationPaste(text) {
    const lines = String(text || "").split(/\r?\n/).map((line) => line.replace(/\s+$/g, "")).filter((line) => line.trim());
    const rows = lines.map(pasteRow).filter((cells) => cells.some((cell) => cell !== ""));
    let start = 0;
    if (rows.length && rows[0].some((cell) => /formasi|ft-md|ft-tvd|tvd|md/i.test(cell)) && !/^(top|bottom|atas|bawah)$/i.test(rows[0][0] || "")) start = 1;
    const layers = [];
    let current = null;
    const push = () => {
      if (!current) return;
      if ((current.name || "").trim() || current.baseMd != null || current.baseTvd != null) layers.push(current);
      current = null;
    };
    for (let i = start; i < rows.length; i += 1) {
      const cells = rows[i];
      const key = depthLabelKey(cells[0]);
      if (key === "top" || key === "atas") {
        if (!current) current = { name: "", topMd: 0, baseMd: null, topTvd: 0, baseTvd: null };
        const topMd = cellNum(cells[1]);
        const topTvd = cellNum(cells[2]);
        current.topMd = topMd == null ? 0 : topMd;
        current.topTvd = topTvd == null ? 0 : topTvd;
        continue;
      }
      if (key === "bottom" || key === "bawah") {
        if (!current) current = { name: "", topMd: 0, baseMd: null, topTvd: 0, baseTvd: null };
        current.baseMd = cellNum(cells[1]);
        current.baseTvd = cellNum(cells[2]);
        continue;
      }
      push();
      current = {
        name: (cells[0] || "").trim(),
        topMd: 0,
        baseMd: null,
        topTvd: 0,
        baseTvd: null
      };
    }
    push();
    return layers.filter((item) => depthLabelKey(item.name) !== "formasi");
  }

  function applyFormationPaste(text) {
    const source = text == null ? document.getElementById("ds-fm-paste").value : text;
    const layers = parseFormationPaste(source);
    if (!layers.length) {
      setStatus("Formasi tidak terbaca. Salin nama formasi, lalu baris Top dan Bottom dengan ft-MD dan ft-TVD.");
      return;
    }
    state.formations = layers.map((item, index) => ({
      id: uid(),
      name: item.name,
      color: FM_COLORS[index % FM_COLORS.length],
      topMd: item.topMd == null ? 0 : item.topMd,
      baseMd: item.baseMd,
      topTvd: item.topTvd == null ? 0 : item.topTvd,
      baseTvd: item.baseTvd
    }));
    const box = document.getElementById("ds-fm-paste");
    if (box) box.value = "";
    const top = panelScroll();
    persist();
    renderFormations();
    panelScroll(top);
    requestDraw();
    setStatus(`${layers.length} formasi ditempel.`);
  }

  function onFormationClick(event) {
    const button = event.target.closest("button");
    if (!button || button.disabled) return;
    const action = button.dataset.action || "";
    const root = button.closest("[data-fm]");
    if (!root) return;
    const index = state.formations.findIndex((item) => item.id === root.dataset.fm);
    if (index < 0) return;
    if (action === "fm-delete") state.formations.splice(index, 1);
    else if (action === "fm-up" && index > 0) swap(state.formations, index, index - 1);
    else if (action === "fm-down" && index < state.formations.length - 1) swap(state.formations, index, index + 1);
    else return;
    const top = panelScroll();
    persist();
    renderFormations();
    panelScroll(top);
    requestDraw();
  }

  function addFormation() {
    const created = {
      id: uid(),
      name: "",
      color: FM_COLORS[state.formations.length % FM_COLORS.length],
      topMd: 0,
      baseMd: null,
      topTvd: 0,
      baseTvd: null
    };
    state.formations.push(created);
    focusAfter = { kind: "fm", id: created.id, field: "name" };
    const top = panelScroll();
    persist();
    renderFormations();
    panelScroll(top);
    focusPending();
    requestDraw();
  }

  const EVENT_PASTE_FIELDS = ["day", "depth", "depthTvd"];

  function eventPasteRows(text) {
    const lines = String(text || "").split(/\r?\n/).map((line) => line.replace(/\s+$/g, "")).filter((line) => line.trim());
    const rows = lines.map(pasteRow).filter((cells) => cells.some((cell) => cell !== ""));
    if (!rows.length) return [];
    if (rows[0].some((cell) => /[a-z]/i.test(cell))) return rows.slice(1);
    return rows;
  }

  function writeEventDepths(item, cells) {
    EVENT_PASTE_FIELDS.forEach((name, index) => {
      if (index >= cells.length) return;
      const value = cellNum(cells[index]);
      const minimum = name === "day" ? 1 : 0;
      item[name] = value == null || value < minimum ? null : value;
    });
  }

  function onEventPaste(event) {
    const input = event.target;
    const field = input && input.dataset ? input.dataset.field : "";
    if (EVENT_PASTE_FIELDS.indexOf(field) < 0) return;
    const text = event.clipboardData && event.clipboardData.getData("text");
    if (!text) return;
    const rows = eventPasteRows(text);
    const filled = rows.reduce((count, cells) => count + cells.filter((cell) => cell !== "").length, 0);
    if (!rows.length || (rows.length < 2 && filled < 2 && !/[\t\n;]/.test(text))) return;
    const row = input.closest("[data-event]");
    if (!row) return;
    const index = state.events.findIndex((entry) => entry.id === row.dataset.event);
    if (index < 0) return;
    event.preventDefault();
    rows.forEach((cells, offset) => {
      let item = state.events[index + offset];
      if (!item) {
        item = {
          id: uid(),
          day: null,
          depth: null,
          depthTvd: null,
          category: "",
          color: nextColor(),
          description: ""
        };
        state.events.push(item);
      }
      writeEventDepths(item, cells);
    });
    persist();
    renderList("event");
    requestDraw();
    setStatus(rows.length === 1 ? "1 masalah ditempel." : `${rows.length} masalah ditempel.`);
  }

  function setCategoryStatus(message) {
    const status = document.getElementById("ds-category-status");
    if (status) status.textContent = message || "";
  }

  function renderProblemCategories() {
    const host = document.getElementById("ds-problem-categories");
    if (!host) return;
    host.innerHTML = state.customCategories.length ? state.customCategories.map((item, index) =>
      `<div class="ds-problem-category" data-custom-category="${index}">
        <input class="ds-problem-color-edit" type="color" data-edit-category-color="${index}" value="${esc(item.color)}" aria-label="Ubah warna ${esc(item.name)}" />
        <span class="ds-problem-category-name">${esc(item.name)}</span>
        <span class="ds-problem-shape" title="Simbol legenda otomatis">${({diamond:"◆",hexagon:"⬢",triangle:"▲",square:"■",star:"★",circle:"●"})[item.icon] || "●"}</span>
        <button type="button" class="btn ghost" data-remove-category="${index}" aria-label="Hapus kategori ${esc(item.name)}">Hapus</button>
      </div>`).join("") : '<p class="micro">Belum ada kategori tambahan.</p>';
  }

  function addProblemCategory() {
    const nameInput = document.getElementById("ds-problem-name");
    const colorInput = document.getElementById("ds-problem-color");
    const name = String(nameInput && nameInput.value || "").trim();
    if (!name) { setCategoryStatus("Masukkan nama masalah terlebih dahulu."); return; }
    if (categoryCatalog().some((item) => normCat(item.name) === normCat(name))) {
      setCategoryStatus("Nama kategori sudah tersedia."); return;
    }
    const usedIcons = new Set(state.customCategories.map((item) => item.icon));
    const icon = AUTO_CATEGORY_SHAPES.find((shape) => !usedIcons.has(shape)) || AUTO_CATEGORY_SHAPES[state.customCategories.length % AUTO_CATEGORY_SHAPES.length];
    state.customCategories.push({ name, color: normalizeColor(colorInput && colorInput.value), icon });
    persist();
    renderProblemCategories();
    renderList("event");
    const bulk = document.getElementById("ds-bulk-category");
    if (bulk) bulk.innerHTML = `<option value="">Pilih kategori</option>${categoryCatalog().map((item) => `<option value="${esc(item.name)}">${esc(item.name)}</option>`).join("")}`;
    if (nameInput) nameInput.value = "";
    setCategoryStatus("Kategori ditambahkan. Simbol dan warna otomatis tersedia pada legenda.");
    requestDraw();
  }

  function updateProblemCategoryColor(index, value) {
    const item = state.customCategories[index];
    if (!item) return;
    item.color = normalizeColor(value);
    const key = normCat(item.name);
    state.events.forEach((event) => { if (normCat(event.category) === key) event.color = item.color; });
    (state.wells || []).forEach((well) => (well.events || []).forEach((event) => {
      if (normCat(event.category) === key) event.color = item.color;
    }));
    persist();
    renderProblemCategories();
    renderList("event");
    requestDraw();
    setCategoryStatus("Warna kategori diperbarui untuk seluruh event dengan kategori ini.");
  }

  function removeProblemCategory(index) {
    const item = state.customCategories[index];
    if (!item) return;
    const usedInActive = state.events.some((event) => normCat(event.category) === normCat(item.name));
    const usedInOtherWell = (state.wells || []).some((well) => (well.events || []).some((event) => normCat(event.category) === normCat(item.name)));
    if (usedInActive || usedInOtherWell) {
      setCategoryStatus("Kategori masih dipakai oleh data masalah pada salah satu sumur. Ubah kategori event terlebih dahulu sebelum menghapusnya.");
      return;
    }
    state.customCategories.splice(index, 1);
    persist();
    renderProblemCategories();
    renderList("event");
    const bulk = document.getElementById("ds-bulk-category");
    if (bulk) bulk.innerHTML = `<option value="">Pilih kategori</option>${categoryCatalog().map((entry) => `<option value="${esc(entry.name)}">${esc(entry.name)}</option>`).join("")}`;
    setCategoryStatus("Kategori dihapus.");
    requestDraw();
  }

  function bind() {
    bindCategoryPicker();
    ["ds-progress", "ds-events", "ds-formations"].forEach((id) => {
      const host = document.getElementById(id);
      host.addEventListener("input", onField);
      host.addEventListener("change", onField);
      host.addEventListener("click", id === "ds-formations" ? onFormationClick : onClick);
      if (id === "ds-events") {
        host.addEventListener("paste", onEventPaste);
        host.addEventListener("pointerdown", onEventPointerDown);
        host.addEventListener("pointermove", onEventPointerMove);
        host.addEventListener("pointerup", onEventPointerUp);
        host.addEventListener("pointercancel", onEventPointerUp);
        host.addEventListener("change", onPickChange);
      }
    });
    document.getElementById("ds-add-progress").addEventListener("click", () => addItem("progress"));
    document.getElementById("ds-paste-apply").addEventListener("click", () => applyDepthPaste());
    document.getElementById("ds-paste").addEventListener("paste", (event) => {
      const text = event.clipboardData && event.clipboardData.getData("text");
      if (!text) return;
      event.preventDefault();
      applyDepthPaste(text);
    });
    document.getElementById("ds-fm-paste-apply").addEventListener("click", () => applyFormationPaste());
    document.getElementById("ds-fm-paste").addEventListener("paste", (event) => {
      const text = event.clipboardData && event.clipboardData.getData("text");
      if (!text) return;
      event.preventDefault();
      applyFormationPaste(text);
    });
    document.getElementById("ds-spread").addEventListener("click", () => {
      state.spread = !state.spread;
      syncDepthMode();
      persist();
      requestDraw();
    });
    document.getElementById("ds-spread-reset").addEventListener("click", () => {
      if (!spreadOrderChanged()) return;
      state.spreadOrder = [];
      syncSpreadReset();
      persist();
      requestDraw();
    });
    const filterButton = document.getElementById("ds-filter-btn");
    const filterPop = document.getElementById("ds-filter-pop");
    filterButton.addEventListener("click", (event) => {
      event.stopPropagation();
      const open = filterPop.hidden;
      filterPop.hidden = !open;
      filterButton.setAttribute("aria-expanded", open ? "true" : "false");
    });
    filterPop.addEventListener("change", (event) => {
      const value = event.target && event.target.value;
      state.spreadSort = value === "asc" || value === "desc" ? value : "";
      closeSpreadFilter();
      syncSpreadFilter();
      persist();
      requestDraw();
    });
    document.addEventListener("click", (event) => {
      const root = document.getElementById("ds-filter");
      if (!root || root.contains(event.target)) return;
      closeSpreadFilter();
    });
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape") closeSpreadFilter();
    });
    document.getElementById("ds-mode-md").addEventListener("click", () => setDepthMode("md"));
    document.getElementById("ds-mode-tvd").addEventListener("click", () => setDepthMode("tvd"));
    const legendSwitches = document.getElementById("ds-legend-switches");
    if (legendSwitches) {
      legendSwitches.addEventListener("click", (event) => {
        const button = event.target.closest("[data-legend]");
        if (!button || !legendSwitches.contains(button)) return;
        toggleLegend(button.getAttribute("data-legend"), button.getAttribute("data-key") || "");
      });
    }
    document.getElementById("ds-add-event").addEventListener("click", () => addItem("event"));
    const addCategory = document.getElementById("ds-problem-add");
    if (addCategory) addCategory.addEventListener("click", addProblemCategory);
    const categoryHost = document.getElementById("ds-problem-categories");
    if (categoryHost) {
      categoryHost.addEventListener("click", (event) => {
        const button = event.target.closest("[data-remove-category]");
        if (button) removeProblemCategory(Number(button.getAttribute("data-remove-category")));
      });
      categoryHost.addEventListener("change", (event) => {
        const input = event.target.closest("[data-edit-category-color]");
        if (input) updateProblemCategoryColor(Number(input.getAttribute("data-edit-category-color")), input.value);
      });
    }
    const categoryName = document.getElementById("ds-problem-name");
    if (categoryName) categoryName.addEventListener("keydown", (event) => { if (event.key === "Enter") { event.preventDefault(); addProblemCategory(); } });
    renderProblemCategories();
    const bulkCategory = document.getElementById("ds-bulk-category");
    if (bulkCategory) {
      bulkCategory.innerHTML = `<option value="">Pilih kategori</option>${categoryCatalog().map((entry) => `<option value="${esc(entry.name)}">${esc(entry.name)}</option>`).join("")}`;
      bulkCategory.addEventListener("change", paintSelection);
    }
    const bulkApply = document.getElementById("ds-bulk-apply");
    if (bulkApply) bulkApply.addEventListener("click", applyBulkCategory);
    const bulkDelete = document.getElementById("ds-bulk-delete");
    if (bulkDelete) bulkDelete.addEventListener("click", deleteSelectedEvents);
    document.getElementById("ds-add-fm").addEventListener("click", addFormation);
    document.getElementById("ds-casing-well").addEventListener("change", (event) => {
      const well = casingWells().find((item) => item.id === event.target.value);
      state.casingWellId = event.target.value;
      state.casingWellName = well ? (well.name || "").trim() : "";
      const filled = applyTdFromCasing(well);
      persist();
      requestDraw();
      if (filled) {
        const parts = [];
        if (state.td != null) parts.push(`TD MD ${fmt(state.td)}`);
        if (state.tdTvd != null) parts.push(`TD TVD ${fmt(state.tdTvd)}`);
        setStatus(parts.length
          ? `TD dari casing ${state.casingWellName || "sumur"}: ${parts.join(", ")}.`
          : "Sumur casing dipilih.");
      }
    });
    document.getElementById("ds-show-casing").addEventListener("change", (event) => {
      state.showCasing = event.target.checked;
      persist();
      requestDraw();
    });
    document.getElementById("ds-show-fm").addEventListener("change", (event) => {
      state.showFormations = event.target.checked;
      persist();
      requestDraw();
    });
    document.getElementById("ds-sample").addEventListener("click", loadSample);
    document.getElementById("ds-clear").addEventListener("click", clearAll);
    document.getElementById("ds-title").addEventListener("input", (event) => {
      state.title = event.target.value;
      persist();
      requestDraw();
    });
    document.getElementById("ds-well").addEventListener("input", (event) => {
      renameActiveWell(event.target.value);
      persist();
      requestDraw();
    });

    document.getElementById("ds-add-well").addEventListener("click", () => addWell());
    document.getElementById("ds-dup-well").addEventListener("click", () => duplicateActiveWell());
    document.getElementById("ds-view-single").addEventListener("click", () => setViewMode("single"));
    document.getElementById("ds-view-compare").addEventListener("click", () => setViewMode("compare"));

    const wellsRoot = document.getElementById("ds-wells");
    if (wellsRoot) {
      wellsRoot.addEventListener("click", (event) => {
        const sel = event.target.closest("[data-well-select]");
        if (sel) {
          switchWell(sel.getAttribute("data-well-select"));
          return;
        }
        const del = event.target.closest("[data-well-del]");
        if (del) {
          deleteWell(del.getAttribute("data-well-del"));
          return;
        }
      });
      wellsRoot.addEventListener("change", (event) => {
        const input = event.target;
        if (!input || !input.getAttribute) return;
        const renameId = input.getAttribute("data-well-rename");
        if (renameId) {
          renameWellById(renameId, input.value);
          return;
        }
        const colorId = input.getAttribute("data-well-color");
        if (colorId) {
          const coloredWell = state.wells.find((item) => item.id === colorId);
          if (!coloredWell) return;
          coloredWell.color = normalizeColor(input.value);
          const swatch = input.closest(".ds-well-row")?.querySelector(".ds-well-swatch");
          if (swatch) swatch.style.background = coloredWell.color;
          persist();
          requestDraw();
          return;
        }
        const id = input.getAttribute("data-well-vis");
        if (!id) return;
        const w = state.wells.find((item) => item.id === id);
        if (!w) return;
        w.visible = !!input.checked;
        persist();
        requestDraw();
      });
      wellsRoot.addEventListener("input", (event) => {
        const input = event.target;
        if (!input || !input.getAttribute) return;
        const renameId = input.getAttribute("data-well-rename");
        if (!renameId) return;
        // live update name without full re-render
        const w = state.wells.find((item) => item.id === renameId);
        if (!w) return;
        w.name = (input.value || "").trim() || w.name;
        if (renameId === state.activeWellId) {
          state.well = w.name;
          const top = document.getElementById("ds-well");
          if (top && document.activeElement !== top) top.value = w.name;
        }
      });
      wellsRoot.addEventListener("keydown", (event) => {
        if (event.key !== "Enter") return;
        const input = event.target;
        if (!input || !input.getAttribute || !input.getAttribute("data-well-rename")) return;
        event.preventDefault();
        input.blur();
      });
    }
    document.getElementById("ds-subtitle").addEventListener("input", (event) => {
      state.subtitle = event.target.value;
      persist();
      requestDraw();
    });
    document.getElementById("ds-td").addEventListener("input", (event) => {
      const raw = event.target.value.trim();
      if (!raw) {
        state.td = null;
        event.target.classList.remove("bad");
      } else {
        const n = parseNum(raw);
        if (Number.isNaN(n) || n <= 0) event.target.classList.add("bad");
        else {
          state.td = n;
          event.target.classList.remove("bad");
        }
      }
      persist();
      requestDraw();
    });
    document.getElementById("ds-td-tvd").addEventListener("input", (event) => {
      const raw = event.target.value.trim();
      if (!raw) {
        state.tdTvd = null;
        event.target.classList.remove("bad");
      } else {
        const n = parseNum(raw);
        if (Number.isNaN(n) || n <= 0) event.target.classList.add("bad");
        else {
          state.tdTvd = n;
          event.target.classList.remove("bad");
        }
      }
      persist();
      requestDraw();
    });
    document.getElementById("ds-symbol").addEventListener("input", (event) => {
      const raw = event.target.value.trim();
      if (!raw) {
        state.symbolSize = 9;
        event.target.classList.remove("bad");
      } else {
        const n = parseNum(raw);
        if (Number.isNaN(n) || n < 4 || n > 28) event.target.classList.add("bad");
        else {
          state.symbolSize = Math.round(n);
          event.target.classList.remove("bad");
        }
      }
      persist();
      requestDraw();
    });
    document.getElementById("ds-end").addEventListener("input", (event) => {
      const raw = event.target.value.trim();
      if (!raw) {
        state.endDay = null;
        event.target.classList.remove("bad");
      } else {
        const n = parseNum(raw);
        if (Number.isNaN(n) || n < 1) event.target.classList.add("bad");
        else {
          state.endDay = n;
          event.target.classList.remove("bad");
        }
      }
      persist();
      requestDraw();
    });
    document.getElementById("ds-day-mode").addEventListener("change", (event) => {
      state.dayMode = event.target.value === "all" ? "all" : "interval";
      const wrap = document.getElementById("ds-day-step-wrap");
      if (wrap) wrap.hidden = state.dayMode === "all";
      persist();
      requestDraw();
    });
    document.getElementById("ds-day-step").addEventListener("input", (event) => {
      const raw = event.target.value.trim();
      if (!raw) {
        state.dayStep = null;
        event.target.classList.remove("bad");
      } else {
        const n = parseNum(raw);
        if (Number.isNaN(n) || n < 1) event.target.classList.add("bad");
        else {
          state.dayStep = n;
          event.target.classList.remove("bad");
        }
      }
      persist();
      requestDraw();
    });
    document.getElementById("ds-decimal").addEventListener("change", (event) => {
      state.decimalComma = event.target.value === "comma";
      const top = panelScroll();
      applyChrome();
      persist();
      renderAll();
      panelScroll(top);
      requestDraw();
    });
    document.getElementById("ds-png").addEventListener("click", () => exportImage("png"));
    document.getElementById("ds-jpg").addEventListener("click", () => exportImage("jpg"));
    document.getElementById("ds-pdf").addEventListener("click", () => exportImage("pdf"));
    document.getElementById("btn-save-project").addEventListener("click", saveProjectFile);
    document.getElementById("btn-open-project").addEventListener("click", () => {
      document.getElementById("project-file").click();
    });
    document.getElementById("project-file").addEventListener("change", (event) => {
      const file = event.target.files && event.target.files[0];
      event.target.value = "";
      if (file) openProjectFile(file);
    });
    document.getElementById("ds-zoom-in").addEventListener("click", () => setViewZoom(viewZoom + ZOOM_STEP));
    document.getElementById("ds-zoom-out").addEventListener("click", () => setViewZoom(viewZoom - ZOOM_STEP));
    document.getElementById("ds-zoom-fit").addEventListener("click", () => setViewZoom(1));
    bindChartView();
    const sheet = document.getElementById("ds-sheet");
    if (typeof ResizeObserver !== "undefined" && sheet) {
      const observer = new ResizeObserver(() => {
        const panel = document.getElementById("panel-drilling");
        if (panel && !panel.hidden) applyZoom();
      });
      observer.observe(sheet);
    }
  }

  function init() {
    mountStylePanel();
    applyChrome();
    renderAll();
    bind();
    const panel = document.getElementById("panel-drilling");
    if (panel && !panel.hidden) draw();
    setStatus(hadStored ? "Data drilling terakhir dibuka kembali." : "Contoh Sumur 3 dimuat. Formasi contoh hanya untuk tampilan. Casing mengikuti Sumur 3 bila sudah ada di Casing Setting Depth.");
  }

  function bootState() {
    hadStored = loadStored();
    if (!hadStored) applyData(sampleData());
    const forceOfficial = (Number(state.colorRevision) || 0) < 2;
    useOfficialCategoryColors(forceOfficial);
    state.colorRevision = 2;
    persist();
  }

  bootState();
  function formationWells() {
    return state.wells.map(well => {
      const current = well.id === state.activeWellId;
      const formations = current ? state.formations : well.formations || [];
      return {
        id: well.id,
        name: (current ? state.well : well.name) || "Sumur",
        casingWellId: current ? state.casingWellId : well.casingWellId,
        formations: formations.filter(item => item.name?.trim() && Number.isFinite(item.topMd) && item.topMd >= 0)
          .map(item => ({ id: item.id, name: item.name, md: item.topMd }))
      };
    });
  }

  window.DrillingSummary = { draw, snapshot, load: loadProject, formationWells };
  document.addEventListener("DOMContentLoaded", init);
})();
