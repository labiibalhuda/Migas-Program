(function () {
  "use strict";

  function endpoint(raw) {
    const input = String(raw || "").trim();
    if (!input) throw new Error("Isi Base URL dari penyedia AI.");
    let url;
    try { url = new URL(input); } catch { throw new Error("Base URL harus berupa URL lengkap, misalnya https://penyedia.example/v1."); }
    if (!["https:", "http:"].includes(url.protocol) || url.username || url.password || /\s/.test(input)) {
      throw new Error("Base URL harus memakai HTTP(S), tanpa spasi atau kredensial di URL.");
    }
    const path = url.pathname.replace(/\/+$/, "");
    if (/\/(models|responses|embeddings|completions)$/i.test(path) && !/\/chat\/completions$/i.test(path)) {
      throw new Error("Gunakan Base URL API atau endpoint /chat/completions yang kompatibel dengan OpenAI.");
    }
    url.pathname = /\/chat\/completions$/i.test(path) ? path : (path || "/v1") + "/chat/completions";
    url.hash = "";
    return url;
  }

  function validate(config, endpoints, models) {
    if (config.provider === "demo") return null;
    if (!Object.hasOwn(endpoints, config.provider)) throw new Error("Pilih provider AI yang tersedia.");
    const url = endpoint(config.endpoint || endpoints[config.provider]);
    const model = String(config.model || models[config.provider] || "").trim();
    if (!model || model === "demo-local" || /\s/.test(model)) {
      throw new Error("Isi Model ID resmi dari penyedia, tanpa spasi.");
    }
    const key = String(config.apiKey || "").trim();
    if (!key || /\s/.test(key)) throw new Error("Isi API key dari penyedia tanpa spasi atau awalan Bearer.");
    return { url, model, key, provider: config.provider };
  }

  function scrub(value, secrets) {
    let text = String(value || "").replace(/[\u0000-\u001f\u007f]+/g, " ");
    for (const secret of secrets) {
      if (secret) text = text.split(secret).join("[disembunyikan]");
    }
    return text.replace(/\bBearer\s+[\w.+/-]+/gi, "Bearer [disembunyikan]").slice(0, 300);
  }

  async function readResponse(response) {
    const raw = await response.text();
    let data;
    try { data = JSON.parse(raw); } catch { /* Some gateways send plain text or HTML. */ }
    const issue = data?.error;
    const html = /^(\s*<!doctype html|\s*<html|\s*<head|\s*<body)/i.test(raw);
    return {
      data, html, status: response.status,
      stage: response.headers.get("X-Migas-AI-Stage") || "",
      code: String(issue?.code || issue?.type || ""),
      detail: typeof issue === "string" ? issue : issue?.message || data?.message || (html ? "" : raw),
      ok: response.ok && !issue
    };
  }

  function diagnose(result, connection, transport) {
    const detail = scrub(result.detail, [connection.key, transport.token, ...connection.url.searchParams.values()]);
    const error = (result.code + " " + detail).toLowerCase();
    const code = result.status >= 400 ? ` (HTTP ${result.status})` : "";
    let message;
    if (result.stage === "auth" || /x-migas-token/i.test(error)) {
      message = "Token server Migas ditolak. Periksa API token di bagian Server & folder data.";
    } else if (result.stage === "timeout" || result.status === 408 || result.status === 504) {
      message = "Penyedia AI tidak merespons dalam batas waktu.";
    } else if (result.stage === "network") {
      message = "Server Migas tidak dapat menjangkau penyedia AI. Periksa URL, DNS, TLS, dan koneksi server.";
    } else if (/quota|credits|billing|insufficient.funds/.test(error) || result.status === 402) {
      message = "Kuota atau saldo penyedia AI tidak mencukupi.";
    } else if (/invalid.api.key|invalid.authentication/.test(error) || result.status === 401) {
      message = "API key ditolak oleh penyedia. Periksa key dan provider yang dipilih.";
    } else if (/model.not.found|model.*(?:not found|does not exist|unknown|unavailable|not available|no access|invalid)|unknown model|no endpoints found|invalid.model|does not support.*model/.test(error)) {
      message = `Model ID ${connection.model} tidak tersedia atau tidak dapat diakses oleh key ini.`;
    } else if (result.status === 403) {
      message = "Akses ditolak oleh penyedia. Periksa izin API key, akses model, dan pembatasan penyedia.";
    } else if (result.status === 404 || result.status === 405) {
      message = "Endpoint chat tidak ditemukan atau tidak menerima POST. Periksa Base URL dan Model ID.";
    } else if (result.status === 429) {
      message = "Batas permintaan penyedia AI tercapai. Coba lagi setelah jeda.";
    } else if (/unsupported.parameter|unsupported.value/.test(error)) {
      message = "Model tidak mendukung salah satu opsi generasi. Periksa detail respons atau pilih model chat lain.";
    } else if (result.html) {
      message = "Endpoint mengembalikan halaman web. Gunakan Base URL API, bukan URL dashboard.";
    } else if (result.status >= 500) {
      message = "Penyedia AI atau server proxy sedang mengalami gangguan.";
    } else {
      message = "Permintaan ditolak oleh penyedia AI.";
    }
    return new Error(message + code + (detail ? " Detail: " + detail : ""));
  }

  function compatibleBody(body, result) {
    if (![400, 422].includes(result.status) || (result.stage && result.stage !== "provider")) return null;
    const message = (result.code + " " + result.detail).toLowerCase();
    if (!/unsupported|not supported|unrecognized|unknown parameter|not allowed|not accept/.test(message)) return null;
    const adjusted = { ...body };
    if (Object.hasOwn(body, "temperature") && /\btemperature\b/.test(message)) delete adjusted.temperature;
    if (Object.hasOwn(body, "max_tokens") && /\bmax_tokens\b/.test(message)) {
      if (/\bmax_completion_tokens\b/.test(message)) adjusted.max_completion_tokens = adjusted.max_tokens;
      delete adjusted.max_tokens;
    }
    return Object.keys(adjusted).length !== Object.keys(body).length ||
      Object.hasOwn(adjusted, "max_completion_tokens") !== Object.hasOwn(body, "max_completion_tokens") ? adjusted : null;
  }

  async function request(connection, body, transport, retries = 2) {
    const headers = { "Content-Type": "application/json" };
    if (connection.provider === "openrouter") {
      headers["HTTP-Referer"] = location.origin === "null" ? "https://localhost" : location.origin;
      headers["X-Title"] = "Migas Program";
    }
    const post = async (url, requestHeaders, data) => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), transport.timeout);
      try {
        return await readResponse(await fetch(url, {
          method: "POST", headers: requestHeaders, body: JSON.stringify(data),
          signal: controller.signal, redirect: "error"
        }));
      } finally {
        clearTimeout(timer);
      }
    };

    let result;
    let route = "proxy Migas";
    try {
      result = await post(transport.root + "/api/ai/chat",
        { "Content-Type": "application/json", ...(transport.token ? { "X-Migas-Token": transport.token } : {}) },
        { url: connection.url.href, apiKey: connection.key, body, headers });
    } catch (error) {
      if (error.name === "AbortError") throw new Error("Waktu tunggu ke proxy Migas habis.");
    }
    const proxyMissing = !result || !result.stage && (
      ([404, 405].includes(result.status) && (!result.data || /^not found$/i.test(result.detail || ""))) ||
      (result.ok && !result.data)
    );
    if (proxyMissing) {
      route = "langsung dari browser";
      try {
        result = await post(connection.url.href, { ...headers, Authorization: "Bearer " + connection.key }, body);
      } catch (error) {
        if (error.name === "AbortError") throw new Error("Waktu tunggu ke penyedia AI habis.");
        throw new Error("Proxy Migas tidak tersedia dan browser gagal menghubungi penyedia. Periksa API base URL server, koneksi, atau CORS. Untuk portable, buka aplikasi lewat Start_Migas.");
      }
    }
    if (!result.ok) {
      const adjusted = retries > 0 && compatibleBody(body, result);
      if (adjusted) return request(connection, adjusted, transport, retries - 1);
      throw diagnose(result, connection, transport);
    }
    const message = result.data?.choices?.[0]?.message;
    const content = Array.isArray(message?.content)
      ? message.content.map(part => typeof part?.text === "string" ? part.text : "").join("")
      : message?.content;
    if (typeof content !== "string" || !content.trim()) {
      if (result.html) throw diagnose(result, connection, transport);
      const reason = result.data?.choices?.[0]?.finish_reason;
      throw new Error(reason === "length" ? "Respons AI habis sebelum menghasilkan jawaban. Periksa batas token model." :
        "Penyedia merespons, tetapi tidak mengirim teks chat yang dapat dibaca. Periksa kompatibilitas /chat/completions dan Model ID.");
    }
    return { text: content.trim(), route };
  }

  window.MigasAIConnection = { validate, request };
})();
