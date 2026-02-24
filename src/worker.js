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
        return htmlResponse(HTML_UI);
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
    { cacheControl: "public, max-age=120, stale-while-revalidate=300" }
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

const HTML_UI = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>iNat Dashboard</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; background: #0f1117; color: #e1e4e8; min-height: 100vh; }
    header { padding: 24px 32px; border-bottom: 1px solid #21262d; }
    header h1 { font-size: 1.4rem; font-weight: 600; color: #58a6ff; }
    header p { font-size: 0.85rem; color: #8b949e; margin-top: 4px; }
    main { padding: 32px; max-width: 900px; }
    .card { background: #161b22; border: 1px solid #21262d; border-radius: 12px; padding: 24px; margin-bottom: 20px; }
    .card h2 { font-size: 1rem; font-weight: 600; color: #58a6ff; margin-bottom: 16px; }
    .species-name { font-size: 1.5rem; font-weight: 700; color: #e1e4e8; }
    .species-sci { font-size: 0.9rem; color: #8b949e; font-style: italic; }
    .meta { display: flex; gap: 12px; flex-wrap: wrap; margin-top: 12px; }
    .badge { background: #21262d; border-radius: 6px; padding: 4px 10px; font-size: 0.78rem; color: #8b949e; }
    .badge.green { background: #1b4332; color: #56d364; }
    .badge.yellow { background: #3d2b00; color: #e3b341; }
    .global-stat { font-size: 2rem; font-weight: 700; color: #3fb950; }
    .global-sub { font-size: 0.85rem; color: #8b949e; margin-top: 4px; }
    .obs-list { display: flex; flex-direction: column; gap: 12px; }
    .obs-item { background: #0d1117; border: 1px solid #21262d; border-radius: 8px; padding: 14px 16px; display: flex; justify-content: space-between; align-items: center; }
    .obs-item .name { font-weight: 500; }
    .obs-item .sub { font-size: 0.78rem; color: #8b949e; margin-top: 3px; }
    .obs-item a { color: #58a6ff; text-decoration: none; font-size: 0.78rem; }
    .loader { text-align: center; padding: 40px; color: #8b949e; }
    .error { color: #f85149; padding: 16px; }
    .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 20px; }
    @media (max-width: 600px) { .grid { grid-template-columns: 1fr; } main { padding: 16px; } }
  </style>
</head>
<body>
  <header>
    <h1>🌿 iNat Dashboard</h1>
    <p id="user-label">Loading observations...</p>
  </header>
  <main>
    <div id="root"><div class="loader">Fetching your latest observation...</div></div>
  </main>
  <script>
    function esc(value) {
      return String(value ?? '').replace(/[&<>"']/g, function(char) {
        return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char];
      });
    }

    async function load() {
      const root = document.getElementById('root');
      try {
        const [latestRes, allRes] = await Promise.all([
          fetch('/api/observations/latest'),
          fetch('/api/observations')
        ]);
        const latest = await latestRes.json();
        const all = await allRes.json();

        if (!allRes.ok) {
          throw new Error(all.error || 'Failed to fetch observations');
        }

        document.getElementById('user-label').textContent = \`\${all.total} observations · \${all.user || 'unknown'}\`;

        if (!latestRes.ok) {
          root.innerHTML = \`<div class="card"><h2>No observations yet</h2><p style="color:#8b949e;margin-top:8px;">\${esc(latest.error || 'Try adding your first iNaturalist observation.')}</p></div>\`;
          return;
        }

        root.innerHTML = \`
          <div class="grid">
            <div class="card">
              <h2>🔭 Latest Observation</h2>
              <div class="species-name">\${esc(latest.species?.common_name || 'Unknown')}</div>
              <div class="species-sci">\${esc(latest.species?.scientific_name || '')}</div>
              <div class="meta">
                <span class="badge">\${esc(latest.your_observation?.observed_on || '')}</span>
                <span class="badge">\${esc(latest.your_observation?.place || '')}</span>
                <span class="badge \${latest.your_observation?.quality_grade === 'research' ? 'green' : 'yellow'}">\${esc(latest.your_observation?.quality_grade || '')}</span>
              </div>
              \${latest.your_observation?.photo ? \`<img src="\${latest.your_observation.photo}" style="margin-top:16px;border-radius:8px;width:100%;max-height:200px;object-fit:cover;" />\` : ''}
            </div>
            <div class="card">
              <h2>🌍 Global Sightings</h2>
              <div class="global-stat">\${(latest.species?.total_global_observations || 0).toLocaleString()}</div>
              <div class="global-sub">total observations of <em>\${esc(latest.species?.scientific_name || 'this species')}</em> worldwide</div>
              \${latest.species?.wikipedia_url ? \`<a href="\${latest.species.wikipedia_url}" target="_blank" style="color:#58a6ff;font-size:0.82rem;display:block;margin-top:12px;">Wikipedia →</a>\` : ''}
            </div>
          </div>

          <div class="card">
            <h2>📍 Most Recent Global Sightings of \${esc(latest.species?.common_name || 'this species')}</h2>
            <div class="obs-list">
              \${(latest.global_recent || []).map(o => \`
                <div class="obs-item">
                  <div>
                    <div class="name">\${esc(o.place || 'Unknown location')}</div>
                    <div class="sub">\${esc(o.user?.login || 'unknown')} · \${esc(o.observed_on || 'unknown date')} · \${esc(o.quality_grade || 'unknown')}</div>
                  </div>
                  <a href="\${o.url}" target="_blank">View →</a>
                </div>
              \`).join('')}
            </div>
          </div>

          <div class="card">
            <h2>📋 Your Observation History (\${all.total} total)</h2>
            <div class="obs-list">
              \${(all.observations || []).map(o => \`
                <div class="obs-item">
                  <div>
                    <div class="name">\${esc(o.species?.common_name || o.species?.scientific_name || 'Unknown')}</div>
                    <div class="sub">\${esc(o.species?.scientific_name || '')} · \${esc(o.time_observed_at ? new Date(o.time_observed_at).toLocaleTimeString('en-US', {hour:'numeric',minute:'2-digit'}) : o.observed_on)} · \${esc(o.place || '')}</div>
                  </div>
                  <a href="\${o.url}" target="_blank">View →</a>
                </div>
              \`).join('')}
            </div>
          </div>
        \`;
      } catch(e) {
        root.innerHTML = \`<div class="error">Error: \${e.message}</div>\`;
      }
    }
    load();
  </script>
</body>
</html>`;
