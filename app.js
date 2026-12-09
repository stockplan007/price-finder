// Price Finder — front-end logic
const API = { identify: "api/identify", search: "api/search" };

const STORAGE_KEY = "pricefinder.settings.v1";
const CACHE_PREFIX = "pricefinder.cache.v2";
const CACHE_TTL = 30 * 60 * 1000; // 30 minutes
const RESULT_LIMIT = 6;
const DEFAULT_SETTINGS = { country: "IN", currency: "INR" };

const COUNTRIES = [
  { code: "IN", name: "India", currency: "INR", flag: "🇮🇳" },
  { code: "US", name: "United States", currency: "USD", flag: "🇺🇸" },
  { code: "GB", name: "United Kingdom", currency: "GBP", flag: "🇬🇧" },
  { code: "AE", name: "United Arab Emirates", currency: "AED", flag: "🇦🇪" },
  { code: "AU", name: "Australia", currency: "AUD", flag: "🇦🇺" },
  { code: "CA", name: "Canada", currency: "CAD", flag: "🇨🇦" },
  { code: "SG", name: "Singapore", currency: "SGD", flag: "🇸🇬" },
  { code: "NZ", name: "New Zealand", currency: "NZD", flag: "🇳🇿" },
  { code: "DE", name: "Germany", currency: "EUR", flag: "🇩🇪" },
  { code: "FR", name: "France", currency: "EUR", flag: "🇫🇷" },
  { code: "IT", name: "Italy", currency: "EUR", flag: "🇮🇹" },
  { code: "ES", name: "Spain", currency: "EUR", flag: "🇪🇸" },
  { code: "NL", name: "Netherlands", currency: "EUR", flag: "🇳🇱" },
  { code: "IE", name: "Ireland", currency: "EUR", flag: "🇮🇪" },
  { code: "PT", name: "Portugal", currency: "EUR", flag: "🇵🇹" },
  { code: "AT", name: "Austria", currency: "EUR", flag: "🇦🇹" },
  { code: "BE", name: "Belgium", currency: "EUR", flag: "🇧🇪" },
  { code: "JP", name: "Japan", currency: "JPY", flag: "🇯🇵" },
  { code: "KR", name: "South Korea", currency: "KRW", flag: "🇰🇷" },
  { code: "CN", name: "China", currency: "CNY", flag: "🇨🇳" },
  { code: "HK", name: "Hong Kong", currency: "HKD", flag: "🇭🇰" },
  { code: "TW", name: "Taiwan", currency: "TWD", flag: "🇹🇼" },
  { code: "MY", name: "Malaysia", currency: "MYR", flag: "🇲🇾" },
  { code: "ID", name: "Indonesia", currency: "IDR", flag: "🇮🇩" },
  { code: "PH", name: "Philippines", currency: "PHP", flag: "🇵🇭" },
  { code: "TH", name: "Thailand", currency: "THB", flag: "🇹🇭" },
  { code: "VN", name: "Vietnam", currency: "VND", flag: "🇻🇳" },
  { code: "SA", name: "Saudi Arabia", currency: "SAR", flag: "🇸🇦" },
  { code: "QA", name: "Qatar", currency: "QAR", flag: "🇶🇦" },
  { code: "KW", name: "Kuwait", currency: "KWD", flag: "🇰🇼" },
  { code: "TR", name: "Turkey", currency: "TRY", flag: "🇹🇷" },
  { code: "BR", name: "Brazil", currency: "BRL", flag: "🇧🇷" },
  { code: "MX", name: "Mexico", currency: "MXN", flag: "🇲🇽" },
  { code: "ZA", name: "South Africa", currency: "ZAR", flag: "🇿🇦" },
  { code: "NG", name: "Nigeria", currency: "NGN", flag: "🇳🇬" },
  { code: "KE", name: "Kenya", currency: "KES", flag: "🇰🇪" },
  { code: "EG", name: "Egypt", currency: "EGP", flag: "🇪🇬" },
  { code: "PK", name: "Pakistan", currency: "PKR", flag: "🇵🇰" },
  { code: "BD", name: "Bangladesh", currency: "BDT", flag: "🇧🇩" },
  { code: "LK", name: "Sri Lanka", currency: "LKR", flag: "🇱🇰" },
  { code: "NP", name: "Nepal", currency: "NPR", flag: "🇳🇵" },
  { code: "CH", name: "Switzerland", currency: "CHF", flag: "🇨🇭" },
  { code: "SE", name: "Sweden", currency: "SEK", flag: "🇸🇪" },
  { code: "PL", name: "Poland", currency: "PLN", flag: "🇵🇱" },
  { code: "DK", name: "Denmark", currency: "DKK", flag: "🇩🇰" },
  { code: "NO", name: "Norway", currency: "NOK", flag: "🇳🇴" }
];

const CURRENCY_NAMES = {
  INR: "Indian Rupee", USD: "US Dollar", GBP: "British Pound", AED: "UAE Dirham",
  AUD: "Australian Dollar", CAD: "Canadian Dollar", SGD: "Singapore Dollar",
  NZD: "New Zealand Dollar", EUR: "Euro", JPY: "Japanese Yen", KRW: "South Korean Won",
  CNY: "Chinese Yuan", HKD: "Hong Kong Dollar", TWD: "New Taiwan Dollar",
  MYR: "Malaysian Ringgit", IDR: "Indonesian Rupiah", PHP: "Philippine Peso",
  THB: "Thai Baht", VND: "Vietnamese Dong", SAR: "Saudi Riyal", QAR: "Qatari Riyal",
  KWD: "Kuwaiti Dinar", TRY: "Turkish Lira", BRL: "Brazilian Real", MXN: "Mexican Peso",
  ZAR: "South African Rand", NGN: "Nigerian Naira", KES: "Kenyan Shilling",
  EGP: "Egyptian Pound", PKR: "Pakistani Rupee", BDT: "Bangladeshi Taka",
  LKR: "Sri Lankan Rupee", NPR: "Nepalese Rupee", CHF: "Swiss Franc",
  SEK: "Swedish Krona", PLN: "Polish Zloty", DKK: "Danish Krone", NOK: "Norwegian Krone"
};

const ALL_CURRENCIES = [...new Set(COUNTRIES.map((c) => c.currency))].sort();

const MESSAGES = {
  quota: "The free API limit is used up for now. Please try again later (or tomorrow) or add your own API key.",
  rate_limited: "Too many requests right now. Wait a minute and try again.",
  auth: "The server could not sign in to an API. Check your API keys in Vercel, then redeploy.",
  server_config: "The server is missing an API key. Add it in Vercel → Settings → Environment Variables and redeploy.",
  network: "Cannot reach the server. Check your internet connection and try again.",
  timeout: "The request took too long. Try again, or use a smaller, sharper photo.",
  no_product: "We could not recognise a product in that photo. Try a closer, brighter photo, or type the product name instead.",
  no_results: "No prices found. Try a simpler name or add the model number, for example \"Samsung Galaxy S24 256GB\".",
  bad_image: "That image could not be read. Please take another photo or choose a different one.",
  blocked: "The image could not be analysed. Try a different photo.",
  upstream: "The shopping service is unavailable right now. Please try again in a minute.",
  default: "Something went wrong. Please try again."
};

const state = {
  settings: { ...DEFAULT_SETTINGS },
  image: null,
  product: null,
  lastResults: null,
  abortController: null
};

const els = {};
[
  "offlineBar", "settingsBtn", "currencyChip", "banner", "bannerText", "bannerClose",
  "dropZone", "preview", "dropPlaceholder", "clearImageBtn", "cameraInput", "galleryInput",
  "identifyBtn", "manualForm", "manualQuery", "productCard", "productThumb", "productMeta",
  "productConfidence", "productName", "searchBtn", "resetBtn", "resultsCard", "resultsMeta",
  "resultsList", "newSearchBtn", "tipsCard", "loader", "loaderText", "loaderCancel",
  "settingsDialog", "countrySelect", "currencySelect", "installBtn", "cacheInfo", "toast"
].forEach((id) => { els[id] = document.getElementById(id); });

class AppError extends Error {
  constructor(code, message, status) {
    super(message || MESSAGES.default);
    this.name = "AppError";
    this.code = code || "default";
    this.status = status || 0;
  }
}

let deferredPrompt = null;
let toastTimer = null;

init();

function init() {
  state.settings = loadSettings();
  buildSettingsUI();
  wireEvents();
  updateOnlineUI();
  registerServiceWorker();
  els.currencyChip.textContent = state.settings.currency;
  els.cacheInfo.textContent = "Results are cached for 30 minutes on this phone and 15 minutes on the server to save free API quota.";
}

/* ---------------- settings ---------------- */

function loadSettings() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const saved = JSON.parse(raw);
      if (saved && COUNTRIES.some((c) => c.code === saved.country)) {
        const fallback = countryCurrency(saved.country);
        return { country: saved.country, currency: ALL_CURRENCIES.includes(saved.currency) ? saved.currency : fallback };
      }
    }
  } catch (_) { /* ignore */ }
  return detectLocaleDefaults();
}

function detectLocaleDefaults() {
  const tzMap = {
    "Asia/Kolkata": "IN", "Asia/Calcutta": "IN", "Asia/Dubai": "AE", "Asia/Singapore": "SG",
    "Asia/Tokyo": "JP", "Asia/Seoul": "KR", "Asia/Hong_Kong": "HK", "Asia/Karachi": "PK",
    "Asia/Dhaka": "BD", "Asia/Colombo": "LK", "Asia/Kathmandu": "NP", "Europe/London": "GB",
    "Europe/Berlin": "DE", "Europe/Paris": "FR", "Europe/Madrid": "ES", "Europe/Rome": "IT",
    "Europe/Amsterdam": "NL", "Europe/Zurich": "CH", "Europe/Stockholm": "SE", "Europe/Warsaw": "PL",
    "America/New_York": "US", "America/Chicago": "US", "America/Denver": "US", "America/Los_Angeles": "US",
    "America/Toronto": "CA", "America/Sao_Paulo": "BR", "America/Mexico_City": "MX",
    "Australia/Sydney": "AU", "Australia/Melbourne": "AU", "Pacific/Auckland": "NZ",
    "Africa/Johannesburg": "ZA", "Africa/Lagos": "NG", "Africa/Nairobi": "KE", "Africa/Cairo": "EG"
  };
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const code = tzMap[tz];
    if (code) {
      const match = COUNTRIES.find((c) => c.code === code);
      if (match) return { country: match.code, currency: match.currency };
    }
  } catch (_) { /* ignore */ }

  const langs = (navigator.languages && navigator.languages.length) ? navigator.languages : [navigator.language || ""];
  for (const lang of langs) {
    const region = String(lang).split("-")[1];
    if (region && region.length === 2) {
      const match = COUNTRIES.find((c) => c.code === region.toUpperCase());
      if (match) return { country: match.code, currency: match.currency };
    }
  }

  return { ...DEFAULT_SETTINGS }; // INR by default
}

function countryCurrency(code) {
  const c = COUNTRIES.find((x) => x.code === code);
  return c ? c.currency : "INR";
}

function buildSettingsUI() {
  const countryFrag = document.createDocumentFragment();
  for (const c of COUNTRIES) {
    const opt = document.createElement("option");
    opt.value = c.code;
    opt.textContent = `${c.flag} ${c.name} (${c.currency})`;
    countryFrag.append(opt);
  }
  els.countrySelect.append(countryFrag);

  const currencyFrag = document.createDocumentFragment();
  for (const code of ALL_CURRENCIES) {
    const opt = document.createElement("option");
    opt.value = code;
    opt.textContent = `${code} — ${CURRENCY_NAMES[code] || code}`;
    currencyFrag.append(opt);
  }
  els.currencySelect.append(currencyFrag);

  els.countrySelect.value = state.settings.country;
  els.currencySelect.value = state.settings.currency;
}

function saveSettings() {
  const country = els.countrySelect.value;
  const currency = els.currencySelect.value;
  if (!COUNTRIES.some((c) => c.code === country) || !ALL_CURRENCIES.includes(currency)) return;
  state.settings = { country, currency };
  els.currencyChip.textContent = currency;
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state.settings)); } catch (_) { /* ignore */ }
  if (!els.resultsCard.hidden) toast(`Saved. Search again to see prices in ${currency}.`);
}

/* ---------------- events ---------------- */

function wireEvents() {
  els.cameraInput.addEventListener("change", (e) => pickFile(e));
  els.galleryInput.addEventListener("change", (e) => pickFile(e));
  els.clearImageBtn.addEventListener("click", clearImage);
  els.identifyBtn.addEventListener("click", identifyProduct);
  els.searchBtn.addEventListener("click", () => searchFromInput());
  els.resetBtn.addEventListener("click", resetAll);
  els.newSearchBtn.addEventListener("click", resetAll);
  els.manualForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const q = els.manualQuery.value.trim();
    if (q.length < 2) { toast("Type at least 2 characters."); return; }
    els.manualQuery.blur();
    hideBanner();
    search(q);
  });

  els.settingsBtn.addEventListener("click", () => {
    els.countrySelect.value = state.settings.country;
    els.currencySelect.value = state.settings.currency;
    if (typeof els.settingsDialog.showModal === "function") els.settingsDialog.showModal();
  });

  els.countrySelect.addEventListener("change", () => {
    els.currencySelect.value = countryCurrency(els.countrySelect.value);
    saveSettings();
  });
  els.currencySelect.addEventListener("change", saveSettings);
  els.settingsDialog.addEventListener("close", saveSettings);

  els.bannerClose.addEventListener("click", hideBanner);
  els.loaderCancel.addEventListener("click", () => {
    if (state.abortController) state.abortController.abort();
  });

  window.addEventListener("online", updateOnlineUI);
  window.addEventListener("offline", updateOnlineUI);

  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferredPrompt = e;
    els.installBtn.hidden = false;
  });

  els.installBtn.addEventListener("click", async () => {
    if (!deferredPrompt) return;
    deferredPrompt.prompt();
    try { await deferredPrompt.userChoice; } catch (_) { /* ignore */ }
    deferredPrompt = null;
    els.installBtn.hidden = true;
  });
}

function pickFile(event) {
  const file = event.target.files && event.target.files[0];
  event.target.value = ""; // allow picking the same file again
  if (file) handleFile(file);
}

/* ---------------- image handling ---------------- */

async function handleFile(file) {
  hideBanner();
  if (!file.type || !file.type.startsWith("image/")) {
    showBanner("error", MESSAGES.bad_image);
    return;
  }
  if (file.size > 25 * 1024 * 1024) {
    showBanner("error", "That photo is larger than 25 MB. Please choose a smaller one.");
    return;
  }
  setLoading(true, "Preparing your photo…");
  try {
    const image = await compressImage(file);
    releaseImage();
    clearProductAndResults();
    state.image = image;
    els.preview.src = image.previewUrl;
    els.preview.hidden = false;
    els.dropZone.classList.add("has-image");
    els.dropPlaceholder.hidden = true;
    els.clearImageBtn.hidden = false;
    els.identifyBtn.disabled = false;
    els.identifyBtn.scrollIntoView({ behavior: "smooth", block: "center" });
  } catch (_) {
    showBanner("error", "We could not read that image. Try taking the photo again or pick a different one.");
  } finally {
    setLoading(false);
  }
}

async function decodeImage(file) {
  if ("createImageBitmap" in window) {
    try { return await createImageBitmap(file, { imageOrientation: "from-image" }); } catch (_) { /* try again */ }
    try { return await createImageBitmap(file); } catch (_) { /* fall through */ }
  }
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("decode failed")); };
    img.src = url;
  });
}

async function compressImage(file) {
  const source = await decodeImage(file);
  const srcW = source.width || source.naturalWidth || 0;
  const srcH = source.height || source.naturalHeight || 0;
  if (!srcW || !srcH) throw new Error("empty image");

  const maxEdge = 1024;
  const scale = Math.min(1, maxEdge / Math.max(srcW, srcH));
  const width = Math.max(1, Math.round(srcW * scale));
  const height = Math.max(1, Math.round(srcH * scale));

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, width, height);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(source, 0, 0, width, height);
  if (typeof source.close === "function") source.close();

  let blob = await canvasToBlob(canvas, 0.82);
  if (blob.size > 900 * 1024) blob = await canvasToBlob(canvas, 0.65);
  const base64 = await blobToBase64(blob);

  return {
    base64,
    mimeType: "image/jpeg",
    previewUrl: URL.createObjectURL(blob),
    width,
    height
  };
}

function canvasToBlob(canvas, quality) {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("encode failed"))), "image/jpeg", quality);
  });
}

function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || "");
      resolve(result.slice(result.indexOf(",") + 1));
    };
    reader.onerror = () => reject(new Error("read failed"));
    reader.readAsDataURL(blob);
  });
}

function releaseImage() {
  if (state.image && state.image.previewUrl) URL.revokeObjectURL(state.image.previewUrl);
  state.image = null;
}

function clearImage() {
  releaseImage();
  clearProductAndResults();
  els.preview.removeAttribute("src");
  els.preview.hidden = true;
  els.dropZone.classList.remove("has-image");
  els.dropPlaceholder.hidden = false;
  els.clearImageBtn.hidden = true;
  els.identifyBtn.disabled = true;
  els.cameraInput.value = "";
  els.galleryInput.value = "";
}

/* ---------------- identify ---------------- */

async function identifyProduct() {
  if (!state.image) return;
  if (!navigator.onLine) { showBanner("error", MESSAGES.network); return; }
  hideBanner();
  setLoading(true, "Identifying the product…");
  try {
    const data = await postJSON(API.identify, {
      imageBase64: state.image.base64,
      mimeType: state.image.mimeType
    }, 60000);

    const product = data && data.product;
    if (!product || !product.found) {
      showBanner("warn", MESSAGES.no_product);
      return;
    }
    showProduct(product);
  } catch (err) {
    handleError(err);
  } finally {
    setLoading(false);
  }
}

function showProduct(product) {
  state.product = product;
  const fallbackName = product.productName || product.searchQuery || "";
  els.productName.value = (product.searchQuery || product.productName || "").slice(0, 120);
  if (!els.productName.value) els.productName.value = fallbackName.slice(0, 120);

  const metaParts = [product.brand, product.model].filter(Boolean);
  els.productMeta.textContent = metaParts.length ? metaParts.join(" · ") : (product.category || "Product identified from your photo");

  const conf = Number(product.confidence);
  if (Number.isFinite(conf)) {
    const pct = Math.max(0, Math.min(100, Math.round(conf * 100)));
    els.productConfidence.textContent = `Match confidence: ${pct}%${pct < 50 ? " — please check the name" : ""}`;
    els.productConfidence.className = "confidence " + (pct >= 70 ? "good" : pct >= 40 ? "ok" : "low");
  } else {
    els.productConfidence.textContent = "";
    els.productConfidence.className = "confidence";
  }

  if (state.image) els.productThumb.src = state.image.previewUrl;
  els.productThumb.hidden = false;
  els.productCard.hidden = false;
  els.tipsCard.hidden = true;
  clearResults();
  els.productCard.scrollIntoView({ behavior: "smooth", block: "start" });
}

/* ---------------- search ---------------- */

function searchFromInput() {
  const query = els.productName.value.trim();
  if (query.length < 2) { toast("Type at least 2 characters."); return; }
  search(query);
}

async function search(query) {
  const q = String(query || "").trim().slice(0, 120);
  if (q.length < 2) { toast("Type at least 2 characters."); return; }
  if (!navigator.onLine) { showBanner("error", MESSAGES.network); return; }

  const cached = readCache(q);
  if (cached) {
    hideBanner();
    renderResults({ ...cached, cached: true });
    return;
  }

  hideBanner();
  setLoading(true, "Searching shops and Amazon for the best prices…");
  try {
    const data = await postJSON(API.search, {
      query: q,
      country: state.settings.country,
      currency: state.settings.currency
    }, 40000);

    const results = (data.results || []).filter((r) => r && safeHttpUrl(r.link));
    if (!results.length) {
      clearResults();
      showBanner("warn", MESSAGES.no_results);
      return;
    }

    const payload = { ...data, results };
    writeCache(q, payload);
    renderResults(payload);

    if (data.currencyMismatch) {
      showBanner("warn", `No offers in ${data.requestedCurrency || state.settings.currency} were found, so prices are shown in ${data.currency}.`);
    }
  } catch (err) {
    handleError(err);
  } finally {
    setLoading(false);
  }
}

function renderResults(data) {
  state.lastResults = data;
  els.resultsList.replaceChildren();

  const top = (data.results || []).slice(0, RESULT_LIMIT);
  const highest = top.length > 1 ? Math.max(...top.map((r) => Number(r.price) || 0)) : 0;

  top.forEach((item, index) => {
    const li = document.createElement("li");
    li.className = "result" + (index === 0 ? " result-best" : "");

    const a = document.createElement("a");
    a.className = "result-link";
    a.href = safeHttpUrl(item.link);
    a.target = "_blank";
    a.rel = "noopener noreferrer nofollow";
    a.referrerPolicy = "no-referrer";

    const thumbWrap = document.createElement("div");
    thumbWrap.className = "thumb-wrap";
    const fallback = document.createElement("span");
    fallback.className = "thumb-fallback";
    fallback.textContent = "🛍️";
    thumbWrap.append(fallback);
    if (item.thumbnail && safeHttpUrl(item.thumbnail)) {
      const img = document.createElement("img");
      img.className = "thumb";
      img.src = item.thumbnail;
      img.alt = "";
      img.loading = "lazy";
      img.referrerPolicy = "no-referrer";
      img.addEventListener("error", () => img.remove());
      thumbWrap.append(img);
    }

    const info = document.createElement("div");
    info.className = "result-info";

    const title = document.createElement("p");
    title.className = "result-title";
    title.textContent = item.title || "Product";

    const shop = document.createElement("p");
    shop.className = "result-shop";
    shop.textContent = item.shop || "Online shop";

    const price = document.createElement("p");
    price.className = "result-price";
    price.textContent = formatMoney(item.price, item.currency, item.priceText);
    if (index === 0) {
      const badge = document.createElement("span");
      badge.className = "best-badge";
      badge.textContent = "Lowest price";
      price.append(badge);
    }

    info.append(title, shop, price);

    if (index === 0 && highest > Number(item.price)) {
      const save = document.createElement("p");
      save.className = "result-save";
      save.textContent = `About ${formatMoney(highest - Number(item.price), item.currency)} cheaper than the highest of these ${top.length}`;
      info.append(save);
    }

    if (item.delivery) {
      const delivery = document.createElement("p");
      delivery.className = "result-delivery";
      delivery.textContent = item.delivery;
      info.append(delivery);
    }

    const arrow = document.createElement("span");
    arrow.className = "result-arrow";
    arrow.setAttribute("aria-hidden", "true");
    arrow.textContent = "›";

    a.append(thumbWrap, info, arrow);
    li.append(a);
    els.resultsList.append(li);
  });

  els.resultsCard.hidden = false;
  els.tipsCard.hidden = true;
  const count = top.length;
  const source = data.cached ? "cached result" : "just now";
  els.resultsMeta.textContent = `${count} offer${count === 1 ? "" : "s"} for “${data.query}” · prices in ${data.currency} · ${source}`;
  els.resultsCard.scrollIntoView({ behavior: "smooth", block: "start" });
}

function formatMoney(value, currency, fallbackText) {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return fallbackText || "—";
  const code = (currency || state.settings.currency || "INR").toUpperCase();
  try {
    return new Intl.NumberFormat(navigator.language || "en-IN", {
      style: "currency",
      currency: code,
      maximumFractionDigits: n % 1 === 0 ? 0 : 2
    }).format(n);
  } catch (_) {
    return `${code} ${n.toFixed(2)}`;
  }
}

function clearResults() {
  state.lastResults = null;
  els.resultsCard.hidden = true;
  els.resultsList.replaceChildren();
  els.resultsMeta.textContent = "";
}

function clearProductAndResults() {
  state.product = null;
  els.productCard.hidden = true;
  els.productName.value = "";
  els.productMeta.textContent = "";
  els.productConfidence.textContent = "";
  clearResults();
}

function resetAll() {
  hideBanner();
  clearImage();
  els.tipsCard.hidden = false;
  els.manualQuery.value = "";
  window.scrollTo({ top: 0, behavior: "smooth" });
}

/* ---------------- api helpers ---------------- */

async function postJSON(url, payload, timeoutMs) {
  const controller = new AbortController();
  state.abortController = controller;
  let timedOut = false;
  const timer = setTimeout(() => { timedOut = true; controller.abort(); }, timeoutMs);

  try {
    let response;
    try {
      response = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        signal: controller.signal,
        cache: "no-store"
      });
    } catch (err) {
      if (err && err.name === "AbortError") {
        if (timedOut) throw new AppError("timeout", MESSAGES.timeout);
        throw new AppError("cancelled", "Cancelled");
      }
      throw new AppError("network", MESSAGES.network);
    }

    let data = null;
    try { data = await response.json(); } catch (_) { data = null; }

    if (!response.ok) {
      const code = (data && data.error) || `http_${response.status}`;
      const message = (data && data.message) || MESSAGES[code] || MESSAGES.default;
      throw new AppError(code, message, response.status);
    }
    return data || {};
  } finally {
    clearTimeout(timer);
    if (state.abortController === controller) state.abortController = null;
  }
}

function handleError(err) {
  if (err && err.code === "cancelled") {
    toast("Cancelled.");
    return;
  }
  const message = err && err.message ? err.message : MESSAGES.default;
  showBanner("error", message);
}

/* ---------------- cache ---------------- */

function cacheKey(query) {
  return `${CACHE_PREFIX}.${state.settings.country}.${state.settings.currency}.${query.toLowerCase()}`;
}

function readCache(query) {
  try {
    const raw = localStorage.getItem(cacheKey(query));
    if (!raw) return null;
    const entry = JSON.parse(raw);
    if (!entry || !entry.data || Date.now() - entry.at > CACHE_TTL) {
      localStorage.removeItem(cacheKey(query));
      return null;
    }
    return entry.data;
  } catch (_) {
    return null;
  }
}

function writeCache(query, data) {
  try {
    localStorage.setItem(cacheKey(query), JSON.stringify({ at: Date.now(), data }));
    pruneCache();
  } catch (_) { /* storage full or blocked */ }
}

function pruneCache() {
  try {
    const keys = Object.keys(localStorage).filter((k) => k.startsWith(CACHE_PREFIX));
    if (keys.length <= 20) return;
    keys.map((k) => {
      try { return [k, JSON.parse(localStorage.getItem(k)).at || 0]; } catch (_) { return [k, 0]; }
    })
      .sort((a, b) => a[1] - b[1])
      .slice(0, keys.length - 20)
      .forEach(([k]) => localStorage.removeItem(k));
  } catch (_) { /* ignore */ }
}

/* ---------------- ui helpers ---------------- */

function setLoading(on, text) {
  if (on) {
    els.loaderText.textContent = text || "Working…";
    els.loader.hidden = false;
    document.body.style.overflow = "hidden";
  } else {
    els.loader.hidden = true;
    document.body.style.overflow = "";
  }
}

function showBanner(kind, text) {
  els.banner.className = "banner " + (kind || "");
  els.bannerText.textContent = text;
  els.banner.hidden = false;
}

function hideBanner() {
  els.banner.hidden = true;
  els.banner.className = "banner";
  els.bannerText.textContent = "";
}

function toast(message) {
  els.toast.textContent = message;
  els.toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { els.toast.hidden = true; }, 3200);
}

function updateOnlineUI() {
  els.offlineBar.hidden = navigator.onLine;
}

function safeHttpUrl(value) {
  try {
    const url = new URL(String(value), window.location.href);
    return (url.protocol === "http:" || url.protocol === "https:") ? url.href : null;
  } catch (_) {
    return null;
  }
}

function registerServiceWorker() {
  if (!("serviceWorker" in navigator)) return;
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("sw.js").catch((err) => console.warn("Service worker registration failed:", err));
  });
}
