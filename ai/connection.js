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
    const choice = data?.choices?.[0];
    const issue = data?.error || choice?.error;
    const content = typeof choice?.message?.content === "string" ? choice.message.content.trim() : "";
    const gatewayText = /^(?:ByKitsune (?:received an error instead of a completion|menerima error sebagai jawaban)|\*\*Layanan bermasalah\s*`upstream_error_envelope`)/i.test(content);
    const html = /^(\s*<!doctype html|\s*<html|\s*<head|\s*<body)/i.test(raw);
    const result = {
      data, html, status: response.status,
      stage: response.headers.get("X-Migas-AI-Stage") || "",
      retryAfter: response.headers.get("Retry-After"),
      code: String(issue?.code || data?.code || issue?.type || ""),
      detail: typeof issue === "string" ? issue : issue?.message || data?.message ||
        ((gatewayText || choice?.finish_reason === "error") && content) || (html ? "" : raw)
    };
    const gatewayError = gatewayText || /^upstream_error_envelope$/i.test(result.code) || (!choice && isGatewayEnvelope(result));
    return { ...result, ok: response.ok && !issue && data?.ok !== false && choice?.finish_reason !== "error" && !gatewayError };
  }

  function isQuotaExhausted(result) {
    return result.status === 402 || /quota|kuota|billing|credits|insufficient.funds/i.test(`${result.code} ${result.detail}`);
  }

  function isGatewayEnvelope(result) {
    return /\bupstream_error_envelope\b|ByKitsune (?:received an error instead of a completion|menerima error sebagai jawaban)/i.test(`${result.code} ${result.detail}`);
  }

  function retryableProviderError(result) {
    if (result.stage && result.stage !== "provider") return false;
    if (isQuotaExhausted(result) || [401, 403, 404].includes(result.status)) return false;
    if ([429, 503, 529].includes(result.status)) return true;
    return isGatewayEnvelope(result) || /overload|server[ _.-]+(?:is[ _.-]+)?busy|temporarily[ _.-]+unavailable/i.test(`${result.code} ${result.detail}`);
  }

  function retryDelay(header, attempt) {
    if (header) {
      const delay = /^\d+$/.test(header) ? Number(header) * 1000 : Date.parse(header) - Date.now();
      if (Number.isFinite(delay)) return Math.max(1000, delay);
    }
    return 3000 * 2 ** attempt + Math.round(Math.random() * 1000);
  }

  function diagnose(result, connection, transport) {
    const detail = scrub(result.detail, [connection.key, transport.token, ...connection.url.searchParams.values()]);
    const error = (result.code + " " + detail).toLowerCase();
    const code = result.status >= 400 ? ` (HTTP ${result.status})` : "";
    let message;
    if (result.stage === "auth" || /x-migas-token/i.test(error)) {
      message = "Token server Migas ditolak. Periksa API token di bagian Server & folder data.";
    } else if (isQuotaExhausted(result)) {
      message = "Kuota model atau saldo penyedia habis. Tunggu kuota pulih, pilih model lain di Pengaturan, atau hubungi admin gateway.";
    } else if (isGatewayEnvelope(result)) {
      message = "Gateway AI menerima respons gagal dari model (upstream_error_envelope). Coba lagi setelah jeda atau ganti model di Pengaturan.";
    } else if (retryableProviderError(result)) {
      message = "Penyedia AI sedang penuh atau membatasi permintaan. Coba lagi setelah jeda atau pilih model lain di Pengaturan.";
    } else if (result.stage === "timeout" || result.status === 408 || result.status === 504) {
      message = "Penyedia AI atau gateway kehabisan waktu saat menunggu respons. Coba lagi atau pilih model yang lebih cepat.";
    } else if (result.stage === "network") {
      message = "Server Migas tidak dapat menjangkau penyedia AI. Periksa URL, DNS, TLS, dan koneksi server.";
    } else if (/context.length|context window|maximum context|input.*too (?:long|large)/.test(error)) {
      message = "Data analisis melebihi kapasitas konteks model. Pilih model dengan kapasitas konteks lebih besar.";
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

  function compatibleBody(body, result, fallbackMaxTokens) {
    if (![400, 422].includes(result.status) || (result.stage && result.stage !== "provider")) return null;
    const message = (result.code + " " + result.detail).toLowerCase();
    const adjusted = { ...body };
    const budget = Object.hasOwn(body, "max_completion_tokens") ? "max_completion_tokens" : "max_tokens";
    if (fallbackMaxTokens < body[budget] && /\b(?:max_tokens|max_completion_tokens|output tokens)\b/.test(message) &&
        /too (?:high|large)|out of range|must be|at most|cannot exceed|maximum|limit/.test(message) &&
        !/context.length|context window|maximum context/.test(message)) {
      adjusted[budget] = fallbackMaxTokens;
    } else if (/unsupported|not supported|unrecognized|unknown parameter|not allowed|not accept/.test(message)) {
      if (Object.hasOwn(body, "temperature") && /\btemperature\b/.test(message)) delete adjusted.temperature;
      if (Object.hasOwn(body, "max_tokens") && /\bmax_tokens\b/.test(message)) {
        if (/\bmax_completion_tokens\b/.test(message)) adjusted.max_completion_tokens = adjusted.max_tokens;
        delete adjusted.max_tokens;
      }
    }
    return Object.keys(adjusted).length !== Object.keys(body).length ||
      Object.keys(adjusted).some(key => adjusted[key] !== body[key]) ? adjusted : null;
  }

  async function request(connection, body, transport) {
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
    let providerRetries = 0;
    let adjustments = 0;
    while (true) {
      transport.onAttempt?.();
      if (route === "proxy Migas") {
        try {
          result = await post(transport.root + "/api/ai/chat",
            { "Content-Type": "application/json", ...(transport.token ? { "X-Migas-Token": transport.token } : {}) },
            { url: connection.url.href, apiKey: connection.key, body, headers, timeoutSeconds: transport.upstreamTimeout });
        } catch (error) {
          if (error.name === "AbortError") {
            throw new Error(`Proxy Migas belum merespons setelah ${Math.round(transport.timeout / 1000)} detik. Periksa log gateway atau coba model yang lebih cepat.`);
          }
          result = null;
        }
        if (!result || !result.stage && (
          ([404, 405].includes(result.status) && (!result.data || /^not found$/i.test(result.detail || ""))) ||
          (result.ok && !result.data)
        )) route = "langsung dari browser";
      }
      if (route === "langsung dari browser") {
        try {
          result = await post(connection.url.href, { ...headers, Authorization: "Bearer " + connection.key }, body);
        } catch (error) {
          if (error.name === "AbortError") throw new Error("Waktu tunggu ke penyedia AI habis.");
          throw new Error("Proxy Migas tidak tersedia dan browser gagal menghubungi penyedia. Periksa API base URL server, koneksi, atau CORS. Untuk portable, buka aplikasi lewat Start_Migas.");
        }
      }
      if (result.ok) break;

      const adjusted = adjustments < 2 && !isQuotaExhausted(result) && compatibleBody(body, result, transport.fallbackMaxTokens);
      if (adjusted) {
        body = adjusted;
        adjustments++;
        continue;
      }
      if (providerRetries < (transport.providerRetries ?? 0) && retryableProviderError(result)) {
        const delay = retryDelay(result.retryAfter, providerRetries);
        // Leave longer provider cooldowns to the user instead of retrying early.
        if (delay <= 60000) {
          providerRetries++;
          transport.onRetry?.({ attempt: providerRetries, delay, gatewayError: isGatewayEnvelope(result) });
          await new Promise(resolve => setTimeout(resolve, delay));
          continue;
        }
      }
      throw diagnose(result, connection, transport);
    }

    const choice = result.data?.choices?.[0];
    if (choice?.finish_reason === "length") {
      throw new Error("Respons AI terpotong karena batas token model. Pilih model dengan kapasitas output lebih besar atau kurangi lingkup analisis.");
    }
    const message = choice?.message;
    const content = Array.isArray(message?.content)
      ? message.content.map(part => typeof part?.text === "string" ? part.text : "").join("")
      : message?.content;
    if (typeof content !== "string" || !content.trim()) {
      if (result.html) throw diagnose(result, connection, transport);
      throw new Error("Penyedia merespons, tetapi tidak mengirim teks chat yang dapat dibaca. Periksa kompatibilitas /chat/completions dan Model ID.");
    }
    return { text: content.trim(), route };
  }

  window.MigasAIConnection = { validate, request };
})();
