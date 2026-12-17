(function () {
  "use strict";

  const $ = id => document.getElementById(id);
  const number = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });
  const fmt = value => number.format(value);
  const styles = new Map([
    ["solid", ["Solid", []]],
    ["dashed", ["Dashed", [6, 4]]],
    ["dotted", ["Dotted", [1, 4]]],
    ["dash-dot", ["Dash-dot", [7, 3, 1, 3]]]
  ]);
  const aliases = new Map([["straight", "solid"], ["dash", "dashed"], ["dot", "dotted"], ["dot-dash", "dash-dot"]]);
  const color = { text: "#153451", muted: "#51667c", path: "#176b84", shoe: "#1b3f64", formation: "#af514c", marker: "#936519" };
  const axisKeys = ["xMin", "xMax", "yMin", "yMax"];
  const legendDefault = { x: 0.98, y: 0.04 };
  let well;
  let settings;
  let source;
  let drawQueued = false;
  let legendFrame = null;
  let legendDrag = null;
  let exportBusy = false;
  let depthConverter;

  function mount(panel) {
    panel.innerHTML = `
      <aside class="tp-side tp-card">
        <section>
          <h2>Sumur profil</h2>
          <label>Sumur dari Casing Setting Depth<select id="tp-well"></select></label>
          <p class="micro" id="tp-survey-source"></p>
          <button type="button" class="btn ghost" id="tp-open-casing" hidden>Buka Casing Setting Depth</button>
          <div class="tp-azimuth"><span id="tp-azimuth-label">Azimut penampang otomatis</span><output id="tp-azimuth" aria-labelledby="tp-azimuth-label">—</output></div>
          <label class="check-line"><input id="tp-show-casing" type="checkbox" checked>Tampilkan casing shoe</label>
        </section>
        <section>
          <h2>Batas sumbu (ft)</h2>
          <form id="tp-axis-form" novalidate>
            <div class="tp-axis-fields">
              <label>X minimum<input name="xMin" type="number" step="any" placeholder="Otomatis"></label>
              <label>X maksimum<input name="xMax" type="number" step="any" placeholder="Otomatis"></label>
              <label>Y minimum<input name="yMin" type="number" step="any" placeholder="Otomatis"></label>
              <label>Y maksimum<input name="yMax" type="number" step="any" placeholder="Otomatis"></label>
            </div>
            <p class="micro">X = vertical section. Y = TVD. Kosongkan batas yang mengikuti skala otomatis.</p>
            <div class="tp-actions"><button type="submit" class="btn">Terapkan</button>
              <button type="button" class="btn ghost" id="tp-axis-reset">Otomatis</button></div>
            <p class="micro" id="tp-axis-status" role="status"></p>
          </form>
        </section>
        <section>
          <h2>Formasi dari Drilling Summary</h2>
          <label>Sumur sumber<select id="tp-source"></select></label>
          <div id="tp-formations"></div>
          <p class="micro" id="tp-source-note"></p>
        </section>
        <section>
          <h2>Formasi / marker manual</h2>
          <table class="tp-markers" aria-label="Formasi atau marker manual">
            <thead><tr><th scope="col">Formasi / Marker</th><th scope="col">MD (ft)</th>
              <th scope="col">Garis</th><th scope="col" aria-label="Aksi"></th></tr></thead>
            <tbody id="tp-markers"></tbody>
          </table>
          <button type="button" class="btn ghost" id="tp-add-marker">+ Tambah marker</button>
          <details class="tp-paste">
            <summary>Tempel marker dari Excel</summary>
            <label>Formasi / Marker dan MD (ft), dengan kolom gaya garis opsional
              <textarea id="tp-paste" rows="4" spellcheck="false" placeholder="Top BRF&#9;2320&#10;MFS G9&#9;2670&#9;Dotted"></textarea>
            </label>
            <button type="button" class="btn ghost" id="tp-apply-markers">Tambahkan baris</button>
            <p class="micro" id="tp-paste-status" role="status"></p>
          </details>
          <p class="micro" id="tp-range-status" role="status"></p>
        </section>
      </aside>
      <main class="tp-card tp-figure" aria-labelledby="tp-title">
        <header class="tp-heading">
          <div><h2 id="tp-title">Well Trajectory Profile</h2><p>Penampang vertikal · Kedalaman bertambah ke bawah</p></div>
          <dl class="tp-stats"><div><dt>TD MD</dt><dd id="tp-td-md">—</dd></div>
            <div><dt>TD TVD</dt><dd id="tp-td-tvd">—</dd></div></dl>
        </header>
        <div class="tp-export">
          <div class="tp-actions">
            <button type="button" class="btn ghost" id="tp-copy-image">Copy image</button>
            <button type="button" class="btn" id="tp-download-image">Download PNG</button>
            <button type="button" class="btn ghost" id="tp-open-utm">Koordinat sumur</button>
          </div>
          <p class="micro" id="tp-export-status" role="status"></p>
        </div>
        <div id="tp-scroll" tabindex="0" role="region" aria-label="Penampang trajektori, casing, dan marker">
          <div class="tp-chart-stage">
            <canvas id="tp-chart" role="img" aria-label="Penampang vertikal sumur terhadap TVD dengan simbol casing shoe serta garis horizontal formasi dan marker."></canvas>
            <button type="button" id="tp-legend-handle" title="Seret legenda atau gunakan tombol panah"
              aria-label="Pindahkan legenda dengan seret atau tombol panah" hidden></button>
          </div>
        </div>
        <section class="tp-depth" id="tp-depth" aria-labelledby="tp-depth-title"></section>
      </main>`;

    $("tp-well").addEventListener("change", event => {
      window.CasingSetting.selectProfileWell(event.target.value);
      refresh();
    });
    $("tp-open-casing").addEventListener("click", () => window.CasingSetting.activate("casing"));
    $("tp-source").addEventListener("change", event => {
      settings.sourceId = event.target.value;
      settings.hiddenFormations = [];
      persist();
      refresh();
    });
    $("tp-show-casing").addEventListener("change", event => {
      settings.showCasing = event.target.checked;
      persist();
      requestDraw();
    });
    $("tp-add-marker").addEventListener("click", () => {
      settings.markers.push({ name: "", md: null, style: "dashed" });
      persist();
      renderMarkers();
      $("tp-markers").lastElementChild.querySelector("input").focus();
    });
    $("tp-apply-markers").addEventListener("click", pasteMarkers);
    $("tp-axis-form").addEventListener("submit", applyAxes);
    $("tp-axis-reset").addEventListener("click", () => {
      settings.axes = {};
      syncAxisFields();
      persist();
      requestDraw();
    });
    $("tp-copy-image").addEventListener("click", () => exportImage(true));
    $("tp-download-image").addEventListener("click", () => exportImage(false));
    window.WellCoordinateConverter.mount($("tp-open-utm"));
    depthConverter = window.WellDepthLookup.mount($("tp-depth"));
    bindLegend();
    if (window.ResizeObserver) new ResizeObserver(requestDraw).observe($("tp-scroll"));
    else window.addEventListener("resize", requestDraw);
  }

  function normalize(raw) {
    return {
      depthLookup: window.WellDepthLookup.normalize(raw?.depthLookup),
      sourceId: typeof raw?.sourceId === "string" ? raw.sourceId : null,
      showCasing: raw?.showCasing !== false,
      hiddenFormations: Array.isArray(raw?.hiddenFormations) ? raw.hiddenFormations.filter(id => typeof id === "string") : [],
      axes: Object.fromEntries(axisKeys.filter(key => Number.isFinite(raw?.axes?.[key])).map(key => [key, raw.axes[key]])),
      legend: {
        x: Number.isFinite(raw?.legend?.x) ? clamp01(raw.legend.x) : legendDefault.x,
        y: Number.isFinite(raw?.legend?.y) ? clamp01(raw.legend.y) : legendDefault.y
      },
      markers: Array.isArray(raw?.markers) ? raw.markers.filter(item => typeof item?.name === "string").map(item => ({
        name: item.name,
        md: Number.isFinite(item.md) && item.md >= 0 ? item.md : null,
        style: styles.has(item.style) ? item.style : "dashed"
      })) : []
    };
  }

  function refresh() {
    const panel = $("panel-trajectory-profile");
    if (!$("tp-chart")) mount(panel);
    const selected = window.CasingSetting.selectProfileWell();
    const wells = window.CasingSetting.wells();
    const active = wells.find(item => item.id === selected) || wells.find(item => item.hasSurvey) || wells[0];
    if (well?.id !== active?.id) {
      $("tp-paste").value = "";
      $("tp-paste-status").textContent = "";
      $("tp-export-status").textContent = "";
    }
    well = active ? window.CasingSetting.profileWell(active.id) : null;
    settings = normalize(well?.profile);
    depthConverter.setWell(well?.survey, settings.depthLookup, value => {
      settings.depthLookup = value;
      persist();
    });
    $("tp-well").replaceChildren(...wells.map(item => new Option(
      (item.name || "Sumur") + (item.hasSurvey ? "" : " · Belum ada survei"), item.id)));
    $("tp-well").value = active?.id || "";
    $("tp-well").disabled = !active;
    $("tp-survey-source").textContent = well?.survey
      ? `${well.survey.length} stasiun tertaut dari Casing Setting Depth.`
      : active ? "Tambahkan survei pada sumur ini untuk menampilkan profil." : "Tambahkan sumur dan survei di Casing Setting Depth.";
    $("tp-open-casing").hidden = !!well?.survey;
    $("tp-show-casing").checked = settings.showCasing;
    $("tp-show-casing").disabled = !well;
    renderFormations();
    renderMarkers();
    $("tp-add-marker").disabled = !well;
    $("tp-apply-markers").disabled = !well;
    syncAxisFields();
    setExportButtons(false);
    requestDraw();
  }

  function renderFormations() {
    const wells = window.DrillingSummary.formationWells();
    const cleanName = name => (name || "").trim().toLowerCase();
    const matches = item => item.casingWellId ? item.casingWellId === well?.id :
      !!cleanName(well?.name) && cleanName(item.name) === cleanName(well.name);
    source = well ? settings.sourceId === null ? wells.find(matches) :
      wells.find(item => item.id === settings.sourceId) : null;
    const select = $("tp-source");
    select.replaceChildren(new Option("Tanpa formasi tertaut", ""),
      ...wells.map(item => new Option(item.name, item.id)));
    if (settings.sourceId && !source) select.add(new Option("Sumur sumber tidak ditemukan", settings.sourceId));
    select.value = source?.id || settings.sourceId || "";
    select.disabled = !well;
    $("tp-source-note").textContent = source ? !source.formations.length ? "Belum ada top MD pada sumur sumber." :
      matches(source) ? "Top MD mengikuti data Drilling Summary." :
        `Sumber ${source.name} berbeda. Pastikan MD top berlaku untuk sumur profil.` : "";
    $("tp-formations").replaceChildren(...(source?.formations || []).map(formation => {
      const label = document.createElement("label");
      label.className = "check-line";
      const input = document.createElement("input");
      input.type = "checkbox";
      input.checked = !settings.hiddenFormations.includes(formation.id);
      input.addEventListener("change", () => {
        if (input.checked) settings.hiddenFormations = settings.hiddenFormations.filter(id => id !== formation.id);
        else settings.hiddenFormations.push(formation.id);
        persist();
        requestDraw();
      });
      label.append(input, `${formation.name} · ${fmt(formation.md)} ft MD`);
      return label;
    }));
  }

  function persist() {
    if (well) window.CasingSetting.saveProfile(well.id, settings);
  }

  function markerInput(value, type, label, update) {
    const input = document.createElement("input");
    input.type = type;
    input.value = value ?? "";
    input.setAttribute("aria-label", label);
    if (type === "text") input.maxLength = 140;
    else {
      input.min = "0";
      input.step = "any";
    }
    input.addEventListener("input", () => {
      update(input);
      persist();
      requestDraw();
    });
    return input;
  }

  function renderMarkers() {
    const body = $("tp-markers");
    body.replaceChildren();
    settings.markers.forEach((marker, i) => {
      const row = body.insertRow();
      row.insertCell().append(markerInput(marker.name, "text", `Formasi atau marker ${i + 1}`, input => { marker.name = input.value; }));
      row.insertCell().append(markerInput(marker.md, "number", `MD marker ${i + 1} (ft)`, input => {
        marker.md = input.validity.valid && Number.isFinite(input.valueAsNumber) ? input.valueAsNumber : null;
      }));
      const select = document.createElement("select");
      select.setAttribute("aria-label", `Gaya garis marker ${i + 1}`);
      select.replaceChildren(...[...styles].map(([key, [label]]) => new Option(label, key)));
      select.value = marker.style;
      select.addEventListener("change", () => {
        marker.style = select.value;
        persist();
        requestDraw();
      });
      row.insertCell().append(select);
      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "btn ghost";
      remove.setAttribute("aria-label", `Hapus marker ${i + 1}`);
      remove.textContent = "×";
      remove.addEventListener("click", () => {
        settings.markers.splice(i, 1);
        persist();
        renderMarkers();
        (body.rows[i]?.querySelector("input") || $("tp-add-marker")).focus({ preventScroll: true });
        requestDraw();
      });
      row.insertCell().append(remove);
    });
  }

  function pasteMarkers() {
    const input = $("tp-paste");
    const status = $("tp-paste-status");
    try {
      const rows = window.WellSurvey.textRows(input.value);
      if (rows[0] && /^md\b/i.test(rows[0][1] || "")) rows.shift();
      if (!rows.length) throw new Error("Tempel setidaknya satu baris marker.");
      const markers = rows.map(([name, depth, rawStyle, ...extra], i) => {
        const md = window.WellSurvey.number(depth);
        const given = rawStyle?.toLowerCase();
        const style = given ? aliases.get(given) || given : "dashed";
        if (!name || !Number.isFinite(md) || md < 0 || !styles.has(style) || extra.length) {
          throw new Error(`Periksa nama, MD, dan gaya garis pada baris ${i + 1}.`);
        }
        return { name, md, style };
      });
      settings.markers = settings.markers.concat(markers);
      input.value = "";
      status.textContent = `${markers.length} baris marker ditambahkan.`;
      persist();
      renderMarkers();
      requestDraw();
    } catch (error) {
      status.textContent = error.message;
    }
  }

  function syncAxisFields() {
    const form = $("tp-axis-form");
    for (const key of axisKeys) {
      form.elements[key].value = settings.axes[key] ?? "";
      form.elements[key].disabled = !well?.survey;
    }
    form.querySelector('[type="submit"]').disabled = !well?.survey;
    $("tp-axis-reset").disabled = !well?.survey;
    $("tp-axis-status").textContent = "";
  }

  function axisBounds(auto, custom) {
    const result = { ...auto, ...custom };
    const x = result.xMax - result.xMin;
    const y = result.yMax - result.yMin;
    return Number.isFinite(x) && x > 0 && Number.isFinite(y) && y > 0 ? result : null;
  }

  function applyAxes(event) {
    event.preventDefault();
    if (!well?.survey) return;
    const form = event.currentTarget;
    const fields = axisKeys.map(key => [key, form.elements[key]]);
    const status = $("tp-axis-status");
    if (fields.some(([, input]) => input.validity.badInput)) {
      status.textContent = "Masukkan angka yang valid untuk batas sumbu.";
      return;
    }
    const axes = Object.fromEntries(fields.filter(([, input]) => input.value !== "")
      .map(([key, input]) => [key, input.valueAsNumber]));
    if (!axisBounds(plotData().auto, axes)) {
      status.textContent = "Minimum harus lebih kecil dari maksimum pada setiap sumbu, termasuk batas otomatis.";
      return;
    }
    settings.axes = axes;
    status.textContent = "";
    persist();
    requestDraw();
  }

  function clamp01(value) {
    return Math.min(1, Math.max(0, value));
  }

  function moveLegend(x, y) {
    settings.legend = { x: clamp01(x), y: clamp01(y) };
    positionLegend(legendFrame);
    requestDraw();
  }

  function bindLegend() {
    const handle = $("tp-legend-handle");
    handle.addEventListener("pointerdown", event => {
      if (event.button !== 0 || !legendFrame || legendDrag) return;
      legendDrag = { pointer: event.pointerId, x: event.clientX, y: event.clientY, from: settings.legend };
      handle.setPointerCapture(event.pointerId);
    });
    handle.addEventListener("pointermove", event => {
      if (event.pointerId !== legendDrag?.pointer || !legendFrame) return;
      moveLegend(legendDrag.from.x + (event.clientX - legendDrag.x) / legendFrame.travelX,
        legendDrag.from.y + (event.clientY - legendDrag.y) / legendFrame.travelY);
    });
    handle.addEventListener("lostpointercapture", event => {
      if (event.pointerId !== legendDrag?.pointer) return;
      const changed = settings.legend !== legendDrag.from;
      legendDrag = null;
      if (changed) persist();
    });
    handle.addEventListener("keydown", event => {
      const direction = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key];
      if (!direction || !legendFrame) return;
      event.preventDefault();
      const step = event.shiftKey ? 24 : 8;
      moveLegend(settings.legend.x + direction[0] * step / legendFrame.travelX,
        settings.legend.y + direction[1] * step / legendFrame.travelY);
      persist();
    });
  }

  function legendPosition(frame) {
    return { x: frame.left + settings.legend.x * frame.travelX, y: frame.top + settings.legend.y * frame.travelY };
  }

  function positionLegend(frame) {
    const handle = $("tp-legend-handle");
    handle.hidden = !frame;
    if (!frame) return;
    const { x, y } = legendPosition(frame);
    Object.assign(handle.style, { left: x + "px", top: y + "px", width: frame.w + "px", height: frame.h + "px" });
  }

  function setExportButtons(enabled) {
    $("tp-copy-image").disabled = $("tp-download-image").disabled = !enabled || exportBusy;
  }

  function exportCanvas() {
    const chart = plotData();
    const w = $("tp-chart").clientWidth;
    const header = 55;
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(w * 2);
    canvas.height = Math.round((chart.h + header) * 2);
    const ctx = canvas.getContext("2d");
    ctx.scale(2, 2);
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, w, chart.h + header);
    ctx.font = '700 18px "Segoe UI", Arial, sans-serif';
    ctx.fillStyle = color.text;
    ctx.textBaseline = "middle";
    ctx.fillText(`${well.name || "Sumur"} · Well Trajectory Profile`, 24, 23, w - 48);
    text(ctx, `TD MD ${fmt(chart.end.md)} ft  ·  TD TVD ${fmt(chart.end.tvd)} ft`, 24, 44);
    ctx.translate(0, header);
    paintPlot(ctx, chart, w);
    return canvas;
  }

  async function exportImage(copy) {
    if (!well?.survey || exportBusy) return;
    const id = well.id;
    const filename = (well.name || "well").trim().replace(/[\\/:*?"<>|\x00-\x1f]/g, "-") || "well";
    const status = $("tp-export-status");
    exportBusy = true;
    status.textContent = "";
    setExportButtons(true);
    try {
      if (copy && (!navigator.clipboard?.write || !window.ClipboardItem)) throw new Error("Clipboard unavailable");
      const canvas = exportCanvas();
      const png = new Promise((resolve, reject) => canvas.toBlob(
        blob => blob ? resolve(blob) : reject(new Error("PNG encoding failed")), "image/png"));
      if (copy) {
        // Pass the PNG promise so clipboard permission is requested during the click.
        await Promise.all([png, navigator.clipboard.write([new ClipboardItem({ "image/png": png })])]);
      } else {
        const url = URL.createObjectURL(await png);
        const link = document.createElement("a");
        link.href = url;
        link.download = `${filename}-trajectory-profile.png`;
        document.body.append(link);
        try {
          link.click();
        } finally {
          link.remove();
          setTimeout(() => URL.revokeObjectURL(url), 2500);
        }
      }
      if (well?.id === id) status.textContent = copy ? "Gambar disalin." : "Unduhan PNG dimulai.";
    } catch {
      if (well?.id === id) status.textContent = copy ? "Gambar tidak dapat disalin. Gunakan Download PNG." : "PNG tidak dapat dibuat.";
    } finally {
      exportBusy = false;
      setExportButtons(!!well?.survey);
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

  function line(ctx, points, stroke, width = 1, dash = []) {
    ctx.beginPath();
    points.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
    ctx.lineWidth = width;
    ctx.strokeStyle = stroke;
    ctx.setLineDash(dash);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  function text(ctx, value, x, y, fill = color.muted, size = 12, align = "left", weight = 400) {
    ctx.fillStyle = fill;
    ctx.font = `${weight} ${size}px "Segoe UI", Arial, sans-serif`;
    ctx.textAlign = align;
    ctx.textBaseline = "middle";
    ctx.fillText(value, x, y);
  }

  function tickStep(span, target) {
    const raw = Math.max(span / target, Number.MIN_VALUE);
    const unit = 10 ** Math.floor(Math.log10(raw));
    return ([1, 2, 2.5, 5, 10].find(value => value >= raw / unit) || 10) * unit || raw;
  }

  function ticks(min, max, target) {
    const step = tickStep(max - min, target);
    const first = Math.ceil(min / step) * step;
    const labels = [min];
    for (let i = 0; i <= target + 1; i += 1) {
      const value = first + i * step;
      if (value >= max) break;
      if (value - min > step * 0.48 && max - value > step * 0.48) labels.push(value);
    }
    labels.push(max);
    return labels;
  }

  function tickFormat(span) {
    if (span < 1e-8) return value => value.toExponential(3);
    const places = Math.min(12, Math.max(2, 2 - Math.floor(Math.log10(span))));
    const formatter = new Intl.NumberFormat("en-US", { maximumFractionDigits: places });
    return value => formatter.format(Object.is(value, -0) ? 0 : value);
  }

  function labelPositions(items, top, bottom, spacing) {
    const gap = Math.min(spacing, (bottom - top - 16) / Math.max(items.length, 1));
    let next = top + 8;
    for (const item of items) {
      item.labelY = Math.max(next, item.py);
      next = item.labelY + gap;
    }
    next = bottom - 8;
    for (let i = items.length - 1; i >= 0; i -= 1) {
      items[i].labelY = Math.min(next, items[i].labelY);
      next = items[i].labelY - gap;
    }
  }

  function paintShoe(ctx, tag, points, project, x, y) {
    const before = window.WellSurvey.pointAt(points, Math.max(0, tag.md - 5));
    const after = window.WellSurvey.pointAt(points, Math.min(points.at(-1).md, tag.md + 5));
    const dx = x(project(after)) - x(project(before));
    const dy = y(after.tvd) - y(before.tvd);
    ctx.save();
    ctx.translate(tag.px, tag.py);
    ctx.rotate(Math.atan2(-dx, dy));
    for (const side of [-1, 1]) {
      line(ctx, [[side * 4, -13], [side * 4, 0], [side * 9, 0], [side * 4, -5]], color.shoe, 1.3);
    }
    ctx.restore();
  }

  function plotData() {
    const survey = window.WellSurvey;
    const points = well?.survey ? survey.model(well.survey) : null;
    const end = points?.at(-1);
    if (!end) return { h: 330, outside: 0 };
    const section = survey.section(points);
    const linked = (source?.formations || []).filter(item => !settings.hiddenFormations.includes(item.id));
    const manual = settings.markers.filter(item => item.name.trim() && item.md != null);
    const annotations = [
      ...linked.map(item => ({ ...item, kind: "formation" })),
      ...manual.map(item => ({ ...item, kind: "marker" })),
      ...(settings.showCasing ? (well?.casings || []).filter(item => item.name.trim() && item.md != null)
        .map(item => ({ ...item, kind: "shoe" })) : [])
    ];
    let outside = 0;
    const tags = annotations.flatMap(item => {
      const md = Math.abs(item.md - end.md) < 1e-8 ? end.md : item.md;
      const point = survey.pointAt(points, md);
      if (point) return [{ ...item, md, point }];
      outside += 1;
      return [];
    });
    const h = Math.max(490, Math.min(1000, tags.length * 17 + 125));
    const path = survey.path(points);
    const bounds = path.reduce((span, point) => {
      const vs = section.project(point);
      span.minX = Math.min(span.minX, vs);
      span.maxX = Math.max(span.maxX, vs);
      span.minY = Math.min(span.minY, point.tvd);
      span.maxY = Math.max(span.maxY, point.tvd);
      return span;
    }, { minX: 0, maxX: 0, minY: 0, maxY: 1 });
    const xs = tickStep(Math.max(bounds.maxX - bounds.minX, 500), 5);
    const ys = tickStep(bounds.maxY - bounds.minY, 7);
    const auto = {
      xMin: Math.floor(bounds.minX / xs) * xs - 2 * xs,
      xMax: Math.ceil(bounds.maxX / xs) * xs + 2 * xs,
      yMin: Math.floor(bounds.minY / ys) * ys,
      yMax: Math.ceil(bounds.maxY / ys) * ys
    };
    return { h, outside, end, section, path, points, tags, auto };
  }

  function draw() {
    const canvas = $("tp-chart");
    const w = canvas.clientWidth;
    if (!w) return;
    const chart = plotData();
    const { h, end, section, outside } = chart;
    $("tp-title").textContent = well ? `${well.name || "Sumur"} · Well Trajectory Profile` : "Well Trajectory Profile";
    $("tp-td-md").textContent = end ? `${fmt(end.md)} ft` : "—";
    $("tp-td-tvd").textContent = end ? `${fmt(end.tvd)} ft` : "—";
    $("tp-azimuth").textContent = section ? `${fmt(section.azimuth)}°` : "—";
    $("tp-range-status").textContent = outside ? `${outside} label di luar cakupan survei.` : "";
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    canvas.style.height = h + "px";
    canvas.width = Math.round(w * ratio);
    canvas.height = Math.round(h * ratio);
    const ctx = canvas.getContext("2d");
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    legendFrame = paintPlot(ctx, chart, w);
    positionLegend(legendFrame);
    setExportButtons(!!legendFrame);
  }

  function paintPlot(ctx, chart, w) {
    const { h, end, points, section, tags, path, auto } = chart;
    if (!end) {
      text(ctx, "Tambahkan survei pada sumur ini untuk menampilkan profil.", w / 2, h / 2, color.muted, 13, "center");
      return null;
    }
    const { project, azimuth } = section;
    const limits = axisBounds(auto, settings.axes) || axisBounds(auto, {});
    if (!limits) {
      text(ctx, "Batas sumbu tidak dapat ditampilkan.", w / 2, h / 2, color.muted, 13, "center");
      return null;
    }
    const { xMin: xmin, xMax: xmax, yMin: ymin, yMax: ymax } = limits;
    const left = 66, right = w - 28, top = 23, bottom = h - 61;
    const x = value => left + (value - xmin) / (xmax - xmin) * (right - left);
    const y = value => top + (value - ymin) / (ymax - ymin) * (bottom - top);
    line(ctx, [[left, top], [left, bottom], [right, bottom]], "#23415f", 1.4);
    const formatX = tickFormat(xmax - xmin), formatY = tickFormat(ymax - ymin);
    for (const value of ticks(xmin, xmax, 7)) {
      const px = x(value);
      line(ctx, [[px, bottom], [px, bottom + 5]], color.muted);
      text(ctx, formatX(value), px, bottom + 16, color.muted, 11, "center");
    }
    for (const value of ticks(ymin, ymax, 7)) {
      const py = y(value);
      line(ctx, [[left - 5, py], [left, py]], color.muted);
      text(ctx, formatY(value), left - 9, py, color.muted, 11, "right");
    }
    text(ctx, `Vertical section at ${fmt(azimuth)}° (ft)`, (left + right) / 2, bottom + 39, color.text, 12, "center", 700);
    ctx.save();
    ctx.translate(14, (top + bottom) / 2);
    ctx.rotate(-Math.PI / 2);
    text(ctx, "True vertical depth · TVD (ft)", 0, 0, color.text, 12, "center", 700);
    ctx.restore();

    ctx.save();
    ctx.beginPath();
    ctx.rect(left, top, right - left, bottom - top);
    ctx.clip();
    const positioned = tags.map(tag => ({ ...tag, px: x(project(tag.point)), py: y(tag.point.tvd) }))
      .filter(tag => tag.py >= top && tag.py <= bottom && (tag.kind !== "shoe" || tag.px >= left && tag.px <= right))
      .sort((a, b) => a.py - b.py);
    const horizons = positioned.filter(tag => tag.kind !== "shoe");
    const shoes = positioned.filter(tag => tag.kind === "shoe");
    for (const tag of horizons) {
      line(ctx, [[left + 1, tag.py], [right, tag.py]], color[tag.kind], 1,
        tag.kind === "marker" ? styles.get(tag.style)[1] : []);
    }
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    line(ctx, path.map(point => [x(project(point)), y(point.tvd)]), color.path, 2.6);
    labelPositions(horizons, top, bottom, 17);
    for (const tag of horizons) {
      const label = tag.name.length > 24 ? tag.name.slice(0, 22) + "…" : tag.name;
      ctx.font = '650 11px "Segoe UI", Arial, sans-serif';
      const width = ctx.measureText(label).width + 12;
      if (Math.abs(tag.labelY - tag.py) > 3) {
        line(ctx, [[left + 7, tag.py], [left + 14, tag.labelY]], color[tag.kind], 1);
      }
      ctx.fillStyle = "#fff";
      ctx.fillRect(left + 10, tag.labelY - 7, width, 14);
      text(ctx, label, left + 15, tag.labelY, color[tag.kind], 11, "left", 650);
    }
    labelPositions(shoes, top, bottom, 19);
    for (const tag of shoes) {
      const name = tag.name.length > 22 ? tag.name.slice(0, 20) + "…" : tag.name;
      const label = `${name} · ${fmt(tag.md)} MD / ${fmt(tag.point.tvd)} TVD`;
      ctx.font = '700 11px "Segoe UI", Arial, sans-serif';
      const width = ctx.measureText(label).width + 10;
      const labelX = Math.max(left + 7, Math.min(tag.px + 31, right - width - 4));
      line(ctx, [[tag.px + 9, tag.py], [labelX - 5, tag.py], [labelX - 2, tag.labelY]], color.shoe, 1, [3, 3]);
      ctx.fillStyle = "#fff";
      ctx.fillRect(labelX, tag.labelY - 8, width, 16);
      text(ctx, label, labelX + 4, tag.labelY, color.shoe, 11, "left", 700);
      paintShoe(ctx, tag, points, project, x, y);
    }
    const endX = x(project(end)), endY = y(end.tvd);
    if (endX >= left && endX <= right && endY >= top && endY <= bottom) {
      text(ctx, "TD", endX - 7, Math.min(bottom - 7, endY + 13), color.path, 11, "right", 700);
    }
    ctx.restore();
    const frame = { left: left + 8, top: top + 8, w: 157, h: 105,
      travelX: right - left - 157 - 16, travelY: bottom - top - 105 - 16 };
    paintLegend(ctx, frame);
    return frame;
  }

  function paintLegend(ctx, frame) {
    const { x, y } = legendPosition(frame);
    ctx.fillStyle = "rgba(255,255,255,0.96)";
    ctx.fillRect(x, y, frame.w, frame.h);
    ctx.lineWidth = 1;
    ctx.strokeStyle = "#c9d7e4";
    ctx.strokeRect(x + 0.5, y + 0.5, frame.w - 1, frame.h - 1);
    text(ctx, "Legenda", x + 9, y + 12, color.text, 11, "left", 700);
    const entries = [
      ["Trajektori", color.path, 2.4, []],
      ["Casing shoe", color.shoe, 1.3, []],
      ["Top formasi tertaut", color.formation, 1, []],
      ["Marker manual", color.marker, 1, [5, 3]]
    ];
    entries.forEach(([label, ink, width, dash], i) => {
      const rowY = y + 31 + i * 19;
      if (i === 1) {
        for (const side of [-1, 1]) {
          const center = x + 18;
          line(ctx, [[center + side * 2, rowY - 5], [center + side * 2, rowY + 4],
            [center + side * 5, rowY + 4], [center + side * 2, rowY + 1]], ink, width);
        }
      } else line(ctx, [[x + 9, rowY], [x + 27, rowY]], ink, width, dash);
      text(ctx, label, x + 34, rowY, color.muted, 11);
    });
  }

  window.WellTrajectoryProfile = { refresh };
})();
