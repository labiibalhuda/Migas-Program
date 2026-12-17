(function () {
  "use strict";

  const panel = document.getElementById("panel-drill-string");
  if (!panel) return;

  const number = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 12 });
  const neutralNumber = new Intl.NumberFormat("id-ID", { minimumFractionDigits: 2, maximumFractionDigits: 12 });
  const tvdNumber = new Intl.NumberFormat("id-ID", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const missing = /^(?:|…|\.{3}|[-–—])$/;
  const knownColors = {
    "drill pipe": ["#155485", "#2d81bc", 13],
    "dc/hwdp": ["#075f5b", "#0c8781", 18],
    "motor/mwd": ["#89410d", "#f5a64c", 21]
  };
  const fields = ["tvd", "md", "group", "neutral"];
  const headings = ["TVD (ft)", "MD (ft)", "Group", "Neutral point (ft MD)"];
  const gridColumns = { tvd: 0, md: 1, group: 2, neutral: 3 };
  const blankRow = () => fields.map(() => "");
  const surveyHeadings = ["MD (ft)", "Inc (°)", "Azimuth (°)"];
  const blankSurveyRow = () => surveyHeadings.map(() => "");
  const storageKey = "migas-drill-string-wells-v1";
  const example = [
    ["", "0,00", "Drill Pipe", "1.444,30"],
    ["", "1.300,00", "DC/HWDP", ""],
    ["", "1.900,00", "Drill Pipe", ""],
    ["", "3.900,00", "Motor/MWD", ""],
    ["", "3.987,49", "Motor/MWD", ""]
  ];

  panel.innerHTML = `
    <section class="tp-card drill-string-input">
      <section class="drill-string-well-controls" aria-labelledby="drill-string-well-heading">
        <h2 id="drill-string-well-heading">Sumur BHA</h2>
        <div class="drill-string-well-fields">
          <label>Sumur aktif <select id="drill-string-well"></select></label>
          <label>Nama sumur <input id="drill-string-well-name" type="text" autocomplete="off" spellcheck="false"></label>
        </div>
        <div class="drill-string-buttons">
          <button type="button" class="btn ghost" id="drill-string-add-well">Tambah sumur</button>
          <button type="button" class="btn ghost" id="drill-string-duplicate-well">Duplikat sumur</button>
        </div>
      </section>
      <section class="drill-string-well-controls" aria-labelledby="drill-string-survey-heading">
        <h2 id="drill-string-survey-heading">Survei trajektori</h2>
        <label>Sumber survei <select id="drill-string-survey"></select></label>
        <label>Unggah survei Excel atau CSV
          <input type="file" id="drill-string-survey-file" accept=".csv,.tsv,.txt,.xls,.xlsx">
        </label>
        <details class="drill-string-manual-survey">
          <summary>Isi tabel survei</summary>
          <p class="micro" id="drill-string-survey-grid-hint">Isi langsung atau tempel sel dari Excel. Mulai dari MD 0 ft dan isi hingga MD terakhir BHA.</p>
          <div class="drill-string-grid-scroll">
            <table class="drill-string-grid drill-string-survey-grid" aria-label="Tabel survei trajektori" aria-describedby="drill-string-survey-grid-hint">
              <thead><tr>
                <th scope="col">#</th>
                <th scope="col">MD <span>(ft)</span></th>
                <th scope="col">Inc <span>(°)</span></th>
                <th scope="col">Azimuth <span>(°)</span></th>
                <th scope="col"><span class="drill-string-visually-hidden">Hapus baris</span></th>
              </tr></thead>
              <tbody id="drill-string-survey-rows"></tbody>
            </table>
          </div>
          <div class="drill-string-buttons drill-string-survey-buttons">
            <button type="button" class="btn ghost" id="drill-string-survey-add">Tambah baris</button>
            <button type="button" class="btn" id="drill-string-survey-apply">Terapkan survei</button>
          </div>
          <p class="status drill-string-status" id="drill-string-survey-grid-status" role="status"></p>
        </details>
        <p class="micro">Kolom survei: MD (ft), Inc dan Azi (°). Pilih sumur untuk memakai survei dari Casing Setting Depth.</p>
        <p class="status drill-string-status" id="drill-string-survey-status" role="status"></p>
      </section>
      <h2>Data rangkaian</h2>
      <p class="micro" id="drill-string-hint">Isi sel langsung atau salin blok dari Excel, pilih sel awal, lalu tempel. TVD dan titik netral opsional.</p>
      <div class="drill-string-grid-scroll">
        <table class="drill-string-grid" aria-label="Data rangkaian" aria-describedby="drill-string-hint">
          <thead>
            <tr>
              <th scope="col">#</th>
              <th scope="col">TVD <span>(ft)</span></th>
              <th scope="col">MD <span>(ft)</span></th>
              <th scope="col">Group</th>
              <th scope="col">Neutral point <span>(ft MD)</span></th>
              <th scope="col"><span class="drill-string-visually-hidden">Hapus baris</span></th>
            </tr>
          </thead>
          <tbody id="drill-string-rows"></tbody>
        </table>
      </div>
      <div class="drill-string-grid-tools">
        <div class="drill-string-buttons">
          <button type="button" class="btn ghost" id="drill-string-add">Tambah baris</button>
          <button type="button" class="btn ghost drill-string-clear" id="drill-string-clear">Hapus semua baris</button>
        </div>
        <label for="drill-string-number-format">Format angka
        <select id="drill-string-number-format">
          <option value="auto">Otomatis</option>
          <option value="id">Indonesia (1.234,56)</option>
          <option value="en">Internasional (1,234.56)</option>
        </select>
        </label>
      </div>
      <div class="drill-string-buttons">
        <button type="button" class="btn" id="drill-string-process">Proses tabel</button>
        <button type="button" class="btn ghost" id="drill-string-example">Isi contoh</button>
      </div>
      <p class="status drill-string-status" id="drill-string-status" role="status"></p>
    </section>
    <section class="tp-card tp-figure drill-string-figure">
      <header class="tp-heading">
        <h2>Pratinjau diagram</h2>
        <div class="drill-string-buttons">
          <label class="drill-string-mode" for="drill-string-mode" hidden>Mode
            <select id="drill-string-mode">
              <option value="md">Skema MD</option>
              <option value="md-vertical">MD Vertikal</option>
              <option value="tvd" disabled>Profil TVD</option>
              <option value="trajectory" disabled>Profil Trajektori</option>
            </select>
          </label>
          <button type="button" class="btn ghost" id="drill-string-download" disabled>Unduh PNG</button>
        </div>
      </header>
      <p class="micro drill-string-mode-note" id="drill-string-mode-note" role="status" hidden></p>
      <p class="drill-string-empty" id="drill-string-empty">Isi tabel, lalu pilih Proses tabel untuk menggambar lintasan.</p>
      <div class="drill-string-viewport" id="drill-string-viewport" hidden>
        <canvas id="drill-string-canvas" role="img" aria-label="Diagram rangkaian bor"></canvas>
      </div>
    </section>`;

  const get = id => document.getElementById("drill-string-" + id);
  const grid = get("rows");
  const wellSelect = get("well");
  const wellName = get("well-name");
  const surveySelect = get("survey");
  const surveyFile = get("survey-file");
  const surveyGrid = get("survey-rows");
  const mode = get("mode");
  const numberFormat = get("number-format");
  const output = get("canvas");
  let diagram = null;
  let rendering = null;
  let trajectory = null;
  let wells = [];
  let well;
  let activeWellIndex = 0;
  let previewTimer;
  let saveTimer;

  const ambiguousNumber = /^[+-]?[1-9]\d{0,2}[.,]\d{3}$/;

  function normalizedNumber(raw) {
    return raw.normalize("NFKC").replace(/−/g, "-")
      .replace(/\s*(?:ft\.?|feet|foot|['′])(?:[\s-]*(?:md|tvd))?$/i, "").trim()
      .replace(/[’']/g, " ");
  }

  function inferNumberFormat(entries, column) {
    const formats = new Set();
    for (const { cells } of entries) {
      const value = normalizedNumber(cells[column] ?? "").replace(/^[+-]/, "");
      if (ambiguousNumber.test(value)) continue;
      if (/^(?:\d{1,3}(?:,\d{3})+\.\d+|\d{1,3}(?:,\d{3}){2,})$/.test(value)) formats.add("en");
      else if (/^(?:\d{1,3}(?:\.\d{3})+,\d+|\d{1,3}(?:\.\d{3}){2,})$/.test(value)) formats.add("id");
      else {
        const decimal = /^(?:\d*|\d{1,3}(?: \d{3})+)([.,])\d+$/.exec(value);
        if (decimal) formats.add(decimal[1] === "," ? "id" : "en");
      }
      if (formats.size > 1) return "auto";
    }
    return formats.values().next().value ?? "auto";
  }

  function parseNumber(raw, line, column, label, format) {
    const location = `Baris ${line}, kolom ${column} (${label})`;
    let value = normalizedNumber(raw);
    if (/^[+-]?\d{1,3}(?: \d{3})+(?:[.,]\d+)?$/.test(value)) {
      value = value.replace(/ /g, "").replace(",", ".");
    } else if (/^[+-]?\d{1,3}(?:,\d{3})+\.\d+$/.test(value)) {
      value = value.replace(/,/g, "");
    } else if (/^[+-]?\d{1,3}(?:\.\d{3})+,\d+$/.test(value)) {
      value = value.replace(/\./g, "").replace(",", ".");
    } else if (ambiguousNumber.test(value)) {
      if (format === "auto") {
        throw new Error(`${location}: “${raw}” ambigu. Pilih Format angka sesuai sumber atau tulis angka lengkap, misalnya 1377 atau 1.377,00.`);
      }
      const grouping = format === "id" ? "." : ",";
      value = value.includes(grouping) ? value.replace(grouping, "") : value.replace(",", ".");
    } else if (/^[+-]?\d{1,3}([.,])\d{3}(?:\1\d{3})+$/.test(value)) {
      value = value.replace(/[.,]/g, "");
    } else if (/^[+-]?(?:\d+(?:[.,]\d+)?|[.,]\d+)$/.test(value)) {
      value = value.replace(",", ".");
    } else {
      throw new Error(`${location}: masukkan angka yang valid.`);
    }
    const parsed = Number(value);
    if (!Number.isFinite(parsed)) throw new Error(`${location}: angka di luar rentang yang didukung.`);
    return { value: parsed, decimals: value.split(".")[1]?.length ?? null };
  }

  function readTabSeparated(text, keepBlankRows = false) {
    const rows = [];
    let cells = [];
    let cell = "";
    let quoted = false;
    let line = 1;
    let startLine = 1;
    for (let i = 0; i <= text.length; i++) {
      const char = text[i] ?? "\n";
      if (char === '"' && quoted && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (char === '"' && (quoted || !cell.length)) {
        quoted = !quoted;
      } else if (!quoted && (char === "\t" || char === "\n")) {
        cells.push(cell.trim());
        cell = "";
        if (char === "\n") {
          if (keepBlankRows || cells.some(Boolean)) rows.push({ cells, line: startLine });
          cells = [];
          startLine = line + 1;
        }
      } else {
        cell += char;
      }
      if (char === "\n") line++;
    }
    if (quoted) throw new Error(`Baris ${startLine}: tanda kutip sel Excel belum ditutup.`);
    while (rows.length && !rows.at(-1).cells.some(Boolean)) rows.pop();
    return rows;
  }

  function identifyColumn(cell) {
    const name = cell.normalize("NFKC").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
    const tokens = name.split(" ");
    const metric = tokens.some(word => /^(?:m|meter|meters|metre|metres|mmd|mtvd)$/.test(word));
    const label = tokens.filter(word => !/^(?:ft|foot|feet|kaki|m|meter|meters|metre|metres)$/.test(word)).join(" ");
    let key = "";
    if (/^(?:tvd(?: tvd)?|fttvd|mtvd|tvdft|tvd (?:depth|vertikal)|true vertical depth(?: tvd)?|kedalaman vertikal(?: tvd)?)$/.test(label)) key = "tvd";
    if (/^(?:md(?: md)?|ftmd|mmd|mdft|depth(?: md)?|md depth|measured depth(?: md)?|kedalaman md)$/.test(label)) key = "md";
    if (/^(?:group(?: name)?|component(?: group)?|komponen|grup)$/.test(label)) key = "group";
    if (/^(?:neutral point(?: md)?|neutral point depth(?: md)?|titik netral(?: md)?)$/.test(label)) key = "neutral";
    return { key, metric };
  }

  function tableColumns(entry, requireCore = true) {
    const { cells, line } = entry;
    const header = cells.map(identifyColumn);
    const named = header.some(column => column.key) &&
      !cells.slice(0, 2).some(value => /^\s*[+-]?(?:\d|[.,]\d)/.test(value));
    if (!named) {
      const first = cells;
      const hasTvd = first.slice(3).some(Boolean) || (first.length >= 3 &&
        /^[+−-]?[\d.,\s]+(?:ft\.?)?$/i.test(first[1]) && /\d/.test(first[1]) && Boolean(first[2]));
      return { named, md: hasTvd ? 1 : 0, tvd: hasTvd ? 0 : -1, group: hasTvd ? 2 : 1, neutral: hasTvd ? 3 : 2 };
    }
    const columns = { named, md: -1, tvd: -1, group: -1, neutral: -1 };
    header.forEach(({ key, metric }, index) => {
      if (!cells[index]) return;
      if (!key) throw new Error(`Baris ${line}, kolom ${index + 1}: header “${cells[index]}” tidak dikenali. Gunakan TVD (ft), Depth (ft-MD), Group, atau Neutral point (ft).`);
      if (columns[key] !== -1) throw new Error(`Baris ${line}, kolom ${index + 1}: header “${cells[index]}” berulang.`);
      if (metric && key !== "group") throw new Error(`Baris ${line}, kolom ${index + 1}: ubah nilai “${cells[index]}” dari meter ke ft sebelum ditempel.`);
      columns[key] = index;
    });
    if (requireCore && (columns.md < 0 || columns.group < 0)) throw new Error(`Baris ${line}: header MD dan Group wajib ada. Tambahkan header Depth (ft-MD) dan Group.`);
    return columns;
  }

  function readTableEntries(text, keepBlankRows = false) {
    // Some editors leave HTML whitespace entities and invisible formatting in copied Markdown.
    const clean = text.replace(/[\u200B-\u200F\u202A-\u202E\u2060\uFEFF]/g, "").replace(/\r\n?|\u2028/g, "\n")
      .replace(/^[ \t]*```(?:md|markdown|tsv)?[ \t]*$/gim, "")
      .replace(/&(?:nbsp|ensp|emsp|thinsp|#0*(?:9|32|160|8239)|#x0*(?:9|20|a0|202f));/gi, " ");
    const lines = clean.split("\n")
      .map((raw, i) => ({ raw, line: i + 1 })).filter(({ raw }) => raw.trim());
    if (!lines.length) throw new Error("Tempel tabel kedalaman terlebih dahulu.");
    const isSeparator = cell => /^:?-{3,}:?$/.test(cell);
    const separators = (lines[1]?.raw ?? "").split("|").map(cell => cell.trim()).filter(Boolean);
    const markdown = (/(?<!\\)\|/.test(lines[0].raw) && !lines[0].raw.includes("\t")) ||
      lines[0].raw.trimStart().startsWith("|") ||
      (separators.length >= 2 && separators.every(isSeparator));
    const entries = !markdown && (clean.includes("\t") || keepBlankRows) ? readTabSeparated(clean, keepBlankRows) : lines.map(({ raw, line }) => {
      const cells = raw.trim().replace(/^\||(?<!\\)\|$/g, "").split(/(?<!\\)\|/)
        .map(cell => cell.replace(/\\\|/g, "|").trim().replace(/^(?:\*\*|`)(.+)(?:\*\*|`)$/, "$1"));
      return { line, cells };
    }).filter(({ cells }) => !cells.every(isSeparator));

    if (!entries[0]) throw new Error("Tabel belum berisi data kedalaman.");
    return entries;
  }

  function analyzeRows(entries, columns, format) {
    const { md: mdIndex, tvd: tvdIndex, group: groupIndex, neutral: neutralIndex } = columns;
    const hasTvd = tvdIndex >= 0;
    const knownColumns = [mdIndex, tvdIndex, groupIndex, neutralIndex];

    const stations = [];
    const segments = [];
    const invalidTvd = [];
    const blankTvd = [];
    let neutral = null;
    const groupKey = name => name.toLowerCase().replace(/\s*\/\s*/g, "/").replace(/\s+/g, " ");
    const mdFormat = format === "auto" ? inferNumberFormat(entries, mdIndex) : format;
    const tvdFormat = format === "auto" ? inferNumberFormat(entries, tvdIndex) : format;
    for (const { cells, line } of entries) {
      const extra = cells.findIndex((value, index) => value && !knownColumns.includes(index));
      if (extra >= 0) throw new Error(`Baris ${line}, kolom ${extra + 1}: kolom tambahan tanpa header yang dikenal.`);
      const { value: md, decimals: mdDecimals } = parseNumber(cells[mdIndex] ?? "", line, mdIndex + 1, "MD", mdFormat);
      const previous = stations.at(-1);
      if (md < 0 || (previous && md <= previous.md)) {
        throw new Error(`Baris ${line}, kolom ${mdIndex + 1} (MD): MD harus non-negatif dan bertambah dari baris ke baris.`);
      }
      const group = cells[groupIndex];
      if (!group) throw new Error(`Baris ${line}, kolom ${groupIndex + 1} (Group): isi nama komponen.`);
      const key = groupKey(group);
      const tvdCell = cells[tvdIndex] ?? "";
      let tvd = null;
      let tvdDecimals = null;
      if (hasTvd && !missing.test(tvdCell)) {
        try { ({ value: tvd, decimals: tvdDecimals } = parseNumber(tvdCell, line, tvdIndex + 1, "TVD", tvdFormat)); }
        catch (error) { invalidTvd.push(error.message); }
      } else if (hasTvd) {
        blankTvd.push(`baris ${line}`);
      }

      const neutralCell = cells[neutralIndex] ?? "";
      if (!missing.test(neutralCell)) {
        const { value: mdNeutral } = parseNumber(neutralCell, line, neutralIndex + 1, "Neutral point", format);
        if (neutral && mdNeutral !== neutral.md) {
          throw new Error(`Baris ${line}, kolom ${neutralIndex + 1} (Neutral point): berbeda dari nilai di baris ${neutral.line}.`);
        }
        neutral ??= { md: mdNeutral, line };
      }

      if (segments.at(-1)?.key !== key) {
        segments.push({ key, name: group, start: stations.length, end: stations.length });
      }
      stations.push({ md, mdDecimals, tvd, tvdDecimals, line, horizontal: 0 });
    }
    if (stations.length < 2) throw new Error("Masukkan minimal dua baris MD untuk membentuk lintasan.");
    segments.forEach((segment, i) => {
      segment.end = segments[i + 1]?.start ?? stations.length - 1;
    });
    if (neutral) {
      if (neutral.md < stations[0].md || neutral.md > stations.at(-1).md) {
        throw new Error(`Baris ${neutral.line}, kolom ${neutralIndex + 1} (Neutral point): titik netral di luar rentang MD tabel.`);
      }
      neutral.segment = segments.findLast(segment => stations[segment.start].md <= neutral.md);
    }

    const tvdWarnings = [...invalidTvd];
    if (hasTvd && blankTvd.length === stations.length) tvdWarnings.push("Kolom TVD kosong.");
    else if (blankTvd.length) tvdWarnings.push(`TVD kosong di kolom ${tvdIndex + 1} pada ${blankTvd.join(", ")}.`);
    const mdPrecision = stations.reduce((precision, station) => Math.max(precision, station.mdDecimals ?? -1), -1);
    const rounding = decimals => decimals < 0 ? 0 : 0.5 * 10 ** -decimals;
    for (let i = 1; hasTvd && i < stations.length; i++) {
      const a = stations[i - 1];
      const b = stations[i];
      if (a.tvd === null || b.tvd === null) continue;
      const deltaMd = b.md - a.md;
      const deltaTvd = Math.abs(b.tvd - a.tvd);
      // An integer TVD may be rounded to the foot even when other stations show decimals.
      const tolerance = rounding(a.mdDecimals ?? mdPrecision) + rounding(b.mdDecimals ?? mdPrecision) +
        rounding(a.tvdDecimals ?? 0) + rounding(b.tvdDecimals ?? 0);
      const epsilon = 2 * Number.EPSILON * Math.max(b.md, Math.abs(a.tvd), Math.abs(b.tvd));
      if (deltaTvd - deltaMd > tolerance + epsilon) {
        tvdWarnings.push(`Baris ${a.line}–${b.line}, kolom ${tvdIndex + 1} (TVD): |ΔTVD| ${number.format(deltaTvd)} ft melebihi ΔMD ${number.format(deltaMd)} ft (toleransi ${number.format(tolerance)} ft).`);
        continue;
      }
      const ratio = Math.min(1, deltaTvd / deltaMd);
      b.horizontal = a.horizontal + deltaMd * Math.sqrt((1 - ratio) * (1 + ratio));
    }
    return { stations, segments, neutral, hasTvd, tvdWarnings, profile: hasTvd && !tvdWarnings.length };
  }

  function segmentColors(segments) {
    const palette = new Map();
    const assignedHues = [];
    const custom = [...new Set(segments.map(segment => segment.key))].sort();
    for (const key of custom) {
      if (Object.hasOwn(knownColors, key)) {
        palette.set(key, knownColors[key]);
      } else {
        let hash = 0;
        for (const char of key) hash = (Math.imul(31, hash) + char.codePointAt(0)) >>> 0;
        let hue = hash % 360;
        const distance = (a, b) => Math.min(Math.abs(a - b), 360 - Math.abs(a - b));
        const used = [202, 177, 30, 350, ...assignedHues];
        for (let i = 0; i < 30 && used.some(other => distance(hue, other) < 18); i++) hue = (hue + 137) % 360;
        assignedHues.push(hue);
        palette.set(key, [`hsl(${hue}, 57%, 29%)`, `hsl(${hue}, 63%, 48%)`, 16]);
      }
    }
    return palette;
  }

  function schematic(stations) {
    const startMd = stations[0].md;
    const pixels = 1110 / (stations.at(-1).md - startMd);
    const x = 56;
    const y = 78;
    const vertical = 365;
    const radius = 153;
    const turnEnd = vertical + radius * Math.PI / 2;
    const distance = md => (md - startMd) * pixels;
    const angle = s => Math.PI - (s - vertical) / radius;
    function point(s) {
      if (s <= vertical) return { x, y: y + s };
      if (s >= turnEnd) return { x: x + radius + s - turnEnd, y: y + vertical + radius };
      return { x: x + radius + radius * Math.cos(angle(s)), y: y + vertical + radius * Math.sin(angle(s)) };
    }
    return {
      at: md => point(distance(md)),
      path(ctx, start, end) {
        const a = distance(stations[start].md);
        const b = distance(stations[end].md);
        const p = point(a);
        ctx.moveTo(p.x, p.y);
        if (a < vertical) ctx.lineTo(x, y + Math.min(b, vertical));
        if (b > vertical && a < turnEnd) {
          ctx.arc(x + radius, y + vertical, radius, angle(Math.max(a, vertical)), angle(Math.min(b, turnEnd)), true);
        }
        if (b > turnEnd) {
          const tip = point(b);
          ctx.lineTo(tip.x, tip.y);
        }
      }
    };
  }

  function niceAxis(min, max, intervals = 5) {
    if (max === min) max += 1;
    const rough = (max - min) / intervals;
    const power = 10 ** Math.floor(Math.log10(rough));
    const multiplier = [1, 2, 2.5, 5, 10].find(n => n * power >= rough);
    const step = multiplier * power;
    const first = Math.floor(min / step);
    const last = Math.ceil(max / step);
    return { min: first * step, max: last * step, ticks: Array.from({ length: last - first + 1 }, (_, i) => (first + i) * step) };
  }

  function verticalProfile(stations, depthKey) {
    let minDepth = Infinity;
    let maxDepth = -Infinity;
    for (const station of stations) {
      minDepth = Math.min(minDepth, station[depthKey]);
      maxDepth = Math.max(maxDepth, station[depthKey]);
    }
    const axis = niceAxis(minDepth, maxDepth);
    const axisX = 133;
    const centerX = 280;
    const top = 92;
    const bottom = 588;
    const y = value => top + (value - axis.min) / (axis.max - axis.min) * (bottom - top);
    const point = value => ({ x: centerX, y: y(value), [depthKey]: value });
    return {
      point,
      at(md) {
        if (depthKey === "md") return point(md);
        let left = 0;
        let right = stations.length - 1;
        while (right - left > 1) {
          const mid = Math.floor((left + right) / 2);
          if (stations[mid].md <= md) left = mid;
          else right = mid;
        }
        const a = stations[left];
        const b = stations[right];
        const ratio = (md - a.md) / (b.md - a.md);
        return point(a.tvd + ratio * (b.tvd - a.tvd));
      },
      drawSegments(ctx, segments, colors) {
        const markers = [];
        for (const segment of segments) {
          const topY = y(stations[segment.start][depthKey]);
          const baseY = y(stations[segment.end][depthKey]);
          const [outline, fill, thickness] = colors.get(segment.key);
          const motor = segment.key === "motor/mwd";
          const width = motor ? 27 : thickness;
          if (topY === baseY) {
            markers.push({ y: topY, motor, width, outline, fill });
            continue;
          }
          const upper = Math.min(topY, baseY);
          const height = Math.abs(baseY - topY);
          ctx.fillStyle = outline;
          ctx.fillRect(centerX - width / 2, upper, width, height);
          ctx.fillStyle = fill;
          const inset = motor ? Math.min(2, height / 4) : 0;
          ctx.fillRect(centerX - width / 2 + 2, upper + inset, width - 4, height - 2 * inset);
          ctx.fillStyle = "#ffffff59";
          ctx.fillRect(centerX - width / 4, upper + inset, 1.5, height - 2 * inset);
        }
        // Depth-neutral tools have a fixed-size symbol centered on the boundary tick.
        for (const marker of markers) {
          if (!marker.motor) {
            dot(ctx, { x: centerX, y: marker.y }, marker.width / 3, marker.fill, marker.outline);
            continue;
          }
          ctx.fillStyle = marker.outline;
          ctx.fillRect(centerX - marker.width / 2, marker.y - 7, marker.width, 14);
          ctx.fillStyle = marker.fill;
          ctx.fillRect(centerX - marker.width / 2 + 2, marker.y - 5, marker.width - 4, 10);
          ctx.fillStyle = "#ffffff95";
          ctx.fillRect(centerX - marker.width / 2 + 4, marker.y - 3, marker.width - 8, 1.5);
        }
      },
      axes(ctx) {
        stroke(ctx, [[axisX, top], [axisX, bottom]], "#667e92", 1.3);
        ctx.font = "14px Segoe UI, sans-serif";
        ctx.fillStyle = "#465e72";
        ctx.textBaseline = "middle";
        ctx.textAlign = "right";
        for (const mark of axis.ticks) {
          const position = y(mark);
          stroke(ctx, [[axisX - 7, position], [axisX, position]], "#667e92", 1);
          ctx.fillText(number.format(mark || 0), axisX - 14, position);
        }
        ctx.textAlign = "center";
        ctx.font = "700 16px Segoe UI, sans-serif";
        ctx.fillText(depthKey === "md" ? "MD (ft)" : "TVD (ft)", axisX - 5, top - 31);
      }
    };
  }

  function stroke(ctx, points, color, width) {
    ctx.beginPath();
    ctx.moveTo(...points[0]);
    for (const point of points.slice(1)) ctx.lineTo(...point);
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.stroke();
  }

  function surveyedSection(stations, points) {
    const survey = window.WellSurvey;
    const section = survey.section(points);
    const start = stations[0].md;
    const end = stations.at(-1).md;
    const pointAt = md => survey.pointAt(points, Math.min(md, points.at(-1).md));
    const samples = [pointAt(start), ...survey.path(points).filter(point => point.md > start && point.md < end), pointAt(end)];
    const bounds = samples.reduce((span, point) => {
      const vs = section.project(point);
      return { left: Math.min(span.left, vs), right: Math.max(span.right, vs),
        top: Math.min(span.top, point.tvd), bottom: Math.max(span.bottom, point.tvd) };
    }, { left: 0, right: 0, top: 0, bottom: 0 });
    const span = Math.max(bounds.right - bounds.left, bounds.bottom - bounds.top, 1);
    const xAxis = niceAxis(bounds.left, Math.max(bounds.right, bounds.left + span * 0.2), 5);
    const yAxis = niceAxis(bounds.top, Math.max(bounds.bottom, bounds.top + span * 0.2), 6);
    const left = 98;
    const top = 82;
    // Draw both axes with the same feet-to-pixel scale so a hold section retains its dip.
    const scale = Math.min(680 / (xAxis.max - xAxis.min), 480 / (yAxis.max - yAxis.min));
    const x = vs => left + 14 + (vs - xAxis.min) * scale;
    const y = tvd => top + 12 + (tvd - yAxis.min) * scale;
    const right = x(xAxis.max) + 14;
    const bottom = y(yAxis.max) + 12;
    const project = point => ({ x: x(section.project(point)), y: y(point.tvd), tvd: point.tvd });
    return {
      azimuth: section.azimuth,
      at: md => project(pointAt(md)),
      path(ctx, first, last) {
        const from = stations[first].md;
        const to = stations[last].md;
        const head = project(pointAt(from));
        ctx.moveTo(head.x, head.y);
        for (const sample of samples) {
          if (sample.md > from && sample.md < to) {
            const next = project(sample);
            ctx.lineTo(next.x, next.y);
          }
        }
        const tail = project(pointAt(to));
        ctx.lineTo(tail.x, tail.y);
      },
      axes(ctx) {
        ctx.textBaseline = "middle";
        ctx.font = "14px Segoe UI, sans-serif";
        ctx.fillStyle = "#465e72";
        ctx.textAlign = "right";
        for (const mark of yAxis.ticks) {
          stroke(ctx, [[left - 5, y(mark)], [right, y(mark)]], "#dbe5ed", 1);
          ctx.fillText(number.format(mark), left - 9, y(mark));
        }
        ctx.textAlign = "center";
        for (const mark of xAxis.ticks) {
          stroke(ctx, [[x(mark), top], [x(mark), bottom + 5]], "#dbe5ed", 1);
          ctx.fillText(number.format(mark), x(mark), bottom + 20);
        }
        stroke(ctx, [[left, top], [left, bottom], [right, bottom]], "#667e92", 1.3);
        ctx.font = "700 15px Segoe UI, sans-serif";
        ctx.fillText("TVD (ft)", left - 16, top - 18);
        ctx.fillText(`Vertical section (ft) · azimut ${tvdNumber.format(section.azimuth)}°`, (left + right) / 2, bottom + 48);
      }
    };
  }

  function dot(ctx, point, radius, fill, outline = "#fff", width = 2) {
    ctx.beginPath();
    ctx.arc(point.x, point.y, radius, 0, 2 * Math.PI);
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.strokeStyle = outline;
    ctx.lineWidth = width;
    ctx.stroke();
  }

  function wrap(ctx, text, width) {
    const lines = [];
    let current = "";
    for (const word of text.split(/\s+/)) {
      if (current && ctx.measureText(`${current} ${word}`).width > width) {
        lines.push(current);
        current = "";
      }
      if (current) current += " ";
      for (const char of word) {
        if (current && ctx.measureText(current + char).width > width) {
          lines.push(current);
          current = "";
        }
        current += char;
      }
    }
    if (current) lines.push(current);
    return lines;
  }

  function design(data, isTvd, surveyPoints = null, isMdVertical = false) {
    const verticalColumn = isTvd || isMdVertical;
    const width = verticalColumn ? 820 : 1190;
    const { stations, segments, neutral } = data;
    const isSurveyed = !!surveyPoints;
    const tvdDepth = isTvd || isSurveyed;
    const numericDepth = verticalColumn || isSurveyed;
    const geometry = isSurveyed ? surveyedSection(stations, surveyPoints) :
      verticalColumn ? verticalProfile(stations, isTvd ? "tvd" : "md") : schematic(stations);
    const colors = segmentColors(segments);
    const ctx = output.getContext("2d");
    const surface = geometry.at(stations[0].md);
    const labels = segments.map(segment => {
      const start = stations[segment.start].md;
      const end = stations[segment.end].md;
      const mdRange = `${number.format(start)}–${number.format(end)} ft MD`;
      const color = colors.get(segment.key)[0];
      if (isSurveyed) {
        const from = geometry.at(start).tvd;
        const to = geometry.at(end).tvd;
        return { anchor: geometry.at(start + (end - start) / 2), name: segment.name, color,
          detail: `${tvdNumber.format(from)}–${tvdNumber.format(to)} ft TVD`, secondary: mdRange };
      }
      if (!isTvd) return { anchor: geometry.at(start + (end - start) / 2), name: segment.name, detail: mdRange, color };
      const from = stations[segment.start].tvd;
      const to = stations[segment.end].tvd;
      const level = from === to;
      return {
        anchor: geometry.point(from + (to - from) / 2),
        name: segment.name,
        detail: `${tvdNumber.format(from)}${level ? "" : "–" + tvdNumber.format(to)} ft TVD`,
        secondary: `${neutralNumber.format(start)}–${neutralNumber.format(end)} ft MD`,
        motorMarker: level && segment.key === "motor/mwd",
        color
      };
    });
    if (neutral) {
      const anchor = geometry.at(neutral.md);
      const md = `${neutralNumber.format(neutral.md)} ft MD`;
      labels.push({ anchor, name: "Titik netral", detail: tvdDepth ? `${tvdNumber.format(anchor.tvd)} ft TVD` : md,
        secondary: tvdDepth ? md : null, color: "#b01e3e", neutral: true });
    }
    labels.sort((a, b) => a.anchor.y - b.anchor.y || a.anchor.x - b.anchor.x);
    let required = 0;
    for (const label of labels) {
      label.x = isSurveyed ? 850 : verticalColumn ? 475 : Math.max(215, Math.min(886, label.anchor.x + 100));
      ctx.font = "700 23px Segoe UI, sans-serif";
      label.lines = wrap(ctx, label.name, width - label.x - 42);
      const nameWidth = Math.max(...label.lines.map(line => ctx.measureText(line).width));
      ctx.font = label.neutral || numericDepth ? "700 16px Segoe UI, sans-serif" : "16px Segoe UI, sans-serif";
      label.detailLines = wrap(ctx, label.detail, width - label.x - 42);
      const detailWidth = Math.max(...label.detailLines.map(line => ctx.measureText(line).width));
      ctx.font = "14px Segoe UI, sans-serif";
      label.secondaryLines = label.secondary ? wrap(ctx, label.secondary, width - label.x - 42) : [];
      const secondaryWidth = Math.max(0, ...label.secondaryLines.map(line => ctx.measureText(line).width));
      label.width = Math.max(label.neutral ? 174 : 0, Math.ceil(Math.max(nameWidth, detailWidth, secondaryWidth)) + 19);
      label.height = label.lines.length * 28 + label.detailLines.length * 21 + label.secondaryLines.length * 19 + 18;
      required += label.height + 8;
    }
    const firstY = numericDepth ? 77 : 126;
    const height = Math.max(isSurveyed ? 650 : 655, firstY + required + 23);
    let next = firstY;
    for (const label of labels) {
      let preferred = numericDepth ? label.anchor.y - label.height / 2 : label.anchor.y - 122;
      if (!numericDepth) preferred = Math.min(preferred, 591 - label.height - 20);
      label.y = Math.max(next, Math.min(preferred, height - 23 - required));
      next = label.y + label.height + 8;
      required -= label.height + 8;
    }
    return { width, height, geometry, colors, surface, labels, isTvd, isSurveyed, verticalColumn };
  }

  function paint(canvas, data, layout, scale) {
    const { width, height, geometry, colors, surface, labels, isTvd, isSurveyed, verticalColumn } = layout;
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    const ctx = canvas.getContext("2d");
    ctx.scale(canvas.width / width, canvas.height / height);
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, width, height);
    ctx.textBaseline = "middle";
    geometry.axes?.(ctx);
    ctx.lineJoin = "round";
    if (verticalColumn) geometry.drawSegments(ctx, data.segments, colors);
    else {
      for (const segment of data.segments) {
        const [outline, fill, thick] = colors.get(segment.key);
        if (segment.start === segment.end) {
          dot(ctx, geometry.at(data.stations[segment.start].md), thick / 3, fill, outline);
          continue;
        }
        ctx.beginPath();
        geometry.path(ctx, segment.start, segment.end);
        for (const [color, size] of [[outline, thick], [fill, thick - 4], ["#ffffff59", 1.25]]) {
          ctx.strokeStyle = color;
          ctx.lineWidth = size;
          ctx.stroke();
        }
      }
    }

    for (const label of labels) {
      const cap = label.y + 24;
      const pointerX = label.anchor.x + (label.motorMarker ? 13.5 : 0);
      const points = [[pointerX, label.anchor.y], [label.x - 27, cap], [label.x, cap]];
      if (verticalColumn) points.splice(1, 0, [pointerX + 49, label.anchor.y]);
      stroke(ctx, points, label.neutral ? label.color : "#7890a2", label.neutral ? 2 : 1.25);
    }
    ctx.font = "700 20px Segoe UI, sans-serif";
    ctx.fillStyle = "#374f65";
    ctx.textAlign = "left";
    const origin = data.stations[0].md;
    const x = verticalColumn ? surface.x : surface.x + 25;
    const y = isSurveyed ? 27 : verticalColumn ? Math.min(44, surface.y - 45) : surface.y - 7;
    if (verticalColumn) ctx.textAlign = "center";
    ctx.fillText(origin === 0 ? "Permukaan" : "Awal data", x, y);
    ctx.font = "15px Segoe UI, sans-serif";
    ctx.fillText(isTvd || isSurveyed ? `${tvdNumber.format(surface.tvd)} ft TVD` : `${number.format(origin)} ft MD`, x, y + 25);
    ctx.textAlign = "left";
    for (const label of labels) {
      ctx.fillStyle = label.neutral ? "#fff0f3" : "#fff";
      ctx.beginPath();
      ctx.roundRect(label.x, label.y, label.width, label.height, 8);
      ctx.fill();
      if (label.neutral) {
        ctx.strokeStyle = "#efb6c4";
        ctx.lineWidth = 1;
        ctx.stroke();
      }
      ctx.fillStyle = label.color;
      ctx.font = "700 23px Segoe UI, sans-serif";
      label.lines.forEach((line, i) => ctx.fillText(line, label.x + 9, label.y + 17 + i * 28));
      ctx.fillStyle = label.neutral ? "#26374b" : "#456077";
      ctx.font = label.neutral || verticalColumn || isSurveyed ? "700 16px Segoe UI, sans-serif" : "16px Segoe UI, sans-serif";
      const detailY = label.y + 12 + label.lines.length * 28;
      label.detailLines.forEach((line, i) => ctx.fillText(line, label.x + 9, detailY + i * 21));
      ctx.fillStyle = "#51677b";
      ctx.font = "14px Segoe UI, sans-serif";
      label.secondaryLines.forEach((line, i) => ctx.fillText(line, label.x + 9, detailY + label.detailLines.length * 21 + i * 19));
    }
    for (const label of [...labels.filter(item => !item.neutral), ...labels.filter(item => item.neutral)]) {
      if (label.motorMarker) continue;
      dot(ctx, label.anchor, label.neutral ? 8 : 4, label.color, "#fff", label.neutral ? 3 : 2);
      if (label.neutral) dot(ctx, label.anchor, 2.6, "#fff", "#fff", 1);
    }
  }

  function render() {
    if (!diagram) return;
    rendering = design(diagram, mode.value === "tvd", mode.value === "trajectory" ? trajectory : null, mode.value === "md-vertical");
    const previewScale = Math.min(1.5, 12000 / rendering.height, Math.sqrt(16000000 / (rendering.width * rendering.height)));
    paint(output, diagram, rendering, previewScale);
    if (rendering.isTvd || rendering.isSurveyed) {
      const entries = rendering.labels.map(label => `${label.name}: ${label.detail} (${label.secondary})`);
      output.setAttribute("aria-label", `${mode.selectedOptions[0].text}. ${entries.join(". ")}.`);
    } else {
      const ranges = diagram.segments.map(s => `${s.name}: ${number.format(diagram.stations[s.start].md)}–${number.format(diagram.stations[s.end].md)} ft MD`);
      output.setAttribute("aria-label", `${mode.options[mode.selectedIndex].text}. ${ranges.join(". ")}.${diagram.neutral ? ` Titik netral ${neutralNumber.format(diagram.neutral.md)} ft MD di ${diagram.neutral.segment.name}.` : ""}`);
    }
  }

  function resetPreview() {
    clearTimeout(previewTimer);
    diagram = null;
    rendering = null;
    trajectory = null;
    get("viewport").hidden = true;
    get("empty").hidden = false;
    get("download").disabled = true;
    get("mode-note").hidden = true;
    mode.parentElement.hidden = true;
    get("status").textContent = "";
    delete get("status").dataset.error;
  }

  function showInputError(error) {
    get("status").textContent = error.message;
    get("status").dataset.error = "true";
  }

  function snapshot() {
    return {
      activeWellIndex,
      wells: wells.map(item => ({ ...item, rows: item.rows.map(row => [...row]),
        manualSurveyRows: item.manualSurveyRows.map(row => [...row]),
        manualSurvey: item.manualSurvey?.map(station => ({ ...station })) ?? null,
        uploadedSurvey: item.uploadedSurvey?.map(station => ({ ...station })) ?? null }))
    };
  }

  function persistWells() {
    clearTimeout(saveTimer);
    saveTimer = undefined;
    try { localStorage.setItem(storageKey, JSON.stringify(snapshot())); }
    catch { /* Project save remains available if browser storage is unavailable or full. */ }
  }

  function projectChanged() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(persistWells, 200);
    document.dispatchEvent(new Event("migas-project-change"));
  }

  function displayName(item, index) {
    return item.name || `Sumur ${index + 1}`;
  }

  function newWell(data = {}) {
    const rows = Array.isArray(data.rows) ? data.rows.map(row => fields.map((_, index) =>
      String(row?.[index] ?? "").replace(/[\r\n]+/g, " "))) : [];
    while (rows.length < 5) rows.push(blankRow());
    const manualSurvey = window.WellSurvey.restore(data.manualSurvey);
    const manualSurveyRows = Array.isArray(data.manualSurveyRows) ? data.manualSurveyRows.map(row =>
      surveyHeadings.map((_, index) => String(row?.[index] ?? "").replace(/[\r\n]+/g, " "))) :
      (manualSurvey || []).map(station => [station.md, station.inc, station.azi].map(String));
    while (manualSurveyRows.length < 4) manualSurveyRows.push(blankSurveyRow());
    return {
      name: typeof data.name === "string" ? data.name.trim() : "",
      rows,
      mode: ["md-vertical", "tvd", "trajectory"].includes(data.mode) ? data.mode : "md",
      numberFormat: ["id", "en"].includes(data.numberFormat) ? data.numberFormat : "auto",
      surveySource: typeof data.surveySource === "string" ? data.surveySource : "",
      surveyFileName: typeof data.surveyFileName === "string" ? data.surveyFileName : "",
      manualSurveyRows,
      manualSurvey,
      uploadedSurvey: window.WellSurvey.restore(data.uploadedSurvey)
    };
  }

  function linkedSurvey() {
    return well.surveySource.startsWith("project:") ? window.CasingSetting?.profileWell(well.surveySource.slice(8)) : null;
  }

  function surveyOptions() {
    const options = [new Option("Tanpa survei", "")];
    if (well.manualSurvey) options.push(new Option("Tabel survei", "manual"));
    if (well.uploadedSurvey) options.push(new Option(well.surveyFileName || "Survei unggahan", "upload"));
    const projectWells = window.CasingSetting?.wells() ?? [];
    for (const item of projectWells.filter(item => item.hasSurvey)) {
      options.push(new Option(`Proyek: ${item.name || "Sumur"}`, "project:" + item.id));
    }
    if (!options.some(option => option.value === well.surveySource)) {
      options.push(new Option("Survei tertaut tidak ditemukan", well.surveySource));
    }
    surveySelect.replaceChildren(...options);
    surveySelect.value = well.surveySource;
  }

  function resolveTrajectory(requiredMd) {
    const source = linkedSurvey();
    const stations = well.surveySource === "manual" ? well.manualSurvey :
      well.surveySource === "upload" ? well.uploadedSurvey : source?.survey;
    const status = get("survey-status");
    if (!stations) {
      status.textContent = well.surveySource ? "Survei tidak ditemukan. Pilih sumber lain, unggah file, atau terapkan tabel survei." : "";
      return null;
    }
    try {
      const points = window.WellSurvey.model(stations);
      const terminalMd = points.at(-1).md;
      if (requiredMd > terminalMd + 1e-8) {
        status.textContent = `Survei berakhir pada ${number.format(terminalMd)} ft MD. BHA memerlukan survei hingga ${number.format(requiredMd)} ft MD.`;
        return null;
      }
      status.textContent = `${stations.length} stasiun · hingga ${number.format(terminalMd)} ft MD.`;
      return points;
    } catch (error) {
      status.textContent = error.message;
      return null;
    }
  }

  function refresh() {
    surveyOptions();
    if (readyToPreview()) process();
    else resolveTrajectory(0);
  }

  function selectSurvey(value) {
    well.surveySource = value;
    if (value) well.mode = "trajectory";
    else if (well.mode === "trajectory") well.mode = "md";
    refresh();
    projectChanged();
  }

  surveySelect.addEventListener("change", () => selectSurvey(surveySelect.value));
  surveyFile.addEventListener("change", async () => {
    const file = surveyFile.files[0];
    surveyFile.value = "";
    if (!file) return;
    const target = well;
    const status = get("survey-status");
    surveyFile.disabled = true;
    status.textContent = "Membaca survei...";
    try {
      const survey = await window.WellSurvey.readFile(file);
      if (!wells.includes(target)) return;
      target.uploadedSurvey = survey;
      target.surveyFileName = file.name;
      target.surveySource = "upload";
      target.mode = "trajectory";
      if (well === target) refresh();
      projectChanged();
    } catch (error) {
      if (well === target) status.textContent = error.message;
    } finally {
      surveyFile.disabled = false;
    }
  });

  function openWell(index) {
    resetPreview();
    activeWellIndex = index;
    well = wells[index];
    wellSelect.replaceChildren(...wells.map((item, i) => new Option(displayName(item, i), i)));
    wellSelect.value = index;
    wellName.value = displayName(well, index);
    numberFormat.value = well.numberFormat;
    renderGrid();
    renderSurveyGrid();
    setSurveyGridStatus("");
    refresh();
  }

  wellSelect.addEventListener("change", () => {
    const index = Number(wellSelect.value);
    if (!wells[index] || index === activeWellIndex) return;
    openWell(index);
    projectChanged();
  });
  wellName.addEventListener("input", () => {
    well.name = wellName.value.trim();
    wellSelect.selectedOptions[0].textContent = displayName(well, activeWellIndex);
    projectChanged();
  });
  wellName.addEventListener("change", () => { wellName.value = displayName(well, activeWellIndex); });
  get("add-well").addEventListener("click", () => {
    wells.push(newWell());
    openWell(wells.length - 1);
    projectChanged();
    wellName.focus();
    wellName.select();
  });
  get("duplicate-well").addEventListener("click", () => {
    const base = `${displayName(well, activeWellIndex)} (Salinan`;
    const names = new Set(wells.map(displayName));
    let name = base + ")";
    for (let i = 2; names.has(name); i++) name = `${base} ${i})`;
    wells.push(newWell({ ...well, name }));
    openWell(wells.length - 1);
    projectChanged();
    wellName.focus();
    wellName.select();
  });

  function renderEditableRows(target, rows, labels, textColumn = -1) {
    const body = document.createDocumentFragment();
    rows.forEach((values, index) => {
      const row = document.createElement("tr");
      row.dataset.row = index;
      const rowLabel = document.createElement("th");
      rowLabel.scope = "row";
      rowLabel.textContent = index + 1;
      row.append(rowLabel);
      values.forEach((value, column) => {
        const cell = row.insertCell();
        const input = document.createElement("input");
        input.type = "text";
        input.inputMode = column === textColumn ? "text" : "decimal";
        input.autocomplete = "off";
        input.spellcheck = false;
        input.value = value;
        input.dataset.column = column;
        input.setAttribute("aria-label", `Baris ${index + 1}, ${labels[column]}`);
        cell.append(input);
      });
      const actions = row.insertCell();
      const button = document.createElement("button");
      button.type = "button";
      button.className = "drill-string-remove";
      button.dataset.remove = "";
      button.textContent = "×";
      button.setAttribute("aria-label", `Hapus baris ${index + 1}`);
      actions.append(button);
      body.append(row);
    });
    target.replaceChildren(body);
  }

  function renderGrid() {
    renderEditableRows(grid, well.rows, headings, gridColumns.group);
  }

  function renderSurveyGrid() {
    renderEditableRows(surveyGrid, well.manualSurveyRows, surveyHeadings);
  }

  function focusCell(row, column, target = grid) {
    target.rows[row]?.cells[column + 1]?.firstElementChild?.focus();
  }

  function setSurveyGridStatus(message, error = false) {
    const status = get("survey-grid-status");
    status.textContent = message;
    if (error) status.dataset.error = "true";
    else delete status.dataset.error;
  }

  function surveyGridChanged() {
    setSurveyGridStatus("Klik Terapkan survei untuk menggunakan perubahan tabel.");
    projectChanged();
  }

  function surveyColumn(cell) {
    const header = cell.normalize("NFKC").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
    if (/^(?:md|measured depth)\b/.test(header)) {
      if (/\b(?:m|meters?|metres?)\b/.test(header)) throw new Error("Ubah MD survei ke ft sebelum menempel data.");
      return 0;
    }
    if (/^(?:inc|inclination|inklinasi)\b/.test(header)) return 1;
    if (/^(?:azi|azimuth|azimut)\b/.test(header)) return 2;
    return -1;
  }

  function pasteSurvey(text, firstRow, firstColumn) {
    const entries = readTableEntries(text, true);
    const mapped = entries[0].cells.map(surveyColumn);
    const columns = mapped.filter(column => column >= 0);
    const hasHeader = columns.length > 0;
    if (new Set(columns).size !== columns.length) {
      throw new Error("Header MD, Inc, atau Azimuth berulang pada tabel survei.");
    }
    const data = hasHeader ? entries.slice(1) : entries;
    if (!data.length) throw new Error("Blok yang ditempel belum berisi data survei.");
    const block = data.map(({ cells, line }) => cells.flatMap((value, index) => {
      const column = hasHeader ? mapped[index] ?? -1 : firstColumn + index;
      if (column < 0 || column >= surveyHeadings.length) {
        if (value) throw new Error(`Baris sumber ${line}, kolom ${index + 1}: pilih sel awal yang sesuai atau salin kolom MD, Inc, dan Azimuth saja.`);
        return [];
      }
      return [{ column, value: value.replace(/[\r\n]+/g, " ") }];
    }));
    block.forEach((values, offset) => {
      const index = firstRow + offset;
      well.manualSurveyRows[index] ??= blankSurveyRow();
      for (const { column, value } of values) well.manualSurveyRows[index][column] = value;
    });
    renderSurveyGrid();
    surveyGridChanged();
    focusCell(firstRow, block[0][0]?.column ?? firstColumn, surveyGrid);
  }

  function applyManualSurvey() {
    try {
      const entries = well.manualSurveyRows.map((row, index) => ({
        cells: row.map((value, column) => column === 0 ? value.trim() : value.trim().replace(/\s*(?:°|deg\.?|degrees?)$/i, "")),
        line: index + 1
      })).filter(({ cells }) => cells.some(Boolean));
      const formats = surveyHeadings.map((_, column) =>
        well.numberFormat === "auto" ? inferNumberFormat(entries, column) : well.numberFormat);
      const values = entries.map(({ cells, line }) => cells.map((value, column) =>
        parseNumber(value, line, column + 1, surveyHeadings[column], formats[column]).value));
      let survey;
      try {
        survey = window.WellSurvey.parseRows(values);
      } catch (error) {
        const message = error.message.replace(/^Baris (\d+):/, (_, row) => `Baris ${entries[Number(row) - 1]?.line ?? row}:`);
        throw new Error(message);
      }
      well.manualSurvey = survey;
      selectSurvey("manual");
      setSurveyGridStatus(`${survey.length} stasiun diterapkan.`);
    } catch (error) {
      setSurveyGridStatus(error.message, true);
    }
  }

  surveyGrid.addEventListener("input", event => {
    const cell = event.target.closest("input[data-column]");
    if (!cell) return;
    well.manualSurveyRows[Number(cell.closest("tr").dataset.row)][Number(cell.dataset.column)] = cell.value;
    surveyGridChanged();
  });
  surveyGrid.addEventListener("paste", event => {
    const cell = event.target.closest("input[data-column]");
    const text = event.clipboardData?.getData("text/plain");
    if (!cell || !text || !(/[\t\r\n]/.test(text.trimEnd()) || /^\s*\|/.test(text))) return;
    event.preventDefault();
    try {
      pasteSurvey(text, Number(cell.closest("tr").dataset.row), Number(cell.dataset.column));
    } catch (error) {
      setSurveyGridStatus(error.message, true);
    }
  });
  surveyGrid.addEventListener("click", event => {
    const remove = event.target.closest("button[data-remove]");
    if (!remove) return;
    const row = Number(remove.closest("tr").dataset.row);
    well.manualSurveyRows.splice(row, 1);
    if (!well.manualSurveyRows.length) well.manualSurveyRows.push(blankSurveyRow());
    renderSurveyGrid();
    surveyGridChanged();
    focusCell(Math.min(row, well.manualSurveyRows.length - 1), 0, surveyGrid);
  });
  get("survey-add").addEventListener("click", () => {
    well.manualSurveyRows.push(blankSurveyRow());
    renderSurveyGrid();
    projectChanged();
    focusCell(well.manualSurveyRows.length - 1, 0, surveyGrid);
  });
  get("survey-apply").addEventListener("click", applyManualSurvey);

  function replaceRows(values) {
    well.rows = values;
    while (well.rows.length < 5) well.rows.push(blankRow());
    renderGrid();
  }

  function tableChanged() {
    schedulePreview();
    projectChanged();
  }

  function readyToPreview() {
    return well.rows.filter(row => row[gridColumns.md].trim() && row[gridColumns.group].trim()).length >= 2;
  }

  function schedulePreview() {
    resetPreview();
    if (readyToPreview()) previewTimer = setTimeout(() => process(), 240);
  }

  function importBlock(text, anchorColumn, requireCore = false) {
    const entries = readTableEntries(text, !requireCore);
    const columns = tableColumns(entries[0], requireCore);
    const mapFields = columns.named || requireCore;
    const data = columns.named ? entries.slice(1) : entries;
    if (!data.length) throw new Error("Blok yang ditempel belum berisi baris data.");
    return data.map(({ cells, line }) => {
      if (mapFields) {
        const sourceIndices = fields.map(field => columns[field]);
        const extra = cells.findIndex((value, index) => value && !sourceIndices.includes(index));
        if (extra >= 0) throw new Error(`Baris sumber ${line}, kolom ${extra + 1}: kolom tambahan tanpa header yang dikenal.`);
        return sourceIndices.flatMap((column, target) => column < 0 ? [] :
          [{ target, value: (cells[column] ?? "").replace(/\n/g, " ") }]);
      }
      if (cells.slice(fields.length - anchorColumn).some(Boolean)) {
        throw new Error("Blok melebihi lebar tabel. Pilih sel awal yang cocok atau sertakan header Excel.");
      }
      return cells.slice(0, fields.length - anchorColumn).map((value, offset) =>
        ({ target: anchorColumn + offset, value: value.replace(/\n/g, " ") }));
    });
  }

  grid.addEventListener("input", event => {
    const cell = event.target.closest("input[data-column]");
    if (!cell) return;
    well.rows[Number(cell.closest("tr").dataset.row)][Number(cell.dataset.column)] = cell.value;
    tableChanged();
  });
  grid.addEventListener("paste", event => {
    const cell = event.target.closest("input[data-column]");
    const text = event.clipboardData?.getData("text/plain");
    if (!cell || !text || !(/[\t\r\n]/.test(text.trimEnd()) || /^\s*\|/.test(text))) return;
    event.preventDefault();
    const first = Number(cell.closest("tr").dataset.row);
    const column = Number(cell.dataset.column);
    try {
      const block = importBlock(text, column);
      block.forEach((values, offset) => {
        const index = first + offset;
        well.rows[index] ??= blankRow();
        for (const { target, value } of values) well.rows[index][target] = value;
      });
      renderGrid();
      tableChanged();
      focusCell(first, block[0][0]?.target ?? column);
    } catch (error) {
      showInputError(error);
    }
  });
  grid.addEventListener("keydown", event => {
    const cell = event.target.closest("input[data-column]");
    if (!cell || event.key !== "Enter" || event.isComposing) return;
    event.preventDefault();
    const next = Number(cell.closest("tr").dataset.row) + 1;
    if (next === well.rows.length) {
      well.rows.push(blankRow());
      renderGrid();
      projectChanged();
    }
    focusCell(next, Number(cell.dataset.column));
  });
  grid.addEventListener("click", event => {
    const remove = event.target.closest("button[data-remove]");
    if (!remove) return;
    const index = Number(remove.closest("tr").dataset.row);
    well.rows.splice(index, 1);
    if (!well.rows.length) well.rows.push(blankRow());
    renderGrid();
    tableChanged();
    focusCell(Math.min(index, well.rows.length - 1), gridColumns.md);
  });
  get("add").addEventListener("click", () => {
    well.rows.push(blankRow());
    renderGrid();
    projectChanged();
    focusCell(well.rows.length - 1, gridColumns.tvd);
  });
  get("clear").addEventListener("click", () => {
    const hasData = well.rows.some(row => row.some(value => value.trim()));
    const name = displayName(well, activeWellIndex);
    if (hasData && !window.confirm(`Hapus semua baris BHA untuk “${name}”?`)) return;
    replaceRows([]);
    tableChanged();
    focusCell(0, gridColumns.tvd);
  });

  function process() {
    resetPreview();
    try {
      const entries = well.rows.map((row, index) => ({ cells: row.map(value => value.trim()), line: index + 1 }))
        .filter(({ cells }) => cells.some(Boolean));
      if (!entries.length) throw new Error("Isi minimal dua baris MD dan Group.");
      diagram = analyzeRows(entries, gridColumns, well.numberFormat);
      trajectory = resolveTrajectory(diagram.stations.at(-1).md);
      mode.querySelector('[value="tvd"]').disabled = !diagram.profile;
      mode.querySelector('[value="trajectory"]').disabled = !trajectory;
      const preferred = Array.from(mode.options).find(option => option.value === well.mode);
      mode.value = preferred && !preferred.disabled ? preferred.value : "md";
      mode.parentElement.hidden = false;
      get("mode-note").hidden = false;
      updateModeNote();
      render();
      get("status").textContent = `${diagram.stations.length} stasiun · ${diagram.segments.length} segmen${diagram.neutral ? ` · Titik netral di ${diagram.neutral.segment.name}` : ""}`;
      get("viewport").hidden = false;
      get("empty").hidden = true;
      get("download").disabled = false;
    } catch (error) {
      resetPreview();
      showInputError(error);
    }
  }

  function updateModeNote() {
    if (!diagram) return;
    get("mode-note").textContent = mode.value === "trajectory" ?
      "Kedalaman dan bentuk lintasan berasal dari survei MD, Inc, Azi. Kedua sumbu memakai skala yang sama." :
      mode.value === "tvd" ? "Profil TVD menampilkan posisi komponen pada kolom kedalaman vertikal." :
      mode.value === "md-vertical" ? "Posisi dan panjang komponen mengikuti MD pada sumbu vertikal." :
        ["Skema MD memakai bentuk ilustratif.", !diagram.profile && diagram.tvdWarnings.join(" "),
          !trajectory && !well.surveySource && "Pilih atau unggah survei untuk menggambar lintasan aktual."].filter(Boolean).join(" ");
  }

  get("process").addEventListener("click", () => {
    process();
  });
  get("example").addEventListener("click", () => {
    if (well.rows.some(row => row.some(value => value.trim())) &&
        !window.confirm("Ganti isi tabel dengan data contoh?")) return;
    replaceRows(example.map(row => [...row]));
    well.mode = "md";
    process();
    projectChanged();
  });
  numberFormat.addEventListener("change", () => {
    well.numberFormat = numberFormat.value;
    if (well.rows.some(row => row.some(value => value.trim()))) process();
    projectChanged();
  });
  mode.addEventListener("change", () => {
    well.mode = mode.value;
    updateModeNote();
    render();
    projectChanged();
  });
  get("download").addEventListener("click", () => {
    if (!rendering) return;
    const canvas = document.createElement("canvas");
    const activeMode = mode.value;
    const exportedWell = well;
    const filename = displayName(well, activeWellIndex).replace(/[<>:"/\\|?*\u0000-\u001f]+/g, "-")
      .replace(/\s+/g, "-").slice(0, 96);
    const { width, height } = rendering;
    const scale = Math.min(3, 16000 / height, Math.sqrt(32000000 / (width * height)));
    paint(canvas, diagram, rendering, scale);
    canvas.toBlob(blob => {
      if (!blob) {
        if (well === exportedWell) showInputError(new Error("PNG gagal dibuat. Coba unduh kembali."));
        return;
      }
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `diagram-rangkaian-bor-${filename}-${activeMode}.png`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }, "image/png");
  });

  function load(data) {
    resetPreview();
    try {
      if (Array.isArray(data?.wells) && data.wells.length) {
        wells = data.wells.map(item => newWell(item ?? {}));
      } else {
        let legacyRows = data?.rows;
        if (!Array.isArray(legacyRows) && typeof data?.table === "string" && data.table.trim()) {
          legacyRows = importBlock(data.table, 0, true).map(values => {
            const row = blankRow();
            for (const { target, value } of values) row[target] = value;
            return row;
          });
        }
        wells = [newWell({ ...data, rows: legacyRows })];
      }
      const index = data?.activeWellIndex;
      openWell(Number.isInteger(index) && wells[index] ? index : 0);
    } catch (error) {
      wells = [newWell()];
      openWell(0);
      showInputError(error);
    }
    persistWells();
  }

  window.DrillStringDiagram = { snapshot, load, refresh };
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(storageKey) || "null"); }
  catch { /* Start with an empty well if there are no readable browser data. */ }
  load(saved);
  window.addEventListener("pagehide", () => {
    if (saveTimer) persistWells();
  });
})();
