(function () {
  "use strict";

  const radians = Math.PI / 180;
  const metre = new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const datums = {
    wgs84: { name: "WGS 84", radius: 6378137, inverseFlattening: 298.257223563, north: 32600, south: 32700 },
    wgs72: { name: "WGS 72", radius: 6378135, inverseFlattening: 298.26, north: 32200, south: 32300 },
    id74: { name: "Indonesian 1974 (ID74)", radius: 6378160, inverseFlattening: 298.247, north: 23800, south: 23840 }
  };
  const fields = ["easting", "northing", "zone", "hemisphere", "datum", "epsg", "latitude", "longitude",
    "latitudeDms", "longitudeDms", "latitudeHero", "longitudeHero"];

  function number(value) {
    let text = value.trim();
    if (/^[+-]?\d{1,3}(,\d{3})+\.\d+$/.test(text)) text = text.replaceAll(",", "");
    else if (/^[+-]?\d{1,3}(\.\d{3})+,\d+$/.test(text)) text = text.replaceAll(".", "").replace(",", ".");
    else text = text.replace(",", ".");
    return /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(text) ? Number(text) : NaN;
  }

  function readDms(form, prefix, limit) {
    const [degree, minute, second] = ["Degree", "Minute", "Second"].map(part => number(form.elements[prefix + part].value));
    if (!Number.isInteger(degree) || degree < 0 || degree > limit ||
        !Number.isInteger(minute) || minute < 0 || minute >= 60 ||
        !Number.isFinite(second) || second < 0 || second >= 60 ||
        (degree === limit && (minute || second))) {
      const axis = prefix === "lat" ? "Latitude" : "Longitude";
      throw new Error(`${axis}: gunakan derajat 0–${limit} dan menit serta detik dari 0 sampai kurang dari 60.`);
    }
    const sign = /^[SW]$/.test(form.elements[prefix + "Direction"].value) ? -1 : 1;
    return sign * (degree + minute / 60 + second / 3600);
  }

  function dmsParts(value, isLatitude) {
    const ticks = Math.round(Math.abs(value) * 3600000000);
    return {
      Degree: Math.floor(ticks / 3600000000),
      Minute: Math.floor(ticks % 3600000000 / 60000000),
      Second: ticks % 60000000 / 1000000,
      Direction: isLatitude ? (value < 0 ? "S" : "N") : (value < 0 ? "W" : "E")
    };
  }

  function writeDms(form, prefix, value) {
    for (const [key, component] of Object.entries(dmsParts(value, prefix === "lat"))) {
      form.elements[prefix + key].value = component;
    }
  }

  function formatDms(value, isLatitude) {
    const { Degree, Minute, Second, Direction } = dmsParts(value, isLatitude);
    return `${Degree}° ${String(Minute).padStart(2, "0")}′ ${Second.toFixed(6)}″ ${Direction}`;
  }

  function readCoordinates(form, mode) {
    const lat = mode === "dms" ? readDms(form, "lat", 90) : number(form.elements.latitude.value);
    const lon = mode === "dms" ? readDms(form, "lon", 180) : number(form.elements.longitude.value);
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) {
      throw new Error("Latitude harus dalam −90° hingga 90° dan longitude dalam −180° hingga 180°.");
    }
    return { lat, lon };
  }

  function utmZone(lat, lon) {
    if (lat < -80 || lat > 84) return null;
    if (lat >= 56 && lat < 64 && lon >= 3 && lon < 12) return 32;
    if (lat >= 72 && lon >= 0 && lon < 42) return lon < 9 ? 31 : lon < 21 ? 33 : lon < 33 ? 35 : 37;
    return Math.min(60, Math.floor((lon + 180) / 6) + 1);
  }

  function epsgFor(datumId, zone, south) {
    // The EPSG registry defines ID74 / UTM only for these zone and hemisphere pairs.
    if (datumId === "id74" && (south ? zone < 47 || zone > 54 : zone < 46 || zone > 52)) return null;
    return datums[datumId][south ? "south" : "north"] + zone;
  }

  function projectionConstants(datum) {
    const f = 1 / datum.inverseFlattening;
    const n = f / (2 - f);
    const n2 = n ** 2, n3 = n ** 3, n4 = n ** 4, n5 = n ** 5, n6 = n ** 6;
    const e = Math.sqrt(f * (2 - f));
    const scale = 0.9996 * datum.radius / (1 + n) * (1 + n2 / 4 + n4 / 64 + n6 / 256);
    return { n, n2, n3, n4, n5, n6, e, scale };
  }

  function project(lat, lon, zone, datum) {
    // Karney's sixth-order Krüger series for ellipsoidal Transverse Mercator.
    // https://geographiclib.sourceforge.io/tm.html
    const { n, n2, n3, n4, n5, n6, e, scale } = projectionConstants(datum);
    const alpha = [
      n / 2 - 2 * n2 / 3 + 5 * n3 / 16 + 41 * n4 / 180 - 127 * n5 / 288 + 7891 * n6 / 37800,
      13 * n2 / 48 - 3 * n3 / 5 + 557 * n4 / 1440 + 281 * n5 / 630 - 1983433 * n6 / 1935360,
      61 * n3 / 240 - 103 * n4 / 140 + 15061 * n5 / 26880 + 167603 * n6 / 181440,
      49561 * n4 / 161280 - 179 * n5 / 168 + 6601661 * n6 / 7257600,
      34729 * n5 / 80640 - 3418889 * n6 / 1995840,
      212378941 * n6 / 319334400
    ];
    const lambda = (lon - (6 * zone - 183)) * radians;
    const tau = Math.tan(lat * radians);
    const sigma = Math.sinh(e * Math.atanh(e * tau / Math.hypot(1, tau)));
    const tauPrime = tau * Math.hypot(1, sigma) - sigma * Math.hypot(1, tau);
    const xi0 = Math.atan2(tauPrime, Math.cos(lambda));
    const eta0 = Math.asinh(Math.sin(lambda) / Math.hypot(tauPrime, Math.cos(lambda)));
    let xi = xi0;
    let eta = eta0;
    alpha.forEach((coefficient, index) => {
      const j = 2 * (index + 1);
      xi += coefficient * Math.sin(j * xi0) * Math.cosh(j * eta0);
      eta += coefficient * Math.cos(j * xi0) * Math.sinh(j * eta0);
    });
    return {
      easting: 500000 + scale * eta,
      northing: (lat < 0 ? 10000000 : 0) + scale * xi
    };
  }

  function unproject(easting, northing, zone, south, datum) {
    const { n, n2, n3, n4, n5, n6, e, scale } = projectionConstants(datum);
    const beta = [
      n / 2 - 2 * n2 / 3 + 37 * n3 / 96 - n4 / 360 - 81 * n5 / 512 + 96199 * n6 / 604800,
      n2 / 48 + n3 / 15 - 437 * n4 / 1440 + 46 * n5 / 105 - 1118711 * n6 / 3870720,
      17 * n3 / 480 - 37 * n4 / 840 - 209 * n5 / 4480 + 5569 * n6 / 90720,
      4397 * n4 / 161280 - 11 * n5 / 504 - 830251 * n6 / 7257600,
      4583 * n5 / 161280 - 108847 * n6 / 3991680,
      20648693 * n6 / 638668800
    ];
    const xi = (northing - (south ? 10000000 : 0)) / scale;
    const eta = (easting - 500000) / scale;
    let xi0 = xi;
    let eta0 = eta;
    beta.forEach((coefficient, index) => {
      const j = 2 * (index + 1);
      xi0 -= coefficient * Math.sin(j * xi) * Math.cosh(j * eta);
      eta0 -= coefficient * Math.cos(j * xi) * Math.sinh(j * eta);
    });
    const target = Math.asinh(Math.sin(xi0) / Math.hypot(Math.sinh(eta0), Math.cos(xi0)));
    let phi = Math.atan(Math.sinh(target));
    for (let i = 0; i < 6; i += 1) {
      const sine = Math.sin(phi);
      const delta = (Math.asinh(Math.tan(phi)) - e * Math.atanh(e * sine) - target) *
        Math.cos(phi) * (1 - e ** 2 * sine ** 2) / (1 - e ** 2);
      phi -= delta;
      if (Math.abs(delta) < 1e-14) break;
    }
    const longitude = (6 * zone - 183) + Math.atan2(Math.sinh(eta0), Math.cos(xi0)) / radians;
    const lon = Math.abs(Math.abs(longitude) - 180) < 1e-10 ? Math.sign(longitude) * 180 :
      ((longitude + 180) % 360 + 360) % 360 - 180;
    return { lat: phi / radians, lon };
  }

  function readUtm(form) {
    const easting = number(form.elements.easting.value);
    const northing = number(form.elements.northing.value);
    const zone = number(form.elements.zone.value);
    const hemisphere = form.elements.hemisphere.value;
    if (!Number.isInteger(zone) || zone < 1 || zone > 60 || !hemisphere) {
      throw new Error("Pilih belahan bumi dan masukkan zona UTM 1–60.");
    }
    if (!Number.isFinite(easting) || easting < 0 || easting > 1000000 ||
        !Number.isFinite(northing) || northing < 0 || northing > 10000000) {
      throw new Error("Periksa Easting (0–1.000.000 m) dan Northing (0–10.000.000 m).");
    }
    return { easting, northing, zone, south: hemisphere === "S" };
  }

  function dmsFields(prefix, axis, directions) {
    return `<fieldset><legend>${axis}</legend><div class="tp-utm-dms">
      <label>Derajat<input type="text" name="${prefix}Degree" inputmode="numeric" aria-label="${axis} derajat"></label>
      <label>Menit<input type="text" name="${prefix}Minute" inputmode="numeric" aria-label="${axis} menit"></label>
      <label>Detik<input type="text" name="${prefix}Second" inputmode="decimal" aria-label="${axis} detik"></label>
      <label>Arah<select name="${prefix}Direction" aria-label="${axis} arah">${directions}</select></label>
    </div></fieldset>`;
  }

  function mount(trigger) {
    const dialog = document.createElement("dialog");
    dialog.id = "tp-utm-dialog";
    dialog.setAttribute("aria-labelledby", "tp-utm-title");
    dialog.innerHTML = `
      <header class="tp-utm-heading">
        <div><h2 id="tp-utm-title">Konversi koordinat sumur</h2>
          <p>Konversi koordinat titik permukaan antara latitude/longitude dan grid UTM.</p></div>
        <button class="btn ghost" type="button" data-utm-close>Tutup</button>
      </header>
      <div class="tp-utm-mode tp-utm-direction" role="group" aria-label="Arah konversi">
        <button type="button" data-direction="forward" aria-pressed="true">Lat/Long → UTM</button>
        <button type="button" data-direction="reverse" aria-pressed="false">UTM → Lat/Long</button>
      </div>
      <div class="tp-utm-layout">
        <section class="tp-utm-card" aria-labelledby="tp-utm-input-title">
          <header><h3 id="tp-utm-input-title">Koordinat sumber</h3>
            <button class="btn ghost" type="button" data-utm-example>Muat contoh</button></header>
          <form class="tp-utm-body" novalidate autocomplete="off">
            <div class="tp-utm-mode" role="group" aria-label="Format masukan" data-view="forward">
              <button type="button" data-mode="dms" aria-pressed="true">DMS</button>
              <button type="button" data-mode="dd" aria-pressed="false">Derajat desimal</button>
            </div>
            <div data-format="dms" data-view="forward">
              ${dmsFields("lat", "Latitude", '<option value="N">N · Utara</option><option value="S">S · Selatan</option>')}
              ${dmsFields("lon", "Longitude", '<option value="E">E · Timur</option><option value="W">W · Barat</option>')}
            </div>
            <div class="tp-utm-dd" data-format="dd" data-view="forward" hidden>
              <label>Latitude (°)<input type="text" name="latitude" inputmode="decimal" placeholder="-2.0"></label>
              <label>Longitude (°)<input type="text" name="longitude" inputmode="decimal" placeholder="130.5"></label>
            </div>
            <div class="tp-utm-dd" data-view="reverse" hidden>
              <label>Easting (m)<input type="text" name="easting" inputmode="decimal" placeholder="500000.00"></label>
              <label>Northing (m)<input type="text" name="northing" inputmode="decimal" placeholder="9800000.00"></label>
              <label>Zona UTM<input type="text" name="zone" inputmode="numeric" placeholder="1–60"></label>
              <label>Belahan bumi<select name="hemisphere"><option value="">Pilih</option>
                <option value="N">N · Utara</option><option value="S">S · Selatan</option></select></label>
            </div>
            <div class="tp-utm-datum">
              <label>Datum sumber<select name="datum">
                <option value="unknown">Tidak diketahui</option>
                <option value="wgs84">WGS 84</option>
                <option value="wgs72">WGS 72</option>
                <option value="id74">Indonesian 1974 (ID74)</option>
                <option value="other">Lainnya / belum didukung</option>
              </select></label>
              <p>Gunakan datum dari header survei, pengaturan ekspor GIS, atau metadata CRS.</p>
            </div>
            <button class="btn" type="submit">Konversi koordinat</button>
            <p class="tp-utm-example-note" data-utm-example-note hidden>Contoh sintetis dalam WGS 84.</p>
          </form>
        </section>
        <section class="tp-utm-card tp-utm-result" aria-labelledby="tp-utm-result-title">
          <header><h3 id="tp-utm-result-title">Hasil UTM</h3></header>
          <div class="tp-utm-body">
            <dl class="tp-utm-numbers" data-view="forward">
              <div><dt>Easting (m)</dt><dd data-result="easting">—</dd></div>
              <div><dt>Northing (m)</dt><dd data-result="northing">—</dd></div>
            </dl>
            <dl class="tp-utm-numbers" data-view="reverse" hidden>
              <div><dt>Latitude (°)</dt><dd data-result="latitudeHero">—</dd></div>
              <div><dt>Longitude (°)</dt><dd data-result="longitudeHero">—</dd></div>
            </dl>
            <dl class="tp-utm-meta">
              <div><dt>COMPASS Map Zone</dt><dd data-result="zone">—</dd></div>
              <div><dt>Belahan bumi</dt><dd data-result="hemisphere">—</dd></div>
              <div><dt>Datum</dt><dd data-result="datum">—</dd></div>
              <div><dt>CRS hasil</dt><dd data-result="epsg">—</dd></div>
              <div data-view="forward"><dt>Latitude desimal</dt><dd data-result="latitude">—</dd></div>
              <div data-view="forward"><dt>Longitude desimal</dt><dd data-result="longitude">—</dd></div>
              <div data-view="reverse" hidden><dt>Latitude DMS</dt><dd data-result="latitudeDms">—</dd></div>
              <div data-view="reverse" hidden><dt>Longitude DMS</dt><dd data-result="longitudeDms">—</dd></div>
            </dl>
            <p class="tp-utm-note" data-utm-note role="status">Masukkan koordinat dan pilih datum sumber.</p>
            <button class="btn" type="button" data-utm-copy disabled>Salin hasil untuk Excel</button>
            <p class="tp-utm-status" data-utm-status role="status"></p>
            <textarea class="tp-utm-fallback" data-utm-fallback aria-label="Hasil UTM untuk disalin" rows="3" readonly hidden></textarea>
          </div>
        </section>
      </div>`;
    document.body.append(dialog);
    trigger.setAttribute("aria-haspopup", "dialog");
    trigger.setAttribute("aria-controls", dialog.id);
    const form = dialog.querySelector("form");
    const copy = dialog.querySelector("[data-utm-copy]");
    const status = dialog.querySelector("[data-utm-status]");
    const fallback = dialog.querySelector("[data-utm-fallback]");
    const notice = dialog.querySelector("[data-utm-note]");
    const exampleNote = dialog.querySelector("[data-utm-example-note]");
    const result = Object.fromEntries(fields.map(key => [key, dialog.querySelector(`[data-result="${key}"]`)]));
    let mode = "dms";
    let direction = "forward";
    let current = null;

    function show(values) {
      for (const key of fields) result[key].textContent = values[key] ?? "—";
    }

    function note(message, tone = "") {
      notice.textContent = message;
      notice.dataset.tone = tone;
    }

    function resetResult() {
      current = null;
      copy.disabled = true;
      status.textContent = "";
      fallback.hidden = true;
      show({});
    }

    function convert() {
      resetResult();
      let position;
      try {
        position = direction === "forward" ? readCoordinates(form, mode) : readUtm(form);
      } catch (error) {
        note(error.message, "error");
        return;
      }
      const forward = direction === "forward";
      const south = forward ? position.lat < 0 : position.south;
      const zone = forward ? utmZone(position.lat, position.lon) : position.zone;
      const datumId = form.elements.datum.value;
      const datum = datums[datumId];
      const values = {
        latitude: forward ? position.lat.toFixed(8) + "°" : null,
        longitude: forward ? position.lon.toFixed(8) + "°" : null,
        zone: zone ? `Zone ${zone}${south ? "S" : "N"}` : null,
        hemisphere: south ? "Selatan (S)" : "Utara (N)",
        datum: datum?.name || (datumId === "other" ? "Datum lain" : "Tidak diketahui")
      };
      show(values);
      if (!zone) {
        note("Koordinat di luar rentang UTM (80°S–84°N). Gunakan CRS yang sesuai.", "warning");
        return;
      }
      if (!datum) {
        note(datumId === "other" ? "Datum ini belum didukung. Periksa CRS sumber sebelum mengonversi." :
          "Zona sudah diketahui. Konfirmasi datum sumber untuk melanjutkan konversi.", "warning");
        return;
      }
      const epsg = epsgFor(datumId, zone, south);
      if (!epsg) {
        note("CRS UTM ID74 tidak tersedia untuk zona ini. Periksa metadata CRS sumber.", "warning");
        return;
      }
      const { easting, northing } = forward ? project(position.lat, position.lon, zone, datum) : position;
      const { lat, lon } = forward ? position : unproject(easting, northing, zone, south, datum);
      if (!Number.isFinite(lat) || !Number.isFinite(lon) || lat < -80.0000001 || lat > 84.0000001) {
        note("Koordinat hasil di luar rentang UTM (80°S–84°N). Periksa Northing, zona, dan belahan bumi.", "warning");
        return;
      }
      values.easting = metre.format(easting);
      values.northing = metre.format(northing);
      values.latitudeHero = lat.toFixed(8) + "°";
      values.longitudeHero = lon.toFixed(8) + "°";
      values.latitudeDms = formatDms(lat, true);
      values.longitudeDms = formatDms(lon, false);
      values.epsg = "EPSG:" + epsg;
      show(values);
      note(forward ? "Gunakan datum dan zona ini bersama Easting dan Northing saat menyalin ke COMPASS atau GIS." :
        "Latitude dan longitude memakai datum sumber yang dipilih.");
      current = { lat, lon, easting, northing, zone, south, values };
      copy.disabled = false;
    }

    function fillCoordinates(lat, lon) {
      form.elements.latitude.value = lat;
      form.elements.longitude.value = lon;
      writeDms(form, "lat", lat);
      writeDms(form, "lon", lon);
    }

    function fillUtm({ easting, northing, zone, south }) {
      form.elements.easting.value = easting.toFixed(3);
      form.elements.northing.value = northing.toFixed(3);
      form.elements.zone.value = zone;
      form.elements.hemisphere.value = south ? "S" : "N";
    }

    trigger.addEventListener("click", () => dialog.showModal());
    dialog.querySelector("[data-utm-close]").addEventListener("click", () => dialog.close());
    dialog.querySelector("[data-utm-example]").addEventListener("click", fillExample);

    function fillExample() {
      fillCoordinates(-2, 130.5);
      fillUtm({ ...project(-2, 130.5, 52, datums.wgs84), zone: 52, south: true });
      form.elements.datum.value = "wgs84";
      exampleNote.hidden = false;
      convert();
    }

    for (const button of dialog.querySelectorAll("[data-direction]")) {
      button.addEventListener("click", () => {
        if (direction === button.dataset.direction) return;
        direction = button.dataset.direction;
        for (const control of dialog.querySelectorAll("[data-direction]")) {
          control.setAttribute("aria-pressed", String(control.dataset.direction === direction));
        }
        for (const panel of dialog.querySelectorAll("[data-view]")) {
          panel.hidden = panel.dataset.view !== direction || !!panel.dataset.format && panel.dataset.format !== mode;
        }
        dialog.querySelector("#tp-utm-input-title").textContent = direction === "forward" ? "Koordinat sumber" : "Koordinat UTM sumber";
        dialog.querySelector("#tp-utm-result-title").textContent = direction === "forward" ? "Hasil UTM" : "Hasil latitude dan longitude";
        if (current) {
          if (direction === "forward") fillCoordinates(current.lat, current.lon);
          else fillUtm(current);
          convert();
        } else {
          resetResult();
          note("Masukkan koordinat dan pilih datum sumber.");
        }
      });
    }

    for (const button of form.querySelectorAll("[data-mode]")) {
      button.addEventListener("click", () => {
        if (mode === button.dataset.mode) return;
        let position;
        try { position = readCoordinates(form, mode); } catch { /* Keep the other format's draft. */ }
        mode = button.dataset.mode;
        if (position) fillCoordinates(position.lat, position.lon);
        for (const control of form.querySelectorAll("[data-mode]")) control.setAttribute("aria-pressed", String(control.dataset.mode === mode));
        for (const panel of form.querySelectorAll("[data-format]")) panel.hidden = panel.dataset.format !== mode;
        if (position) convert();
        else {
          resetResult();
          note("Masukkan koordinat dan pilih datum sumber.");
        }
      });
    }
    form.addEventListener("submit", event => {
      event.preventDefault();
      convert();
    });
    form.addEventListener("input", event => {
      if (event.target === form.elements.datum) return;
      exampleNote.hidden = true;
      resetResult();
      note("Klik Konversi koordinat untuk memperbarui hasil.");
    });
    form.elements.datum.addEventListener("change", () => {
      exampleNote.hidden = true;
      convert();
    });
    copy.addEventListener("click", async () => {
      if (!current) return;
      const { lat, lon, easting, northing, values } = current;
      const tsv = [
        "Latitude (deg)\tLongitude (deg)\tDatum\tCOMPASS Map Zone\tCRS\tEasting (m)\tNorthing (m)",
        [lat.toFixed(8), lon.toFixed(8), values.datum, values.zone, values.epsg, easting.toFixed(2), northing.toFixed(2)].join("\t")
      ].join("\r\n");
      try {
        if (!navigator.clipboard?.writeText) throw new Error("Clipboard unavailable");
        await navigator.clipboard.writeText(tsv);
        status.textContent = "Hasil disalin untuk Excel.";
      } catch {
        fallback.value = tsv;
        fallback.hidden = false;
        fallback.select();
        try {
          if (document.execCommand("copy")) {
            fallback.hidden = true;
            copy.focus();
            status.textContent = "Hasil disalin untuk Excel.";
            return;
          }
        } catch { /* Keep the selected text available for manual copying. */ }
        status.textContent = "Salin teks yang dipilih untuk menempelkannya ke Excel.";
      }
    });
  }

  window.WellCoordinateConverter = { mount };
})();
