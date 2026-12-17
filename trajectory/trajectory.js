/**
 * Well Trajectory Automation — integrated as Migas Program tab.
 * Pure client-side solver ported from the Python backend.
 * ALL features from original: lateral mode, specified targets mode,
 * surface coord modes, HD mode, presets, advisory, validation,
 * tolerance, search stations, raw solver response, unit converter.
 * Provides: window.WellTrajectory = { init, snapshot, load, redraw }
 */
(function () {
  "use strict";

  /* ───── solver core (ported from Python) ───── */
  const DEG = Math.PI / 180;
  const RAD = 180 / Math.PI;

  function buildRadius(bur, lNorm) { lNorm = lNorm || 30; return 180 * lNorm / (Math.PI * bur); }

  function buildDisplacements(bur, iLatDeg, lNorm) {
    lNorm = lNorm || 30;
    const r = buildRadius(bur, lNorm);
    const i = iLatDeg * DEG;
    return { dtvd: r * Math.sin(i), dhd: r * (1 - Math.cos(i)) };
  }

  function lateralKop(tvd, bur, iLatDeg) {
    iLatDeg = iLatDeg || 90;
    const d = buildDisplacements(bur, iLatDeg);
    return { kop: tvd - d.dtvd, hd: d.dhd };
  }

  function minCurvStep(md1, inc1, azi1, md2, inc2, azi2, lNorm) {
    lNorm = lNorm || 30;
    const dmd = md2 - md1;
    const i1 = inc1 * DEG, i2 = inc2 * DEG, a1 = azi1 * DEG, a2 = azi2 * DEG;
    let cb = Math.cos(i2 - i1) - Math.sin(i1) * Math.sin(i2) * (1 - Math.cos(a2 - a1));
    cb = Math.max(-1, Math.min(1, cb));
    const b = Math.acos(cb);
    const rf = b < 1e-7 ? 1 : (2 / b) * Math.tan(b / 2);
    const dn = dmd / 2 * (Math.sin(i1) * Math.cos(a1) + Math.sin(i2) * Math.cos(a2)) * rf;
    const de = dmd / 2 * (Math.sin(i1) * Math.sin(a1) + Math.sin(i2) * Math.sin(a2)) * rf;
    const dt = dmd / 2 * (Math.cos(i1) + Math.cos(i2)) * rf;
    const dls = dmd === 0 ? 0 : b * RAD / dmd * lNorm;
    return { dN: dn, dE: de, dTVD: dt, dls: dls };
  }

  function integrateSurvey(stations, lNorm) {
    lNorm = lNorm || 30;
    let n = 0, e = 0, tvd = 0;
    const out = [Object.assign({}, stations[0], { north: 0, east: 0, tvd: 0, dls: 0, vs: 0 })];
    for (let idx = 1; idx < stations.length; idx++) {
      const st = stations[idx];
      const s = minCurvStep(stations[idx - 1].md, stations[idx - 1].inc, stations[idx - 1].azi,
        st.md, st.inc, st.azi, lNorm);
      n += s.dN; e += s.dE; tvd += s.dTVD;
      out.push(Object.assign({}, st, { north: n, east: e, tvd: tvd, dls: s.dls, vs: Math.sqrt(n * n + e * e) }));
    }
    return out;
  }

  function lateralAtDip(kop, bur, td, lateralLen, dip, azi, step, lNorm) {
    step = step || 30; lNorm = lNorm || 30;
    dip = dip || 90; azi = azi || 0;
    const st = [{ md: 0, inc: 0, azi: azi }];
    let md = 0;
    while (md < kop) { md = Math.min(md + step, kop); st.push({ md, inc: 0, azi }); }
    const endBuild = Math.min(kop + (dip / bur) * lNorm, td);
    while (md < endBuild) { md = Math.min(md + step, endBuild); st.push({ md, inc: Math.max(0, (md - kop) * bur / lNorm), azi }); }
    while (md < td) { md = Math.min(md + step, td); st.push({ md, inc: dip, azi }); }
    return integrateSurvey(st, lNorm);
  }

  /* ───── S-type stations: vertical → build → hold → drop → tangent ───── */
  function sTypeStations(kop, bur, dor, holdInc, tangentInc, td, azi, step, lNorm) {
    step = step || 30; lNorm = lNorm || 30;
    azi = azi || 0;
    tangentInc = tangentInc || 0; // final tangent inclination (0 = back to vertical)
    const st = [{ md: 0, inc: 0, azi }];
    let md = 0;
    // 1. Vertical to KOP
    while (md < kop) { md = Math.min(md + step, kop); st.push({ md, inc: 0, azi }); }
    // 2. Build: 0 → holdInc
    const buildMd = (holdInc / bur) * lNorm;
    const endBuild = kop + buildMd;
    while (md < endBuild && md < td) {
      md = Math.min(md + step, Math.min(endBuild, td));
      st.push({ md, inc: Math.max(0, Math.min(holdInc, (md - kop) * bur / lNorm)), azi });
    }
    if (md >= td) return integrateSurvey(st, lNorm);
    // 3. Compute drop section MD
    const dropAngle = holdInc - tangentInc; // degrees to drop
    if (dropAngle <= 0) {
      // No drop needed — hold to TD (effectively a J-type)
      while (md < td) { md = Math.min(md + step, td); st.push({ md, inc: holdInc, azi }); }
      return integrateSurvey(st, lNorm);
    }
    const dropMd = (dropAngle / dor) * lNorm;
    // 4. Compute tangent section TVD contribution to find hold length
    // S-type geometry: vertical(KOP) + build(buildMd) + hold(holdMd) + drop(dropMd) + tangent(tangMd) = TD
    // holdMd + tangMd = TD - KOP - buildMd - dropMd
    const remainMd = td - kop - buildMd - dropMd;
    if (remainMd <= 0) {
      // Not enough room for hold + tangent; just build and drop within TD
      const startDrop = md;
      const endDrop = Math.min(md + dropMd, td);
      while (md < endDrop) {
        md = Math.min(md + step, endDrop);
        const dropped = (md - startDrop) * dor / lNorm;
        st.push({ md, inc: Math.max(tangentInc, holdInc - dropped), azi });
      }
      while (md < td) { md = Math.min(md + step, td); st.push({ md, inc: tangentInc, azi }); }
      return integrateSurvey(st, lNorm);
    }
    // Split remainder: use TVD-based geometry to decide hold vs tangent
    // Hold section is at constant holdInc, tangent at tangentInc
    // We want TVD at TD to roughly match target. For S-type with known target TVD,
    // the hold length is computed so total TVD works out.
    // Simple approach: tangent goes to TD, hold fills the rest
    const tangMd = Math.max(0, remainMd * 0.5); // roughly half-and-half, can be refined
    const holdMd = remainMd - tangMd;
    // 4a. Hold at holdInc
    const endHold = md + holdMd;
    while (md < endHold && md < td) {
      md = Math.min(md + step, Math.min(endHold, td));
      st.push({ md, inc: holdInc, azi });
    }
    // 4b. Drop: holdInc → tangentInc
    const dropStart = md;
    const endDrop = md + dropMd;
    while (md < endDrop && md < td) {
      md = Math.min(md + step, Math.min(endDrop, td));
      const dropped = (md - dropStart) * dor / lNorm;
      st.push({ md, inc: Math.max(tangentInc, holdInc - dropped), azi });
    }
    // 4c. Tangent at tangentInc to TD
    while (md < td) { md = Math.min(md + step, td); st.push({ md, inc: tangentInc, azi }); }
    return integrateSurvey(st, lNorm);
  }

  /* ───── S-type KOP computation (from solver.py) ───── */
  function sTypeKop(targetTvd, bur, dor, holdInc, lNorm) {
    lNorm = lNorm || 30;
    const bd1 = buildDisplacements(bur, holdInc, lNorm);
    const bd2 = buildDisplacements(dor, 90 - holdInc, lNorm);
    const kop = targetTvd - bd1.dtvd - bd2.dtvd;
    return { kop, hd: bd1.dhd + bd2.dhd };
  }

  /* ───── Slant stations: vertical → build → tangent at angle ───── */
  function slantStations(kop, bur, slantInc, td, azi, step, lNorm) {
    step = step || 30; lNorm = lNorm || 30;
    azi = azi || 0;
    const st = [{ md: 0, inc: 0, azi }];
    let md = 0;
    // Vertical to KOP
    while (md < kop) { md = Math.min(md + step, kop); st.push({ md, inc: 0, azi }); }
    // Build: 0 → slantInc
    const endBuild = kop + (slantInc / bur) * lNorm;
    while (md < endBuild && md < td) {
      md = Math.min(md + step, Math.min(endBuild, td));
      st.push({ md, inc: Math.max(0, Math.min(slantInc, (md - kop) * bur / lNorm)), azi });
    }
    // Tangent at slantInc to TD
    while (md < td) { md = Math.min(md + step, td); st.push({ md, inc: slantInc, azi }); }
    return integrateSurvey(st, lNorm);
  }

  /* ───── distance helpers ───── */
  function distToTrajectory(stations, north, east, tvd) {
    let best = Infinity;
    for (let i = 0; i < stations.length - 1; i++) {
      const a = stations[i], b = stations[i + 1];
      const av = [a.north, a.east, a.tvd], bv = [b.north, b.east, b.tvd];
      const pt = [north, east, tvd];
      const v = [bv[0] - av[0], bv[1] - av[1], bv[2] - av[2]];
      const w = [pt[0] - av[0], pt[1] - av[1], pt[2] - av[2]];
      const vv = v[0] * v[0] + v[1] * v[1] + v[2] * v[2];
      const t = vv === 0 ? 0 : Math.max(0, Math.min(1, (w[0] * v[0] + w[1] * v[1] + w[2] * v[2]) / vv));
      const d2 = (pt[0] - (av[0] + t * v[0])) ** 2 + (pt[1] - (av[1] + t * v[1])) ** 2 + (pt[2] - (av[2] + t * v[2])) ** 2;
      best = Math.min(best, Math.sqrt(d2));
    }
    return stations.length > 1 ? best : Infinity;
  }

  /* ───── Specified-target solver (ported from routes.py) ───── */
  function specifiedTargetCandidates(params) {
    const targets = params.targets;
    if (!targets || !targets.length) return [];
    const final = targets[targets.length - 1];
    const north = final.north;
    const east = final.east;
    if (north == null || east == null) return [];
    const hd = Math.hypot(north, east);
    let azi = hd ? (Math.atan2(east, north) * RAD + 360) % 360 : 0;
    const dip = final.inclination != null ? final.inclination : 90;
    if (final.azimuth != null) azi = final.azimuth;

    const lo = params.minBur, hi = params.maxDls;
    if (hi < lo) return [];
    const candidates = [];
    const samples = Math.max(2, Math.min(params.budget || 240, 240));

    for (let j = 0; j <= samples; j++) {
      const bur = lo + (hi - lo) * j / samples;
      const buildMd = dip * 30.0 / bur;
      const bd = buildDisplacements(bur, dip);
      const cosDip = Math.cos(dip * DEG), sinDip = Math.sin(dip * DEG);
      if (Math.abs(sinDip) < 1e-7) continue;

      const holdFromHd = (hd - bd.dhd) / sinDip;
      let kop, holdMd;
      if (Math.abs(cosDip) < 1e-7) {
        holdMd = Math.max(0, holdFromHd);
        kop = final.tvd - bd.dtvd;
      } else {
        kop = final.tvd - bd.dtvd - Math.max(0, holdFromHd) * cosDip;
        if (kop < params.minKop) {
          kop = params.minKop;
          holdMd = (final.tvd - kop - bd.dtvd) / cosDip;
        } else {
          holdMd = Math.max(0, holdFromHd);
        }
      }
      if (holdMd < -1e-6) continue;
      holdMd = Math.max(0, holdMd);
      if (kop < params.minKop) continue;
      if (params.maxKop != null && kop > params.maxKop) continue;

      const td = kop + buildMd + holdMd;
      const stations = lateralAtDip(kop, bur, td, holdMd, dip, azi, params.step || 30);

      // evaluate target hit
      const end = stations[stations.length - 1];
      const endpointError = Math.sqrt((end.north - north) ** 2 + (end.east - east) ** 2 + (end.tvd - final.tvd) ** 2);

      // check all waypoints
      const waypointErrors = [];
      let allHit = true;
      for (const target of targets) {
        if (target.north == null || target.east == null) {
          allHit = false;
          waypointErrors.push(Infinity);
          continue;
        }
        const err = distToTrajectory(stations, target.north, target.east, target.tvd);
        waypointErrors.push(err);
        // find nearest station
        let nearest = stations[0];
        let bestD = Infinity;
        for (const st of stations) {
          const d = (st.north - target.north) ** 2 + (st.east - target.east) ** 2 + (st.tvd - target.tvd) ** 2;
          if (d < bestD) { bestD = d; nearest = st; }
        }
        if (err > (target.tolerance || 5)) allHit = false;
        if (target.inclination != null && Math.abs(nearest.inc - target.inclination) > 1) allHit = false;
        if (target.azimuth != null) {
          const azDiff = Math.abs(((nearest.azi - target.azimuth + 180) % 360) - 180);
          if (azDiff > 1) allHit = false;
        }
      }

      candidates.push({
        td, max_dls: bur, kop, bur, hd: bd.dhd, stations,
        hold_inc: dip, azi, lat: holdMd,
        hit_error_m: endpointError,
        target_errors_m: waypointErrors,
        within_tolerance: allHit
      });
    }
    return candidates;
  }

  /* ───── Scoring and selection (ported from optimizer.py) ───── */
  function scorePool(pool) {
    if (!pool.length) return pool;
    const mx = k => { let m = 0; for (const c of pool) m = Math.max(m, Math.abs(c[k] || 0)); return m || 1; };
    const t = mx("td"), d = mx("max_dls"), cl = mx("cumulative_dl"), k = mx("kop");
    for (const c of pool) {
      c.cumulative_dl = (c.stations || []).reduce((s, st) => s + (st.dls || 0), 0);
      c.score = 0.45 * (c.td || 0) / t + 0.30 * (c.max_dls || 0) / d
        + 0.20 * (c.cumulative_dl || 0) / (mx("cumulative_dl") || 1)
        - 0.05 * (c.kop || 0) / k;
    }
    return pool;
  }

  function distinct3(pool, dkop, dbur) {
    dkop = dkop || 25; dbur = dbur || 0.25;
    if (pool.length < 3) return pool.slice();
    const out = [];
    // seed
    const seed = [
      pool.reduce((a, b) => (a.td || 0) < (b.td || 0) ? a : b),
      pool.reduce((a, b) => (a.max_dls || 0) < (b.max_dls || 0) ? a : b),
      pool.reduce((a, b) => (a.kop || 0) > (b.kop || 0) ? a : b)
    ];
    for (const c of seed) if (!out.includes(c)) out.push(c);
    const sorted = pool.slice().sort((a, b) => -Math.abs(a.kop - out[0].kop) + Math.abs(b.kop - out[0].kop));
    for (const c of sorted) {
      if (out.length >= 3) break;
      if (out.includes(c)) continue;
      if (out.some(o => Math.abs(c.kop - o.kop) < dkop && Math.abs(c.bur - o.bur) < dbur)) continue;
      out.push(c);
    }
    return out.slice(0, 3);
  }

  /* ───── Solve BUR for known HD (ported from routes.py) ───── */
  function solveBurForHd(tvd, hd, minBur, maxDls) {
    let best = null, bestGap = null;
    for (let bur = minBur; bur <= maxDls; bur = Math.round((bur + 0.05) * 100) / 100) {
      const res = lateralKop(tvd, bur);
      const gap = Math.abs(res.hd - hd);
      if (bestGap === null || gap < bestGap) { best = bur; bestGap = gap; }
    }
    return best;
  }

  /* ───── Hit error (ported from routes.py) ───── */
  function hitError(cand, params) {
    const st = cand.stations || [];
    if (!st.length) return 0;
    const last = st[st.length - 1];
    let tvd, dn = 0, de = 0;
    if (params.targetMode === "lateral") {
      tvd = params.targetTvd;
    } else if (params.targets && params.targets.length) {
      const tgt = params.targets[0];
      tvd = tgt.tvd;
      if (tgt.north != null) dn = last.north - tgt.north;
      if (tgt.east != null) de = last.east - tgt.east;
    } else {
      tvd = last.tvd;
    }
    const dt = last.tvd - tvd;
    return Math.sqrt(dn * dn + de * de + dt * dt);
  }

  /* ───── Main optimizer ───── */
  function optimize(params, progressCb) {
    const p = params;
    let minBur = p.minBur || 1;
    let maxDls = p.maxDls || 3;
    const minKop = p.minKop || 150;
    const maxKop = p.maxKop || null;
    const rkb = p.rkb || 0;
    const budget = Math.min(p.budget || 500, 1000);

    if (maxDls < minBur) {
      return { error: "Max DLS (" + maxDls.toFixed(2) + ") too low for Min BUR (" + minBur.toFixed(2) + "). Increase Max DLS.", suggested_max_dls: minBur };
    }

    if (progressCb) progressCb(5, "Building candidates...");

    let picked;

    if (p.targetMode === "specified" && p.targets && p.targets.length) {
      /* ---- SPECIFIED TARGETS MODE ---- */
      if (progressCb) progressCb(10, "Running specified-target solver...");
      const finalTgt = p.targets[p.targets.length - 1];
      const solverDip = finalTgt.inclination != null ? finalTgt.inclination : 90;
      const solverAzi = finalTgt.azimuth;
      if (progressCb) progressCb(15, "Solver using Inc=" + solverDip + "° Azi=" + (solverAzi != null ? solverAzi : "auto") + "° from final target");

      const cands = specifiedTargetCandidates({
        targets: p.targets,
        minBur, maxDls, minKop, maxKop,
        budget: Math.min(budget, 240),
        step: p.stationInterval || 30
      });

      if (progressCb) progressCb(60, "Found " + cands.length + " specified-target candidates...");

      if (!cands.length) {
        return { error: "No feasible trajectory found for the specified target(s). Check target coordinates, TVD, inclination, KOP and BUR/DLS limits." };
      }

      scorePool(cands);
      // hits rank above misses
      const hitCands = cands.filter(c => c.within_tolerance);
      const missCands = cands.filter(c => !c.within_tolerance);
      const rankedPool = hitCands.length >= 3 ? hitCands : hitCands.concat(missCands);
      picked = distinct3(rankedPool, 25, 0.25);
      if (picked.length < 3) {
        for (const c of rankedPool) {
          if (!picked.includes(c)) picked.push(c);
          if (picked.length >= 3) break;
        }
      }
      picked = picked.slice(0, 3);

    } else {
      /* ---- LATERAL ONLY MODE ---- */
      const tvd = p.targetTvd || 2000;
      const dip = p.dip || 90;
      const latLen = p.lateralLength || 1000;
      const azi = p.azimuth != null && p.azimuth !== "" ? Number(p.azimuth) : 0;

      // HD mode: known HD
      if (p.hdMode === "KNOWN" && p.knownHd) {
        const need = solveBurForHd(tvd, p.knownHd, minBur, maxDls);
        if (need === null) {
          return { error: "Cannot reach the specified HD to Heel. Try increasing Max DLS.", suggested_max_dls: Math.round(maxDls * 1.5 * 100) / 100 };
        }
        minBur = Math.round(Math.max(minBur, need - 0.25) * 100) / 100;
        maxDls = Math.round((need + 0.25) * 100) / 100;
      }

      const _d = Math.min(dip, 180);
      const _s = Math.sin(_d * DEG) || 1;
      const _need = minKop + 180 * 30 / (Math.PI * maxDls) * _s;
      if (tvd < _need) {
        return {
          error: "Target TVD too shallow for this profile. Required: " + _need.toFixed(1) + " m.",
          suggested_max_dls: Math.round(180 * 30 * _s / (Math.PI * Math.max(tvd - minKop, 1)) * 100) / 100
        };
      }

      const pool = [];
      const profile = p.profileType || "J";
      for (let j = 0; j <= budget; j++) {
        const bur = minBur + (maxDls - minBur) * j / budget;
        let kop, td, stations, hd;

        if (profile === "S") {
          // S-type: vertical → build → hold → drop → tangent
          const dorVal = p.dor || 2;
          const tangentInc = p.tangentInc || 0;
          const sk = sTypeKop(tvd, bur, dorVal, dip);
          kop = sk.kop; hd = sk.hd;
          if (kop < minKop) continue;
          if (maxKop != null && kop > maxKop) continue;
          const buildMd = (dip / bur) * 30;
          const dropMd = ((dip - tangentInc) / dorVal) * 30;
          td = kop + buildMd + dropMd + latLen + 200; // extra for hold + tangent
          stations = sTypeStations(kop, bur, dorVal, dip, tangentInc, td, azi, p.stationInterval || 30);
          // Recompute td from actual station count
          td = stations.length ? stations[stations.length - 1].md : td;
        } else if (profile === "Slant") {
          // Slant: vertical → build → tangent at angle to TD
          const bd = buildDisplacements(bur, dip);
          kop = tvd - bd.dtvd;
          hd = bd.dhd;
          if (kop < minKop) continue;
          if (maxKop != null && kop > maxKop) continue;
          const buildMd = (dip / bur) * 30;
          // For slant, TD is computed from TVD geometry
          // TVD = KOP + build_tvd + tangent_tvd
          // tangent section at angle dip covers remaining TVD
          const tangentTvd = tvd - kop - bd.dtvd;
          const tangentMd = tangentTvd > 0 ? tangentTvd / Math.cos(dip * DEG) : 0;
          td = kop + buildMd + tangentMd + latLen;
          stations = slantStations(kop, bur, dip, td, azi, p.stationInterval || 30);
          td = stations.length ? stations[stations.length - 1].md : td;
        } else {
          // J-type (default): vertical → build → hold/lateral
          const bd = buildDisplacements(bur, dip);
          kop = tvd - bd.dtvd;
          hd = bd.dhd;
          if (kop < minKop) continue;
          if (maxKop != null && kop > maxKop) continue;
          const buildMd = (dip / bur) * 30;
          td = kop + buildMd + latLen;
          stations = lateralAtDip(kop, bur, td, latLen, dip, azi, p.stationInterval || 30);
        }
        pool.push({ td, max_dls: bur, kop, bur, hd: hd || 0, stations, hold_inc: dip, azi, lat: latLen, profileType: profile });

        if (progressCb && j % 50 === 0) progressCb(5 + Math.round(j / budget * 70), "Computing " + (j + 1) + "/" + (budget + 1) + " (" + profile + ") candidates...");
      }

      if (progressCb) progressCb(80, "Scoring candidates...");

      if (!pool.length) {
        return { error: "No feasible trajectory found. Check KOP and DLS constraints." };
      }

      pool.forEach(c => { c.cumulative_dl = (c.stations || []).reduce((s, st) => s + (st.dls || 0), 0); });
      scorePool(pool);

      picked = distinct3(pool, 25, 0.25);
      while (picked.length < 3 && picked.length < pool.length) {
        const next = pool.find(c => !picked.includes(c));
        if (next) picked.push(next); else break;
      }

      // For lateral mode, recompute stations with proper dip/azi
      for (const c of picked) {
        if (profile === "S") {
          c.stations = sTypeStations(c.kop, c.bur, p.dor || 2, dip, p.tangentInc || 0, c.td, azi, p.stationInterval || 30);
        } else if (profile === "Slant") {
          c.stations = slantStations(c.kop, c.bur, dip, c.td, azi, p.stationInterval || 30);
        } else {
          c.stations = lateralAtDip(c.kop, c.bur, c.td, latLen, dip, azi, p.stationInterval || 30);
        }
        c.hold_inc = dip;
        c.azi = azi;
        c.profileType = profile;
      }

      // Compute hit errors
      for (const c of picked) {
        c.hit_error_m = hitError(c, p);
        c.within_tolerance = c.hit_error_m <= 5.0;
      }
    }

    if (progressCb) progressCb(90, "Computing EOB and adding RKB...");

    // Finalize picked
    const titles = ["#1 Shortest Wellbore (Min TD)", "#2 Smoothest Path (Min DLS)", "#3 Deepest Safe KOP"];
    const candidates = picked.map((c, i) => {
      // Add RKB
      c.stations.forEach(s => { s.tvd += rkb; });
      const holdInc = c.hold_inc != null ? c.hold_inc : 90;
      c.eob = c.kop + (holdInc / c.bur) * 30;
      c.dor = c.profileType === "S" ? (p.dor || 2) : 0;
      const tangInc = c.profileType === "S" ? (p.tangentInc || 0) : holdInc;
      const dropAngle = holdInc - tangInc;
      const dropMdLen = c.dor > 0 ? (dropAngle / c.dor) * 30 : 0;
      c.stations.forEach((s, j) => {
        s.station_no = j + 1;
        if (s.md < c.kop) {
          s.section_type = "vertical";
        } else if (s.md < c.eob) {
          s.section_type = "build";
        } else if (c.profileType === "S" && dropAngle > 0) {
          // S-type: after build check if in hold, drop, or tangent
          if (s.inc != null && Math.abs(s.inc - holdInc) < 0.5) {
            s.section_type = "hold";
          } else if (s.inc != null && s.inc < holdInc - 0.5 && s.inc > tangInc + 0.5) {
            s.section_type = "drop";
          } else {
            s.section_type = "tangent";
          }
        } else if (c.profileType === "Slant") {
          s.section_type = s.inc != null && Math.abs(s.inc - holdInc) < 0.5 ? "tangent" : "build";
        } else {
          s.section_type = "lateral";
        }
      });
      return {
        rank: i + 1,
        strategy_label: titles[i] || "Candidate",
        summary_parameters: {
          profile_type: c.profileType || "J",
          kop: c.kop, bur: c.bur, td: c.td, hd_to_heel: c.hd,
          max_dls: c.max_dls,
          hold_inclination: c.hold_inc != null ? c.hold_inc : 90,
          eob: c.eob, lateral_length: c.lat || 0,
          target_azimuth: c.azi != null ? c.azi : 0,
          dor: c.dor || 0,
          tangent_inclination: tangInc
        },
        stations: c.stations,
        within_tolerance: c.within_tolerance,
        hit_error_m: c.hit_error_m || 0,
        target_errors_m: c.target_errors_m || [],
        kop: c.kop, bur: c.bur, td: c.td, hd: c.hd, max_dls: c.max_dls,
        hold_inc: c.hold_inc, azi: c.azi, lat: c.lat, eob: c.eob
      };
    });

    if (progressCb) progressCb(100, "Done!");
    return { candidates };
  }

  /* ───── UI state ───── */
  const state = {
    wellName: "Well-01",
    profileType: "J",         // "J", "S", "Slant"
    surfaceMode: "NE",        // "NE" or "LATLON"
    surfaceNorth: 0, surfaceEast: 0,
    surfaceLat: "", surfaceLon: "",
    rkb: 0,
    targetMode: "lateral",    // "lateral" or "specified"
    lateralLength: 1000,
    targetTvd: 2000,
    dip: 90,
    azimuth: "",
    hdMode: "SOLVE",          // "SOLVE" or "KNOWN"
    knownHd: "",
    minKop: 150,
    maxKop: "",
    maxDls: 3,
    minBur: 1,
    dor: 2,                   // Drop Off Rate for S-type (deg/30m)
    tangentInc: 0,            // Final tangent inclination for S-type (deg)
    budget: 500,
    stationInterval: 30,
    tolerance: 5,
    unit: "m",
    targets: [{ north: "", east: "", tvd: "", inc: "", azi: "", tolerance: 5 }],
    lastResult: null
  };

  const M2FT = 3.280839895;
  function displayLength(v) { return state.unit === "ft" ? v * M2FT : v; }
  function displayDls(v) { return state.unit === "ft" ? v * (30 / 30.48) : v; }
  function lengthUnit() { return state.unit === "ft" ? "ft" : "m"; }
  function dlsUnit() { return state.unit === "ft" ? "deg/100ft" : "deg/30m"; }

  /* ───── DOM helpers ───── */
  function $(id) { return document.getElementById(id); }
  function esc(s) { const d = document.createElement("div"); d.textContent = s; return d.innerHTML; }

  /* ───── PRESETS ───── */
  const PRESETS = {
    1: { name: "J-type Lateral", profileType: "J", targetMode: "lateral", lateralLength: 1000, targetTvd: 2000, dip: 90, maxDls: 3, minKop: 150 },
    2: { name: "Specified Targets", profileType: "J", targetMode: "specified", targets: [
      { north: 700, east: 0, tvd: 2000, inc: "", azi: "" },
      { north: 850, east: 0, tvd: 2000, inc: "", azi: "" },
      { north: 1000, east: 0, tvd: 2000, inc: "", azi: "" }
    ], maxDls: 2.5, minKop: 200 },
    3: { name: "S-type Well", profileType: "S", targetMode: "lateral", lateralLength: 0, targetTvd: 2500, dip: 45, maxDls: 3, minKop: 200, dor: 2, tangentInc: 0 },
    4: { name: "Slant Well", profileType: "Slant", targetMode: "lateral", lateralLength: 0, targetTvd: 2000, dip: 30, maxDls: 3, minKop: 150 },
    5: { name: "Short J-type", profileType: "J", targetMode: "lateral", lateralLength: 500, targetTvd: 1200, dip: 95, maxDls: 4, minKop: 120 }
  };

  function applyPreset(n) {
    const p = PRESETS[n]; if (!p) return;
    state.unit = "m";
    state.profileType = p.profileType || "J";
    state.maxDls = p.maxDls; state.minKop = p.minKop;
    state.targetMode = p.targetMode;
    if (p.dor != null) state.dor = p.dor;
    if (p.tangentInc != null) state.tangentInc = p.tangentInc;
    if (p.targetMode === "lateral") {
      state.lateralLength = p.lateralLength;
      state.targetTvd = p.targetTvd;
      state.dip = p.dip;
    } else if (p.targetMode === "specified" && p.targets) {
      state.targets = JSON.parse(JSON.stringify(p.targets));
    }
    renderPanel();
  }

  /* ───── Build the full panel ───── */
  function renderPanel() {
    const panel = $("traj-panel");
    if (!panel) return;

    const isLateral = state.targetMode === "lateral";
    const isNE = state.surfaceMode === "NE";
    const isHdKnown = state.hdMode === "KNOWN";

    // Build targets HTML
    let targetsHtml = "";
    (state.targets || [{ north: "", east: "", tvd: "", inc: "", azi: "" }]).forEach((t, i) => {
      targetsHtml += `<fieldset class="traj-tgt" data-idx="${i}">
        <legend>Target ${i + 1}</legend>
        <label>Northing <div class="split"><input type="number" step="any" class="tgt-n" value="${t.north}" /><span class="u-label">${lengthUnit()}</span></div></label>
        <label>Easting <div class="split"><input type="number" step="any" class="tgt-e" value="${t.east}" /><span class="u-label">${lengthUnit()}</span></div></label>
        <label>TVD <div class="split"><input type="number" step="any" class="tgt-t" value="${t.tvd}" /><span class="u-label">${lengthUnit()}</span></div></label>
        <label>Inclination (optional) <input type="number" step="any" class="tgt-i" value="${t.inc}" placeholder="auto" /></label>
        <label>Azimuth (optional) <input type="number" step="any" class="tgt-a" value="${t.azi}" placeholder="auto" /></label>
        ${(state.targets || []).length > 1 ? '<button type="button" class="btn ghost traj-rmtgt" data-idx="' + i + '">Remove</button>' : ''}
      </fieldset>`;
    });

    panel.innerHTML = `
      <section class="feature-box">
        <h2>Well Trajectory Planner</h2>
        <p class="micro">Generate top 3 trajectory candidates from surface to target.</p>
      </section>

      <section>
        <h2>Presets</h2>
        <div class="seg-control" role="group" style="flex-wrap:wrap">
          <button type="button" class="btn ghost traj-preset" data-p="1">J-type Lateral</button>
          <button type="button" class="btn ghost traj-preset" data-p="2">Specified Targets</button>
          <button type="button" class="btn ghost traj-preset" data-p="3">S-type Well</button>
          <button type="button" class="btn ghost traj-preset" data-p="4">Slant Well</button>
          <button type="button" class="btn ghost traj-preset" data-p="5">Short J-type</button>
        </div>
      </section>

      <section>
        <h2>Surface</h2>
        <label>Well name <input id="traj-well" type="text" value="${esc(state.wellName)}" spellcheck="false" /></label>
        <div class="seg-control" role="group">
          <button type="button" class="seg-btn traj-cm" data-m="NE" aria-pressed="${isNE}">North / East</button>
          <button type="button" class="seg-btn traj-cm" data-m="LATLON" aria-pressed="${!isNE}">Lat / Lon</button>
        </div>
        <div id="traj-nebox" ${isNE ? '' : 'hidden'}>
          <label>Surface North <div class="split"><input id="traj-snorth" type="number" step="any" value="${state.surfaceNorth}" /><span class="u-label">${lengthUnit()}</span></div></label>
          <label>Surface East <div class="split"><input id="traj-seast" type="number" step="any" value="${state.surfaceEast}" /><span class="u-label">${lengthUnit()}</span></div></label>
        </div>
        <div id="traj-llbox" ${isNE ? 'hidden' : ''}>
          <label>Latitude <input id="traj-slat" type="number" step="any" value="${state.surfaceLat}" /></label>
          <label>Longitude <input id="traj-slon" type="number" step="any" value="${state.surfaceLon}" /></label>
        </div>
        <label>RKB elevation <div class="split"><input id="traj-rkb" type="number" step="any" value="${state.rkb}" /><span class="u-label">${lengthUnit()}</span></div></label>
      </section>

      <section>
        <h2>Target Mode</h2>
        <div class="seg-control" role="group">
          <button type="button" class="seg-btn traj-tm" data-t="lateral" aria-pressed="${isLateral}">Lateral only</button>
          <button type="button" class="seg-btn traj-tm" data-t="specified" aria-pressed="${!isLateral}">Specified targets</button>
        </div>
      </section>

      <section>
        <h2>Well Profile Type</h2>
        <div class="seg-control" role="group">
          <button type="button" class="seg-btn traj-profile" data-pt="J" aria-pressed="${state.profileType === "J"}">J-type</button>
          <button type="button" class="seg-btn traj-profile" data-pt="S" aria-pressed="${state.profileType === "S"}">S-type</button>
          <button type="button" class="seg-btn traj-profile" data-pt="Slant" aria-pressed="${state.profileType === "Slant"}">Slant</button>
        </div>
        <p class="micro" style="margin-top:4px">
          ${state.profileType === "J" ? "J-type: Vertical → Build → Hold/Lateral to TD" :
            state.profileType === "S" ? "S-type: Vertical → Build → Hold → Drop → Tangent to TD" :
            "Slant: Vertical → Build → Tangent at angle to TD"}
        </p>
      </section>

      <section id="traj-stype-box" ${state.profileType === "S" ? '' : 'hidden'}>
        <h2>S-type Parameters</h2>
        <label>Drop Off Rate (DOR) <div class="split"><input id="traj-dor" type="number" step="any" min="0.1" value="${state.dor}" /><span class="u-label">${dlsUnit()}</span></div></label>
        <label>Final tangent inclination <div class="split"><input id="traj-tangentinc" type="number" step="any" min="0" max="90" value="${state.tangentInc}" /><span class="u-label">deg</span></div></label>
        <p class="micro">0° = drop back to vertical. Set to desired final angle.</p>
      </section>

      <section id="traj-latbox" ${isLateral ? '' : 'hidden'}>
        <h2>${state.profileType === "J" ? "Lateral Target" : state.profileType === "S" ? "Well Target" : "Slant Target"}</h2>
        <label>Target TVD <div class="split"><input id="traj-tvd" type="number" step="any" value="${state.targetTvd}" /><span class="u-label">${lengthUnit()}</span></div></label>
        <label>${state.profileType === "J" ? "Lateral length" : "Hold/Tangent extension"} <div class="split"><input id="traj-latlen" type="number" step="any" value="${state.lateralLength}" /><span class="u-label">${lengthUnit()}</span></div></label>
        <label>${state.profileType === "Slant" ? "Slant angle (deg)" : state.profileType === "S" ? "Max build inclination (deg)" : "Reservoir dip / lateral inclination (deg)"} <input id="traj-dip" type="number" min="0" max="180" step="0.1" value="${state.dip}" /></label>
        <label>Azimuth (deg, blank=auto) <input id="traj-azi" type="number" min="0" max="360" step="any" value="${state.azimuth}" placeholder="Automatic" /></label>
      </section>

      <section id="traj-specbox" ${isLateral ? 'hidden' : ''}>
        <h2>Specified Targets</h2>
        <div id="traj-targets-list">${targetsHtml}</div>
        <button type="button" class="btn ghost" id="traj-addtgt">+ Add Target</button>
        <label>Tolerance <div class="split"><input id="traj-tol" type="number" step="any" value="${state.tolerance}" /><span class="u-label">${lengthUnit()}</span></div></label>
      </section>

      <section>
        <h2>Constraints</h2>
        <label>Minimum KOP <div class="split"><input id="traj-kop" type="number" step="any" value="${state.minKop}" /><span class="u-label">${lengthUnit()}</span></div></label>
        <label>Maximum KOP (optional) <div class="split"><input id="traj-maxkop" type="number" step="any" value="${state.maxKop}" placeholder="No limit" /><span class="u-label">${lengthUnit()}</span></div></label>
        <label>Max DLS <div class="split"><input id="traj-maxdls" type="number" step="any" value="${state.maxDls}" /><span class="u-label">${dlsUnit()}</span></div></label>
        <label>Min BUR <div class="split"><input id="traj-minbur" type="number" step="any" value="${state.minBur}" /><span class="u-label">${dlsUnit()}</span></div></label>
      </section>

      <section>
        <h2>HD Mode</h2>
        <div class="seg-control" role="group">
          <button type="button" class="seg-btn traj-hd" data-h="SOLVE" aria-pressed="${!isHdKnown}">Solve HD</button>
          <button type="button" class="seg-btn traj-hd" data-h="KNOWN" aria-pressed="${isHdKnown}">Known HD</button>
        </div>
        <div id="traj-hdbox" ${isHdKnown ? '' : 'hidden'}>
          <label>HD to Heel <div class="split"><input id="traj-hdin" type="number" step="any" value="${state.knownHd}" /><span class="u-label">${lengthUnit()}</span></div></label>
        </div>
        <p id="traj-hdbanner" class="micro" ${isHdKnown ? 'hidden' : ''}>HD will be solved automatically from geometry.</p>
      </section>

      <section>
        <h2>Simulation</h2>
        <label>Simulation budget <input id="traj-budget" type="number" min="10" max="1000" step="1" value="${state.budget}" /></label>
        <label>Station interval <div class="split"><input id="traj-interval" type="number" step="any" value="${state.stationInterval}" /><span class="u-label">${lengthUnit()}</span></div></label>
      </section>

      <section>
        <h2>Display Unit</h2>
        <div class="seg-control" role="group">
          <button type="button" class="seg-btn traj-unit-btn" data-u="m" aria-pressed="${state.unit === "m"}">Metric (m)</button>
          <button type="button" class="seg-btn traj-unit-btn" data-u="ft" aria-pressed="${state.unit === "ft"}">Imperial (ft)</button>
        </div>
      </section>

      <section>
        <details class="fold" id="traj-conv-wrap">
          <summary>Unit Converter</summary>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;padding:8px 0">
            <label>Feet <input id="traj-c-ft" type="number" step="any" placeholder="ft" /></label>
            <label>= <span id="traj-o-m">0</span> m</label>
            <label>Metres <input id="traj-c-m" type="number" step="any" placeholder="m" /></label>
            <label>= <span id="traj-o-ft">0</span> ft</label>
          </div>
        </details>
      </section>

      <section>
        <div id="traj-advisory" style="display:none;padding:8px 12px;background:#fef3c7;border-radius:6px;margin-bottom:8px"></div>
        <div class="traj-progress-wrap" id="traj-progress-wrap" hidden>
          <div class="traj-progress-bar"><div class="traj-progress-fill" id="traj-progress-fill" style="width:0%"></div></div>
          <p class="micro" id="traj-progress-text">0%</p>
        </div>
        <div class="traj-log" id="traj-log"></div>
        <button type="button" class="btn" id="traj-generate">Generate Top 3 Trajectories</button>
        <p class="status" id="traj-status" role="status"></p>
      </section>`;

    wireEvents();
  }

  function wireEvents() {
    const panel = $("traj-panel");
    if (!panel) return;

    // Generate
    $("traj-generate")?.addEventListener("click", runGenerate);

    // Presets
    panel.querySelectorAll(".traj-preset").forEach(b => b.addEventListener("click", () => applyPreset(+b.dataset.p)));

    // Unit buttons
    panel.querySelectorAll(".traj-unit-btn").forEach(b => b.addEventListener("click", () => {
      // Save current form values before re-render
      saveFormToState();
      state.unit = b.dataset.u;
      renderPanel();
      if (state.lastResult) renderResults(state.lastResult);
    }));

    // Target mode
    panel.querySelectorAll(".traj-tm").forEach(b => b.addEventListener("click", () => {
      saveFormToState();
      state.targetMode = b.dataset.t;
      panel.querySelectorAll(".traj-tm").forEach(x => x.setAttribute("aria-pressed", String(x === b)));
      const isLat = b.dataset.t === "lateral";
      const latBox = $("traj-latbox"), specBox = $("traj-specbox");
      if (latBox) latBox.hidden = !isLat;
      if (specBox) specBox.hidden = isLat;
    }));

    // Profile type
    panel.querySelectorAll(".traj-profile").forEach(b => b.addEventListener("click", () => {
      saveFormToState();
      state.profileType = b.dataset.pt;
      renderPanel();
      if (state.lastResult) renderResults(state.lastResult);
    }));

    // Surface mode
    panel.querySelectorAll(".traj-cm").forEach(b => b.addEventListener("click", () => {
      state.surfaceMode = b.dataset.m;
      panel.querySelectorAll(".traj-cm").forEach(x => x.setAttribute("aria-pressed", String(x === b)));
      const isNE = b.dataset.m === "NE";
      const ne = $("traj-nebox"), ll = $("traj-llbox");
      if (ne) ne.hidden = !isNE;
      if (ll) ll.hidden = isNE;
    }));

    // HD mode
    panel.querySelectorAll(".traj-hd").forEach(b => b.addEventListener("click", () => {
      state.hdMode = b.dataset.h;
      panel.querySelectorAll(".traj-hd").forEach(x => x.setAttribute("aria-pressed", String(x === b)));
      const isKnown = b.dataset.h === "KNOWN";
      const hd = $("traj-hdbox"), banner = $("traj-hdbanner");
      if (hd) hd.hidden = !isKnown;
      if (banner) banner.hidden = isKnown;
    }));

    // Add target
    $("traj-addtgt")?.addEventListener("click", () => {
      if (!state.targets) state.targets = [];
      state.targets.push({ north: "", east: "", tvd: "", inc: "", azi: "" });
      renderPanel();
    });

    // Remove targets
    panel.querySelectorAll(".traj-rmtgt").forEach(b => b.addEventListener("click", () => {
      const idx = parseInt(b.dataset.idx);
      if (state.targets && state.targets.length > 1) {
        state.targets.splice(idx, 1);
        renderPanel();
      }
    }));

    // Unit converter
    const cFt = $("traj-c-ft"), cM = $("traj-c-m");
    if (cFt) cFt.addEventListener("input", () => {
      const v = parseFloat(cFt.value);
      if (Number.isFinite(v)) $("traj-o-m").textContent = (v * 0.3048).toFixed(3);
    });
    if (cM) cM.addEventListener("input", () => {
      const v = parseFloat(cM.value);
      if (Number.isFinite(v)) $("traj-o-ft").textContent = (v * M2FT).toFixed(3);
    });
  }

  /* ───── Save form state (preserve raw display values, no unit conversion) ───── */
  function saveFormToState() {
    state.wellName = $("traj-well")?.value || state.wellName;
    state.rkb = parseFloat($("traj-rkb")?.value) || state.rkb;
    state.surfaceNorth = parseFloat($("traj-snorth")?.value) || state.surfaceNorth;
    state.surfaceEast = parseFloat($("traj-seast")?.value) || state.surfaceEast;
    state.surfaceLat = $("traj-slat")?.value || state.surfaceLat;
    state.surfaceLon = $("traj-slon")?.value || state.surfaceLon;
    state.targetTvd = parseFloat($("traj-tvd")?.value) || state.targetTvd;
    state.lateralLength = parseFloat($("traj-latlen")?.value) || state.lateralLength;
    state.dip = parseFloat($("traj-dip")?.value) || state.dip;
    state.azimuth = $("traj-azi")?.value || "";
    state.minKop = parseFloat($("traj-kop")?.value) || state.minKop;
    state.maxKop = $("traj-maxkop")?.value || "";
    state.maxDls = parseFloat($("traj-maxdls")?.value) || state.maxDls;
    state.minBur = parseFloat($("traj-minbur")?.value) || state.minBur;
    state.knownHd = $("traj-hdin")?.value || "";
    state.dor = parseFloat($("traj-dor")?.value) || state.dor;
    state.tangentInc = parseFloat($("traj-tangentinc")?.value) || 0;
    state.budget = parseInt($("traj-budget")?.value) || state.budget;
    state.stationInterval = parseFloat($("traj-interval")?.value) || state.stationInterval;
    state.tolerance = parseFloat($("traj-tol")?.value) || state.tolerance;

    // Save target values from DOM
    const tgtEls = $("traj-targets-list")?.querySelectorAll(".traj-tgt") || [];
    if (tgtEls.length) {
      state.targets = [];
      tgtEls.forEach(el => {
        state.targets.push({
          north: el.querySelector(".tgt-n")?.value || "",
          east: el.querySelector(".tgt-e")?.value || "",
          tvd: el.querySelector(".tgt-t")?.value || "",
          inc: el.querySelector(".tgt-i")?.value || "",
          azi: el.querySelector(".tgt-a")?.value || ""
        });
      });
    }
  }

  /* ───── Read inputs ───── */
  function readInputs() {
    const toM = (val) => {
      const v = parseFloat(val);
      if (!Number.isFinite(v)) return null;
      return state.unit === "ft" ? v * 0.3048 : v;
    };
    const dlsFactor = state.unit === "ft" ? (30 / 30.48) : 1;

    state.wellName = $("traj-well")?.value || "Well-01";
    state.rkb = toM($("traj-rkb")?.value) || 0;
    state.surfaceNorth = toM($("traj-snorth")?.value) || 0;
    state.surfaceEast = toM($("traj-seast")?.value) || 0;
    state.surfaceLat = $("traj-slat")?.value || "";
    state.surfaceLon = $("traj-slon")?.value || "";
    state.targetTvd = toM($("traj-tvd")?.value) || 2000;
    state.lateralLength = toM($("traj-latlen")?.value) || 1000;
    state.dip = parseFloat($("traj-dip")?.value) || 90;
    state.azimuth = $("traj-azi")?.value || "";
    state.minKop = toM($("traj-kop")?.value) || 150;
    state.maxKop = toM($("traj-maxkop")?.value) || null;
    state.maxDls = (parseFloat($("traj-maxdls")?.value) || 3) * dlsFactor;
    state.minBur = (parseFloat($("traj-minbur")?.value) || 1) * dlsFactor;
    state.knownHd = toM($("traj-hdin")?.value) || null;
    state.dor = (parseFloat($("traj-dor")?.value) || 2) * dlsFactor;
    state.tangentInc = parseFloat($("traj-tangentinc")?.value) || 0;
    state.budget = parseInt($("traj-budget")?.value) || 500;
    state.stationInterval = toM($("traj-interval")?.value) || 30;
    state.tolerance = toM($("traj-tol")?.value) || 5;

    // Read specified targets from DOM
    const tgtEls = $("traj-targets-list")?.querySelectorAll(".traj-tgt") || [];
    state.targets = [];
    tgtEls.forEach(el => {
      const n = toM(el.querySelector(".tgt-n")?.value);
      const e = toM(el.querySelector(".tgt-e")?.value);
      const t = toM(el.querySelector(".tgt-t")?.value);
      const inc = el.querySelector(".tgt-i")?.value;
      const az = el.querySelector(".tgt-a")?.value;
      state.targets.push({
        north: n, east: e, tvd: t,
        inc: inc === "" ? "" : parseFloat(inc),
        azi: az === "" ? "" : parseFloat(az),
        tolerance: state.tolerance
      });
    });
  }

  /* ───── Validation ───── */
  function validate() {
    readInputs();
    const advEl = $("traj-advisory");
    if (advEl) advEl.style.display = "none";

    if (state.targetMode === "specified") {
      if (!state.targets.length) return "Add at least one target.";
      for (let i = 0; i < state.targets.length; i++) {
        const t = state.targets[i];
        if (t.north == null || t.east == null || t.tvd == null || t.tvd <= 0) {
          return "Target " + (i + 1) + " needs valid Northing, Easting and positive TVD values.";
        }
      }
      for (let i = 1; i < state.targets.length; i++) {
        if (state.targets[i].tvd < state.targets[i - 1].tvd) {
          return "Targets must be in drilling order (increasing TVD).";
        }
      }
      if (state.targets.some(t => state.minKop >= t.tvd)) {
        return "Minimum KOP must be shallower than the target TVD.";
      }
    } else {
      if (state.targetTvd <= state.minKop) {
        return "Minimum KOP must be shallower than the target TVD.";
      }
    }
    return null;
  }

  /* ───── Logging and progress ───── */
  function logMessage(msg) {
    const log = $("traj-log");
    if (!log) return;
    const ts = new Date().toLocaleTimeString();
    const line = document.createElement("p");
    line.className = "micro";
    line.textContent = "[" + ts + "] " + msg;
    log.appendChild(line);
    log.scrollTop = log.scrollHeight;
  }

  function setProgress(pct, msg) {
    const wrap = $("traj-progress-wrap");
    const fill = $("traj-progress-fill");
    const text = $("traj-progress-text");
    if (wrap) wrap.hidden = false;
    if (fill) fill.style.width = pct + "%";
    if (text) text.textContent = pct + "% — " + (msg || "");
    if (msg) logMessage(msg + " (" + pct + "%)");
  }

  /* ───── Advisory system ───── */
  function showAdvisory(result) {
    const advEl = $("traj-advisory");
    if (!advEl) return;
    if (!result.error || !result.suggested_max_dls) {
      advEl.style.display = "none";
      return;
    }
    advEl.style.display = "block";
    const sug = result.suggested_max_dls;
    advEl.innerHTML = result.error + (sug ? ' <button type="button" class="btn ghost" id="traj-applydls">Apply ' + sug.toFixed(2) + ' &amp; Re-Run</button>' : '');
    const btn = $("traj-applydls");
    if (btn) btn.addEventListener("click", () => {
      const dlsInput = $("traj-maxdls");
      if (dlsInput) dlsInput.value = sug;
      advEl.style.display = "none";
      runGenerate();
    });
  }

  /* ───── Main generate ───── */
  function runGenerate() {
    const err = validate();
    if (err) {
      const statusEl = $("traj-status");
      if (statusEl) statusEl.textContent = err;
      logMessage("Validation error: " + err);
      return;
    }

    const btn = $("traj-generate");
    const statusEl = $("traj-status");
    const logEl = $("traj-log");
    if (logEl) logEl.innerHTML = "";
    if (btn) { btn.disabled = true; btn.textContent = "Generating..."; }
    if (statusEl) statusEl.textContent = "";

    logMessage("Starting trajectory generation for " + state.wellName);
    logMessage("Mode: " + state.targetMode.toUpperCase() + (state.targetMode === "specified" ? " (" + state.targets.length + " targets)" : ""));
    logMessage("Display unit: " + state.unit);

    if (state.targetMode === "lateral") {
      logMessage("Target TVD: " + state.targetTvd.toFixed(1) + " m, Lateral: " + state.lateralLength.toFixed(1) + " m");
      logMessage("Dip/Inc: " + state.dip + "°, Azimuth: " + (state.azimuth || "auto"));
    } else {
      state.targets.forEach((t, i) => {
        logMessage("  Target " + (i + 1) + ": N=" + (t.north != null ? t.north.toFixed(1) : "?") +
          " E=" + (t.east != null ? t.east.toFixed(1) : "?") +
          " TVD=" + (t.tvd != null ? t.tvd.toFixed(1) : "?") + " m" +
          (t.inc !== "" && t.inc != null ? " Inc=" + t.inc + "°" : "") +
          (t.azi !== "" && t.azi != null ? " Azi=" + t.azi + "°" : ""));
      });
    }
    logMessage("KOP min: " + state.minKop.toFixed(1) + " m, BUR range: " + state.minBur.toFixed(2) + "–" + state.maxDls.toFixed(2) + " deg/30m");
    if (state.hdMode === "KNOWN" && state.knownHd) {
      logMessage("HD Mode: Known HD = " + state.knownHd.toFixed(1) + " m");
    }
    setProgress(0, "Starting...");

    // Build targets for specified mode — apply surface offset
    let targets = null;
    if (state.targetMode === "specified") {
      const sN = state.surfaceMode === "NE" ? (state.surfaceNorth || 0) : 0;
      const sE = state.surfaceMode === "NE" ? (state.surfaceEast || 0) : 0;
      targets = state.targets.map((t, i) => {
        const tgt = {
          north: (t.north || 0) - sN,
          east: (t.east || 0) - sE,
          tvd: t.tvd || 0,
          inclination: t.inc !== "" && t.inc != null ? Number(t.inc) : null,
          azimuth: t.azi !== "" && t.azi != null ? Number(t.azi) : null,
          tolerance: state.tolerance || 5
        };
        logMessage("  Solver Target " + (i + 1) + ": N=" + tgt.north.toFixed(1) + " E=" + tgt.east.toFixed(1) +
          " TVD=" + tgt.tvd.toFixed(1) + " Inc=" + (tgt.inclination != null ? tgt.inclination : "auto") +
          " Azi=" + (tgt.azimuth != null ? tgt.azimuth : "auto"));
        return tgt;
      });
    }

    setTimeout(() => {
      try {
        const result = optimize({
          profileType: state.profileType,
          targetMode: state.targetMode,
          targetTvd: state.targetTvd,
          lateralLength: state.lateralLength,
          dip: state.dip,
          azimuth: state.azimuth,
          minKop: state.minKop,
          maxKop: state.maxKop,
          maxDls: state.maxDls,
          minBur: state.minBur,
          rkb: state.rkb,
          budget: state.budget,
          stationInterval: state.stationInterval,
          hdMode: state.hdMode,
          knownHd: state.knownHd,
          dor: state.dor,
          tangentInc: state.tangentInc,
          targets: targets
        }, setProgress);

        if (result.error) {
          if (statusEl) statusEl.textContent = result.error;
          logMessage("ERROR: " + result.error);
          showAdvisory(result);
          setProgress(0, "Failed");
          return;
        }

        state.lastResult = result;
        logMessage("Successfully generated " + result.candidates.length + " trajectory candidates.");
        result.candidates.forEach((c, i) => {
          const withinStr = c.within_tolerance ? "Within tolerance" : "Miss: " + (c.hit_error_m || 0).toFixed(1) + " m";
          const holdInc = c.summary_parameters?.hold_inclination ?? c.hold_inc ?? "?";
          const tgtAzi = c.summary_parameters?.target_azimuth ?? c.azi ?? "?";
          logMessage("  #" + (i + 1) + " — TD: " + c.td.toFixed(1) + " m, KOP: " + c.kop.toFixed(1) + " m, BUR: " + c.bur.toFixed(2) + " deg/30m, Hold Inc: " + holdInc + "°, Azi: " + tgtAzi + "°, Stations: " + c.stations.length + " [" + withinStr + "]");
        });
        renderResults(result);
        if (statusEl) statusEl.textContent = "Success: " + result.candidates.length + " candidates.";
      } catch (err) {
        if (statusEl) statusEl.textContent = "Error: " + err.message;
        logMessage("EXCEPTION: " + err.message);
        setProgress(0, "Error");
      } finally {
        if (btn) { btn.disabled = false; btn.textContent = "Generate Top 3 Trajectories"; }
      }
    }, 50);
  }

  /* ───── Results rendering ───── */
  function renderResults(result) {
    const main = $("traj-main");
    if (!main) return;
    const cands = result.candidates || [];
    const colors = ["#C85A32", "#2A6F68", "#C98A2C"];
    const titles = ["Shortest Wellbore (Min TD)", "Smoothest Path (Min DLS)", "Deepest Safe KOP"];
    let html = '<div class="traj-cards">';
    cands.forEach((c, i) => {
      const p = c.summary_parameters || c;
      const withinHtml = c.within_tolerance
        ? '<p class="target-status ok">Target(s) within tolerance</p>'
        : '<p class="target-status miss">Target miss: ' + displayLength(c.hit_error_m || 0).toFixed(1) + ' ' + lengthUnit() + ' from final target</p>';
      // Per-target errors
      let tgtErrHtml = "";
      if (c.target_errors_m && c.target_errors_m.length > 0) {
        tgtErrHtml = '<div class="micro" style="margin-top:4px">';
        c.target_errors_m.forEach((err, j) => {
          const ok = err <= (state.tolerance || 5);
          tgtErrHtml += '<span style="color:' + (ok ? '#16a34a' : '#dc2626') + '">T' + (j + 1) + ': ' + displayLength(err).toFixed(1) + ' ' + lengthUnit() + '</span> ';
        });
        tgtErrHtml += '</div>';
      }
      const profileLabel = p.profile_type === "S" ? "S-type" : p.profile_type === "Slant" ? "Slant" : "J-type";
      html += `<div class="traj-card traj-c${i + 1}" data-idx="${i}">
        <h3 style="border-top:3px solid ${colors[i]};padding-top:8px">#${c.rank || i + 1} · ${titles[i]}</h3>
        <p class="micro" style="margin:-4px 0 6px;color:${colors[i]}"><b>${profileLabel}</b></p>
        <div class="traj-kpi">
          <span><b>KOP</b> ${displayLength(p.kop).toFixed(1)} ${lengthUnit()}</span>
          <span><b>BUR</b> ${displayDls(p.bur).toFixed(2)} ${dlsUnit()}</span>
          <span><b>TD</b> ${displayLength(p.td).toFixed(1)} ${lengthUnit()}</span>
          <span><b>HD</b> ${displayLength(p.hd_to_heel).toFixed(1)} ${lengthUnit()}</span>
          <span><b>Max DLS</b> ${displayDls(p.max_dls).toFixed(2)} ${dlsUnit()}</span>
          <span><b>Hold Inc</b> ${Math.round(p.hold_inclination != null ? p.hold_inclination : 90)}°</span>
          <span><b>EOB</b> ${displayLength(p.eob || 0).toFixed(1)} ${lengthUnit()}</span>
          ${p.profile_type === "S" ? '<span><b>DOR</b> ' + displayDls(p.dor || 0).toFixed(2) + ' ' + dlsUnit() + '</span><span><b>Tang Inc</b> ' + Math.round(p.tangent_inclination || 0) + '°</span>' : ''}
        </div>
        ${withinHtml}
        ${tgtErrHtml}
        <button class="btn ghost traj-csv-btn" data-idx="${i}" style="margin-top:8px">Export CSV</button>
      </div>`;
    });
    html += "</div>";

    // Chart tabs
    html += `<div class="traj-chart-tabs">
      <button class="btn ghost traj-cht-tab traj-cht-on" data-t="chart3d">3D</button>
      <button class="btn ghost traj-cht-tab" data-t="vs">VS</button>
      <button class="btn ghost traj-cht-tab" data-t="plan">Plan</button>
      <button class="btn ghost traj-cht-tab" data-t="dls">DLS</button>
    </div>`;
    html += '<div id="traj-chart" style="height:420px;border:1px solid var(--border,#ddd);border-radius:8px;margin-top:8px"></div>';

    // Station table with search
    html += `<details class="fold" style="margin-top:16px"><summary>Survey Stations</summary>
    <label style="display:block;margin:8px 0"><input type="text" id="traj-search" placeholder="Search stations (MD, section type...)" style="width:100%" /></label>
    <div style="max-height:400px;overflow:auto"><table class="traj-table" id="traj-sv">
      <thead><tr><th>#</th><th>MD</th><th>Inc</th><th>Azi</th><th>TVD</th><th>North</th><th>East</th><th>VS</th><th>DLS</th><th>Section</th></tr></thead>
      <tbody></tbody>
    </table></div></details>`;

    // Raw solver response
    html += `<details class="fold" style="margin-top:8px"><summary>Raw Solver Response</summary>
    <pre id="traj-raw" style="max-height:300px;overflow:auto;font-size:11px;background:var(--bg-secondary,#f5f5f5);padding:8px;border-radius:4px">${esc(JSON.stringify(result, null, 2))}</pre>
    </details>`;

    main.innerHTML = html;

    // Store current stations for search
    let currentStations = cands[0]?.stations || [];

    // Wire card clicks
    main.querySelectorAll(".traj-card").forEach(el => el.addEventListener("click", () => {
      const idx = parseInt(el.dataset.idx);
      const c = cands[idx];
      if (c && c.stations) {
        currentStations = c.stations;
        fillStationTable(c.stations);
      }
      drawChart("chart3d", [c]);
    }));

    // Wire chart tab clicks
    main.querySelectorAll(".traj-cht-tab").forEach(b => b.addEventListener("click", () => {
      main.querySelectorAll(".traj-cht-tab").forEach(x => x.classList.remove("traj-cht-on"));
      b.classList.add("traj-cht-on");
      drawChart(b.dataset.t, cands);
    }));

    // Wire CSV exports
    main.querySelectorAll(".traj-csv-btn").forEach(b => b.addEventListener("click", (e) => {
      e.stopPropagation();
      exportCSV(cands[parseInt(b.dataset.idx)]);
    }));

    // Wire search
    const searchInput = $("traj-search");
    if (searchInput) {
      searchInput.addEventListener("input", () => {
        fillStationTable(currentStations, searchInput.value);
      });
    }

    // Initial draw
    drawChart("chart3d", cands);
    if (currentStations.length) fillStationTable(currentStations);
  }

  function fillStationTable(stations, query) {
    const tb = document.querySelector("#traj-sv tbody");
    if (!tb || !stations) return;
    const q = (query || "").toLowerCase().trim();
    const filtered = q ? stations.filter(s =>
      String(Math.round(s.md)).includes(q) ||
      (s.section_type || "").toLowerCase().includes(q) ||
      String(s.station_no || "").includes(q)
    ) : stations;
    tb.innerHTML = filtered.slice(0, 300).map(s =>
      `<tr><td>${s.station_no || ""}</td><td>${displayLength(s.md).toFixed(1)}</td>
      <td>${(s.inc || 0).toFixed(1)}</td><td>${(s.azi || 0).toFixed(1)}</td>
      <td>${displayLength(s.tvd).toFixed(1)}</td><td>${displayLength(s.north).toFixed(1)}</td>
      <td>${displayLength(s.east).toFixed(1)}</td><td>${displayLength(s.vs).toFixed(1)}</td>
      <td>${displayDls(s.dls).toFixed(2)}</td><td>${s.section_type || ""}</td></tr>`
    ).join("");
  }

  function drawChart(kind, cands) {
    if (typeof Plotly === "undefined" || !cands || !cands.length) return;
    const el = $("traj-chart");
    if (!el) return;
    const colors = ["#C85A32", "#2A6F68", "#C98A2C"];
    if (kind === "chart3d") {
      const traces = cands.map((c, i) => ({
        x: (c.stations || []).map(s => displayLength(s.north)),
        y: (c.stations || []).map(s => displayLength(s.east)),
        z: (c.stations || []).map(s => -displayLength(s.tvd)),
        mode: "lines", type: "scatter3d",
        name: "C" + (i + 1), line: { width: 6, color: colors[i] }
      }));
      Plotly.newPlot(el, traces, {
        margin: { l: 0, r: 0, t: 30, b: 0 },
        scene: {
          xaxis: { title: "North (" + lengthUnit() + ")" },
          yaxis: { title: "East (" + lengthUnit() + ")" },
          zaxis: { title: "-TVD (" + lengthUnit() + ")" }
        }
      }, { responsive: true });
    } else {
      const map = {
        vs: ["tvd", "vs", "TVD", "VS"],
        plan: ["north", "east", "North", "East"],
        dls: ["md", "dls", "MD", "DLS"]
      };
      const [a, b, xl, yl] = map[kind] || map.vs;
      const traces = cands.map((c, i) => ({
        x: (c.stations || []).map(s => kind === "dls" ? displayLength(s[a]) : displayLength(s[a])),
        y: (c.stations || []).map(s => kind === "dls" ? displayDls(s[b]) : displayLength(s[b])),
        mode: "lines", type: "scatter", name: "C" + (i + 1), line: { color: colors[i], width: 2 }
      }));
      Plotly.newPlot(el, traces, {
        margin: { l: 50, r: 20, t: 30, b: 40 },
        title: kind.toUpperCase(),
        xaxis: { title: xl + " (" + lengthUnit() + ")" },
        yaxis: { title: yl + " (" + (kind === "dls" ? dlsUnit() : lengthUnit()) + ")" }
      }, { responsive: true });
    }
  }

  function exportCSV(cand) {
    if (!cand || !cand.stations) return;
    const header = "Station,MD,Inc,Azi,TVD,North,East,VS,DLS,Section\n";
    const rows = cand.stations.map(s =>
      [s.station_no, s.md.toFixed(2), s.inc.toFixed(2), s.azi.toFixed(2),
        s.tvd.toFixed(2), s.north.toFixed(2), s.east.toFixed(2),
        s.vs.toFixed(2), s.dls.toFixed(3), s.section_type || ""].join(",")
    ).join("\n");
    const blob = new Blob([header + rows], { type: "text/csv" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = (state.wellName || "trajectory") + "_C" + (cand.rank || 1) + "_stations.csv";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1500);
  }

  /* ───── public API ───── */
  window.WellTrajectory = {
    init() {
      renderPanel();
    },
    snapshot() {
      return JSON.parse(JSON.stringify(state));
    },
    load(data) {
      if (!data) return;
      Object.keys(data).forEach(k => { if (k in state) state[k] = data[k]; });
      renderPanel();
      if (state.lastResult) renderResults(state.lastResult);
    },
    redraw() {
      if (state.lastResult) renderResults(state.lastResult);
    }
  };
})();
