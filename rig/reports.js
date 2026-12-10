(function () {
  "use strict";

  const settingFormat = new Intl.NumberFormat("en-US", { maximumSignificantDigits: 17 });
  const typeNames = { casing: "Casing", liner: "Liner", pipe: "Drill pipe" };
  const settingNumber = value => settingFormat.format(value);

  function element(tag, text = "", className = "") {
    const node = document.createElement(tag);
    node.textContent = text;
    node.className = className;
    return node;
  }

  function renderTable(headers, groups, title) {
    const table = element("table", "", "rig-report-table");
    table.setAttribute("aria-label", title);
    const heading = table.createTHead().insertRow();
    for (const value of headers) {
      const cell = element("th", value);
      cell.scope = "col";
      heading.append(cell);
    }
    for (const { label, rows } of groups) {
      const body = table.createTBody();
      if (label) {
        const group = body.insertRow();
        group.className = "rig-report-group";
        const cell = element("th", label);
        cell.colSpan = headers.length;
        cell.scope = "rowgroup";
        group.append(cell);
      }
      for (const { label, values, style, peak } of rows) {
        const row = body.insertRow();
        if (style) row.className = `rig-report-${style}`;
        const cell = element("th", label);
        cell.scope = "row";
        row.append(cell);
        values.forEach((value, index) => {
          const data = row.insertCell();
          data.textContent = value;
          if (index === peak) data.className = "rig-report-peak";
        });
      }
    }
    return table;
  }

  function renderReport({ title, subtitle, summary, headers, groups, note, warning, filename }) {
    const section = element("section", "", "rig-report-section");
    const toolbar = element("div", "", "rig-report-toolbar");
    const actions = element("div", "", "rig-actions");
    actions.setAttribute("role", "group");
    actions.setAttribute("aria-label", `${title} export`);
    const status = element("p", "", "status rig-report-status");
    status.setAttribute("role", "status");
    toolbar.append(actions, status);

    const report = element("article", "", "rig-report");
    const heading = element("header");
    const intro = element("div");
    intro.append(element("h3", title), element("p", subtitle, "rig-report-subtitle"));
    const stats = element("dl", "", "rig-report-summary");
    for (const [label, value] of summary) {
      const stat = element("div");
      stat.append(element("dt", label), element("dd", value));
      stats.append(stat);
    }
    heading.append(intro, stats);
    const scroll = element("div", "", "rig-report-scroll");
    scroll.tabIndex = 0;
    scroll.setAttribute("role", "region");
    scroll.setAttribute("aria-label", `${title} table`);
    const table = renderTable(headers, groups, title);
    scroll.append(table);
    report.append(heading, scroll);
    if (warning) report.append(element("p", warning, "rig-report-warning"));
    report.append(element("p", note, "rig-report-note"));
    section.append(toolbar, report);

    const options = [
      ["Copy editable table", "Table copied.", "Could not copy the table. You can select the table and copy it manually.", () => copyTable(table, warning)],
      ["Copy PNG", "PNG copied.", "Could not copy the PNG. Use Download PNG to save it.", () => copyPng(report)],
      ["Download PNG", "PNG download started.", "Could not create the PNG.", () => downloadPng(report, filename)]
    ];
    for (const [label, success, failure, run] of options) {
      const button = element("button", label, label === "Download PNG" ? "btn" : "btn ghost");
      button.type = "button";
      button.addEventListener("click", async () => {
        for (const control of actions.children) control.disabled = true;
        status.textContent = "";
        status.classList.remove("rig-error");
        try {
          await run();
          status.textContent = success;
        } catch {
          status.textContent = failure;
          status.classList.add("rig-error");
        } finally {
          for (const control of actions.children) control.disabled = false;
        }
      });
      actions.append(button);
    }
    return section;
  }

  function clipboardTable(table, warning) {
    const copy = table.cloneNode(true);
    copy.style.cssText = 'border-collapse:collapse;font-family:"Segoe UI",Arial,sans-serif;font-size:10pt';
    const cellStyles = [
      "background-color", "color", "font-weight", "padding", "text-align",
      "white-space", "border-top", "border-bottom"
    ];
    const cells = table.querySelectorAll("th, td");
    copy.querySelectorAll("th, td").forEach((cell, index) => {
      const style = getComputedStyle(cells[index]);
      for (const property of cellStyles) {
        cell.style.setProperty(property, style.getPropertyValue(property));
      }
    });
    const text = Array.from(table.rows, row =>
      Array.from(row.cells, cell => cell.textContent.replace(/\s+/g, " ")).join("\t")
    ).join("\r\n");
    const foot = warning ? element("p", warning).outerHTML : "";
    return { html: copy.outerHTML + foot, text: warning ? `${text}\r\n${warning}` : text };
  }

  async function copyTable(table, warning) {
    const { html, text } = clipboardTable(table, warning);
    if (navigator.clipboard?.write && window.ClipboardItem) {
      try {
        await navigator.clipboard.write([new ClipboardItem({
          "text/html": new Blob([html], { type: "text/html" }),
          "text/plain": new Blob([text], { type: "text/plain" })
        })]);
        return;
      } catch {
        // Try the browser's copy event when clipboard.write is unavailable or denied.
      }
    }

    let copied = false;
    function onCopy(event) {
      if (!event.clipboardData) return;
      event.clipboardData.setData("text/html", html);
      event.clipboardData.setData("text/plain", text);
      event.preventDefault();
      copied = true;
    }
    document.addEventListener("copy", onCopy);
    try {
      if (!document.execCommand("copy") || !copied) throw new Error("Clipboard copy unavailable");
    } finally {
      document.removeEventListener("copy", onCopy);
    }
  }

  function drawReport(report) {
    // Lay out the same card at its full table width, including columns off screen.
    const image = report.cloneNode(true);
    image.classList.add("rig-report-image");
    image.setAttribute("aria-hidden", "true");
    image.inert = true;
    document.body.append(image);
    try {
      const bounds = image.getBoundingClientRect();
      const scale = Math.min(2, 8192 / Math.max(bounds.width, bounds.height),
        Math.sqrt(16000000 / (bounds.width * bounds.height)));
      const canvas = document.createElement("canvas");
      canvas.width = Math.ceil(bounds.width * scale);
      canvas.height = Math.ceil(bounds.height * scale);
      const context = canvas.getContext("2d");
      if (!context) throw new Error("Canvas unavailable");
      context.scale(scale, scale);
      const range = document.createRange();
      const transparent = "rgba(0, 0, 0, 0)";
      const formatted = image.querySelectorAll(".rig-report-summary div, th, td, h3, p, dt, dd");
      for (const node of [image, ...formatted]) {
        const style = getComputedStyle(node);
        const rect = node.getBoundingClientRect();
        const x = rect.left - bounds.left;
        const y = rect.top - bounds.top;
        if (style.backgroundColor !== transparent) {
          context.fillStyle = style.backgroundColor;
          context.fillRect(x, y, rect.width, rect.height);
        }
        const top = parseFloat(style.borderTopWidth);
        const bottom = parseFloat(style.borderBottomWidth);
        const left = parseFloat(style.borderLeftWidth);
        const right = parseFloat(style.borderRightWidth);
        if (top) {
          context.fillStyle = style.borderTopColor;
          context.fillRect(x, y, rect.width, top);
        }
        if (bottom) {
          context.fillStyle = style.borderBottomColor;
          context.fillRect(x, y + rect.height - bottom, rect.width, bottom);
        }
        if (left) {
          context.fillStyle = style.borderLeftColor;
          context.fillRect(x, y, left, rect.height);
        }
        if (right) {
          context.fillStyle = style.borderRightColor;
          context.fillRect(x + rect.width - right, y, right, rect.height);
        }
        if (node.childNodes.length !== 1 || node.firstChild.nodeType !== Node.TEXT_NODE) continue;
        range.selectNodeContents(node);
        const text = range.getBoundingClientRect();
        context.fillStyle = style.color;
        context.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
        context.textBaseline = "middle";
        context.fillText(node.textContent.replace(/\s+/g, " ").trim(), text.left - bounds.left,
          text.top - bounds.top + text.height / 2);
      }
      return canvas;
    } finally {
      image.remove();
    }
  }

  function pngBlob(report) {
    const canvas = drawReport(report);
    return new Promise((resolve, reject) => {
      canvas.toBlob(blob => {
        if (blob) resolve(blob);
        else reject(new Error("PNG encoding failed"));
      }, "image/png");
    });
  }

  function copyPng(report) {
    if (!navigator.clipboard?.write || !window.ClipboardItem) throw new Error("Image clipboard unavailable");
    const png = pngBlob(report);
    // Pass a promise so the clipboard request starts during the button click.
    const write = navigator.clipboard.write([new ClipboardItem({ "image/png": png })]);
    return Promise.all([write, png]);
  }

  async function downloadPng(report, filename) {
    const url = URL.createObjectURL(await pngBlob(report));
    const link = element("a");
    link.href = url;
    link.download = filename;
    document.body.append(link);
    try {
      link.click();
    } finally {
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 2500);
    }
  }

  function render(host, { cases, maxLoad, maxHp, sensitivity, td, partial }, settings, number) {
    const caseNames = cases.map(item => item.shoe > td ? `${item.name} *` : item.name);
    const survey = `Survey TD ${number(td)} ft MD`;
    const warning = partial.length ? `* String intervals beyond survey TD (${number(td)} ft MD) are excluded from these results.` : "";
    const { block, overpull, buoyancy, speed, transmission, mechanical, blockEfficiency } = settings;
    const row = (label, getValue, style, peak) => ({
      label, style, peak, values: cases.map(item => {
        const value = getValue(item);
        return typeof value === "number" ? number(value) : value;
      })
    });
    const perString = renderReport({
      title: "Rig Capacity",
      subtitle: "Hook load and drawworks power by string",
      summary: [
        ["Max. hook load", `${number(maxLoad.total)} lb · ${maxLoad.name}`],
        ["Max. drawworks power", `${number(maxHp.hp)} HP · ${maxHp.name}`]
      ],
      headers: ["Parameter", ...caseNames],
      groups: [
        { label: "String geometry and axial load", rows: [
          row("Type", item => typeNames[item.type]),
          row("Grade", item => item.grade || "—"),
          row("Shoe / TD (ft MD)", item => item.shoe),
          row("Top of string (ft MD)", item => item.top),
          row("String length (ft)", item => item.length),
          row("Nominal weight (lb/ft)", item => item.weight),
          row("Friction factor", item => settingNumber(item.friction)),
          row("Axial load (lb)", item => item.axial),
          row("Block weight (lb)", () => block),
          row("Axial load + block (lb)", item => item.withBlock, "subtotal"),
          row("Axial load × BF (lb)", item => item.buoyedAxial)
        ] },
        { label: "Drag and hook load", rows: [
          row("Overpull margin (lb)", () => overpull),
          row("Drag (lb)", item => item.drag),
          row("Buoyancy factor (BF)", () => settingNumber(buoyancy)),
          row("(Drag + overpull) × BF (lb)", item => item.buoyedDragOverpull, "subtotal"),
          row("Total hook load (lb)", item => item.total, "total", cases.indexOf(maxLoad))
        ] },
        { label: "Hoisting and drawworks", rows: [
          row("Hoisting speed (ft/min)", () => settingNumber(speed), "operating"),
          row("Transmission efficiency", () => settingNumber(transmission)),
          row("Mechanical efficiency", () => settingNumber(mechanical)),
          row("Block efficiency", () => settingNumber(blockEfficiency)),
          row("Required drawworks power (HP)", item => item.hp, "total", cases.indexOf(maxHp))
        ] }
      ],
      note: survey,
      warning,
      filename: "rig-capacity-per-string.png"
    });

    // Include the selected operating point even when it falls between the standard speeds.
    const speeds = sensitivity.some(item => item.speed === speed) ? sensitivity :
      [...sensitivity, { speed, hp: cases.map(item => item.hp) }].sort((a, b) => a.speed - b.speed);
    const speedReport = renderReport({
      title: "Hoisting-speed sensitivity",
      subtitle: "Required drawworks power (HP) by speed and string",
      summary: [["Operating speed", `${settingNumber(speed)} ft/min`]],
      headers: ["Hoisting speed (ft/min)", ...caseNames],
      groups: [{ rows: speeds.map(item => ({
        label: settingNumber(item.speed),
        values: item.hp.map(number),
        style: item.speed === speed ? "operating" : ""
      })) }],
      note: `${survey} · Hook loads held constant across the speed range`,
      warning,
      filename: "rig-capacity-hoisting-sensitivity.png"
    });
    host.replaceChildren(perString, speedReport);
  }

  window.RigCapacityReports = { render };
})();
