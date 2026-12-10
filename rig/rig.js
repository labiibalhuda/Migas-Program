(function () {
  "use strict";

  const { readNumber, parseSurvey, calculateRig } = window.RigCapacityCalculation;
  const byId = id => document.getElementById(id);
  const format = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });
  const number = value => format.format(value);
  const typeNames = { casing: "Casing", liner: "Liner", pipe: "Drill pipe" };
  const settingNames = [
    "pipeWeight", "pipeFriction", "block", "overpull", "buoyancy",
    "speed", "transmission", "mechanical", "blockEfficiency"
  ];
  const stringFields = ["type", "name", "grade", "shoe", "weight", "friction", "overlap"];
  const form = byId("rig-form");
  const stringForm = byId("rig-string-form");
  const dialog = byId("rig-string-dialog");
  let strings = [];
  let editing = -1;

  function setStatus(message = "", error = false) {
    const status = byId("rig-status");
    status.textContent = message;
    status.classList.toggle("rig-error", error);
  }

  function clearResults() {
    byId("rig-results").hidden = true;
    byId("rig-reports").replaceChildren();
    byId("rig-empty").hidden = false;
    setStatus();
  }

  function changed() {
    form.dispatchEvent(new Event("input", { bubbles: true }));
  }

  function element(tag, text) {
    const node = document.createElement(tag);
    node.textContent = text;
    return node;
  }

  function renderStrings() {
    const host = byId("rig-strings");
    host.replaceChildren();
    for (const [index, string] of strings.entries()) {
      const row = element("div", "");
      row.className = "rig-string";
      const description = element("div", "");
      const weight = Number.isFinite(readNumber(string.weight)) ? `${number(readNumber(string.weight))} lb/ft` : "isi berat nominal";
      description.append(element("strong", string.name),
        element("span", `${typeNames[string.type]} · ${number(readNumber(string.shoe))} ft MD · ${weight}`));
      const actions = element("div", "");
      actions.className = "rig-actions";
      const edit = element("button", "Edit");
      edit.type = "button";
      edit.className = "btn ghost";
      edit.setAttribute("aria-label", `Edit ${string.name}`);
      edit.addEventListener("click", () => openString(index));
      const remove = element("button", "Hapus");
      remove.type = "button";
      remove.className = "btn ghost";
      remove.setAttribute("aria-label", `Hapus ${string.name}`);
      remove.addEventListener("click", () => {
        strings.splice(index, 1);
        renderStrings();
        (host.querySelector("button") || byId("rig-add")).focus();
        changed();
      });
      actions.append(edit, remove);
      row.append(description, actions);
      host.append(row);
    }
  }

  function syncOverlap() {
    const liner = stringForm.elements.type.value === "liner";
    byId("rig-overlap").hidden = !liner;
    stringForm.elements.overlap.disabled = !liner;
    stringForm.elements.overlap.required = liner;
  }

  function openString(index) {
    editing = index;
    stringForm.reset();
    stringForm.elements.name.setCustomValidity("");
    byId("rig-dialog-title").textContent = index < 0 ? "Tambah casing / liner" : "Edit casing / liner";
    if (index >= 0) {
      for (const field of stringFields) stringForm.elements[field].value = strings[index][field] ?? "";
    }
    syncOverlap();
    dialog.showModal();
  }

  function refreshWells() {
    const select = byId("rig-well");
    const previous = select.value;
    const wells = window.CasingSetting.wells().filter(well => well.casings.length);
    select.replaceChildren(new Option("Pilih sumur", ""),
      ...wells.map(well => new Option(well.name || "Sumur tanpa nama", well.id)));
    if (wells.some(well => String(well.id) === previous)) select.value = previous;
    byId("rig-import").disabled = !select.value;
  }

  function importStrings() {
    const well = window.CasingSetting.wells().find(item => String(item.id) === byId("rig-well").value);
    if (!well) return;
    const factor = window.CasingSetting.meta().unit === "m" ? 1 / 0.3048 : 1;
    const imported = well.casings.filter(item => Number.isFinite(item.shoeMd) && item.shoeMd > 0).map(item => ({
      type: item.kind === "liner" ? "liner" : "casing",
      name: item.name || "String", grade: "", shoe: item.shoeMd * factor,
      weight: "", friction: 0.3, overlap: 100
    }));
    if (!imported.length) {
      setStatus("Sumur ini belum memiliki shoe MD yang dapat disalin.", true);
      return;
    }
    if (strings.length && !window.confirm("Ganti daftar casing / liner dengan data sumur ini?")) return;
    const skipped = well.casings.length - imported.length;
    strings = imported;
    renderStrings();
    changed();
    setStatus(`${imported.length} string disalin. Isi berat nominal lewat Edit.${skipped ? ` ${skipped} string tanpa shoe MD positif dilewati.` : ""}`);
  }

  function readStrings() {
    if (!strings.length) throw new Error("Tambahkan atau salin minimal satu casing / liner.");
    return strings.map(item => {
      const shoe = readNumber(item.shoe);
      const weight = readNumber(item.weight);
      const friction = readNumber(item.friction);
      const overlap = item.type === "liner" ? readNumber(item.overlap) : 0;
      if (!item.name.trim() || ![shoe, weight, friction, overlap].every(Number.isFinite) ||
          shoe <= 0 || weight <= 0 || friction < 0 || overlap < 0) {
        throw new Error(`Lengkapi nama, shoe MD, berat nominal, faktor gesek, dan overlap yang berlaku untuk ${item.name || "string"}.`);
      }
      return { ...item, shoe, weight, friction, overlap };
    });
  }

  function renderTable(table, headers, rows) {
    const head = document.createElement("thead");
    const headerRow = head.insertRow();
    for (const label of headers) {
      const cell = element("th", label);
      cell.scope = "col";
      headerRow.append(cell);
    }
    const body = document.createElement("tbody");
    for (const [label, ...values] of rows) {
      const row = body.insertRow();
      const cell = element("th", label);
      cell.scope = "row";
      row.append(cell);
      for (const value of values) row.insertCell().textContent = typeof value === "number" ? number(value) : value;
    }
    table.replaceChildren(head, body);
  }

  function renderResults(results, settings) {
    const { cases, maxLoad, maxHp, sensitivity, td, partial } = results;
    const coverage = byId("rig-coverage");
    coverage.hidden = !partial.length;
    coverage.textContent = partial.length
      ? `Shoe melewati TD survei (${number(td)} ft MD) untuk ${partial.map(item => item.name).join(", ")}. Beban string tersebut hanya mencakup interval yang disurvei.`
      : "";
    byId("rig-max-load").textContent = `${number(maxLoad.total)} lb`;
    byId("rig-load-case").textContent = maxLoad.name;
    byId("rig-max-hp").textContent = `${number(maxHp.hp)} HP`;
    byId("rig-hp-case").textContent = maxHp.name;
    const metrics = [
      ["Jenis", item => typeNames[item.type]],
      ["Grade", item => item.grade || "—"],
      ["Shoe / TD MD (ft)", item => item.shoe],
      ["Top MD (ft)", item => item.top],
      ["Panjang string (ft)", item => item.length],
      ["Berat nominal (lb/ft)", item => item.weight],
      ["Faktor gesek", item => item.friction],
      ["Beban aksial (lb)", item => item.axial],
      ["Beban aksial + block (lb)", item => item.withBlock],
      ["Beban aksial × BF (lb)", item => item.buoyedAxial],
      ["Drag (lb)", item => item.drag],
      ["(Drag + overpull) × BF (lb)", item => item.buoyedDragOverpull],
      ["Beban hook (lb)", item => item.total],
      ["Daya drawworks (HP)", item => item.hp]
    ];
    const caseNames = cases.map(item => item.name);
    renderTable(byId("rig-case-results"), ["Parameter", ...caseNames],
      metrics.map(([label, getValue]) => [label, ...cases.map(getValue)]));
    renderTable(byId("rig-sensitivity"), ["Hoisting speed (ft/min)", ...caseNames],
      sensitivity.map(item => [item.speed, ...item.hp]));
    window.RigCapacityReports.render(byId("rig-reports"), results, settings, number);
    byId("rig-empty").hidden = true;
    byId("rig-results").hidden = false;
  }

  form.addEventListener("input", event => {
    if (event.target !== byId("rig-well")) clearResults();
  });
  form.addEventListener("submit", event => {
    event.preventDefault();
    clearResults();
    try {
      const survey = parseSurvey(byId("rig-survey").value);
      const settings = Object.fromEntries(settingNames.map(name => [name, form.elements[name].valueAsNumber]));
      renderResults(calculateRig(survey, readStrings(), settings), settings);
      setStatus(`${survey.length} stasiun survei dihitung.`);
    } catch (error) {
      setStatus(error.message, true);
    }
  });

  byId("rig-add").addEventListener("click", () => openString(-1));
  byId("rig-import").addEventListener("click", importStrings);
  byId("rig-well").addEventListener("change", event => { byId("rig-import").disabled = !event.target.value; });
  byId("rig-dialog-cancel").addEventListener("click", () => dialog.close());
  stringForm.elements.type.addEventListener("change", syncOverlap);
  stringForm.elements.name.addEventListener("input", event => event.target.setCustomValidity(""));
  stringForm.addEventListener("submit", event => {
    event.preventDefault();
    const name = stringForm.elements.name;
    if (!name.value.trim()) {
      name.setCustomValidity("Isi nama atau ukuran string.");
      name.reportValidity();
      return;
    }
    const entry = Object.fromEntries(new FormData(stringForm));
    entry.name = entry.name.trim();
    if (editing < 0) strings.push(entry);
    else strings[editing] = entry;
    dialog.close();
    renderStrings();
    if (editing >= 0) byId("rig-strings").children[editing].querySelector("button").focus();
    changed();
  });

  window.RigCapacity = {
    refreshWells,
    snapshot() {
      const settings = Object.fromEntries(settingNames.map(name => [name, form.elements[name].value]));
      return { survey: byId("rig-survey").value, settings, strings: strings.map(item => ({ ...item })) };
    },
    load(data) {
      form.reset();
      byId("rig-survey").value = typeof data?.survey === "string" ? data.survey : "";
      for (const name of settingNames) {
        const value = data?.settings?.[name];
        if (typeof value === "string" || typeof value === "number") form.elements[name].value = value;
      }
      strings = Array.isArray(data?.strings) ? data.strings
        .filter(item => item && typeof item.name === "string" && (item.type === "casing" || item.type === "liner"))
        .map(item => Object.fromEntries(stringFields.map(field => [field, item[field]]))) : [];
      renderStrings();
      clearResults();
    }
  };
})();
