(function () {
  "use strict";

  const radians = Math.PI / 180;
  const cache = new WeakMap();

  function number(value) {
    if (typeof value === "number") return value;
    let text = String(value ?? "").trim().replace(/\s/g, "");
    if (!text) return NaN;
    if (text.includes(",") && text.includes(".")) {
      text = text.lastIndexOf(",") > text.lastIndexOf(".") ? text.replaceAll(".", "") : text.replaceAll(",", "");
    }
    return Number(text.replace(",", "."));
  }

  function textRows(text) {
    const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/).filter(line => line.trim());
    const delimiter = lines.some(line => line.includes("\t")) ? "\t" :
      lines.some(line => line.includes(";")) ? ";" : ",";
    return lines.map(line => {
      const cells = [];
      let cell = "";
      let quoted = false;
      for (let i = 0; i < line.length; i += 1) {
        const char = line[i];
        if (char === '"' && quoted && line[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else if (char === '"') quoted = !quoted;
        else if (char === delimiter && !quoted) {
          cells.push(cell.trim());
          cell = "";
        } else cell += char;
      }
      if (quoted) throw new Error("Tanda kutip pada data belum ditutup.");
      cells.push(cell.trim());
      return cells;
    });
  }

  function direction({ inc, azi }) {
    return [Math.sin(inc * radians) * Math.cos(azi * radians),
      Math.sin(inc * radians) * Math.sin(azi * radians), Math.cos(inc * radians)];
  }

  function arcPoint({ origin, start, normal, dogleg, length }, md) {
    const distance = md - origin.md;
    const angle = dogleg * distance / length;
    const along = dogleg < 1e-7 ? distance : length * Math.sin(angle) / dogleg;
    const across = dogleg < 1e-7 ? 0 : length * 2 * Math.sin(angle / 2) ** 2 / dogleg;
    const delta = start.map((value, i) => value * along + normal[i] * across);
    return { md, north: origin.north + delta[0], east: origin.east + delta[1], tvd: origin.tvd + delta[2] };
  }

  function model(survey) {
    if (cache.has(survey)) return cache.get(survey);
    const points = [{ md: 0, north: 0, east: 0, tvd: 0 }];
    for (let i = 1; i < survey.length; i += 1) {
      const start = direction(survey[i - 1]);
      const end = direction(survey[i]);
      const cosine = Math.min(1, Math.max(-1, start.reduce((sum, value, j) => sum + value * end[j], 0)));
      const dogleg = Math.acos(cosine);
      if (dogleg > Math.PI - 1e-7) throw new Error(`Stasiun ${i} dan ${i + 1} memiliki arah yang berlawanan.`);
      const origin = points.at(-1);
      const md = survey[i].md;
      const normal = dogleg < 1e-7 ? [0, 0, 0] : end.map((value, j) => (value - cosine * start[j]) / Math.sin(dogleg));
      const arc = { origin, start, normal, dogleg, length: md - origin.md };
      const point = arcPoint(arc, md);
      if (![point.north, point.east, point.tvd].every(Number.isFinite)) throw new Error("Koordinat survei di luar rentang angka.");
      points.push({ ...point, arc });
    }
    cache.set(survey, points);
    return points;
  }

  function parseRows(rows) {
    rows = rows.filter(row => row.some(cell => String(cell ?? "").trim()));
    let columns = [0, 1, 2];
    let lineOffset = 0;
    const first = (rows[0] || []).map(cell => String(cell ?? "").trim().toLowerCase().replaceAll("_", " "));
    const md = first.findIndex(cell => /^(md\b|measured depth\b)/.test(cell));
    if (md >= 0) {
      columns = [md, first.findIndex(cell => /^(inc\b|inclination\b|inklinasi\b)/.test(cell)),
        first.findIndex(cell => /^(azi\b|azimuth\b|azimut\b)/.test(cell))];
      if (columns.includes(-1)) throw new Error("Header survei harus memuat MD, Inc, dan Azi.");
      if (/\b(m|meter|metre)s?\b/.test(first[md])) throw new Error("Gunakan MD dalam ft pada survei.");
      rows = rows.slice(1);
      lineOffset = 1;
    }
    if (rows.length < 2) throw new Error("Masukkan minimal dua stasiun survei.");
    let previous = -1;
    const result = rows.map((row, i) => {
      const [md, inc, azi] = columns.map(column => number(row[column]));
      if (![md, inc, azi].every(Number.isFinite) || (i === 0 ? md !== 0 : md <= previous) ||
          inc < 0 || inc > 180 || azi < 0 || azi > 360) {
        throw new Error(`Baris ${i + 1 + lineOffset}: MD harus meningkat dari 0, Inc 0–180°, dan Azi 0–360°.`);
      }
      previous = md;
      return { md, inc, azi: azi % 360 };
    });
    model(result);
    return result;
  }

  function restore(raw) {
    if (!Array.isArray(raw)) return null;
    try {
      return parseRows(raw.map(station => [station?.md, station?.inc, station?.azi]));
    } catch {
      return null;
    }
  }

  function pointAt(points, md) {
    if (!Number.isFinite(md) || md < 0 || md > points.at(-1).md) return null;
    let low = 0;
    let high = points.length - 1;
    while (low < high) {
      const mid = (low + high) >>> 1;
      if (points[mid].md < md) low = mid + 1;
      else high = mid;
    }
    return points[low].md === md ? points[low] : arcPoint(points[low].arc, md);
  }

  function path(points) {
    const result = [points[0]];
    for (const station of points.slice(1)) {
      const { arc } = station;
      const steps = Math.max(1, Math.ceil(arc.dogleg / (2 * radians)));
      for (let i = 1; i < steps; i += 1) result.push(arcPoint(arc, arc.origin.md + i * arc.length / steps));
      result.push(station);
    }
    return result;
  }

  function section(points) {
    const offset = point => Math.hypot(point.east, point.north);
    const end = points.at(-1);
    const reference = offset(end) > 1e-6 ? end :
      points.reduce((farthest, point) => offset(point) > offset(farthest) ? point : farthest);
    const angle = offset(reference) > 1e-6 ? Math.atan2(reference.east, reference.north) : 0;
    return { azimuth: (angle / radians + 360) % 360,
      project: point => point.north * Math.cos(angle) + point.east * Math.sin(angle) };
  }

  window.WellSurvey = { number, textRows, parseRows, restore, model, pointAt, path, section };
})();
