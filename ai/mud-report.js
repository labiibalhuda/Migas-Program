(function () {
  "use strict";

  const width = 1140;
  const margin = 26;
  const resultsLeft = 529;
  const navy = "#153451";
  const ink = "#1c3449";
  const muted = "#4b6176";
  const rule = "#d9e5ee";
  const teal = "#12766d";
  const amber = "#805521";
  const font = '"Segoe UI", Arial, sans-serif';
  const number = new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 });
  const lithology = id => window.Lithology.TYPES.find(type => type.id === id)?.label || "";
  const depth = value => Number.isFinite(value) && value >= 0;
  const hex = value => /^#[0-9a-f]{6}$/i.test(value) ? value : "#8da5b8";

  function style(ctx, size, weight = 400) {
    ctx.font = `${weight} ${size}px ${font}`;
  }

  function text(ctx, value, x, y, options = {}) {
    style(ctx, options.size || 13, options.weight);
    ctx.fillStyle = options.color || ink;
    ctx.textAlign = options.align || "left";
    ctx.textBaseline = "top";
    if (options.maxWidth) ctx.fillText(value, x, y, options.maxWidth);
    else ctx.fillText(value, x, y);
  }

  function lines(ctx, value, maxWidth, size = 13, weight = 400) {
    style(ctx, size, weight);
    return String(value || "").trim().split(/\r?\n/).flatMap(paragraph => {
      const result = [];
      let line = "";
      for (const word of paragraph.split(/\s+/).filter(Boolean)) {
        const next = line ? `${line} ${word}` : word;
        if (ctx.measureText(next).width <= maxWidth) {
          line = next;
          continue;
        }
        if (line) result.push(line);
        line = "";
        for (const letter of word) {
          if (line && ctx.measureText(line + letter).width > maxWidth) {
            result.push(line);
            line = "";
          }
          line += letter;
        }
      }
      if (line || !result.length) result.push(line);
      return result;
    });
  }

  function rect(ctx, x, y, w, h, fill) {
    ctx.fillStyle = fill;
    ctx.fillRect(x, y, w, h);
  }

  function stroke(ctx, points, color, weight = 1) {
    ctx.beginPath();
    points.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
    ctx.strokeStyle = color;
    ctx.lineWidth = weight;
    ctx.stroke();
  }

  function paragraph(ctx, values, x, y, options, step = 18) {
    values.forEach((value, i) => text(ctx, value, x, y + i * step, options));
  }

  function fmtDepth(value) {
    return depth(value) ? number.format(value) : "—";
  }

  function sectionRange(section, unit) {
    return ["Tvd", "Md"].filter(key => depth(section["top" + key]) || depth(section["base" + key]))
      .map(key => `${fmtDepth(section["top" + key])}–${fmtDepth(section["base" + key])} ${unit} ${key.toUpperCase()}`).join("  ·  ");
  }

  function plan(ctx, draft) {
    const title = lines(ctx, draft.wellName + " · Usulan lumpur drilling", width - 2 * margin, 26, 750);
    const summary = draft.text ? lines(ctx, draft.text, width - 2 * margin - 20) : [];
    const report = draft.reportData || {};
    const formations = Array.isArray(report.formations) ? report.formations.filter(row => row && typeof row === "object") : [];
    const casings = Array.isArray(report.casings) ? report.casings.filter(row => row && typeof row === "object") : [];
    const resultsWidth = width - margin - resultsLeft;
    const contentWidth = resultsWidth - 36;
    const rows = draft.sections.map(section => {
      const heading = lines(ctx, section.section || "Seksi lubang", contentWidth, 16, 700);
      const pieces = [
        ["Risiko & bahaya", section.hazards.join(" · ") || "Tidak tercatat pada data yang dianalisis.", amber],
        ["Sistem lumpur", section.system || "Belum tersedia.", teal],
        ["Properti disarankan", section.properties.map(property =>
          [property.name, property.value].filter(Boolean).join(" · ") + (property.note ? ` (${property.note})` : "")).join("\n") || "Belum tersedia.", navy],
        ["Kinerja lumpur historis", section.mudPerformance, navy],
        ["Dasar usulan", section.justification, navy]
      ].filter(([, value]) => value).map(([label, value, color]) => ({
        label, color, lines: lines(ctx, value, contentWidth)
      }));
      const range = sectionRange(section, draft.unit);
      const h = 30 + heading.length * 21 + (range ? 18 : 0) +
        pieces.reduce((sum, piece) => sum + 25 + piece.lines.length * 18, 0);
      return { heading, range, pieces, h };
    });
    const meta = draft.analysisMeta || {};
    const coverage = `${rows.length} seksi · ${Number(meta.offsetWellCount) || 0} sumur offset · ${Number(meta.totalMudSamples) || 0} sampel lumpur`;
    const source = report.source ? lines(ctx, "Sumber formasi · " + report.source, width - 2 * margin) : [];
    const header = 26 + title.length * 34 + source.length * 18 + 23 + (summary.length ? summary.length * 18 + 23 : 7);
    const tracks = Math.max(394, formations.length * 28 + 20, casings.length * 28 + 20);
    const body = Math.max(tracks, rows.reduce((sum, row) => sum + row.h + 10, 0));
    return { title, summary, coverage, source, header, body, rows, formations, casings, unit: draft.unit,
      sectionData: draft.sections, report, h: header + body + 85, demo: report.demo || draft.text.startsWith("[DEMO") };
  }

  function placeLabels(tags, min, max, gap) {
    const spacing = Math.min(gap, (max - min) / Math.max(tags.length, 1));
    let next = min;
    for (const tag of tags) {
      tag.labelY = Math.max(next, tag.y - 7);
      next = tag.labelY + spacing;
    }
    next = max;
    for (let i = tags.length - 1; i >= 0; i -= 1) {
      tags[i].labelY = Math.min(tags[i].labelY, next);
      next = tags[i].labelY - spacing;
    }
  }

  function paintTracks(ctx, layout, top, bottom) {
    const { report, formations, casings, sectionData, unit } = layout;
    const values = key => [
      report["td" + key], ...casings.map(c => c["shoe" + key]),
      ...formations.flatMap(f => [f["top" + key], f["base" + key]]),
      ...sectionData.flatMap(s => [s["top" + key], s["base" + key]])
    ].filter(depth);
    const tvd = values("Tvd");
    const key = tvd.some(value => value > 0) ? "Tvd" : "Md";
    const data = key === "Tvd" ? tvd : values(key);
    const max = data.reduce((maximum, value) => Math.max(maximum, value), 0);
    const rail = 104, formationEdge = 329, casingEdge = resultsLeft - 12;
    rect(ctx, margin, top - 30, casingEdge - margin, 30, navy);
    text(ctx, `${key.toUpperCase()} (${unit})`, margin + 9, top - 21, { color: "#fff", weight: 700, size: 12 });
    text(ctx, "Formasi / Litologi", rail + 10, top - 21, { color: "#fff", weight: 700, size: 12 });
    text(ctx, "Casing target", formationEdge + 9, top - 21, { color: "#fff", weight: 700, size: 12 });
    if (!max) {
      text(ctx, "Data kedalaman belum tersedia.", margin + 9, top + 18, { color: muted });
      return;
    }
    const stepPower = 10 ** Math.floor(Math.log10(max / 7));
    const step = ([1, 2, 2.5, 5, 10].find(n => n * stepPower >= max / 7) || 10) * stepPower;
    const scaleMax = Math.ceil(max / step) * step;
    const y = value => top + value / scaleMax * (bottom - top);
    rect(ctx, margin, top, casingEdge - margin, bottom - top, "#f7fafc");
    for (let i = 0; i <= Math.round(scaleMax / step); i += 1) {
      const value = i * step;
      const py = y(value);
      stroke(ctx, [[rail - 6, py], [casingEdge, py]], rule);
      text(ctx, fmtDepth(value), rail - 10, Math.max(top + 2, py - 7), { color: muted, align: "right", size: 11 });
    }
    [rail, formationEdge, casingEdge].forEach(x => stroke(ctx, [[x, top], [x, bottom]], rule));
    const formTags = [];
    formations.forEach(f => {
      const start = f["top" + key];
      const end = f["base" + key];
      if (depth(start) && depth(end) && end > start) {
        const bandTop = y(start);
        const bandHeight = Math.max(1, y(end) - bandTop);
        window.Lithology.drawSwatch(ctx, rail + 10, bandTop, 24, bandHeight, f.lithology, hex(f.color), f.lithology ? "both" : "color");
        formTags.push({ name: String(f.name || "Formasi"), lithology: lithology(f.lithology), y: bandTop + bandHeight / 2 });
      } else if (depth(start)) {
        const py = y(start);
        stroke(ctx, [[rail + 10, py], [rail + 34, py]], hex(f.color), 2);
        formTags.push({ name: String(f.name || "Formasi"), lithology: lithology(f.lithology), y: py });
      }
    });
    formTags.sort((a, b) => a.y - b.y);
    placeLabels(formTags, top + 3, bottom - 27, 28);
    formTags.forEach(tag => {
      stroke(ctx, [[rail + 35, tag.y], [rail + 46, tag.labelY + 7]], "#9aafc2");
      text(ctx, tag.name, rail + 49, tag.labelY, { weight: 700, size: 12, maxWidth: formationEdge - rail - 56 });
      if (tag.lithology) text(ctx, tag.lithology, rail + 49, tag.labelY + 14, { color: muted, size: 11, maxWidth: formationEdge - rail - 56 });
    });
    const shoes = casings.filter(c => depth(c["shoe" + key])).sort((a, b) => b["shoe" + key] - a["shoe" + key]);
    const center = formationEdge + 32;
    const shoeTags = shoes.map((c, i) => {
      const py = y(c["shoe" + key]);
      const separation = 4 + 23 * i / Math.max(1, shoes.length - 1);
      for (const side of [-1, 1]) {
        const x = center + side * separation;
        const start = c.kind === "liner" ?
          (key === "Tvd" && depth(c.topTvd) && c.topTvd < c.shoeTvd ? y(c.topTvd) : Math.max(top, py - 7)) : top;
        if (c.style === "openhole" || c.style === "perforated") ctx.setLineDash([4, 3]);
        stroke(ctx, [[x, start], [x, py]], navy, 1.25);
        ctx.setLineDash([]);
        if (c.style !== "openhole") stroke(ctx, [[x, py], [x + side * 4, py], [x, py - 4]], navy, 1.25);
      }
      const range = [depth(c.shoeMd) ? fmtDepth(c.shoeMd) + " MD" : "", depth(c.shoeTvd) ? fmtDepth(c.shoeTvd) + " TVD" : ""]
        .filter(Boolean).join(" / ");
      return { name: String(c.name || "Casing"), range, y: py, x: center + separation + 5 };
    }).reverse();
    placeLabels(shoeTags, top + 3, bottom - 27, 28);
    shoeTags.forEach(tag => {
      const x = formationEdge + 70;
      stroke(ctx, [[tag.x, tag.y], [x - 5, tag.labelY + 8]], "#9aafc2");
      text(ctx, tag.name, x, tag.labelY, { weight: 700, size: 12, maxWidth: casingEdge - x - 6 });
      text(ctx, tag.range, x, tag.labelY + 14, { color: muted, size: 10, maxWidth: casingEdge - x - 6 });
    });
    if (!formTags.length) text(ctx, "Formasi belum tersedia", rail + 10, top + 12, { color: muted, size: 11 });
    if (!shoeTags.length) text(ctx, "Shoe belum tersedia", formationEdge + 10, top + 12, { color: muted, size: 11 });
  }

  function paint(ctx, layout) {
    const { title, source, coverage, summary, header, body, rows, h } = layout;
    rect(ctx, 0, 0, width, h, "#fff");
    rect(ctx, 0, 0, width, 5, navy);
    paragraph(ctx, title, margin, 22, { size: 26, weight: 750, color: navy }, 34);
    let y = 22 + title.length * 34;
    paragraph(ctx, source, margin, y, { color: muted });
    y += source.length * 18;
    text(ctx, coverage + (layout.demo ? "  ·  Mode Demo" : ""), margin, y, { size: 12, color: muted });
    if (summary.length) {
      y += 22;
      rect(ctx, margin, y, width - 2 * margin, summary.length * 18 + 14, "#edf5f7");
      rect(ctx, margin, y, 3, summary.length * 18 + 14, teal);
      paragraph(ctx, summary, margin + 12, y + 7, {});
    }
    const top = header + 30;
    paintTracks(ctx, layout, top, top + body - 10);
    const resultsWidth = width - margin - resultsLeft;
    rect(ctx, resultsLeft, header, resultsWidth, 30, navy);
    text(ctx, "Risiko & rekomendasi per seksi lubang", resultsLeft + 16, header + 8, { color: "#fff", weight: 700 });
    y = top;
    rows.forEach(row => {
      rect(ctx, resultsLeft, y, resultsWidth, row.h, "#f7fafc");
      rect(ctx, resultsLeft, y, 3, row.h, "#afc8d9");
      let rowY = y + 13;
      paragraph(ctx, row.heading, resultsLeft + 15, rowY, { size: 16, weight: 700, color: navy }, 21);
      rowY += row.heading.length * 21;
      if (row.range) {
        text(ctx, row.range, resultsLeft + 15, rowY, { size: 11, color: muted });
        rowY += 19;
      }
      row.pieces.forEach(piece => {
        text(ctx, piece.label, resultsLeft + 15, rowY + 4, { size: 12, weight: 700, color: piece.color });
        rowY += 21;
        paragraph(ctx, piece.lines, resultsLeft + 15, rowY, {});
        rowY += piece.lines.length * 18 + 4;
      });
      y += row.h + 10;
    });
    stroke(ctx, [[margin, h - 39], [width - margin, h - 39]], rule);
    text(ctx, "Usulan indikatif · Verifikasi terhadap program lumpur dan standar perusahaan.", margin, h - 29, { size: 11, color: muted });
  }

  function render(host, draft) {
    const toolbar = document.createElement("div");
    toolbar.className = "ai-mud-export";
    const status = document.createElement("p");
    status.className = "micro";
    status.setAttribute("role", "status");
    const scroll = document.createElement("div");
    scroll.className = "ai-mud-chart";
    scroll.tabIndex = 0;
    scroll.setAttribute("role", "region");
    scroll.setAttribute("aria-label", "Laporan usulan lumpur dengan formasi dan casing");
    const canvas = document.createElement("canvas");
    canvas.setAttribute("role", "img");
    canvas.setAttribute("aria-label", `Usulan lumpur untuk ${draft.wellName}. Versi teks tersedia di bawah gambar.`);
    scroll.append(canvas);
    host.replaceChildren(toolbar, scroll);
    const ctx = canvas.getContext("2d");
    const layout = plan(ctx, draft);
    const scale = Math.min(2, 8192 / Math.max(width, layout.h), Math.sqrt(16000000 / (width * layout.h)));
    canvas.width = Math.ceil(width * scale);
    canvas.height = Math.ceil(layout.h * scale);
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    paint(ctx, layout);
    const buttons = [true, false].map(copy => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = copy ? "btn ghost" : "btn";
      button.textContent = copy ? "Copy image" : "Download PNG";
      button.addEventListener("click", async () => {
        buttons.forEach(control => { control.disabled = true; });
        status.textContent = "";
        try {
          if (copy && (!navigator.clipboard?.write || !window.ClipboardItem)) throw new Error("Clipboard unavailable");
          const png = new Promise((resolve, reject) => canvas.toBlob(
            blob => blob ? resolve(blob) : reject(new Error("PNG encoding failed")), "image/png"));
          if (copy) {
            await Promise.all([png, navigator.clipboard.write([new ClipboardItem({ "image/png": png })])]);
          } else {
            const url = URL.createObjectURL(await png);
            const link = document.createElement("a");
            link.download = (draft.wellName.replace(/[\\/:*?"<>|\x00-\x1f]/g, "-") || "sumur") + "-mud-suggestion.png";
            link.href = url;
            document.body.append(link);
            try { link.click(); } finally {
              link.remove();
              setTimeout(() => URL.revokeObjectURL(url), 2500);
            }
          }
          status.textContent = copy ? "Gambar disalin." : "Unduhan PNG dimulai.";
        } catch {
          status.textContent = copy ? "Gambar tidak dapat disalin. Gunakan Download PNG." : "PNG tidak dapat dibuat.";
        } finally {
          buttons.forEach(control => { control.disabled = false; });
        }
      });
      return button;
    });
    toolbar.append(...buttons, status);
  }

  window.MigasMudReport = { render };
})();
