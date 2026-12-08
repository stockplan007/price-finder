"use strict";

/**
 * POST /api/identify
 * Body: { imageBase64: string, mimeType: "image/jpeg" }
 * Returns: { product: { found, productName, brand, model, category, searchQuery, confidence } }
 *
 * Uses the Google Gemini API free tier. The key stays on the server.
 */

// Gemini 2.5 Flash was retired in December 2026. 3.5 Flash-Lite is its
// official replacement; the others are fallbacks if a key cannot access it.
const GEMINI_MODEL = process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";
const FALLBACK_MODELS = ["gemini-3.8-flash", "gemini-3.6-flash", "gemini-3.1-flash-lite"];
const MAX_BASE64_CHARS = 6_000_000; // ~4.5 MB image
const REQUEST_TIMEOUT_MS = 50_000; // Vercel allows 60s, leaving time to reply

const PROMPT = `You identify products in photos for a price-comparison app.
Look at the main object in the photo and return the requested JSON.

Rules:
- found: true only if you can clearly see a purchasable product.
- productName: short, human description (max 80 characters).
- brand: manufacturer, or "" if you cannot tell.
- model: model number or model name if visible, otherwise "".
- category: one or two words such as "headphones", "sneakers", "smartphone".
- searchQuery: best search terms to find this exact product in online shops. Include brand + model + important variant (storage, size, colour) only when visible. Do not add words like "buy", "price" or "cheapest". Max 80 characters.
- confidence: a number from 0 to 1.
- Do not invent a model number that is not visible; if unsure, use a generic name.
- If several products are visible, choose the largest / most central one.
- If the photo is blurry or not a product, set found to false and confidence below 0.2.
Answer in English.`;

const RESPONSE_SCHEMA = {
  type: "OBJECT",
  properties: {
    found: { type: "BOOLEAN" },
    productName: { type: "STRING" },
    brand: { type: "STRING" },
    model: { type: "STRING" },
    category: { type: "STRING" },
    searchQuery: { type: "STRING" },
    confidence: { type: "NUMBER" }
  },
  required: ["found", "productName", "brand", "model", "category", "searchQuery", "confidence"],
  propertyOrdering: ["found", "productName", "brand", "model", "category", "searchQuery", "confidence"]
};

module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");

  if (req.method === "OPTIONS") {
    res.statusCode = 204;
    res.end();
    return;
  }
  if (req.method !== "POST") {
    return send(res, 405, { error: "method_not_allowed", message: "Use POST for this endpoint." });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return send(res, 500, {
      error: "server_config",
      message: "The server is missing GEMINI_API_KEY. Add it in your hosting dashboard and redeploy."
    });
  }

  let body;
  try {
    body = await readJson(req);
  } catch (_) {
    return send(res, 400, { error: "bad_request", message: "The request body was not valid JSON." });
  }

  const rawImage = typeof body.imageBase64 === "string" ? body.imageBase64.replace(/^data:[^;]+;base64,/, "") : "";
  const mimeType = typeof body.mimeType === "string" ? body.mimeType.toLowerCase() : "image/jpeg";

  if (!rawImage) {
    return send(res, 400, { error: "bad_image", message: "No image was included in the request." });
  }
  if (rawImage.length > MAX_BASE64_CHARS) {
    return send(res, 413, { error: "bad_image", message: "The photo is too large. Please retake it." });
  }
  if (!/^image\/(jpeg|jpg|png|webp)$/.test(mimeType)) {
    return send(res, 415, { error: "bad_image", message: "Only JPEG, PNG or WebP images are supported." });
  }
  if (!/^[A-Za-z0-9+/=\s]+$/.test(rawImage)) {
    return send(res, 400, { error: "bad_image", message: "The image data was malformed." });
  }

  const imagePart = {
    inline_data: { mime_type: mimeType === "image/jpg" ? "image/jpeg" : mimeType, data: rawImage }
  };
  const contents = [{ role: "user", parts: [{ text: PROMPT }, imagePart] }];

  let upstream;
  let usedModel = GEMINI_MODEL;

  try {
    const candidates = [...new Set([GEMINI_MODEL, ...FALLBACK_MODELS])];

    for (const model of candidates) {
      usedModel = model;
      upstream = await callGemini(apiKey, model, {
        contents,
        generationConfig: {
          temperature: 0.2,
          maxOutputTokens: 512,
          responseMimeType: "application/json",
          responseSchema: RESPONSE_SCHEMA
        }
      });

      if (upstream.status === 400) {
        // Some Gemini model versions reject responseSchema. Retry once without it.
        console.warn(`Gemini model ${model} returned 400; retrying without responseSchema.`);
        upstream = await callGemini(apiKey, model, {
          contents,
          generationConfig: {
            temperature: 0.2,
            maxOutputTokens: 512,
            responseMimeType: "application/json"
          }
        });
      }

      // 404 = retired/unavailable model. 5xx = temporary Google outage or
      // overload. In both cases another model is worth trying.
      if (![404, 500, 502, 503, 504].includes(upstream.status)) break;
      console.warn(`Gemini model ${model} returned ${upstream.status}; trying the next model.`);
    }
  } catch (err) {
    console.error("Gemini request failed:", err && err.message);
    return send(res, 504, {
      error: "timeout",
      message: "The image service took too long to reply. Please try again."
    });
  }

  const data = upstream.data;

  if (!upstream.ok) {
    const status = upstream.status;
    const detail = data && data.error ? data.error.status || data.error.message : "";
    console.error("Gemini error:", status, detail);

    if (status === 429) {
      return send(res, 429, {
        error: "quota",
        message: "The free Gemini limit has been reached for now. Please try again later, or tomorrow."
      });
    }
    if (status === 404) {
      return send(res, 502, {
        error: "model_unavailable",
        message: "The image model is not available for this API key. In Vercel, set GEMINI_MODEL to gemini-3.5-flash-lite and redeploy."
      });
    }
    if (status === 400 || status === 401 || status === 403) {
      return send(res, 502, {
        error: "auth",
        message: "The image service rejected the request. The API key may be invalid, or the free tier is not available for this model."
      });
    }
    return send(res, 502, {
      error: "upstream",
      message: "Google's image service is busy right now. Please try again in about a minute."
    });
  }

  if (data && data.promptFeedback && data.promptFeedback.blockReason) {
    return send(res, 422, {
      error: "blocked",
      message: "The image could not be analysed. Please try a different photo."
    });
  }

  const candidate = data && data.candidates && data.candidates[0];
  const text = (candidate && candidate.content && candidate.content.parts ? candidate.content.parts : [])
    .map((part) => part.text || "")
    .join("")
    .trim();

  if (!text) {
    return send(res, 422, {
      error: "no_product",
      message: "We could not recognise a product. Try a closer, brighter photo."
    });
  }

  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch (_) {
    parsed = extractJson(text);
  }
  if (!parsed || typeof parsed !== "object") {
    return send(res, 422, {
      error: "no_product",
      message: "We could not recognise a product in this photo."
    });
  }

  const product = {
    found: Boolean(parsed.found),
    productName: clean(parsed.productName, 80),
    brand: clean(parsed.brand, 60),
    model: clean(parsed.model, 60),
    category: clean(parsed.category, 40),
    searchQuery: clean(parsed.searchQuery, 80),
    confidence: clamp01(parsed.confidence)
  };

  if (product.found && !product.searchQuery) {
    product.searchQuery = [product.brand, product.productName, product.model].filter(Boolean).join(" ").trim();
  }

  return send(res, 200, { product, model: usedModel });
};

/* ---------------- helpers ---------------- */

async function callGemini(apiKey, model, payload) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        signal: controller.signal
      }
    );
    let data = null;
    try { data = await response.json(); } catch (_) { data = null; }
    return { ok: response.ok, status: response.status, data };
  } finally {
    clearTimeout(timer);
  }
}

function send(res, status, payload) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.end(JSON.stringify(payload));
}

async function readJson(req) {
  if (req.body && typeof req.body === "object") return req.body;
  if (typeof req.body === "string" && req.body.length) return JSON.parse(req.body);

  const chunks = [];
  let total = 0;
  for await (const chunk of req) {
    total += chunk.length;
    if (total > 8_000_000) throw new Error("body too large");
    chunks.push(chunk);
  }
  if (!chunks.length) return {};
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

function clean(value, max) {
  if (typeof value !== "string") return "";
  return value.replace(/\s+/g, " ").trim().slice(0, max);
}

function clamp01(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(1, n));
}

function extractJson(text) {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start === -1 || end === -1 || end <= start) return null;
  try { return JSON.parse(text.slice(start, end + 1)); } catch (_) { return null; }
}
