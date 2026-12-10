/**
 * Lithology texture patterns for canvas rendering.
 * Shared between casing.js and drilling.js.
 *
 * Usage:
 *   const pat = Lithology.getPattern(ctx, lithologyType, color, options);
 *   ctx.fillStyle = pat || color;
 *   ctx.fillRect(x, y, w, h);
 *
 * Each formation can have:
 *   - mode: "both" (texture + color), "texture" (no fill), "color" (solid only)
 *   - lithology: "sand", "shale", "carbonate", "limestone", "dolomite",
 *                "siltstone", "claystone", "coal", "salt", "anhydrite",
 *                "marl", "conglomerate", "granite", "basalt", "volcanic"
 */
(function () {
  "use strict";

  const LITHO_TYPES = [
    { id: "sand",          label: "Sand / Sandstone",   icon: "⠿" },
    { id: "shale",         label: "Shale",              icon: "≡" },
    { id: "carbonate",     label: "Carbonate",          icon: "▦" },
    { id: "limestone",     label: "Limestone",          icon: "▤" },
    { id: "dolomite",      label: "Dolomite",           icon: "◇" },
    { id: "siltstone",     label: "Siltstone",          icon: "⠶" },
    { id: "claystone",     label: "Claystone",          icon: "▬" },
    { id: "coal",          label: "Coal",               icon: "■" },
    { id: "salt",          label: "Salt / Evaporite",   icon: "✕" },
    { id: "anhydrite",     label: "Anhydrite",          icon: "△" },
    { id: "marl",          label: "Marl",               icon: "≋" },
    { id: "conglomerate",  label: "Conglomerate",       icon: "●" },
    { id: "granite",       label: "Granite",            icon: "✦" },
    { id: "basalt",        label: "Basalt",             icon: "▼" },
    { id: "volcanic",      label: "Volcanic",           icon: "🔥" },
  ];

  const _cache = new Map();

  function cacheKey(type, color, mode, scale) {
    return type + "|" + color + "|" + mode + "|" + (scale || 1);
  }

  /**
   * Draw lithology pattern on a small offscreen canvas and return CanvasPattern.
   */
  function createPatternCanvas(type, color, mode, scale) {
    scale = scale || 1;
    const sz = Math.round(20 * scale);
    const c = document.createElement("canvas");
    c.width = sz; c.height = sz;
    const g = c.getContext("2d");

    // Background
    if (mode === "both" || mode === "color") {
      g.fillStyle = color;
      g.fillRect(0, 0, sz, sz);
    } else {
      g.fillStyle = "#fff";
      g.fillRect(0, 0, sz, sz);
    }

    if (mode === "color") return c; // solid only, no texture marks

    // Texture marks — dark lines/dots on top
    const mk = (mode === "texture") ? "#444" : contrastMark(color);
    g.strokeStyle = mk;
    g.fillStyle = mk;
    g.lineWidth = Math.max(1, scale);

    switch (type) {
      case "sand": drawSand(g, sz, scale); break;
      case "shale": drawShale(g, sz, scale); break;
      case "carbonate": drawCarbonate(g, sz, scale); break;
      case "limestone": drawLimestone(g, sz, scale); break;
      case "dolomite": drawDolomite(g, sz, scale); break;
      case "siltstone": drawSiltstone(g, sz, scale); break;
      case "claystone": drawClaystone(g, sz, scale); break;
      case "coal": drawCoal(g, sz, scale); break;
      case "salt": drawSalt(g, sz, scale); break;
      case "anhydrite": drawAnhydrite(g, sz, scale); break;
      case "marl": drawMarl(g, sz, scale); break;
      case "conglomerate": drawConglomerate(g, sz, scale); break;
      case "granite": drawGranite(g, sz, scale); break;
      case "basalt": drawBasalt(g, sz, scale); break;
      case "volcanic": drawVolcanic(g, sz, scale); break;
      default: drawSand(g, sz, scale); break;
    }
    return c;
  }

  function contrastMark(hex) {
    if (!hex || hex.length < 4) return "#333";
    const r = parseInt(hex.slice(1, 3), 16) || 0;
    const gv = parseInt(hex.slice(3, 5), 16) || 0;
    const b = parseInt(hex.slice(5, 7), 16) || 0;
    const lum = (r * 299 + gv * 587 + b * 114) / 1000;
    return lum > 140 ? "rgba(0,0,0,0.55)" : "rgba(255,255,255,0.65)";
  }

  /* ── individual pattern drawers ── */

  function drawSand(g, sz, s) {
    // Dots pattern — stippled
    const sp = sz / 4;
    for (let y = sp / 2; y < sz; y += sp) {
      for (let x = sp / 2; x < sz; x += sp) {
        const ox = (Math.floor(y / sp) % 2) * sp / 2;
        g.beginPath();
        g.arc(x + ox, y, 1.2 * s, 0, Math.PI * 2);
        g.fill();
      }
    }
  }

  function drawShale(g, sz, s) {
    // Horizontal dashes
    const sp = sz / 4;
    for (let y = sp; y < sz; y += sp) {
      g.beginPath();
      g.moveTo(2, y); g.lineTo(sz / 2 - 2, y);
      g.stroke();
      g.beginPath();
      g.moveTo(sz / 2 + 3, y + sp / 2); g.lineTo(sz - 2, y + sp / 2);
      g.stroke();
    }
  }

  function drawCarbonate(g, sz, s) {
    // Brick-like pattern
    const rows = 4;
    const rh = sz / rows;
    for (let i = 0; i < rows; i++) {
      const y = i * rh;
      g.beginPath(); g.moveTo(0, y); g.lineTo(sz, y); g.stroke();
      const off = (i % 2) * sz / 2;
      g.beginPath(); g.moveTo(off, y); g.lineTo(off, y + rh); g.stroke();
      if (off > 0) { g.beginPath(); g.moveTo(0, y); g.lineTo(0, y + rh); g.stroke(); }
    }
  }

  function drawLimestone(g, sz, s) {
    // Horizontal lines with small rectangles (standard limestone USGS)
    const sp = sz / 3;
    for (let y = sp; y < sz; y += sp) {
      g.beginPath(); g.moveTo(0, y); g.lineTo(sz, y); g.stroke();
    }
    // Small filled rectangles
    g.fillRect(sz * 0.2, sz * 0.15, sz * 0.15, sz * 0.08);
    g.fillRect(sz * 0.6, sz * 0.5, sz * 0.15, sz * 0.08);
  }

  function drawDolomite(g, sz, s) {
    // Limestone lines + diamond shapes
    const sp = sz / 3;
    for (let y = sp; y < sz; y += sp) {
      g.beginPath(); g.moveTo(0, y); g.lineTo(sz, y); g.stroke();
    }
    // Diamond
    const cx = sz / 2, cy = sz / 2, d = sz * 0.18;
    g.beginPath();
    g.moveTo(cx, cy - d); g.lineTo(cx + d, cy); g.lineTo(cx, cy + d); g.lineTo(cx - d, cy);
    g.closePath(); g.stroke();
  }

  function drawSiltstone(g, sz, s) {
    // Smaller dots than sand, more densely packed
    const sp = sz / 5;
    for (let y = sp / 2; y < sz; y += sp) {
      for (let x = sp / 2; x < sz; x += sp) {
        g.beginPath();
        g.arc(x, y, 0.8 * s, 0, Math.PI * 2);
        g.fill();
      }
    }
  }

  function drawClaystone(g, sz, s) {
    // Dense horizontal dashes (like shale but tighter)
    const sp = sz / 5;
    for (let y = sp; y < sz; y += sp) {
      const len = sz * 0.3;
      const off = (Math.floor(y / sp) % 2) * len;
      g.beginPath(); g.moveTo(off + 1, y); g.lineTo(off + len - 1, y); g.stroke();
    }
  }

  function drawCoal(g, sz, s) {
    // Solid dark fill with horizontal lines
    g.fillStyle = g.strokeStyle;
    g.fillRect(0, 0, sz, sz);
    g.strokeStyle = "#fff";
    g.lineWidth = s;
    for (let y = sz / 3; y < sz; y += sz / 3) {
      g.beginPath(); g.moveTo(0, y); g.lineTo(sz, y); g.stroke();
    }
  }

  function drawSalt(g, sz, s) {
    // X crosses
    const sp = sz / 2;
    for (let y = sp / 2; y < sz; y += sp) {
      for (let x = sp / 2; x < sz; x += sp) {
        const d = sp * 0.3;
        g.beginPath(); g.moveTo(x - d, y - d); g.lineTo(x + d, y + d); g.stroke();
        g.beginPath(); g.moveTo(x + d, y - d); g.lineTo(x - d, y + d); g.stroke();
      }
    }
  }

  function drawAnhydrite(g, sz, s) {
    // Small triangles
    const sp = sz / 2;
    for (let y = sp / 2; y < sz; y += sp) {
      for (let x = sp / 2; x < sz; x += sp) {
        const d = sp * 0.25;
        g.beginPath();
        g.moveTo(x, y - d); g.lineTo(x + d, y + d); g.lineTo(x - d, y + d);
        g.closePath(); g.stroke();
      }
    }
  }

  function drawMarl(g, sz, s) {
    // Wavy horizontal lines (shale + limestone mix)
    const sp = sz / 3;
    for (let y = sp; y < sz; y += sp) {
      g.beginPath();
      for (let x = 0; x <= sz; x += 2) {
        g.lineTo(x, y + Math.sin(x / sz * Math.PI * 3) * 2 * s);
      }
      g.stroke();
    }
  }

  function drawConglomerate(g, sz, s) {
    // Circles (pebbles)
    const sp = sz / 2;
    for (let y = sp / 2; y < sz; y += sp) {
      for (let x = sp / 2; x < sz; x += sp) {
        g.beginPath();
        g.arc(x, y, sp * 0.3, 0, Math.PI * 2);
        g.stroke();
      }
    }
  }

  function drawGranite(g, sz, s) {
    // Cross-hatch
    const sp = sz / 3;
    for (let i = -sz; i < sz * 2; i += sp) {
      g.beginPath(); g.moveTo(i, 0); g.lineTo(i + sz, sz); g.stroke();
      g.beginPath(); g.moveTo(i + sz, 0); g.lineTo(i, sz); g.stroke();
    }
  }

  function drawBasalt(g, sz, s) {
    // Small filled triangles
    const sp = sz / 2;
    for (let y = sp / 2; y < sz; y += sp) {
      for (let x = sp / 2; x < sz; x += sp) {
        const d = sp * 0.22;
        g.beginPath();
        g.moveTo(x, y - d); g.lineTo(x + d, y + d); g.lineTo(x - d, y + d);
        g.closePath(); g.fill();
      }
    }
  }

  function drawVolcanic(g, sz, s) {
    // V shapes
    const sp = sz / 2;
    for (let y = sp / 2; y < sz; y += sp) {
      for (let x = sp / 2; x < sz; x += sp) {
        const d = sp * 0.3;
        g.beginPath();
        g.moveTo(x - d, y - d); g.lineTo(x, y + d); g.lineTo(x + d, y - d);
        g.stroke();
      }
    }
  }

  /* ── public API ── */

  window.Lithology = {
    TYPES: LITHO_TYPES,
    normalize(id) { return LITHO_TYPES.some(type => type.id === id) ? id : ""; },

    /**
     * Get a CanvasPattern for the given lithology+color+mode.
     * @param {CanvasRenderingContext2D} ctx - target canvas context
     * @param {string} type - lithology id (e.g. "sand")
     * @param {string} color - hex color (e.g. "#7A3412")
     * @param {object} opts - { mode: "both"|"texture"|"color", scale: number }
     * @returns {CanvasPattern|string} pattern or fallback color string
     */
    getPattern(ctx, type, color, opts) {
      opts = opts || {};
      const mode = opts.mode || "both";
      if (mode === "color") return color; // solid color, no pattern needed
      if (!type) return color;

      const key = cacheKey(type, color, mode, opts.scale);
      let pat = _cache.get(key);
      if (!pat) {
        const tile = createPatternCanvas(type, color, mode, opts.scale || 1);
        pat = ctx.createPattern(tile, "repeat");
        _cache.set(key, pat);
      }
      return pat;
    },

    clearCache() { _cache.clear(); },

    /**
     * Render a small swatch preview on a given canvas context.
     */
    drawSwatch(ctx, x, y, w, h, type, color, mode) {
      const pat = this.getPattern(ctx, type, color, { mode: mode || "both" });
      ctx.fillStyle = pat || color;
      ctx.fillRect(x, y, w, h);
      ctx.strokeStyle = "#999";
      ctx.lineWidth = 0.5;
      ctx.strokeRect(x, y, w, h);
    },

    /**
     * Build HTML for a lithology type selector dropdown.
     */
    selectorHtml(selectedId, nameAttr) {
      let html = '<select data-field="lithology" name="' + (nameAttr || "lithology") + '">';
      html += '<option value="">Belum diisi</option>';
      LITHO_TYPES.forEach(t => {
        html += '<option value="' + t.id + '"' + (t.id === selectedId ? ' selected' : '') + '>' + t.icon + ' ' + t.label + '</option>';
      });
      html += '</select>';
      return html;
    },

    /**
     * Build HTML for lithology display-mode selector.
     */
    modeSelectorHtml(selectedMode, nameAttr) {
      const modes = [
        { id: "both", label: "Color + Texture" },
        { id: "color", label: "Color Only" },
        { id: "texture", label: "Texture Only" },
      ];
      let html = '<select name="' + (nameAttr || "lithoMode") + '">';
      modes.forEach(m => {
        html += '<option value="' + m.id + '"' + (m.id === selectedMode ? ' selected' : '') + '>' + m.label + '</option>';
      });
      html += '</select>';
      return html;
    }
  };
})();
