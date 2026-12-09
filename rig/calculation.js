(function (root) {
  "use strict";

  function readNumber(value) {
    const text = String(value ?? "").trim();
    if (!text) return NaN;
    return Number(text.replace(",", "."));
  }

  function parseSurvey(text) {
    const stations = [];
    const lines = text.split(/\r?\n/);
    let headerSeen = false;
    for (const [index, line] of lines.entries()) {
      if (!line.trim()) continue;
      const cells = (line.includes("\t") ? line.split("\t") :
        line.includes(";") ? line.split(";") :
        line.includes(",") ? line.split(",") : line.trim().split(/\s+/)).map(cell => cell.trim());
      if (!stations.length && !headerSeen && /^(md\b|measured depth\b)/i.test(cells[0])) {
        headerSeen = true;
        continue;
      }
      while (cells.length > 2 && cells.at(-1) === "") cells.pop();
      const [md, inc, azi] = cells.map(readNumber);
      if (cells.length < 2 || cells.length > 3 || !Number.isFinite(md) || md < 0 ||
          !Number.isFinite(inc) || inc < 0 || inc > 180 ||
          (cells.length === 3 && (!Number.isFinite(azi) || azi < 0 || azi > 360))) {
        throw new Error(`Baris survei ${index + 1}: isi MD (≥ 0), inklinasi (0–180°), dan azimuth opsional (0–360°).`);
      }
      if (stations.length && md <= stations.at(-1).md) {
        throw new Error(`Baris survei ${index + 1}: MD harus bertambah tanpa duplikat.`);
      }
      stations.push({ md, inc });
    }
    if (stations.length < 2 || stations[0].md !== 0) {
      throw new Error("Gunakan minimal dua stasiun survei, mulai dari MD 0.");
    }
    return stations;
  }

  function calculateRig(survey, strings, settings) {
    const intervals = survey.slice(1).map(({ md, inc }, index) => {
      const radians = inc * Math.PI / 180;
      return { from: survey[index].md, to: md, cos: Math.cos(radians), sin: Math.sin(radians) };
    });
    const td = survey.at(-1).md;
    const {
      block, overpull, buoyancy, speed, transmission, mechanical, blockEfficiency,
      pipeWeight, pipeFriction
    } = settings;
    const hpDivisor = 33000 * transmission * mechanical * blockEfficiency;
    const ordered = strings.slice().sort((a, b) => a.shoe - b.shoe);
    let previousShoe = 0;

    function stringLoads(string, top, includeRunningPipe = false) {
      let axial = 0;
      let drag = 0;
      for (const { from, to, cos, sin } of intervals) {
        if (from >= string.shoe) break;
        const length = Math.max(0, Math.min(to, string.shoe) - Math.max(from, top));
        const runningLength = includeRunningPipe ? Math.max(0, Math.min(to, top) - from) : 0;
        const weight = length * string.weight + runningLength * pipeWeight;
        axial += weight * cos;
        drag += weight * sin * string.friction;
      }
      const withBlock = axial + block;
      const buoyedDragOverpull = (drag + overpull) * buoyancy;
      const total = withBlock + buoyedDragOverpull;
      return {
        ...string, top, length: string.shoe - top, axial, withBlock, drag,
        buoyedAxial: axial * buoyancy, buoyedDragOverpull, total,
        hp: total * speed / hpDivisor
      };
    }

    const cases = ordered.map(string => {
      if (!(string.shoe > previousShoe)) {
        throw new Error(`${string.name}: shoe MD harus unik dan lebih dari 0.`);
      }
      const liner = string.type === "liner";
      const top = liner ? previousShoe - string.overlap : 0;
      if (liner && (previousShoe === 0 || top < 0)) {
        throw new Error(`${string.name}: liner memerlukan shoe sebelumnya dan overlap yang tidak melebihi MD shoe tersebut.`);
      }
      if (top >= td) {
        throw new Error(`${string.name}: survei harus melewati top of liner (${top} ft MD).`);
      }
      previousShoe = string.shoe;
      return stringLoads(string, top, liner);
    });
    cases.push(stringLoads({
      type: "pipe", name: "Drill pipe", grade: "", shoe: td, weight: pipeWeight, friction: pipeFriction
    }, 0));

    const maxLoad = cases.reduce((max, item) => item.total > max.total ? item : max);
    const maxHp = cases.reduce((max, item) => item.hp > max.hp ? item : max);
    const sensitivity = [40, 50, 60, 70, 80, 90, 100].map(rate => ({
      speed: rate, hp: cases.map(item => item.total * rate / hpDivisor)
    }));
    return { cases, maxLoad, maxHp, sensitivity, td, partial: ordered.filter(item => item.shoe > td) };
  }

  const api = { readNumber, parseSurvey, calculateRig };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.RigCapacityCalculation = api;
})(globalThis);
