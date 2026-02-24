// iNat App — Cloudflare Worker
// Endpoints:
//   GET /observations?user=praneet_koppula   — full observation history
//   GET /latest                               — most recent observation + global sightings of that species
//   GET /species/:taxon_id/recent             — recent global observations for any taxon

const INAT_API = "https://api.inaturalist.org/v1";
const DEFAULT_USER = "praneet_koppula";

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname;

    // CORS headers
    const headers = {
      "Content-Type": "application/json",
      "Access-Control-Allow-Origin": "*",
    };

    try {
      // --- GET /observations ---
      if (path === "/observations") {
        const user = url.searchParams.get("user") || DEFAULT_USER;
        const perPage = parseInt(url.searchParams.get("per_page") || "200");
        const page = parseInt(url.searchParams.get("page") || "1");

        const res = await fetch(
          `${INAT_API}/observations?user_login=${user}&per_page=${perPage}&page=${page}&order=desc&order_by=created_at`
        );
        const data = await res.json();

        const observations = data.results.map(formatObservation);
        return new Response(JSON.stringify({
          total: data.total_results,
          page,
          per_page: perPage,
          observations,
        }), { headers });
      }

      // --- GET /latest ---
      if (path === "/latest") {
        const user = url.searchParams.get("user") || DEFAULT_USER;

        // Step 1: Get user's most recent observation
        const userRes = await fetch(
          `${INAT_API}/observations?user_login=${user}&per_page=1&order=desc&order_by=created_at`
        );
        const userData = await userRes.json();

        if (!userData.results || userData.results.length === 0) {
          return new Response(JSON.stringify({ error: "No observations found" }), { headers, status: 404 });
        }

        const latest = userData.results[0];
        const taxon = latest.taxon;

        if (!taxon) {
          return new Response(JSON.stringify({ 
            your_observation: formatObservation(latest),
            global_recent: null,
            note: "Species not yet identified"
          }), { headers });
        }

        // Step 2: Query global recent observations of that taxon
        const globalRes = await fetch(
          `${INAT_API}/observations?taxon_id=${taxon.id}&per_page=10&order=desc&order_by=observed_on&quality_grade=research,needs_id`
        );
        const globalData = await globalRes.json();

        const globalObs = globalData.results
          .filter(o => o.user?.login !== user) // exclude the user's own
          .slice(0, 5)
          .map(formatObservation);

        return new Response(JSON.stringify({
          your_observation: formatObservation(latest),
          species: {
            id: taxon.id,
            scientific_name: taxon.name,
            common_name: taxon.preferred_common_name || null,
            total_global_observations: globalData.total_results,
            wikipedia_url: taxon.wikipedia_url || null,
          },
          global_recent: globalObs,
        }), { headers });
      }

      // --- GET /species/:taxon_id/recent ---
      const speciesMatch = path.match(/^\/species\/(\d+)\/recent$/);
      if (speciesMatch) {
        const taxonId = speciesMatch[1];
        const limit = parseInt(url.searchParams.get("limit") || "10");

        const res = await fetch(
          `${INAT_API}/observations?taxon_id=${taxonId}&per_page=${limit}&order=desc&order_by=observed_on&quality_grade=research,needs_id`
        );
        const data = await res.json();

        return new Response(JSON.stringify({
          taxon_id: taxonId,
          total_global: data.total_results,
          recent: data.results.map(formatObservation),
        }), { headers });
      }

      // --- Root: serve frontend ---
      if (path === "/" || path === "") {
        return new Response(HTML_UI, {
          headers: { "Content-Type": "text/html", "Access-Control-Allow-Origin": "*" }
        });
      }

      return new Response(JSON.stringify({ error: "Not found" }), { headers, status: 404 });

    } catch (err) {
      return new Response(JSON.stringify({ error: err.message }), { headers, status: 500 });
    }
  }
};

function formatObservation(obs) {
  const taxon = obs.taxon || {};
  return {
    id: obs.id,
    url: obs.uri,
    observed_on: obs.observed_on,
    time_observed_at: obs.time_observed_at || null,
    place: obs.place_guess || null,
    quality_grade: obs.quality_grade,
    captive: obs.captive || false,
    species: {
      id: taxon.id || null,
      scientific_name: taxon.name || null,
      common_name: taxon.preferred_common_name || obs.species_guess || null,
      iconic_taxon: taxon.iconic_taxon_name || null,
    },
    user: {
      login: obs.user?.login,
      name: obs.user?.name,
    },
    photo: obs.photos?.[0]?.url?.replace("square", "medium") || null,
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
    <p id="user-label">Loading praneet_koppula's observations...</p>
  </header>
  <main>
    <div id="root"><div class="loader">Fetching your latest observation...</div></div>
  </main>
  <script>
    async function load() {
      const root = document.getElementById('root');
      try {
        const [latestRes, allRes] = await Promise.all([
          fetch('/latest'),
          fetch('/observations')
        ]);
        const latest = await latestRes.json();
        const all = await allRes.json();

        document.getElementById('user-label').textContent = \`\${all.total} observations · praneet_koppula\`;

        root.innerHTML = \`
          <div class="grid">
            <div class="card">
              <h2>🔭 Latest Observation</h2>
              <div class="species-name">\${latest.species?.common_name || 'Unknown'}</div>
              <div class="species-sci">\${latest.species?.scientific_name || ''}</div>
              <div class="meta">
                <span class="badge">\${latest.your_observation?.observed_on || ''}</span>
                <span class="badge">\${latest.your_observation?.place || ''}</span>
                <span class="badge \${latest.your_observation?.quality_grade === 'research' ? 'green' : 'yellow'}">\${latest.your_observation?.quality_grade}</span>
              </div>
              \${latest.your_observation?.photo ? \`<img src="\${latest.your_observation.photo}" style="margin-top:16px;border-radius:8px;width:100%;max-height:200px;object-fit:cover;" />\` : ''}
            </div>
            <div class="card">
              <h2>🌍 Global Sightings</h2>
              <div class="global-stat">\${(latest.species?.total_global_observations || 0).toLocaleString()}</div>
              <div class="global-sub">total observations of <em>\${latest.species?.scientific_name || 'this species'}</em> worldwide</div>
              \${latest.species?.wikipedia_url ? \`<a href="\${latest.species.wikipedia_url}" target="_blank" style="color:#58a6ff;font-size:0.82rem;display:block;margin-top:12px;">Wikipedia →</a>\` : ''}
            </div>
          </div>

          <div class="card">
            <h2>📍 Most Recent Global Sightings of ${latest.species?.common_name || 'this species'}</h2>
            <div class="obs-list">
              \${(latest.global_recent || []).map(o => \`
                <div class="obs-item">
                  <div>
                    <div class="name">\${o.place || 'Unknown location'}</div>
                    <div class="sub">\${o.user?.login} · \${o.observed_on} · \${o.quality_grade}</div>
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
                    <div class="name">\${o.species?.common_name || o.species?.scientific_name || 'Unknown'}</div>
                    <div class="sub">\${o.species?.scientific_name || ''} · \${o.time_observed_at ? new Date(o.time_observed_at).toLocaleTimeString('en-US', {hour:'numeric',minute:'2-digit'}) : o.observed_on} · \${o.place || ''}</div>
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
