(function () {
  "use strict";

  const format = new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const emptyQuery = () => ({ type: "md", value: "" });

  function normalize(raw) {
    const queries = Array.isArray(raw?.queries) ? raw.queries.map(row => ({
      type: row?.type === "tvd" ? "tvd" : "md",
      value: typeof row?.value === "string" ? row.value : ""
    })) : [];
    return { extrapolate: raw?.extrapolate === true, queries: queries.length ? queries : [emptyQuery()] };
  }

  function readDepth(raw) {
    const value = raw.trim().replace(/−/g, "-");
    if (/^[+-]?[1-9]\d{0,2}[.,]\d{3}$/.test(value)) throw new Error("Angka ambigu. Contoh penulisan: 1500 atau 1500.00.");
    const valid = /^[+-]?(?:\d+(?:[.,]\d+)?|[.,]\d+)$|^[+-]?\d{1,3}(?:,\d{3})+\.\d+$|^[+-]?\d{1,3}(?:\.\d{3})+,\d+$/.test(value);
    const number = valid ? window.WellSurvey.number(value) : NaN;
    if (!Number.isFinite(number)) throw new Error("Masukkan kedalaman dalam ft.");
    return number;
  }

  function mdLabel(hit) {
    const start = format.format(hit.md);
    if (hit.mdEnd === Infinity) return `≥ ${start}`;
    return Number.isFinite(hit.mdEnd) ? `${start}–${format.format(hit.mdEnd)}` : start;
  }

  function mount(host) {
    host.innerHTML = `
      <h3 id="tp-depth-title">Konversi MD ↔ TVD</h3>
      <p class="micro" id="tp-depth-unavailable">Pilih sumur yang sudah memiliki survei MD, Inc, dan Azi.</p>
      <form id="tp-depth-form" hidden>
        <div class="tp-depth-tables">
          <table class="tp-depth-table" aria-label="Input kedalaman">
            <thead><tr><th scope="col">#</th><th scope="col">Input</th><th scope="col">Kedalaman (ft)</th><th scope="col" aria-label="Aksi"></th></tr></thead>
            <tbody id="tp-depth-queries"></tbody>
          </table>
        </div>
        <label class="check-line tp-depth-extrapolate">
          <input type="checkbox" id="tp-depth-extrapolate" aria-describedby="tp-depth-extrapolate-note"> Izinkan ekstrapolasi setelah stasiun terakhir
        </label>
        <p class="micro" id="tp-depth-extrapolate-note">Ekstrapolasi adalah estimasi dengan inklinasi terakhir tetap.</p>
        <div class="tp-actions">
          <button type="submit" class="btn">Hitung</button>
          <button type="button" class="btn ghost" id="tp-depth-add">+ Tambah baris</button>
        </div>
        <p class="micro tp-depth-status" id="tp-depth-status" role="status"></p>
        <div class="tp-depth-tables" id="tp-depth-output" hidden>
          <table class="tp-depth-table tp-depth-result" aria-label="Hasil konversi MD dan TVD">
            <thead><tr><th scope="col">#</th><th scope="col">MD (ft)</th><th scope="col">TVD (ft)</th>
              <th scope="col">Inc (°)</th><th scope="col">Keterangan</th></tr></thead>
            <tbody id="tp-depth-results"></tbody>
          </table>
        </div>
      </form>`;
    const $ = id => host.querySelector("#tp-depth-" + id);
    const queries = $("queries");
    const form = $("form");
    let survey;
    let saved;
    let state = normalize();

    function renderQueries() {
      const body = document.createDocumentFragment();
      state.queries.forEach((query, i) => {
        const row = document.createElement("tr");
        row.dataset.index = i;
        const label = document.createElement("th");
        label.scope = "row";
        label.textContent = i + 1;
        row.append(label);
        const select = document.createElement("select");
        select.dataset.field = "type";
        select.setAttribute("aria-label", `Jenis kedalaman baris ${i + 1}`);
        select.append(new Option("MD", "md"), new Option("TVD", "tvd"));
        select.value = query.type;
        row.insertCell().append(select);
        const input = document.createElement("input");
        input.type = "text";
        input.inputMode = "decimal";
        input.autocomplete = "off";
        input.dataset.field = "value";
        input.setAttribute("aria-label", `Kedalaman baris ${i + 1} (ft)`);
        input.value = query.value;
        row.insertCell().append(input);
        const remove = document.createElement("button");
        remove.type = "button";
        remove.className = "btn ghost";
        remove.dataset.remove = "";
        remove.textContent = "×";
        remove.setAttribute("aria-label", `Hapus baris ${i + 1}`);
        remove.disabled = state.queries.length === 1;
        row.insertCell().append(remove);
        body.append(row);
      });
      queries.replaceChildren(body);
    }

    function showStatus(message = "") {
      $("output").hidden = true;
      $("status").textContent = message;
    }

    function persist() {
      saved?.(normalize(state));
    }

    function updateQuery(event) {
      const input = event.target.closest("[data-field]");
      if (!input) return;
      state.queries[Number(input.closest("tr").dataset.index)][input.dataset.field] = input.value;
      showStatus();
    }
    queries.addEventListener("input", updateQuery);
    queries.addEventListener("change", event => {
      updateQuery(event);
      persist();
    });
    queries.addEventListener("click", event => {
      const remove = event.target.closest("[data-remove]");
      if (!remove || state.queries.length < 2) return;
      const index = Number(remove.closest("tr").dataset.index);
      state.queries.splice(index, 1);
      renderQueries();
      queries.rows[Math.min(index, state.queries.length - 1)].querySelector("input").focus();
      showStatus();
      persist();
    });
    $("add").addEventListener("click", () => {
      state.queries.push(emptyQuery());
      renderQueries();
      queries.lastElementChild.querySelector("input").focus();
      showStatus();
      persist();
    });
    $("extrapolate").addEventListener("change", event => {
      state.extrapolate = event.target.checked;
      showStatus();
      persist();
    });

    form.addEventListener("submit", event => {
      event.preventDefault();
      if (!survey) return;
      persist();
      const lookup = window.WellSurvey.depthLookup(survey);
      const results = document.createDocumentFragment();
      const append = (index, values) => {
        const row = document.createElement("tr");
        const label = document.createElement("th");
        label.scope = "row";
        label.textContent = index + 1;
        row.append(label);
        for (const value of values) row.insertCell().textContent = value;
        results.append(row);
      };
      let count = 0;
      for (const [index, query] of state.queries.entries()) {
        if (!query.value.trim()) continue;
        try {
          const depth = readDepth(query.value);
          if (query.type === "md" && depth < 0) throw new Error("MD minimal 0 ft.");
          const hits = query.type === "md" ? [lookup.byMd(depth, state.extrapolate)].filter(Boolean) :
            lookup.byTvd(depth, state.extrapolate);
          count += hits.length;
          if (!hits.length) {
            const md = query.type === "md" ? format.format(depth) : "—";
            const tvd = query.type === "tvd" ? format.format(depth) : "—";
            const message = query.type === "md" ? `Di luar cakupan survei (TD ${format.format(survey.at(-1).md)} ft MD).` :
              "TVD ini tidak dilalui lintasan yang tersedia.";
            append(index, [md, tvd, "—", message]);
          }
          for (const hit of hits) {
            let description = hit.extrapolated ? "Ekstrapolasi" : "Dalam survei";
            if (hit.mdEnd != null) description += " · TVD konstan";
            append(index, [mdLabel(hit), format.format(hit.tvd), format.format(hit.inc), description]);
          }
        } catch (error) {
          append(index, ["—", "—", "—", error.message]);
        }
      }
      if (!results.childElementCount) {
        showStatus("Isi minimal satu kedalaman.");
        return;
      }
      $("results").replaceChildren(results);
      $("output").hidden = false;
      $("status").textContent = count ? `${count} hasil kedalaman.` : "Periksa keterangan pada tabel.";
    });

    function setWell(stations, config, onSave) {
      survey = stations?.length >= 2 ? stations : null;
      saved = onSave;
      state = normalize(config);
      $("unavailable").hidden = !!survey;
      form.hidden = !survey;
      $("extrapolate").checked = state.extrapolate;
      renderQueries();
      showStatus();
    }

    return { setWell };
  }

  window.WellDepthLookup = { mount, normalize };
})();
