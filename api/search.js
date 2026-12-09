"use strict";

/**
 * POST /api/search
 * Body: { query: string, country: "IN", currency: "INR" }
 * Returns: { query, currency, requestedCurrency, currencyMismatch, results: [ ... up to 6 ] }
 *
 * Provider is chosen with SEARCH_PROVIDER:
 *   "serper"  -> https://serper.dev        (2,500 free credits, one-time)
 *   "serpapi" -> https://serpapi.com       (100 free searches / month)
 *
 * Keys stay on the server. Google Shopping is queried through these APIs,
 * so no shop is scraped directly.
 *
 * With SerpApi, Amazon is queried as a second source (engine=amazon) for
 * countries that have an Amazon storefront, and its offers are merged with
 * the Google Shopping offers. Amazon only appears in the top 6 if it has an
 * offer for the product, so one Amazon offer is always kept when available.
 */

const PROVIDER = (process.env.SEARCH_PROVIDER || "serper").toLowerCase();
const REQUEST_TIMEOUT_MS = 20_000;
const CACHE_TTL_MS = 15 * 60 * 1000;
const MAX_RESULTS = 6;
const MAX_PER_SHOP = 2;

const cache = new Map();

// Country code -> Amazon storefront. Countries without an Amazon store are
// simply searched through Google Shopping only.
const AMAZON_DOMAINS = {
  US: "amazon.com",
  CA: "amazon.ca",
  MX: "amazon.com.mx",
  BR: "amazon.com.br",
  GB: "amazon.co.uk",
  IE: "amazon.ie",
  DE: "amazon.de",
  FR: "amazon.fr",
  IT: "amazon.it",
  ES: "amazon.es",
  NL: "amazon.nl",
  BE: "amazon.com.be",
  SE: "amazon.se",
  PL: "amazon.pl",
  TR: "amazon.com.tr",
  IN: "amazon.in",
  JP: "amazon.co.jp",
  AU: "amazon.com.au",
  SG: "amazon.sg",
  AE: "amazon.ae",
  SA: "amazon.sa",
  EG: "amazon.eg",
  CN: "amazon.cn"
};

const CURRENCY_CODES = [
  "INR", "USD", "EUR", "GBP", "JPY", "KRW", "CNY", "AUD", "CAD", "SGD",
  "AED", "SAR", "QAR", "KWD", "BRL", "MXN", "TRY", "CHF", "SEK", "PLN",
  "NZD", "MYR", "IDR", "PHP", "THB", "VND", "HKD", "TWD", "ZAR", "NGN",
  "KES", "EGP", "PKR", "BDT", "LKR", "NPR", "DKK", "NOK"
];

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

  let body;
  try {
    body = await readJson(req);
  } catch (_) {
    return send(res, 400, { error: "bad_request", message: "The request body was not valid JSON." });
  }

  const query = typeof body.query === "string" ? body.query.replace(/\s+/g, " ").trim().slice(0, 120) : "";
  const country = /^[a-z]{2}$/i.test(body.country || "") ? String(body.country).toUpperCase() : "IN";
  const currency = /^[A-Za-z]{3}$/.test(body.currency || "") ? String(body.currency).toUpperCase() : "INR";

  if (query.length < 2) {
    return send(res, 400, { error: "bad_request", message: "Please provide a product name with at least 2 characters." });
  }

  const cacheKey = `${PROVIDER}|${country}|${currency}|${query.toLowerCase()}`;
  const hit = cache.get(cacheKey);
  if (hit && Date.now() - hit.at < CACHE_TTL_MS) {
    return send(res, 200, { ...hit.payload, cached: true });
  }

  let rawItems = [];
  const sources = { googleShopping: 0, amazon: 0 };
  try {
    if (PROVIDER === "serpapi") {
      const amazonDomain = AMAZON_DOMAINS[country];
      const tasks = [searchSerpApi(query, country)];
      if (amazonDomain) tasks.push(searchAmazon(query, amazonDomain));

      const settled = await Promise.allSettled(tasks);

      // Google Shopping is required. If it fails, report the provider error.
      if (settled[0].status === "rejected") throw settled[0].reason;
      rawItems = settled[0].value;
      sources.googleShopping = rawItems.length;

      // Amazon is a bonus source: if it fails, keep the Google results.
      if (settled[1] && settled[1].status === "fulfilled") {
        rawItems = rawItems.concat(settled[1].value);
        sources.amazon = settled[1].value.length;
      } else if (settled[1]) {
        console.error("Amazon search skipped:", settled[1].reason && settled[1].reason.message);
      }
    } else {
      rawItems = await searchSerper(query, country);
      sources.googleShopping = rawItems.length;
    }
  } catch (err) {
    if (err instanceof ApiError) {
      console.error("Search provider error:", err.code, err.detail || "");
      return send(res, err.status, { error: err.code, message: err.message });
    }
    console.error("Search provider error:", err && err.message);
    return send(res, 502, {
      error: "upstream",
      message: "The shopping search service is unavailable right now. Please try again in a minute."
    });
  }

  const normalized = normalizeResults(rawItems, currency);
  const selection = pickCurrency(normalized, currency);

  const payload = {
    query,
    provider: PROVIDER,
    country,
    currency: selection.currency,
    requestedCurrency: currency,
    currencyMismatch: selection.mismatch,
    resultCount: selection.results.length,
    results: selection.results,
    sources,
    fetchedAt: new Date().toISOString()
  };

  if (cache.size > 300) cache.clear();
  cache.set(cacheKey, { at: Date.now(), payload });

  return send(res, 200, payload);
};

/* ---------------- providers ---------------- */

async function searchSerper(query, country) {
  const key = process.env.SERPER_API_KEY;
  if (!key) {
    throw new ApiError("server_config", 500, "The server is missing SERPER_API_KEY. Add it and redeploy.");
  }

  const upstream = await requestJson("https://google.serper.dev/shopping", {
    method: "POST",
    headers: {
      "X-API-KEY": key,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      q: query,
      gl: country.toLowerCase(),
      hl: "en",
      num: 20
    })
  });

  if (upstream.status === 401 || upstream.status === 403) {
    throw new ApiError("auth", 502, "The shopping API rejected the key. Check SERPER_API_KEY in your hosting settings.");
  }
  if (upstream.status === 402 || upstream.status === 429) {
    throw new ApiError("quota", 429, "The free shopping-search credits are used up. Add more credits or switch provider.");
  }
  if (!upstream.ok) {
    throw new ApiError("upstream", 502, "The shopping search service is unavailable right now.");
  }

  const data = upstream.data || {};
  const list = Array.isArray(data.shopping) ? data.shopping : [];
  const queryTokens = relevanceTokens(query);
  return list
    .filter((item) => isRelevantTitle(item.title, queryTokens, 0.5))
    .map((item) => ({
      title: item.title,
      shop: item.source,
      link: item.link,
      priceText: item.price,
      thumbnail: item.imageUrl || item.thumbnail,
      delivery: item.delivery,
      source: "google_shopping"
    }));
}

async function searchSerpApi(query, country) {
  const key = process.env.SERPAPI_API_KEY;
  if (!key) {
    throw new ApiError("server_config", 500, "The server is missing SERPAPI_API_KEY. Add it and redeploy.");
  }

  const url = new URL("https://serpapi.com/search.json");
  url.searchParams.set("engine", "google_shopping");
  url.searchParams.set("q", query);
  url.searchParams.set("gl", country.toLowerCase());
  url.searchParams.set("hl", "en");
  url.searchParams.set("num", "20");
  url.searchParams.set("api_key", key);

  const upstream = await requestJson(url.toString(), { method: "GET" });

  if (upstream.status === 401) {
    throw new ApiError("auth", 502, "The shopping API rejected the key. Check SERPAPI_API_KEY in your hosting settings.");
  }
  if (upstream.status === 429) {
    throw new ApiError("quota", 429, "The free shopping searches for this month are used up. Try again next month or switch provider.");
  }
  if (!upstream.ok) {
    throw new ApiError("upstream", 502, "The shopping search service is unavailable right now.");
  }

  const data = upstream.data || {};
  if (data.error) {
    const text = String(data.error);
    const code = /api key|invalid/i.test(text) ? "auth" : /run out|limit|plan/i.test(text) ? "quota" : "upstream";
    throw new ApiError(code, code === "quota" ? 429 : 502, text);
  }

  // Google Shopping responses can use different result groups depending on
  // the layout Google served. `shopping_results` items expose `product_link`
  // (not `link`), while `inline_shopping_results` items expose `link`.
  const list = [];
  if (Array.isArray(data.shopping_results)) list.push(...data.shopping_results);
  if (Array.isArray(data.inline_shopping_results)) list.push(...data.inline_shopping_results);
  if (Array.isArray(data.categorized_shopping_results)) {
    for (const group of data.categorized_shopping_results) {
      if (group && Array.isArray(group.shopping_results)) list.push(...group.shopping_results);
    }
  }

  const queryTokens = relevanceTokens(query);
  return list
    .filter((item) => isRelevantTitle(item.title, queryTokens, 0.5))
    .map((item) => ({
      title: item.title,
      shop: item.source,
      link: item.link || item.product_link,
      priceText: item.price,
      extractedPrice: typeof item.extracted_price === "number" ? item.extracted_price : undefined,
      thumbnail: item.thumbnail || item.serpapi_thumbnail,
      delivery: item.delivery,
      source: "google_shopping"
    }));
}

async function searchAmazon(query, amazonDomain) {
  const key = process.env.SERPAPI_API_KEY;
  if (!key) return [];

  const url = new URL("https://serpapi.com/search.json");
  url.searchParams.set("engine", "amazon");
  url.searchParams.set("amazon_domain", amazonDomain);
  url.searchParams.set("k", query);
  url.searchParams.set("api_key", key);

  const upstream = await requestJson(url.toString(), { method: "GET" });
  const data = upstream.data || {};
  if (!upstream.ok || data.error) {
    const text = String(data.error || `HTTP ${upstream.status}`);
    const code = /api key|invalid/i.test(text) ? "auth" : /run out|limit|plan/i.test(text) ? "quota" : "upstream";
    throw new ApiError(code, code === "quota" ? 429 : 502, text);
  }

  const list = Array.isArray(data.organic_results) ? data.organic_results : [];
  // "amazon.in" -> "Amazon.in", "amazon.co.uk" -> "Amazon.co.uk"
  const shop = "Amazon" + amazonDomain.slice("amazon".length);
  const queryTokens = relevanceTokens(query);

  return list
    .filter((item) => isRelevantTitle(item.title, queryTokens, 0.6))
    .map((item) => {
      const asin = cleanText(item.asin, 20);
      const link = cleanUrl(item.link_clean) || (asin ? `https://www.${amazonDomain}/dp/${asin}` : "");
      return {
        title: item.title,
        shop,
        link,
        priceText: item.price,
        extractedPrice: typeof item.extracted_price === "number" ? item.extracted_price : undefined,
        thumbnail: item.thumbnail,
        delivery: Array.isArray(item.delivery) ? item.delivery[0] : item.delivery,
        asin,
        source: "amazon"
      };
    });
}

// Shopping search matches any listing that mentions the model, including cheap
// accessories ("Earpads for Sony WH-1000XM5"). Keep only listings whose title
// covers the query and drop accessory words the user did not ask for.
const RELEVANCE_STOPWORDS = new Set([
  "for", "with", "and", "the", "of", "in", "on", "by", "to", "a", "an",
  "new", "latest", "original", "official", "series", "gen", "generation"
]);

const ACCESSORY_WORDS = new Set([
  "case", "cover", "pouch", "sleeve", "skin", "protector", "screen",
  "tempered", "glass", "earpad", "earpads", "cushion", "pads", "pad",
  "cable", "cord", "charger", "adapter", "dock", "stand", "mount",
  "holder", "bracket", "strap", "band", "replacement", "compatible",
  "sticker", "decal", "manual", "box", "lens", "filter", "tripod",
  "cleaning", "remote", "hinge", "repair", "kit", "screw", "screws",
  "shell", "housing", "frame", "tools", "battery"
]);

function relevanceTokens(text) {
  return String(text || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .split(/\s+/)
    .filter((token) => token && !RELEVANCE_STOPWORDS.has(token));
}

function isRelevantTitle(title, queryTokens, minCoverage) {
  if (!queryTokens.length) return true;
  const threshold = typeof minCoverage === "number" ? minCoverage : 0.6;

  const titleTokens = relevanceTokens(title);
  if (!titleTokens.length) return false;

  const querySet = new Set(queryTokens);
  const titleSet = new Set(titleTokens);
  const flatTitle = titleTokens.join("");

  for (const token of titleTokens) {
    if (ACCESSORY_WORDS.has(token) && !querySet.has(token)) return false;
  }

  let matched = 0;
  for (const token of queryTokens) {
    if (titleSet.has(token) || (token.length >= 4 && flatTitle.includes(token))) matched += 1;
  }
  if (matched / queryTokens.length < threshold) return false;

  // The longest token is usually the brand or model number, so it must match.
  const key = queryTokens.reduce((a, b) => (b.length > a.length ? b : a), "");
  return titleSet.has(key) || flatTitle.includes(key);
}

/* ---------------- normalization ---------------- */

function normalizeResults(rawItems, fallbackCurrency) {
  const out = [];
  const seen = new Set();

  for (const raw of rawItems) {
    if (!raw) continue;

    const link = cleanUrl(raw.link);
    if (!link) continue;

    // Collapse tracking-link variants of the same Amazon listing onto its ASIN.
    const asin = amazonAsin(link) || cleanText(raw.asin, 20);
    const keys = [link.split("#")[0]];
    if (asin) keys.push("asin:" + asin.toUpperCase());
    if (keys.some((key) => seen.has(key))) continue;

    const title = cleanText(raw.title, 160);
    const priceText = cleanText(raw.priceText, 40);
    const parsed = parsePrice(priceText, raw.extractedPrice, fallbackCurrency);
    if (!parsed || !parsed.value) continue;

    for (const key of keys) seen.add(key);

    out.push({
      title: title || "Product",
      shop: cleanText(raw.shop, 60) || hostname(link),
      price: parsed.value,
      currency: parsed.currency,
      priceText,
      link,
      thumbnail: cleanUrl(raw.thumbnail),
      delivery: cleanText(raw.delivery, 60),
      source: cleanText(raw.source, 20)
    });
  }

  return out;
}

function pickCurrency(items, requestedCurrency) {
  if (!items.length) {
    return { results: [], currency: requestedCurrency, mismatch: false };
  }

  const target = String(requestedCurrency).toUpperCase();
  let pool = items.filter((item) => item.currency === target);
  let currency = target;
  let mismatch = false;

  if (!pool.length) {
    const counts = {};
    for (const item of items) counts[item.currency] = (counts[item.currency] || 0) + 1;
    currency = Object.keys(counts).sort((a, b) => counts[b] - counts[a])[0];
    pool = items.filter((item) => item.currency === currency);
    mismatch = true;
  }

  pool.sort((a, b) => a.price - b.price);
  pool = dropPriceOutliers(pool);

  // The same listing often appears several times with different tracking links.
  const unique = dedupeOffers(pool);

  // Prefer variety across shops, then fill the remaining slots.
  const picked = [];
  const perShop = new Map();
  for (const item of unique) {
    if (picked.length >= MAX_RESULTS) break;
    const count = perShop.get(item.shop) || 0;
    if (count >= MAX_PER_SHOP) continue;
    perShop.set(item.shop, count + 1);
    picked.push(item);
  }
  if (picked.length < MAX_RESULTS) {
    for (const item of unique) {
      if (picked.length >= MAX_RESULTS) break;
      if (!picked.includes(item)) picked.push(item);
    }
  }

  // Amazon is a separate source, so keep its cheapest offer visible even when
  // it is not among the six cheapest Google Shopping offers.
  const cheapestAmazon = unique.find(isAmazonOffer);
  if (cheapestAmazon && !picked.includes(cheapestAmazon)) {
    if (picked.length >= MAX_RESULTS) picked.pop();
    picked.push(cheapestAmazon);
  }

  picked.sort((a, b) => a.price - b.price);
  return { results: picked, currency, mismatch };
}

function dedupeOffers(items) {
  const out = [];
  const seen = new Set();

  for (const item of items) {
    const key = `${item.shop.toLowerCase()}|${item.price}|${titleKey(item.title)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(item);
  }

  return out;
}

// A listing far below the median price is usually an accessory, a knock-off or
// a stale "from" price. Ignore offers below 35% of the median, but only when
// enough offers remain to compare.
function dropPriceOutliers(items) {
  if (items.length < 4) return items;

  const prices = items.map((item) => item.price).sort((a, b) => a - b);
  const median = prices[Math.floor(prices.length / 2)];
  const floor = median * 0.35;
  const kept = items.filter((item) => item.price >= floor);

  return kept.length >= 3 ? kept : items;
}

function titleKey(title) {
  return String(title || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().slice(0, 80);
}

function isAmazonOffer(item) {
  return /^amazon\b/i.test(item.shop) || /(^|\.)amazon\./i.test(hostname(item.link));
}

function amazonAsin(link) {
  const match = String(link).match(/\/(?:dp|gp\/product)\/([A-Z0-9]{10})(?:[/?#]|$)/i);
  return match ? match[1].toUpperCase() : "";
}

/* ---------------- price parsing ---------------- */

function parsePrice(text, extractedPrice, fallbackCurrency) {
  const currency = detectCurrency(text, fallbackCurrency);

  if (typeof extractedPrice === "number" && Number.isFinite(extractedPrice) && extractedPrice > 0) {
    return { value: round2(extractedPrice), currency };
  }

  const value = parseNumber(text);
  if (!value) return null;
  return { value, currency };
}

function parseNumber(text) {
  if (!text) return null;

  const normalized = String(text).replace(/\u00a0/g, " ");
  const match = normalized.match(/\d[\d.,\s]*\d|\d/);
  if (!match) return null;

  let value = match[0].replace(/\s+/g, "").replace(/[.,]+$/, "");
  if (!value) return null;

  const hasDot = value.includes(".");
  const hasComma = value.includes(",");

  if (hasDot && hasComma) {
    const lastDot = value.lastIndexOf(".");
    const lastComma = value.lastIndexOf(",");
    if (lastComma > lastDot) {
      value = value.replace(/\./g, "").replace(",", ".");
    } else {
      value = value.replace(/,/g, "");
    }
  } else if (hasComma) {
    const parts = value.split(",");
    if (parts.length === 2 && parts[1].length === 2) {
      value = parts[0] + "." + parts[1];
    } else {
      value = parts.join("");
    }
  } else if (hasDot) {
    const parts = value.split(".");
    if (parts.length > 2) {
      value = parts.join("");
    } else if (parts.length === 2 && parts[1].length === 3 && parts[0].length <= 3) {
      // "1.299" is almost always a thousands separator in shop listings
      value = parts.join("");
    }
  }

  const number = Number.parseFloat(value);
  if (!Number.isFinite(number) || number <= 0) return null;
  return round2(number);
}

function detectCurrency(text, fallback) {
  const value = String(text || "");
  const fallbackCode = String(fallback || "USD").toUpperCase();

  const codeRegex = new RegExp("\\b(" + CURRENCY_CODES.join("|") + ")\\b", "i");
  const codeMatch = value.match(codeRegex);
  if (codeMatch) return codeMatch[1].toUpperCase();

  if (/₹|\bRs\.?\b|rupee/i.test(value)) return "INR";
  if (/€|euro/i.test(value)) return "EUR";
  if (/£|pound sterling/i.test(value)) return "GBP";
  if (/₩/.test(value)) return "KRW";
  if (/₺/.test(value)) return "TRY";
  if (/₽/.test(value)) return "RUB";
  if (/US\$/.test(value)) return "USD";
  if (/R\$/.test(value)) return "BRL";
  if (/A\$|AU\$/.test(value)) return "AUD";
  if (/C\$|CA\$/.test(value)) return "CAD";
  if (/S\$|SG\$/.test(value)) return "SGD";
  if (/HK\$/.test(value)) return "HKD";
  if (/NZ\$/.test(value)) return "NZD";
  if (/¥|円/.test(value)) return fallbackCode === "CNY" ? "CNY" : "JPY";
  if (/₩/.test(value)) return "KRW";
  if (/﷼/.test(value)) return fallbackCode === "QAR" ? "QAR" : "SAR";
  if (/د\.إ/.test(value)) return "AED";

  if (/\$/.test(value)) {
    const dollarCurrencies = ["USD", "CAD", "AUD", "SGD", "NZD", "HKD", "MXN", "TWD"];
    return dollarCurrencies.includes(fallbackCode) ? fallbackCode : "USD";
  }

  return fallbackCode;
}

/* ---------------- generic helpers ---------------- */

class ApiError extends Error {
  constructor(code, status, message) {
    super(message);
    this.name = "ApiError";
    this.code = code;
    this.status = status;
  }
}

async function requestJson(url, options) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const response = await fetch(url, { ...options, signal: controller.signal });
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
    if (total > 1_000_000) throw new Error("body too large");
    chunks.push(chunk);
  }
  if (!chunks.length) return {};
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

function cleanText(value, max) {
  if (typeof value !== "string") return "";
  return value.replace(/\s+/g, " ").trim().slice(0, max);
}

function cleanUrl(value) {
  if (typeof value !== "string" || !value) return "";
  try {
    const url = new URL(value);
    if (url.protocol !== "http:" && url.protocol !== "https:") return "";
    return url.href;
  } catch (_) {
    return "";
  }
}

function hostname(link) {
  try { return new URL(link).hostname.replace(/^www\./, ""); } catch (_) { return "Online shop"; }
}

function round2(number) {
  return Math.round(number * 100) / 100;
}
