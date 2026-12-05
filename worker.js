import { onRequestGet, onRequestOptions } from "../functions/api/music-search.js";

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname !== "/api/music-search") {
      return env.ASSETS.fetch(request);
    }

    if (request.method === "OPTIONS") {
      return onRequestOptions({ request });
    }
    if (request.method === "GET") {
      return onRequestGet({ request });
    }

    return new Response("Method Not Allowed", {
      status: 405,
      headers: { Allow: "GET, OPTIONS" },
    });
  },
};
