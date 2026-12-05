const allowedCountries = new Set(["CN", "US"]);

export async function onRequestGet({ request }) {
  const incoming = new URL(request.url);
  const term = (incoming.searchParams.get("term") || "").trim();
  const country = (incoming.searchParams.get("country") || "CN").toUpperCase();

  if (!term || term.length > 100) {
    return Response.json({ error: "Search term must be between 1 and 100 characters." }, { status: 400 });
  }
  if (!allowedCountries.has(country)) {
    return Response.json({ error: "Unsupported music catalog country." }, { status: 400 });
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
    return Response.json({ error: "Apple Music search is temporarily unavailable." }, { status: 502 });
  }

  if (!response.ok) {
    return Response.json({ error: "Apple Music search returned an error." }, { status: 502 });
  }

  let data;
  try {
    data = await response.json();
  } catch {
    return Response.json({ error: "Apple Music search returned invalid data." }, { status: 502 });
  }

  return Response.json(data, {
    headers: { "Cache-Control": "public, max-age=300" },
  });
}
