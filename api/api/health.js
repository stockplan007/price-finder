"use strict";

/**
 * GET /api/health
 * Quick check that your environment variables are visible to the server.
 * It never reveals the keys themselves.
 */
module.exports = function handler(req, res) {
  const provider = (process.env.SEARCH_PROVIDER || "serper").toLowerCase();
  const searchKeyName = provider === "serpapi" ? "SERPAPI_API_KEY" : "SERPER_API_KEY";

  res.statusCode = 200;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify({
    ok: true,
    provider,
    providerSupported: provider === "serper" || provider === "serpapi",
    geminiKeySet: Boolean(process.env.GEMINI_API_KEY),
    searchKeySet: Boolean(process.env[searchKeyName]),
    searchKeyName,
    model: process.env.GEMINI_MODEL || "gemini-3.5-flash-lite",
    time: new Date().toISOString()
  }));
};
