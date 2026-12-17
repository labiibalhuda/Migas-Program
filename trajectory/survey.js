(function () {
  "use strict";

  const radians = Math.PI / 180;
  const cache = new WeakMap();
  const lookupCache = new WeakMap();
  const depthEpsilon = 1e-8;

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

  async function readFile(file) {
    if (!/\.xlsx?$/i.test(file.name)) return parseRows(textRows(await file.text()));
    const workbook = window.XLSX.read(await file.arrayBuffer(), { type: "array" });
    const sheet = workbook.Sheets[workbook.SheetNames[0]];
    if (!sheet) throw new Error("Lembar pertama Excel kosong.");
    return parseRows(window.XLSX.utils.sheet_to_json(sheet, { header: 1, defval: "", blankrows: false }));
  }

  function stationAtOrAfter(points, md) {
    let low = 0;
    let high = points.length - 1;
    while (low < high) {
      const mid = (low + high) >>> 1;
      if (points[mid].md < md) low = mid + 1;
      else high = mid;
    }
    return low;
  }

  function pointAt(points, md) {
    if (!Number.isFinite(md) || md < 0 || md > points.at(-1).md) return null;
    const index = stationAtOrAfter(points, md);
    return points[index].md === md ? points[index] : arcPoint(points[index].arc, md);
  }

  function inclinationAt(arc, md) {
    const angle = arc.dogleg * (md - arc.origin.md) / arc.length;
    const vertical = arc.dogleg < 1e-7 ? arc.start[2] : arc.start[2] * Math.cos(angle) + arc.normal[2] * Math.sin(angle);
    return Math.acos(Math.min(1, Math.max(-1, vertical))) / radians;
  }

  function depthIntervals(points) {
    return points.slice(1).flatMap(point => {
      const arc = point.arc;
      const ends = [arc.origin];
      if (arc.dogleg >= 1e-7) {
        // d(TVD)/d(MD) = startZ cos(angle) + normalZ sin(angle).
        const zero = (Math.atan2(-arc.start[2], arc.normal[2]) + Math.PI) % Math.PI;
        if (zero > 0 && zero < arc.dogleg) {
          ends.push(arcPoint(arc, arc.origin.md + arc.length * zero / arc.dogleg));
        }
      }
      ends.push(point);
      return ends.slice(1).map((end, i) => ({ start: ends[i], end, arc }));
    });
  }

  function solveTvd(interval, tvd) {
    const { start, end, arc } = interval;
    if (Math.abs(tvd - start.tvd) <= depthEpsilon) return start.md;
    if (Math.abs(tvd - end.tvd) <= depthEpsilon) return end.md;
    const descending = end.tvd > start.tvd;
    let low = start.md;
    let high = end.md;
    for (let i = 0; i < 60 && high - low > depthEpsilon; i++) {
      const middle = low + (high - low) / 2;
      if ((arcPoint(arc, middle).tvd < tvd) === descending) low = middle;
      else high = middle;
    }
    return low + (high - low) / 2;
  }

  function depthLookup(survey) {
    if (lookupCache.has(survey)) return lookupCache.get(survey);
    const points = model(survey);
    const intervals = depthIntervals(points);
    const last = points.at(-1);
    const lastInc = survey.at(-1).inc;
    const lastVertical = lastInc === 90 ? 0 : Math.cos(lastInc * radians);

    function byMd(md, extrapolate = false) {
      if (!Number.isFinite(md) || md < 0) return null;
      if (md > last.md) {
        const tvd = last.tvd + (md - last.md) * lastVertical;
        return extrapolate && Number.isFinite(tvd) ? { md, tvd, inc: lastInc, extrapolated: true } : null;
      }
      const i = stationAtOrAfter(points, md);
      const station = points[i];
      if (station.md === md) return { md, tvd: station.tvd, inc: survey[i].inc, extrapolated: false };
      return { md, tvd: arcPoint(station.arc, md).tvd, inc: inclinationAt(station.arc, md), extrapolated: false };
    }

    function byTvd(tvd, extrapolate = false) {
      const hits = [];
      if (!Number.isFinite(tvd)) return hits;
      for (const interval of intervals) {
        const { start, end } = interval;
        if (tvd < Math.min(start.tvd, end.tvd) - depthEpsilon || tvd > Math.max(start.tvd, end.tvd) + depthEpsilon) continue;
        const flat = Math.abs(end.tvd - start.tvd) <= depthEpsilon &&
          Math.abs(interval.arc.start[2]) < 1e-12 && Math.abs(interval.arc.normal[2]) < 1e-12;
        const md = flat ? start.md : solveTvd(interval, tvd);
        const previous = hits.at(-1);
        if (previous && Math.abs((previous.mdEnd ?? previous.md) - md) <= depthEpsilon) {
          if (flat) previous.mdEnd = end.md;
        } else if (flat) {
          hits.push({ md, mdEnd: end.md, tvd, inc: 90, extrapolated: false });
        } else {
          hits.push({ ...byMd(md), tvd });
        }
      }
      if (extrapolate && lastVertical === 0 && Math.abs(tvd - last.tvd) <= depthEpsilon) {
        hits.push({ md: last.md, mdEnd: Infinity, tvd, inc: lastInc, extrapolated: true });
      } else if (extrapolate && lastVertical !== 0) {
        const md = last.md + (tvd - last.tvd) / lastVertical;
        if (Number.isFinite(md) && md - last.md > depthEpsilon) hits.push({ md, tvd, inc: lastInc, extrapolated: true });
      }
      return hits;
    }

    const lookup = { byMd, byTvd };
    lookupCache.set(survey, lookup);
    return lookup;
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

  window.WellSurvey = { number, textRows, parseRows, restore, readFile, model, pointAt, depthLookup, path, section };
})();
