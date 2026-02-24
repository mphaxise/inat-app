// iNat App — Cloudflare Worker
// Canonical API endpoints:
//   GET /api/me
//   GET /api/observations
//   GET /api/observations/latest
//   GET /api/species/:taxon_id/global
// Legacy aliases are still supported for compatibility:
//   /me, /observations, /latest, /species/:taxon_id/recent

const INAT_API = "https://api.inaturalist.org/v1";
const DEFAULT_USER = "praneet_koppula";
const DEFAULT_PER_PAGE = 200;
const MAX_PER_PAGE = 200;
const DEFAULT_PAGE = 1;
const DEFAULT_SPECIES_LIMIT = 10;
const MAX_SPECIES_LIMIT = 30;
const DEFAULT_BIOREGION_KEY = "sf_bay_coast";

const BASE_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "Content-Type",
  "Access-Control-Allow-Methods": "GET,OPTIONS",
};

class HttpError extends Error {
  constructor(message, status) {
    super(message);
    this.name = "HttpError";
    this.status = status;
  }
}

class UpstreamError extends Error {
  constructor(message, status) {
    super(message);
    this.name = "UpstreamError";
    this.status = status;
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname;

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: BASE_HEADERS });
    }

    if (request.method !== "GET") {
      return jsonResponse({ error: "Method not allowed" }, { status: 405 });
    }

    try {
      if (path === "/" || path === "") {
        return htmlResponse(renderHtmlUi(resolveBioregion(url, env)));
      }

      if (path === "/api/me" || path === "/me") {
        return handleMe(url, env);
      }

      if (path === "/api/observations" || path === "/observations") {
        return handleObservations(url, env);
      }

      if (path === "/api/observations/latest" || path === "/latest") {
        return handleLatest(url, env);
      }

      const speciesMatch =
        path.match(/^\/api\/species\/(\d+)\/global$/) ||
        path.match(/^\/species\/(\d+)\/recent$/);

      if (speciesMatch) {
        return handleSpecies(url, speciesMatch[1]);
      }

      return jsonResponse({ error: "Not found" }, { status: 404 });
    } catch (err) {
      if (err instanceof HttpError) {
        return jsonResponse({ error: err.message }, { status: err.status });
      }

      if (err instanceof UpstreamError) {
        return jsonResponse(
          { error: err.message, upstream_status: err.status },
          { status: 502, cacheControl: "no-store" }
        );
      }

      return jsonResponse(
        { error: err?.message || "Internal server error" },
        { status: 500, cacheControl: "no-store" }
      );
    }
  },
};

async function handleMe(url, env) {
  const user = resolveUser(url, env);
  const data = await fetchInat(`/users/${encodeURIComponent(user)}`, {}, 300);
  const profile = data?.results?.[0];

  if (!profile) {
    throw new HttpError(`User '${user}' not found`, 404);
  }

  return jsonResponse(
    {
      user: {
        id: profile.id,
        login: profile.login,
        name: profile.name || null,
        icon_url: profile.icon || null,
        observations_count: profile.observations_count ?? 0,
        identifications_count: profile.identifications_count ?? 0,
        profile_url: profile.uri || null,
      },
    },
    { cacheControl: "public, max-age=300, stale-while-revalidate=600" }
  );
}

async function handleObservations(url, env) {
  const user = resolveUser(url, env);
  const perPage = getIntParam(url, "per_page", DEFAULT_PER_PAGE, 1, MAX_PER_PAGE);
  const page = getIntParam(url, "page", DEFAULT_PAGE, 1, 1000);

  const data = await fetchInat(
    "/observations",
    {
      user_login: user,
      per_page: perPage,
      page,
      order: "desc",
      order_by: "created_at",
    },
    120
  );

  const observations = Array.isArray(data?.results)
    ? data.results.map(formatObservation)
    : [];

  return jsonResponse(
    {
      user,
      total: data?.total_results ?? 0,
      page,
      per_page: perPage,
      count: observations.length,
      observations,
    },
    { cacheControl: "public, max-age=120, stale-while-revalidate=300" }
  );
}

async function handleLatest(url, env) {
  const user = resolveUser(url, env);

  const userData = await fetchInat(
    "/observations",
    {
      user_login: user,
      per_page: 1,
      order: "desc",
      order_by: "created_at",
    },
    30
  );

  if (!Array.isArray(userData?.results) || userData.results.length === 0) {
    return jsonResponse(
      { error: "No observations found", user },
      { status: 404, cacheControl: "public, max-age=30" }
    );
  }

  const latest = userData.results[0];
  const taxon = latest.taxon;

  if (!taxon) {
    return jsonResponse(
      {
        user,
        your_observation: formatObservation(latest),
        global_recent: null,
        note: "Species not yet identified",
      },
      { cacheControl: "public, max-age=30, stale-while-revalidate=120" }
    );
  }

  const globalData = await fetchInat(
    "/observations",
    {
      taxon_id: taxon.id,
      per_page: 10,
      order: "desc",
      order_by: "observed_on",
      quality_grade: "research,needs_id",
    },
    120
  );

  const globalObs = (globalData?.results || [])
    .filter((item) => item.user?.login !== user)
    .slice(0, 5)
    .map(formatObservation);

  return jsonResponse(
    {
      user,
      your_observation: formatObservation(latest),
      species: {
        id: taxon.id,
        scientific_name: taxon.name,
        common_name: taxon.preferred_common_name || null,
        total_global_observations: globalData?.total_results ?? 0,
        wikipedia_url: taxon.wikipedia_url || null,
      },
      global_recent: globalObs,
    },
    { cacheControl: "public, max-age=30, stale-while-revalidate=120" }
  );
}

async function handleSpecies(url, taxonId) {
  const limit = getIntParam(url, "limit", DEFAULT_SPECIES_LIMIT, 1, MAX_SPECIES_LIMIT);

  const data = await fetchInat(
    "/observations",
    {
      taxon_id: taxonId,
      per_page: limit,
      order: "desc",
      order_by: "observed_on",
      quality_grade: "research,needs_id",
    },
    180
  );

  return jsonResponse(
    {
      taxon_id: taxonId,
      total_global: data?.total_results ?? 0,
      recent: (data?.results || []).map(formatObservation),
    },
    { cacheControl: "public, max-age=180, stale-while-revalidate=600" }
  );
}

function resolveUser(url, env) {
  const rawQueryUser = url.searchParams.get("user");
  if (rawQueryUser !== null) {
    const queryUser = sanitizeUser(rawQueryUser);
    if (!queryUser) {
      throw new HttpError(
        "Invalid user parameter. Use letters, numbers, '_' or '-'.",
        400
      );
    }
    return queryUser;
  }

  const envUser = sanitizeUser(env?.INAT_USERNAME);
  return envUser || DEFAULT_USER;
}

function sanitizeUser(value) {
  if (typeof value !== "string") {
    return null;
  }

  const trimmed = value.trim();
  if (!trimmed) {
    return null;
  }

  return /^[A-Za-z0-9_-]{1,64}$/.test(trimmed) ? trimmed : null;
}

function resolveBioregion(url, env) {
  const queryBioregion = sanitizeBioregionKey(url.searchParams.get("bioregion"));
  if (queryBioregion) {
    return queryBioregion;
  }

  const envBioregion = sanitizeBioregionKey(env?.INAT_BIOREGION);
  return envBioregion || DEFAULT_BIOREGION_KEY;
}

function sanitizeBioregionKey(value) {
  if (typeof value !== "string") {
    return null;
  }

  const trimmed = value.trim().toLowerCase();
  if (!trimmed) {
    return null;
  }

  return /^[a-z0-9_-]{1,64}$/.test(trimmed) ? trimmed : null;
}

function getIntParam(url, key, defaultValue, min, max) {
  const raw = url.searchParams.get(key);
  if (raw === null) {
    return defaultValue;
  }

  if (!/^-?\d+$/.test(raw.trim())) {
    throw new HttpError(`Invalid ${key} parameter`, 400);
  }

  const value = Number.parseInt(raw, 10);
  if (value < min || value > max) {
    throw new HttpError(`${key} must be between ${min} and ${max}`, 400);
  }

  return value;
}

async function fetchInat(path, params, cacheTtl = 60) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params || {})) {
    if (value !== null && value !== undefined) {
      query.set(key, String(value));
    }
  }

  const queryString = query.toString();
  const apiUrl = queryString
    ? `${INAT_API}${path}?${queryString}`
    : `${INAT_API}${path}`;

  const response = await fetch(apiUrl, {
    cf: {
      cacheEverything: true,
      cacheTtl,
    },
  });

  const raw = await response.text();
  let data = {};

  if (raw) {
    try {
      data = JSON.parse(raw);
    } catch {
      throw new UpstreamError(
        `Invalid JSON from iNaturalist (status ${response.status})`,
        response.status
      );
    }
  }

  if (!response.ok) {
    const message =
      data?.error ||
      data?.message ||
      `iNaturalist request failed with status ${response.status}`;
    throw new UpstreamError(message, response.status);
  }

  return data;
}

function jsonResponse(body, options = {}) {
  const status = options.status || 200;
  const cacheControl = options.cacheControl || "no-store";
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...BASE_HEADERS,
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": cacheControl,
    },
  });
}

function htmlResponse(body) {
  return new Response(body, {
    status: 200,
    headers: {
      ...BASE_HEADERS,
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "public, max-age=60",
    },
  });
}

function formatObservation(obs) {
  const taxon = obs?.taxon || {};
  return {
    id: obs?.id,
    url: obs?.uri || null,
    observed_on: obs?.observed_on || null,
    time_observed_at: obs?.time_observed_at || null,
    place: obs?.place_guess || null,
    quality_grade: obs?.quality_grade || null,
    captive: obs?.captive || false,
    species: {
      id: taxon.id || null,
      scientific_name: taxon.name || null,
      common_name: taxon.preferred_common_name || obs?.species_guess || null,
      iconic_taxon: taxon.iconic_taxon_name || null,
    },
    user: {
      login: obs?.user?.login || null,
      name: obs?.user?.name || null,
    },
    photo: obs?.photos?.[0]?.url?.replace("square", "medium") || null,
  };
}

function renderHtmlUi(defaultBioregionKey = DEFAULT_BIOREGION_KEY) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>iNat Dashboard</title>
  <style>
    @import url('https://fonts.googleapis.com/css2?family=Instrument+Serif:ital@0;1&family=Manrope:wght@400;500;600;700;800&display=swap');

    :root {
      --bg: #f2f6ea;
      --ink: #162316;
      --muted: #566654;
      --card: rgba(255, 255, 255, 0.82);
      --card-soft: rgba(248, 251, 243, 0.86);
      --line: rgba(20, 38, 18, 0.14);
      --accent: #145a32;
      --accent-soft: #d6f2de;
      --clay: #b4683a;
      --bay: #4f8e9a;
      --sky: #4d9de0;
      --chaparral: #708d4a;
      --sun: #f1b814;
      --sand: #f0e7d7;
      --bg-glow-1: rgba(241, 184, 20, 0.24);
      --bg-glow-2: rgba(180, 104, 58, 0.16);
      --bg-glow-3: rgba(79, 142, 154, 0.16);
      --bg-wash-start: #f0e7d7;
      --bg-wash-mid: #edf2df;
      --bg-wash-end: #f6f8ef;
      --orb-left: rgba(53, 126, 69, 0.18);
      --orb-right: rgba(180, 104, 58, 0.16);
      --masthead-a: rgba(108, 63, 36, 0.92);
      --masthead-b: rgba(52, 102, 56, 0.94);
      --masthead-c: rgba(43, 106, 116, 0.9);
      --pattern-dot: rgba(255, 246, 230, 0.32);
      --pill-bg: rgba(255, 241, 218, 0.18);
      --pill-line: rgba(255, 232, 197, 0.3);
      --pill-ink: rgba(255, 245, 227, 0.96);
      --bioregion-chip-bg: rgba(79, 142, 154, 0.16);
      --bioregion-chip-line: rgba(79, 142, 154, 0.3);
      --bioregion-chip-ink: #225868;
      --panel-count-bg: rgba(180, 104, 58, 0.11);
      --panel-count-line: rgba(180, 104, 58, 0.24);
      --panel-count-ink: #7a3f20;
      --danger: #9d2f2f;
      --shadow: 0 16px 48px rgba(16, 28, 14, 0.14);
    }

    * {
      box-sizing: border-box;
      margin: 0;
      padding: 0;
    }

    body {
      font-family: 'Manrope', 'Avenir Next', 'Segoe UI', sans-serif;
      color: var(--ink);
      min-height: 100vh;
      background:
        radial-gradient(circle at 12% 9%, var(--bg-glow-1), transparent 36%),
        radial-gradient(circle at 88% 15%, var(--bg-glow-2), transparent 34%),
        radial-gradient(circle at 82% 78%, var(--bg-glow-3), transparent 38%),
        linear-gradient(162deg, var(--bg-wash-start) 0%, var(--bg-wash-mid) 52%, var(--bg-wash-end) 100%);
      position: relative;
      overflow-x: hidden;
    }

    body::before,
    body::after {
      content: '';
      position: fixed;
      z-index: 0;
      pointer-events: none;
      border-radius: 999px;
      filter: blur(3px);
      opacity: 0.45;
    }

    body::before {
      width: 360px;
      height: 360px;
      background: var(--orb-left);
      right: -140px;
      top: 42vh;
      transform: rotate(-14deg);
    }

    body::after {
      width: 260px;
      height: 260px;
      background: var(--orb-right);
      left: -80px;
      top: 56vh;
    }

    .shell {
      width: min(1120px, calc(100vw - 2rem));
      margin: 1rem auto 2.4rem;
      display: grid;
      gap: 1rem;
      position: relative;
      z-index: 1;
    }

    .masthead {
      padding: 1.5rem 1.6rem;
      border-radius: 22px;
      background: linear-gradient(136deg, var(--masthead-a), var(--masthead-b) 48%, var(--masthead-c));
      color: #f3f8ed;
      box-shadow: var(--shadow);
      border: 1px solid rgba(231, 248, 236, 0.2);
      transform-origin: top left;
      animation: rise 420ms ease-out;
      position: relative;
      overflow: hidden;
    }

    .masthead::after {
      content: '';
      position: absolute;
      inset: 0;
      pointer-events: none;
      opacity: 0.22;
      background:
        repeating-radial-gradient(
          circle at 16% 86%,
          var(--pattern-dot) 0 1px,
          transparent 1px 13px
        );
    }

    .masthead .eyebrow {
      display: inline-flex;
      align-items: center;
      gap: 0.45rem;
      padding: 0.32rem 0.62rem;
      border-radius: 999px;
      background: rgba(252, 236, 211, 0.22);
      font-size: 0.72rem;
      text-transform: uppercase;
      letter-spacing: 0.08em;
      margin-bottom: 0.72rem;
      position: relative;
      z-index: 1;
    }

    .masthead h1 {
      font-family: 'Instrument Serif', Georgia, serif;
      font-size: clamp(2rem, 4.6vw, 2.8rem);
      line-height: 0.95;
      letter-spacing: -0.03em;
      font-weight: 400;
      position: relative;
      z-index: 1;
    }

    .masthead p {
      margin-top: 0.72rem;
      font-size: 0.98rem;
      color: rgba(245, 252, 241, 0.88);
      font-weight: 500;
      position: relative;
      z-index: 1;
    }

    .land-note {
      font-size: 0.87rem;
      max-width: 64ch;
      color: rgba(253, 247, 232, 0.92);
      line-height: 1.3;
    }

    .bioregion-pill {
      width: fit-content;
      border-radius: 999px;
      padding: 0.36rem 0.68rem;
      background: var(--pill-bg);
      border: 1px solid var(--pill-line);
      color: var(--pill-ink);
      font-size: 0.78rem;
      letter-spacing: 0.01em;
      margin-top: 0.58rem;
    }

    .live-metrics {
      margin-top: 0.58rem;
      color: rgba(246, 255, 239, 0.88);
      font-size: 0.95rem;
    }

    .refresh-controls {
      margin-top: 0.75rem;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 0.7rem;
      position: relative;
      z-index: 1;
    }

    .refresh-status {
      border-radius: 999px;
      border: 1px solid rgba(255, 239, 210, 0.34);
      background: rgba(255, 244, 223, 0.22);
      color: rgba(255, 248, 237, 0.96);
      padding: 0.3rem 0.65rem;
      font-size: 0.74rem;
      font-weight: 700;
      letter-spacing: 0.01em;
    }

    .refresh-status.ok {
      border-color: rgba(165, 242, 193, 0.54);
      background: rgba(49, 122, 68, 0.4);
      color: #effff4;
    }

    .refresh-status.warn {
      border-color: rgba(255, 221, 154, 0.62);
      background: rgba(150, 98, 21, 0.4);
      color: #fff4de;
    }

    .refresh-status.error {
      border-color: rgba(255, 183, 183, 0.66);
      background: rgba(122, 33, 33, 0.46);
      color: #ffe8e8;
    }

    .refresh-button {
      border: 1px solid rgba(255, 242, 217, 0.46);
      background: rgba(255, 247, 232, 0.17);
      color: #fff4de;
      border-radius: 999px;
      padding: 0.34rem 0.75rem;
      font-size: 0.75rem;
      font-weight: 700;
      cursor: pointer;
      transition: background-color 180ms ease, transform 180ms ease;
    }

    .refresh-button:hover {
      background: rgba(255, 247, 232, 0.26);
      transform: translateY(-1px);
    }

    #root {
      display: grid;
      gap: 1rem;
    }

    .overview-grid {
      display: grid;
      gap: 1rem;
      grid-template-columns: minmax(0, 1.2fr) minmax(0, 0.8fr);
    }

    .card,
    .panel {
      background: var(--card);
      border: 1px solid var(--line);
      border-radius: 18px;
      box-shadow: var(--shadow);
      backdrop-filter: blur(6px);
    }

    .card {
      padding: 1.1rem;
    }

    .panel {
      padding: 1rem;
    }

    .panel-head {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 0.8rem;
      margin-bottom: 0.82rem;
    }

    .panel h3 {
      font-family: 'Instrument Serif', Georgia, serif;
      font-size: clamp(1.35rem, 2.7vw, 1.8rem);
      line-height: 1.04;
      letter-spacing: -0.01em;
      font-weight: 400;
    }

    .panel-count {
      min-width: 2.4rem;
      padding: 0.34rem 0.54rem;
      border-radius: 999px;
      background: var(--panel-count-bg);
      color: var(--panel-count-ink);
      border: 1px solid var(--panel-count-line);
      text-align: center;
      font-size: 0.75rem;
      font-weight: 700;
    }

    .section-label {
      display: inline-flex;
      font-size: 0.72rem;
      letter-spacing: 0.07em;
      text-transform: uppercase;
      font-weight: 700;
      color: var(--muted);
      margin-bottom: 0.6rem;
    }

    .latest-card {
      display: grid;
      gap: 1rem;
      grid-template-columns: minmax(0, 1fr) minmax(175px, 35%);
      background:
        linear-gradient(150deg, rgba(214, 242, 222, 0.52), rgba(255, 255, 255, 0.93)),
        var(--card);
      align-items: stretch;
    }

    .latest-card h2 {
      font-family: 'Instrument Serif', Georgia, serif;
      font-size: clamp(1.7rem, 3.8vw, 2.5rem);
      line-height: 0.95;
      letter-spacing: -0.02em;
      margin-bottom: 0.26rem;
      font-weight: 400;
      color: #1c2d14;
    }

    .latin {
      color: #42563f;
      font-style: italic;
      font-size: 1rem;
    }

    .chip-row {
      display: flex;
      flex-wrap: wrap;
      gap: 0.45rem;
      margin-top: 0.88rem;
    }

    .chip {
      padding: 0.3rem 0.6rem;
      border-radius: 999px;
      font-size: 0.73rem;
      font-weight: 700;
      line-height: 1;
      border: 1px solid transparent;
      background: #f2f8ef;
      color: #34472f;
      max-width: 100%;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .chip.grade-research {
      background: rgba(20, 90, 50, 0.12);
      color: #11512f;
      border-color: rgba(20, 90, 50, 0.18);
    }

    .chip.grade-needs {
      background: rgba(77, 157, 224, 0.18);
      color: #144a7a;
      border-color: rgba(77, 157, 224, 0.26);
    }

    .chip.grade-casual {
      background: rgba(180, 104, 58, 0.2);
      color: #6a381c;
      border-color: rgba(180, 104, 58, 0.28);
    }

    .chip-bioregion {
      background: var(--bioregion-chip-bg);
      color: var(--bioregion-chip-ink);
      border-color: var(--bioregion-chip-line);
    }

    .media-frame {
      border-radius: 14px;
      overflow: hidden;
      border: 1px solid rgba(17, 35, 16, 0.12);
      min-height: 170px;
      position: relative;
      background:
        linear-gradient(160deg, rgba(20, 90, 50, 0.18), rgba(77, 157, 224, 0.24)),
        #e6efe2;
    }

    .media-frame img {
      width: 100%;
      height: 100%;
      object-fit: cover;
      display: block;
    }

    .media-fallback {
      height: 100%;
      width: 100%;
      display: grid;
      place-items: center;
      color: #426546;
      font-size: 0.88rem;
      font-weight: 600;
      padding: 0.8rem;
      text-align: center;
    }

    .stat-card {
      background:
        linear-gradient(155deg, rgba(213, 245, 220, 0.7), rgba(239, 247, 234, 0.94)),
        var(--card-soft);
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      gap: 0.7rem;
    }

    .stat-value {
      font-size: clamp(2.1rem, 5vw, 3.2rem);
      font-weight: 800;
      line-height: 0.9;
      color: var(--accent);
      letter-spacing: -0.03em;
    }

    .stat-copy {
      color: #344d36;
      font-size: 0.93rem;
      line-height: 1.35;
    }

    .stat-context {
      color: #4b6250;
      font-size: 0.8rem;
      margin-top: 0.2rem;
    }

    .lens-panel {
      background:
        linear-gradient(145deg, rgba(255, 255, 255, 0.84), rgba(241, 247, 235, 0.86)),
        var(--card);
    }

    .lens-intro {
      color: #3f543f;
      font-size: 0.9rem;
      line-height: 1.35;
      margin-bottom: 0.72rem;
    }

    .lens-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 0.58rem;
    }

    .lens-item {
      border-radius: 11px;
      border: 1px solid rgba(25, 44, 22, 0.14);
      background: rgba(255, 255, 255, 0.72);
      padding: 0.58rem 0.62rem;
      min-width: 0;
    }

    .lens-row {
      display: flex;
      align-items: center;
      gap: 0.45rem;
      margin-bottom: 0.2rem;
    }

    .lens-swatch {
      width: 12px;
      height: 12px;
      border-radius: 999px;
      border: 1px solid rgba(20, 34, 16, 0.28);
      background: var(--swatch, #7d8f72);
      flex-shrink: 0;
    }

    .lens-item-title {
      color: #223321;
      font-weight: 700;
      font-size: 0.8rem;
      letter-spacing: 0.01em;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .lens-item-copy {
      color: #4b614a;
      font-size: 0.78rem;
      line-height: 1.3;
    }

    .lens-hint {
      margin-top: 0.72rem;
      color: #5c6f58;
      font-size: 0.76rem;
    }

    .stat-copy em {
      font-family: 'Instrument Serif', Georgia, serif;
      font-style: italic;
      font-size: 1.04rem;
    }

    .link-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: fit-content;
      gap: 0.38rem;
      text-decoration: none;
      font-size: 0.82rem;
      font-weight: 700;
      border-radius: 999px;
      padding: 0.44rem 0.82rem;
      background: rgba(20, 90, 50, 0.1);
      color: #124f2d;
      border: 1px solid rgba(20, 90, 50, 0.24);
      transition: transform 180ms ease, background-color 180ms ease;
    }

    .link-btn:hover {
      transform: translateY(-1px);
      background: rgba(20, 90, 50, 0.16);
    }

    .obs-list {
      display: grid;
      gap: 0.62rem;
    }

    .obs-row {
      display: flex;
      gap: 0.72rem;
      align-items: center;
      justify-content: space-between;
      padding: 0.76rem 0.86rem;
      border-radius: 12px;
      border: 1px solid rgba(24, 43, 19, 0.13);
      background: rgba(255, 255, 255, 0.78);
      transition: transform 190ms ease, border-color 190ms ease, background-color 190ms ease;
      min-width: 0;
    }

    .obs-row:hover {
      transform: translateY(-2px);
      border-color: rgba(20, 90, 50, 0.32);
      background: rgba(255, 255, 255, 0.96);
    }

    .obs-copy {
      min-width: 0;
      flex: 1;
    }

    .obs-name {
      font-size: 1.08rem;
      font-weight: 700;
      letter-spacing: -0.01em;
      color: #162416;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .obs-sub {
      margin-top: 0.2rem;
      color: #4a5f47;
      font-size: 0.8rem;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .obs-actions {
      display: inline-flex;
      align-items: center;
      gap: 0.46rem;
      flex-shrink: 0;
      margin-left: 0.5rem;
    }

    .quality {
      border-radius: 999px;
      padding: 0.26rem 0.48rem;
      font-size: 0.68rem;
      font-weight: 700;
      text-transform: lowercase;
      border: 1px solid transparent;
    }

    .quality-research {
      background: rgba(20, 90, 50, 0.14);
      color: #1a5f36;
      border-color: rgba(20, 90, 50, 0.24);
    }

    .quality-needs {
      background: rgba(77, 157, 224, 0.17);
      color: #145d99;
      border-color: rgba(77, 157, 224, 0.28);
    }

    .quality-casual {
      background: rgba(180, 104, 58, 0.21);
      color: #6a381c;
      border-color: rgba(180, 104, 58, 0.33);
    }

    .quality-unknown {
      background: rgba(89, 108, 88, 0.16);
      color: #41503d;
      border-color: rgba(89, 108, 88, 0.24);
    }

    .empty-note {
      border-radius: 12px;
      background: rgba(243, 248, 238, 0.9);
      border: 1px dashed rgba(22, 43, 20, 0.2);
      color: #435744;
      font-size: 0.89rem;
      padding: 0.9rem 0.95rem;
    }

    .loader {
      text-align: center;
      padding: 1.7rem;
      font-weight: 700;
      color: #355235;
      animation: pulse 1.35s ease-in-out infinite;
    }

    .error {
      border-radius: 14px;
      border: 1px solid rgba(157, 47, 47, 0.22);
      background: rgba(255, 235, 235, 0.9);
      padding: 1rem;
      color: var(--danger);
      font-weight: 600;
    }

    .row-reveal {
      opacity: 0;
      transform: translateY(4px);
      animation: reveal 360ms cubic-bezier(0.21, 0.9, 0.25, 1) forwards;
      animation-delay: calc(var(--order, 0) * 45ms);
    }

    @keyframes reveal {
      to {
        opacity: 1;
        transform: translateY(0);
      }
    }

    @keyframes rise {
      from {
        opacity: 0;
        transform: translateY(6px) scale(0.99);
      }
      to {
        opacity: 1;
        transform: translateY(0) scale(1);
      }
    }

    @keyframes pulse {
      0%,
      100% {
        opacity: 0.76;
      }
      50% {
        opacity: 1;
      }
    }

    @media (max-width: 940px) {
      .overview-grid,
      .latest-card {
        grid-template-columns: 1fr;
      }

      .media-frame {
        min-height: 220px;
      }
    }

    @media (max-width: 620px) {
      .shell {
        width: min(1120px, calc(100vw - 1rem));
      }

      .masthead {
        border-radius: 18px;
        padding: 1.3rem 1.1rem;
      }

      .card,
      .panel {
        border-radius: 14px;
        padding: 0.9rem;
      }

      .obs-row {
        align-items: flex-start;
        flex-direction: column;
      }

      .obs-actions {
        margin-left: 0;
      }

      .lens-grid {
        grid-template-columns: 1fr;
      }

      .refresh-controls {
        align-items: flex-start;
        flex-direction: column;
      }
    }
  </style>
</head>
<body>
  <div class="shell">
    <header class="masthead">
      <span id="bioregion-eyebrow" class="eyebrow">🌾 Field Notes</span>
      <h1>iNat Dashboard</h1>
      <p id="bioregion-pill" class="bioregion-pill">Bioregion lens: San Francisco Bay + California Coast</p>
      <p id="land-note" class="land-note">Observe with care, and with respect for Indigenous stewards of land and water, past and present.</p>
      <p id="user-label" class="live-metrics">Syncing your field notes...</p>
      <div class="refresh-controls">
        <span id="refresh-status" class="refresh-status">Initializing live poller...</span>
        <button id="refresh-now" class="refresh-button" type="button">Refresh now</button>
      </div>
    </header>
    <main id="root">
      <div class="card loader">Fetching your latest observations...</div>
    </main>
  </div>
  <script>
    const POLL_INTERVAL_MS = 90 * 1000;
    let pollTimer = null;
    let lastObservationId = null;

    function esc(value) {
      return String(value ?? '').replace(/[&<>"']/g, function(char) {
        return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char];
      });
    }

    function formatClock(now = Date.now()) {
      return new Date(now).toLocaleTimeString('en-US', {
        hour: 'numeric',
        minute: '2-digit',
        second: '2-digit'
      });
    }

    function setRefreshStatus(message, tone) {
      const statusEl = document.getElementById('refresh-status');
      if (!statusEl) return;
      statusEl.textContent = message;
      statusEl.className = 'refresh-status ' + (tone || 'ok');
    }

    function getLatestObservationId(payload) {
      return payload?.your_observation?.id ?? null;
    }

    async function fetchLatestObservation() {
      const latestRes = await fetch('/api/observations/latest', { cache: 'no-store' });
      const latest = await latestRes.json();
      if (!latestRes.ok) {
        throw new Error(latest.error || 'Failed to fetch latest observation');
      }
      return latest;
    }

    function qualityTone(grade) {
      if (grade === 'research') return 'quality-research';
      if (grade === 'needs_id') return 'quality-needs';
      if (grade === 'casual') return 'quality-casual';
      return 'quality-unknown';
    }

    function chipTone(grade) {
      if (grade === 'research') return 'grade-research';
      if (grade === 'needs_id') return 'grade-needs';
      if (grade === 'casual') return 'grade-casual';
      return '';
    }

    function formatWhen(observation) {
      if (!observation) return 'date unknown';
      if (observation.time_observed_at) {
        try {
          return new Date(observation.time_observed_at).toLocaleTimeString('en-US', {
            hour: 'numeric',
            minute: '2-digit'
          });
        } catch {
          return observation.observed_on || 'date unknown';
        }
      }
      return observation.observed_on || 'date unknown';
    }

    function observationRow(observation, order) {
      return \`
        <article class="obs-row row-reveal" style="--order:\${order};">
          <div class="obs-copy">
            <div class="obs-name">\${esc(observation.place || observation.species?.common_name || 'Unknown location')}</div>
            <div class="obs-sub">
              \${esc(observation.user?.login || 'unknown')}
              · \${esc(formatWhen(observation))}
              · \${esc(observation.species?.scientific_name || observation.species?.common_name || 'unknown taxon')}
            </div>
          </div>
          <div class="obs-actions">
            <span class="quality \${qualityTone(observation.quality_grade)}">\${esc(observation.quality_grade || 'unknown')}</span>
            <a class="link-btn" href="\${esc(observation.url || '#')}" target="_blank" rel="noopener noreferrer">View</a>
          </div>
        </article>
      \`;
    }

    function formatCount(value) {
      return Number(value || 0).toLocaleString();
    }

    function sanitizeBioregionKey(value) {
      if (typeof value !== 'string') return null;
      const trimmed = value.trim().toLowerCase();
      if (!trimmed) return null;
      return /^[a-z0-9_-]{1,64}$/.test(trimmed) ? trimmed : null;
    }

    const FALLBACK_BIOREGION_KEY = 'sf_bay_coast';
    const DEFAULT_BIOREGION_KEY = ${JSON.stringify(defaultBioregionKey)};
    const BIOREGION_THEMES = {
      sf_bay_coast: {
        key: 'sf_bay_coast',
        eyebrow: '🌾 Bay + Coast Field Notes',
        label: 'San Francisco Bay + California Coast',
        stewardship:
          'Observe with care, and with respect for Indigenous stewards of land and water, past and present.',
        localSectionLabel: 'Latest Local Observation',
        globalSectionLabel: 'Global Context',
        globalContextTemplate: 'Read this against your {label} observations.',
        lensIntro:
          'This palette highlights water corridors, coastal fog, and oak-grassland transitions to frame local sightings as part of a living Bay-and-Coast system.',
        lensHint:
          'Switch lens with ?bioregion=pacific_northwest or ?bioregion=sonoran_desert.',
        cssVars: {
          '--bg-glow-1': 'rgba(241, 184, 20, 0.24)',
          '--bg-glow-2': 'rgba(180, 104, 58, 0.16)',
          '--bg-glow-3': 'rgba(79, 142, 154, 0.16)',
          '--bg-wash-start': '#f0e7d7',
          '--bg-wash-mid': '#edf2df',
          '--bg-wash-end': '#f6f8ef',
          '--orb-left': 'rgba(53, 126, 69, 0.18)',
          '--orb-right': 'rgba(180, 104, 58, 0.16)',
          '--masthead-a': 'rgba(108, 63, 36, 0.92)',
          '--masthead-b': 'rgba(52, 102, 56, 0.94)',
          '--masthead-c': 'rgba(43, 106, 116, 0.9)',
          '--pattern-dot': 'rgba(255, 246, 230, 0.32)',
          '--pill-bg': 'rgba(255, 241, 218, 0.18)',
          '--pill-line': 'rgba(255, 232, 197, 0.3)',
          '--pill-ink': 'rgba(255, 245, 227, 0.96)',
          '--bioregion-chip-bg': 'rgba(79, 142, 154, 0.16)',
          '--bioregion-chip-line': 'rgba(79, 142, 154, 0.3)',
          '--bioregion-chip-ink': '#225868',
          '--panel-count-bg': 'rgba(180, 104, 58, 0.11)',
          '--panel-count-line': 'rgba(180, 104, 58, 0.24)',
          '--panel-count-ink': '#7a3f20'
        },
        motifs: [
          { swatch: '#4f8e9a', title: 'Bay Water', meaning: 'Hydrologic corridors and estuary movement.' },
          { swatch: '#708d4a', title: 'Chaparral', meaning: 'Hillslope resilience, scrub, and oak edge habitats.' },
          { swatch: '#b4683a', title: 'Coastal Soil', meaning: 'Clay and sandstone textures that shape microhabitats.' },
          { swatch: '#f1b814', title: 'Golden Light', meaning: 'Dry-season warmth and late-day observation windows.' }
        ]
      },
      pacific_northwest: {
        key: 'pacific_northwest',
        eyebrow: '🌲 Rainforest + Sound Notes',
        label: 'Pacific Northwest Forest + Sound',
        stewardship:
          'Track species with humility and in respect for Indigenous stewardship of forests, rivers, and coastlines.',
        localSectionLabel: 'Latest Local Observation',
        globalSectionLabel: 'Global Context',
        globalContextTemplate: 'Read this against your {label} observations.',
        lensIntro:
          'This lens emphasizes conifer canopy, rain-fed watersheds, and tidal inlets to frame observations in wet forest ecologies.',
        lensHint:
          'Switch lens with ?bioregion=sf_bay_coast or ?bioregion=sonoran_desert.',
        cssVars: {
          '--bg-glow-1': 'rgba(137, 164, 100, 0.24)',
          '--bg-glow-2': 'rgba(59, 107, 94, 0.18)',
          '--bg-glow-3': 'rgba(65, 120, 142, 0.18)',
          '--bg-wash-start': '#e6eee5',
          '--bg-wash-mid': '#e2efe8',
          '--bg-wash-end': '#eef4f1',
          '--orb-left': 'rgba(62, 108, 89, 0.2)',
          '--orb-right': 'rgba(67, 121, 142, 0.16)',
          '--masthead-a': 'rgba(36, 79, 56, 0.93)',
          '--masthead-b': 'rgba(42, 96, 82, 0.93)',
          '--masthead-c': 'rgba(41, 91, 111, 0.9)',
          '--pattern-dot': 'rgba(227, 245, 236, 0.32)',
          '--pill-bg': 'rgba(220, 239, 229, 0.2)',
          '--pill-line': 'rgba(190, 223, 208, 0.32)',
          '--pill-ink': 'rgba(235, 249, 242, 0.98)',
          '--bioregion-chip-bg': 'rgba(65, 120, 142, 0.16)',
          '--bioregion-chip-line': 'rgba(65, 120, 142, 0.31)',
          '--bioregion-chip-ink': '#1f556c',
          '--panel-count-bg': 'rgba(59, 107, 94, 0.12)',
          '--panel-count-line': 'rgba(59, 107, 94, 0.25)',
          '--panel-count-ink': '#245645'
        },
        motifs: [
          { swatch: '#3b6b5e', title: 'Canopy Green', meaning: 'Moist conifer and mixed-forest cover.' },
          { swatch: '#41788e', title: 'Inlet Water', meaning: 'Sound, fjord, and river-mouth influence.' },
          { swatch: '#89a464', title: 'Understory Moss', meaning: 'Layered ground habitats and shade ecology.' },
          { swatch: '#7a9fb0', title: 'Marine Fog', meaning: 'Cloud moisture, mist, and cool light.' }
        ]
      },
      sonoran_desert: {
        key: 'sonoran_desert',
        eyebrow: '🌵 Desert Basin Notes',
        label: 'Sonoran Desert + Sky Island',
        stewardship:
          'Observe respectfully, honoring Indigenous knowledge of desert water, seasonal cycles, and plant kinship.',
        localSectionLabel: 'Latest Local Observation',
        globalSectionLabel: 'Global Context',
        globalContextTemplate: 'Read this against your {label} observations.',
        lensIntro:
          'This lens uses basin-and-range colors to foreground aridity, washes, and elevation gradients between desert floor and sky islands.',
        lensHint:
          'Switch lens with ?bioregion=sf_bay_coast or ?bioregion=pacific_northwest.',
        cssVars: {
          '--bg-glow-1': 'rgba(242, 184, 95, 0.24)',
          '--bg-glow-2': 'rgba(191, 109, 63, 0.19)',
          '--bg-glow-3': 'rgba(78, 130, 157, 0.14)',
          '--bg-wash-start': '#f4e6d4',
          '--bg-wash-mid': '#f0ead9',
          '--bg-wash-end': '#f8f3e8',
          '--orb-left': 'rgba(174, 116, 57, 0.17)',
          '--orb-right': 'rgba(120, 151, 96, 0.15)',
          '--masthead-a': 'rgba(130, 72, 43, 0.93)',
          '--masthead-b': 'rgba(168, 112, 45, 0.92)',
          '--masthead-c': 'rgba(73, 112, 92, 0.88)',
          '--pattern-dot': 'rgba(255, 238, 210, 0.3)',
          '--pill-bg': 'rgba(250, 233, 204, 0.2)',
          '--pill-line': 'rgba(236, 205, 162, 0.32)',
          '--pill-ink': 'rgba(255, 242, 221, 0.97)',
          '--bioregion-chip-bg': 'rgba(191, 109, 63, 0.16)',
          '--bioregion-chip-line': 'rgba(191, 109, 63, 0.3)',
          '--bioregion-chip-ink': '#7d3d1e',
          '--panel-count-bg': 'rgba(191, 109, 63, 0.13)',
          '--panel-count-line': 'rgba(191, 109, 63, 0.26)',
          '--panel-count-ink': '#7a3f20'
        },
        motifs: [
          { swatch: '#bf6d3f', title: 'Canyon Clay', meaning: 'Heat-retaining soils and rocky microclimates.' },
          { swatch: '#a8702d', title: 'Sun Path', meaning: 'High solar exposure and diurnal activity windows.' },
          { swatch: '#4e829d', title: 'Monsoon Flow', meaning: 'Ephemeral water paths and storm pulses.' },
          { swatch: '#789760', title: 'Sky Islands', meaning: 'Elevation refugia and cooler habitat pockets.' }
        ]
      }
    };

    function resolveBioregionTheme() {
      const params = new URLSearchParams(window.location.search);
      const queryKey = sanitizeBioregionKey(params.get('bioregion'));
      const chosenKey = queryKey || sanitizeBioregionKey(DEFAULT_BIOREGION_KEY) || FALLBACK_BIOREGION_KEY;
      return BIOREGION_THEMES[chosenKey] || BIOREGION_THEMES[FALLBACK_BIOREGION_KEY];
    }

    function applyBioregionTheme(theme) {
      Object.entries(theme.cssVars || {}).forEach(function(entry) {
        const key = entry[0];
        const value = entry[1];
        document.documentElement.style.setProperty(key, value);
      });

      const eyebrow = document.getElementById('bioregion-eyebrow');
      const bioregionPill = document.getElementById('bioregion-pill');
      const landNote = document.getElementById('land-note');
      if (eyebrow) eyebrow.textContent = theme.eyebrow;
      if (bioregionPill) bioregionPill.textContent = 'Bioregion lens: ' + theme.label;
      if (landNote) landNote.textContent = theme.stewardship;
    }

    function renderLensMotifs(theme) {
      return (theme.motifs || []).map(function(motif, index) {
        return \`
          <article class="lens-item row-reveal" style="--order:\${index};">
            <div class="lens-row">
              <span class="lens-swatch" style="--swatch:\${motif.swatch};"></span>
              <p class="lens-item-title">\${esc(motif.title)}</p>
            </div>
            <p class="lens-item-copy">\${esc(motif.meaning)}</p>
          </article>
        \`;
      }).join('');
    }

    async function loadDashboard(reason) {
      const root = document.getElementById('root');
      const userLabel = document.getElementById('user-label');
      const selectedTheme = resolveBioregionTheme();
      applyBioregionTheme(selectedTheme);

      try {
        if (reason === 'manual') {
          setRefreshStatus('Manual refresh in progress...', 'warn');
        }

        const [latestRes, allRes] = await Promise.all([
          fetch('/api/observations/latest', { cache: 'no-store' }),
          fetch('/api/observations')
        ]);

        const latest = await latestRes.json();
        const all = await allRes.json();

        if (!allRes.ok) {
          throw new Error(all.error || 'Failed to fetch observations');
        }

        userLabel.textContent = \`\${formatCount(all.total)} observations shared by \${all.user || 'unknown'}\`;

        if (!latestRes.ok) {
          root.innerHTML = \`
            <section class="panel">
              <div class="panel-head">
                <h3>No observations yet</h3>
                <span class="panel-count">0</span>
              </div>
              <div class="empty-note">\${esc(latest.error || 'Add your first iNaturalist observation to begin.')}</div>
            </section>
          \`;
          lastObservationId = null;
          setRefreshStatus(\`Live poll active · checked \${formatClock()} · no observations yet\`, 'warn');
          return;
        }

        lastObservationId = getLatestObservationId(latest) || lastObservationId;

        const latestObservation = latest.your_observation || {};
        const latestCommonName = latest.species?.common_name || latest.species?.scientific_name || 'Unknown species';
        const latestScientificName = latest.species?.scientific_name || '';
        const globalRecent = Array.isArray(latest.global_recent) ? latest.global_recent : [];
        const allObservations = Array.isArray(all.observations) ? all.observations : [];
        const qualityClass = chipTone(latestObservation.quality_grade);

        const globalRows = globalRecent.length > 0
          ? globalRecent.map(function(item, index) {
              return observationRow(item, index);
            }).join('')
          : '<div class="empty-note">No global sightings yet for this taxon.</div>';

        const historyRows = allObservations.length > 0
          ? allObservations.map(function(item, index) {
              return observationRow(item, index);
            }).join('')
          : '<div class="empty-note">No local history available yet.</div>';
        const globalContextCopy = (selectedTheme.globalContextTemplate || '')
          .replace('{label}', selectedTheme.label || 'your bioregion');
        const lensRows = renderLensMotifs(selectedTheme);

        root.innerHTML = \`
          <section class="overview-grid">
            <article class="card latest-card">
              <div>
                <div class="section-label">\${esc(selectedTheme.localSectionLabel || 'Latest Local Observation')}</div>
                <h2>\${esc(latestCommonName)}</h2>
                <p class="latin">\${esc(latestScientificName)}</p>
                <div class="chip-row">
                  <span class="chip">\${esc(latestObservation.observed_on || 'date unknown')}</span>
                  <span class="chip">\${esc(latestObservation.place || 'location unknown')}</span>
                  <span class="chip \${qualityClass}">\${esc(latestObservation.quality_grade || 'unknown')}</span>
                  <span class="chip chip-bioregion">\${esc(selectedTheme.label)}</span>
                </div>
              </div>
              <div class="media-frame">
                \${latestObservation.photo
                  ? \`<img src="\${esc(latestObservation.photo)}" alt="Latest observation photo">\`
                  : '<div class="media-fallback">No photo available for this observation.</div>'}
              </div>
            </article>

            <article class="card stat-card">
              <div class="section-label">\${esc(selectedTheme.globalSectionLabel || 'Global Context')}</div>
              <p class="stat-value">\${formatCount(latest.species?.total_global_observations)}</p>
              <p class="stat-copy">
                community-recorded observations of <em>\${esc(latestScientificName || 'this species')}</em> across lands and waters worldwide
              </p>
              <p class="stat-context">\${esc(globalContextCopy || 'Read this against your local observations.')}</p>
              \${latest.species?.wikipedia_url
                ? \`<a class="link-btn" href="\${esc(latest.species.wikipedia_url)}" target="_blank" rel="noopener noreferrer">Open Wikipedia</a>\`
                : ''}
            </article>
          </section>

          <section class="panel lens-panel">
            <div class="panel-head">
              <h3>What This Bioregion Lens Conveys</h3>
              <span class="panel-count">\${(selectedTheme.motifs || []).length} cues</span>
            </div>
            <p class="section-label">Bioregion: \${esc(selectedTheme.label)}</p>
            <p class="lens-intro">\${esc(selectedTheme.lensIntro || '')}</p>
            <div class="lens-grid">\${lensRows}</div>
            <p class="lens-hint">\${esc(selectedTheme.lensHint || '')}</p>
          </section>

          <section class="panel">
            <div class="panel-head">
              <h3>Most recent global sightings of \${esc(latestCommonName)}</h3>
              <span class="panel-count">\${globalRecent.length}</span>
            </div>
            <div class="obs-list">\${globalRows}</div>
          </section>

          <section class="panel">
            <div class="panel-head">
              <h3>Your observation history</h3>
              <span class="panel-count">\${formatCount(all.total)}</span>
            </div>
            <div class="obs-list">\${historyRows}</div>
          </section>
        \`;
        setRefreshStatus(\`Live poll active · last full refresh \${formatClock()}\`, 'ok');
      } catch (error) {
        const message = error && error.message ? error.message : 'Unknown error';
        root.innerHTML = \`<div class="error">Error: \${esc(message)}</div>\`;
        setRefreshStatus(\`Refresh failed at \${formatClock()}: \${message}\`, 'error');
      }
    }

    async function pollLatestObservation() {
      try {
        const latest = await fetchLatestObservation();
        const latestId = getLatestObservationId(latest);

        if (latestId && lastObservationId && latestId !== lastObservationId) {
          setRefreshStatus('New observation detected. Refreshing dashboard...', 'warn');
          await loadDashboard('auto');
          return;
        }

        if (!lastObservationId && latestId) {
          lastObservationId = latestId;
        }

        setRefreshStatus(\`Live poll active · checked \${formatClock()}\`, 'ok');
      } catch (error) {
        const message = error && error.message ? error.message : 'poll failed';
        setRefreshStatus(\`Live poll warning at \${formatClock()}: \${message}\`, 'warn');
      }
    }

    function startPolling() {
      if (pollTimer !== null) {
        clearInterval(pollTimer);
      }
      pollTimer = setInterval(pollLatestObservation, POLL_INTERVAL_MS);
    }

    document.getElementById('refresh-now').addEventListener('click', function() {
      loadDashboard('manual');
    });

    loadDashboard('initial').finally(function() {
      startPolling();
    });
  </script>
</body>
</html>`;
}
