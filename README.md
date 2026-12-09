# Price Finder — free PWA that finds the 6 cheapest prices from a photo

Take a photo (or upload one) of a product. The app identifies it, lets you fix the
name, searches Google Shopping, and shows the 6 cheapest offers with shop, price,
thumbnail and a link.

- **Front end:** plain HTML + CSS + JavaScript (no build step)
- **Backend:** two small Vercel serverless functions (API keys stay on the server)
- **PWA:** installable on Android via "Add to Home screen", works offline for the shell
- **Default market:** India / INR, with a country + currency setting

---

## 1. Recommended free stack (and the trade-offs)

| Job | Choice | Free tier | Trade-offs |
|---|---|---|---|
| Recognise the product in a photo | **Google Gemini API — `gemini-3.5-flash-lite`** (Google AI Studio) | Free tier, no credit card. Roughly 10 requests/minute and a few hundred requests/day (Google changes these numbers). | Very good at reading brands/models, but not perfect. Free-tier inputs may be used by Google to improve products. Quota is small. |
| Find prices | **Serper.dev** Google Shopping endpoint | 2,500 free credits, **one-time** (about 2,500 searches) | Real Google Shopping results, simple REST API. Credits do not refill monthly. This is third-party access to Google results, so check Serper's and Google's terms for your use. |
| Alternative price API | **SerpApi** Google Shopping **+ Amazon** | 100 searches/month, renews monthly | Fewer searches but they renew, and it is the only option here that also queries Amazon. Each uncached search uses **2 searches** (Google Shopping + Amazon), so the 100 free searches cover about 50 product searches. Switch with one environment variable. |
| Hosting | **Vercel Hobby** | Free static hosting + serverless functions | Free plan is for personal, non-commercial projects. Generous limits for one person. |

**Why this stack:** Gemini is the most accurate *free* image-understanding API that
works from a tiny serverless function, and Serper gives real shopping results without
you scraping shops or fighting CORS. Both have a free tier with no credit card.

**Why not scrape shops in the browser?** CORS blocks it, shop terms often forbid it,
and the pages change constantly. A serverless function calling an official/search API
is simpler and more honest.

**Also free, if you prefer:** Cloudflare Workers AI (vision) + Cloudflare Pages, or
Hugging Face inference. They are cheaper at scale but less accurate at reading small
model numbers, so this project uses Gemini.

**What "6 cheapest" means here:** the 6 cheapest offers returned by Google Shopping
for your country and currency, plus Amazon offers when the SerpApi provider is used.
It is not a crawl of the entire internet, and cheaper sellers that neither Google nor
Amazon lists will not appear.

With SerpApi, Amazon is a second source. Its offers are merged and de-duplicated with
the Google Shopping offers, and the whole list is sorted by price. Because Amazon can be
more expensive than the six cheapest Google offers, one Amazon offer is always kept in
the list when Amazon sells the product, so you can compare it directly. A few offers
per shop are shown at most, which keeps the list from being six links to the same store.

Results from both sources get the same quality checks: titles must match the product
name, accessory words such as "case" or "earpads" are ignored unless you searched for
them, and offers priced below 35% of the median are treated as accessories, knock-offs
or stale prices and hidden. This is a heuristic, not a guarantee — a genuine clearance
sale can occasionally be hidden too.

### What happens when you hit the free limits

| Situation | What you see in the app |
|---|---|
| Gemini daily/minute limit reached | "The free Gemini limit has been reached for now…" |
| Serper credits exhausted (402/429/403) | "The free shopping-search credits are used up…" |
| SerpApi monthly limit reached | "The free shopping searches for this month are used up…" |
| No internet | Offline banner + "Cannot reach the server…" |
| No product recognised | Friendly warning; you can type the product name instead |

Results are cached for 30 minutes on the phone and 15 minutes on the server, so
repeating the same search does not spend quota.

**Assumptions made:** you deploy on Vercel, you use Serper as the shopping provider,
and prices are compared only within one currency (mixing currencies would be
misleading). Defaults are India/INR, with automatic detection from your phone's
language/timezone when possible.

---

## 2. Project folder structure

```
price-finder/
├── index.html                 # All screens (capture → confirm → results)
├── styles.css                 # Mobile-first styles, light + dark mode
├── app.js                     # Camera/upload, compression, settings, results UI
├── manifest.json              # PWA manifest
├── sw.js                      # Service worker (offline app shell)
├── vercel.json                # Function timeout + cache headers
├── .env.example               # Names of the environment variables (no real keys)
├── .gitignore
├── README.md
├── icons/
│   ├── icon-192.png
│   ├── icon-512.png
│   ├── icon-maskable-512.png
│   └── apple-touch-icon.png
└── api/
    ├── identify.js            # POST /api/identify → Gemini vision
    ├── search.js              # POST /api/search   → Serper or SerpApi
    └── health.js              # GET  /api/health   → are the keys visible?
```

There is **no package.json and no build step**. Vercel serves the static files at the
root and turns every file in `api/` into a serverless endpoint.

---

## 3. Get the free API keys

### 3a. Gemini (image recognition)

1. Open <https://aistudio.google.com/apikey> and sign in with a Google account.
2. Click **Create API key** (choose/create a Google Cloud project if asked).
3. Copy the key (starts with `AIza…`). No credit card is needed for the free tier.

### 3b. Serper (shopping search) — recommended

1. Open <https://serper.dev> and sign up (Google sign-in works).
2. Open the dashboard. Your **API key** and **2,500 free credits** are shown there.
3. Copy the key. Each shopping search uses 1 credit.

**Alternative:** <https://serpapi.com> → sign up → Dashboard → API key.
100 free searches/month. Use it by setting `SEARCH_PROVIDER=serpapi` and
`SERPAPI_API_KEY` instead of the Serper variables.

With SerpApi, the app also queries **Amazon** (`engine=amazon`) for countries that have
an Amazon storefront, and merges those offers with Google Shopping. That uses a second
SerpApi search per uncached product search: 100 free searches ≈ 50 product searches.
The server caches results for 15 minutes and the phone for 30, so repeats are free.

### 3c. Free local testing (optional)

If you have Node.js installed:

```bash
cd price-finder
npm i -g vercel        # free CLI
vercel link            # link to a Vercel project
vercel env pull .env.local
vercel dev             # open http://localhost:3000
```

You can also just deploy first (below) and test on the live URL.

---

## 4. Deploy for free on Vercel

### 4a. Put the folder on GitHub

1. Create a free account at <https://github.com>.
2. Click **+ → New repository**, name it `price-finder`, keep it **Public** or Private,
   and create it.
3. On the empty repo page choose **uploading an existing file**.
4. Drag the **contents** of the `price-finder` folder into the upload box — including
   the `api` and `icons` folders. Keep the folder structure exactly as shown above.
   Do **not** upload `.env` (there is none; `.env.example` is safe).
5. Click **Commit changes**.

> GitHub's web uploader keeps subfolders when you drag a folder. If drag-and-drop
> fails, install GitHub Desktop and drag the folder there instead.

### 4b. Import into Vercel

1. Go to <https://vercel.com> and **Sign up with GitHub**.
2. Click **Add New… → Project**, find `price-finder`, click **Import**.
3. On the configuration screen:
   - **Framework Preset:** `Other`
   - **Build Command:** leave empty
   - **Output Directory:** leave empty
   - **Install Command:** leave empty
4. Open **Environment Variables** and add these (Production + Preview):

   | Name | Value |
   |---|---|
   | `GEMINI_API_KEY` | your `AIza…` key |
   | `SEARCH_PROVIDER` | `serper` |
   | `SERPER_API_KEY` | your Serper key |

   Optional: `GEMINI_MODEL` = `gemini-3.5-flash-lite`.

5. Click **Deploy** and wait about a minute.
6. Open the URL Vercel gives you, then open **`/api/health`** on that same domain.
   You should see something like:

   ```json
   { "ok": true, "provider": "serper", "geminiKeySet": true, "searchKeySet": true }
   ```

   If either says `false`, fix the environment variable and click
   **Deployments → ⋯ → Redeploy** (environment changes only apply after a redeploy).

> Vercel's free Hobby plan is for personal, non-commercial use. That fits this app.

### Other hosts

- **Netlify:** works, but you must convert the `api/*.js` handlers to Netlify's
  `exports.handler` signature and add `netlify.toml`.
- **Cloudflare Pages:** move the two handlers to `functions/api/identify.js` and
  `functions/api/search.js` using the `onRequestPost` export, and rewrite `fetch`
  calls to use Cloudflare's runtime. Vercel is the least work for this code.

---

## 5. Install it on your Android phone

1. Open the Vercel URL in **Chrome** (not the Facebook/Instagram in-app browser).
2. Wait until the page has fully loaded once (this registers the service worker).
3. Tap the **⋮** menu → **Install app** (or **Add to Home screen**).
4. Confirm. The icon appears on your home screen and opens without the browser bar.
5. First use: allow camera access when Chrome asks.
6. If you do not see "Install app", open **Settings** inside the app and use the
   **Install app on this phone** button (it appears when Chrome offers installation).

The app must be served over **HTTPS** for the camera and service worker to work.
Vercel gives you HTTPS automatically. Opening `index.html` from a file manager will
not work (no camera, no API calls).

---

## 6. Test checklist

1. **Health:** `/api/health` shows both keys `true`.
2. **Camera:** "Take Photo" opens the Android camera; take a photo → preview appears.
3. **Upload:** "Upload Image" opens the gallery and shows a preview.
4. **Compression:** a 5 MB photo still uploads quickly (it is resized to 1024 px JPEG).
5. **Identify:** a clear product photo returns brand/model and a confidence score.
6. **Edit:** change the product name; the search uses the edited text.
7. **Results:** six cards appear, sorted cheapest first, with a "Lowest price" badge.
8. **Links:** tapping a card opens the shop in a new tab.
9. **Currency:** Settings → Country `United States` → currency becomes USD; search again.
10. **Cache:** search the same thing twice; the second is instant ("cached result").
11. **Offline:** turn on airplane mode → warning banner appears; turn it back on.
12. **Install:** uninstall/reinstall from Chrome to confirm the PWA setup.

---

## 7. Troubleshooting

| Problem | Fix |
|---|---|
| "The server is missing GEMINI_API_KEY…" | Add the variable in Vercel → Settings → Environment Variables, then **Redeploy**. |
| "The image service rejected the request" | Key is wrong/expired, or the model name is unavailable to your key. Try `GEMINI_MODEL=gemini-3.5-flash-lite`. |
| "The free Gemini limit has been reached" | Wait for the daily reset, use a different Google account/project, or enable billing. |
| "The free shopping-search credits are used up" | Serper's 2,500 credits are one-time. Create a new Serper account or switch to SerpApi (`SEARCH_PROVIDER=serpapi` + `SERPAPI_API_KEY`). |
| No prices found | Add the model number ("boAt Rockerz 450"), try the English name, or change Country in Settings. Some niche products have no shopping offers. |
| Wrong product identified | Edit the name before searching. Avoid photos with several similar objects; include the label. |
| Camera does not open | Use HTTPS, Chrome, and the **Take Photo** button. Check Chrome's camera permission for the site. Otherwise use Upload. |
| No "Install app" option | Use Chrome, load the page once, make sure you are on HTTPS. In-app browsers cannot install PWAs. |
| Old version keeps loading | In `sw.js` bump `VERSION` to `v1.0.1`, push, redeploy, then close and reopen the installed app. |
| 404 on `/api/identify` | The `api` folder must be at the repository root, and the file must be named exactly `identify.js`. |
| 413 / body too large | Use a smaller photo. The app already compresses to ~1 MB; very large originals can still fail on slow links. |
| `FUNCTION_INVOCATION_TIMEOUT` | Gemini was slow. Retry; check Vercel → Functions logs. Keep `maxDuration: 60` in `vercel.json`. |
| Prices in an unexpected currency | Google returned no offers in your chosen currency, so the app shows the most common one and warns you. Change Country or search a more common product name. |
| Blank screen after deploy | Open the browser console. Most often an env var is missing, or `app.js` was uploaded in the wrong folder. |

---

## 8. Honest limits, privacy and security

- **Accuracy:** vision models misread blurry labels, clothing sizes and generic
  products. Always confirm/edit the name. Confidence below 50% deserves a check.
- **Prices:** Google Shopping results vary by country, seller, pincode and time.
  Shipping and taxes are often excluded. "Lowest price" means lowest of the returned
  offers, not a guarantee.
- **Quota:** Gemini's free tier is small (requests per minute and per day) and Google
  can change it. Serper's credits do not refill. SerpApi renews monthly but gives only
  100 searches, and searching Amazon as a second source uses 2 searches per uncached
  product. The app caches to stretch these limits.
- **Privacy:** photos are compressed in the browser and sent to Google's Gemini API
  for recognition. This app does not store them. On the free tier, Google may use
  inputs to improve its products — do not photograph sensitive documents.
- **Keys:** they live only in Vercel environment variables. Never paste them into
  `app.js`, GitHub, or a screenshot.
- **Public endpoints:** `/api/identify` and `/api/search` can be called by anyone who
  knows your URL. For a personal app that is fine; for a public launch add rate
  limiting (e.g. Upstash Redis free tier) and a usage cap.

---

## 9. Easy customisations

- **Change the shopping provider:** set `SEARCH_PROVIDER=serpapi` and `SERPAPI_API_KEY`,
  remove/ignore `SERPER_API_KEY`, redeploy.
- **Change the vision model:** set `GEMINI_MODEL` (for example a newer Flash model).
- **Change the default country/currency:** edit `DEFAULT_SETTINGS` at the top of
  `app.js` (currently `{ country: "IN", currency: "INR" }`).
- **Add a country:** add one line to `COUNTRIES` in `app.js` and a display name to
  `CURRENCY_NAMES` if the currency is new.
- **Change colours:** edit the CSS variables at the top of `styles.css`.

---

## 10. Three future improvements

1. **Price history** — store a snapshot of each search (price + shop + date) in a free
   database such as Supabase or Cloudflare D1, then draw a small sparkline so users
   can see whether a price is actually a good deal.
2. **Price alerts** — a scheduled job (Vercel Cron, free) re-runs saved searches and
   sends a push notification or email when a price drops below a target. Needs a free
   notification service (e.g. Resend free tier or Web Push).
3. **Barcode scanning** — use the browser's `BarcodeDetector` API where available and
   look the code up with a free product database (Open Food Facts / UPCitemdb free
   tier). Barcodes are far more reliable than photos for packaged goods.
