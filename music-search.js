const allowedCountries = new Set(["CN", "US"]);
const allowedOrigins = new Set([
  "https://wenzhinian8-rgb.github.io",
  "https://ocaso.wenzhinian8.workers.dev",
]);

function corsHeaders(origin) {
  const headers = new Headers({
    "Vary": "Origin",
    "Access-Control-Allow-Methods": "GET, OPTIONS",
    "Access-Control-Allow-Headers": "Accept",
    "Access-Control-Max-Age": "86400",
  });
  if (allowedOrigins.has(origin)) {
    headers.set("Access-Control-Allow-Origin", origin);
  }
  return headers;
}

function jsonResponse(data, status, origin) {
  const headers = corsHeaders(origin);
  headers.set("Cache-Control", "public, max-age=300");
  return Response.json(data, { status, headers });
}

function searchResponse(data, status, origin, callback) {
  if (!callback) {
    return jsonResponse(data, status, origin);
  }
  return new Response(`${callback}(${JSON.stringify(data)});`, {
    status: 200,
    headers: {
      "Cache-Control": "public, max-age=300",
      "Content-Type": "application/javascript; charset=utf-8",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

export function onRequestOptions({ request }) {
  const origin = request.headers.get("Origin") || "";
  if (!allowedOrigins.has(origin)) {
    return new Response(null, { status: 403, headers: corsHeaders(origin) });
  }
  return new Response(null, { status: 204, headers: corsHeaders(origin) });
}

export async function onRequestGet({ request }) {
  const incoming = new URL(request.url);
  const origin = request.headers.get("Origin") || "";
  const callback = incoming.searchParams.get("callback") || "";
  if (callback && !/^__ocasoMusicSearch[a-z0-9]+$/.test(callback)) {
    return jsonResponse({ error: "Invalid JSONP callback." }, 400, origin);
  }
  const term = (incoming.searchParams.get("term") || "").trim();
  const country = (incoming.searchParams.get("country") || "CN").toUpperCase();

  if (!term || term.length > 100) {
    return searchResponse({ error: "Search term must be between 1 and 100 characters." }, 400, origin, callback);
  }
  if (!allowedCountries.has(country)) {
    return searchResponse({ error: "Unsupported music catalog country." }, 400, origin, callback);
  }

  const upstream = new URL("https://itunes.apple.com/search");
  upstream.searchParams.set("term", term);
  upstream.searchParams.set("media", "music");
  upstream.searchParams.set("entity", "song");
  upstream.searchParams.set("limit", "25");
  upstream.searchParams.set("country", country);

  let response;
  try {
    response = await fetch(upstream, {
      headers: { Accept: "application/json" },
      cf: { cacheTtl: 300, cacheEverything: true },
    });
  } catch {
    return searchResponse({ error: "Apple Music search is temporarily unavailable." }, 502, origin, callback);
  }

  if (!response.ok) {
    return searchResponse({ error: "Apple Music search returned an error." }, 502, origin, callback);
  }

  let data;
  try {
    data = await response.json();
  } catch {
    return searchResponse({ error: "Apple Music search returned invalid data." }, 502, origin, callback);
  }

  return searchResponse(data, 200, origin, callback);
}
