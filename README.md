# 🌿 iNat App — Personal iNaturalist Dashboard

A personal nature observation dashboard built on **Cloudflare Workers** + the **iNaturalist public API**. Shows your latest sightings, cross-queries the global iNat database by species, and lays the groundwork for community-oriented nature intelligence.

**Live demo:** *(deploy with `npm run deploy` after `wrangler login`)*

---

## Architecture

```
Browser
  └── Cloudflare Worker (src/worker.js)
        ├── GET /               → serves static HTML/CSS/JS dashboard
        ├── GET /api/me         → your iNat account info
        ├── GET /api/observations           → your full observation history (paginated)
        ├── GET /api/observations/latest    → latest or selected obs + global cross-query for that species
        └── GET /api/species/:id/global     → recent global sightings of any taxon
```

Legacy aliases are supported for compatibility: `/me`, `/observations`, `/latest`, `/species/:id/recent`.

All API calls proxy to `api.inaturalist.org/v1`. No auth tokens needed for read-only access — just your username.

---

## API Reference

All endpoints are `GET` only and include CORS headers.

- `/api/me?user=<login>`: returns iNat account/profile summary
- `/api/observations?user=<login>&per_page=<1-200>&page=<1-1000>`: paginated observation history
- `/api/observations/latest?user=<login>&observation_id=<id>`: latest (default) or selected observation + global recent sightings + same-species photo strip
- `/api/species/:taxon_id/global?limit=<1-30>`: recent global observations for a taxon

Notes:
- `user` is optional; fallback order is query param → `INAT_USERNAME` in `wrangler.toml` → `praneet_koppula`.
- `observation_id` is optional on `/api/observations/latest`; if supplied, it must be a valid observation for the selected user.
- Canonical endpoints return structured JSON with explicit 4xx/5xx errors.
- Worker caching is enabled per route with Cloudflare cache TTLs.

---

## Implementation Strategy

### Phase 0 — Foundation ✅
- Cloudflare Worker serving a warm, welcoming nature-first dashboard UI
- Canonical API routes + legacy aliases wired to iNat's public REST API
- Input validation + normalized error responses
- Per-route cache policy for upstream iNat requests
- Hero card: your most recent observation with photo, taxon name, place, quality grade
- Global species pulse: "X total observations worldwide" + chips of most recent global sightings
- Full observation history list (paginated)
- Test suite (6 contract checks against live API)

### Phase 0.1 — UI Refresh ✅
- Earth-tone palette (clay, moss, sun) with layered gradients for a warmer visual identity
- New typography pairing (`Instrument Serif` + `Manrope`) for stronger character and readability
- Better hierarchy and scanability: upgraded cards, section headers, chips, and count badges
- Meaningful motion: page-entry and staggered list reveal animations
- Header copy now includes a stewardship cue: respect for Indigenous stewards of land and water
- Mobile refinements for observation rows and responsive card layout

### Phase 0.2 — Bioregional Theme Pass ✅
- Default visual lens tuned to **San Francisco Bay + California Coast** context
- Header and section copy reframed around local observation context + global comparison
- Added explicit bioregion chip in the latest observation card
- Added global-context helper copy to encourage reading worldwide stats against local ecology
- Maintained respectful stewardship language that acknowledges Indigenous care of land and water
- Added an on-page "What This Bioregion Lens Conveys" panel that explains color and motif choices

### Phase 0.3 — Species Neighbor Widgets ✅
- Added same-species photo neighbors with timeline-aware slotting (previous/current/next)
- Added stronger fallbacks when photos, coordinates, or newer observations are missing
- Distances in the photo-strip + map widgets are now shown in miles
- Added a global map view under the strip, including route lines + legend
- Added `Photos / Map / Split` control to switch widget layout instantly
- Map pins and legend rows now deep-link to iNaturalist observations

### Phase 0.4 — Observation History Navigation ✅
- Latest observation card now includes `Older`, `Newer`, and `Jump to latest` controls
- Dashboard can load a selected observation using `/api/observations/latest?observation_id=<id>`
- Entire dashboard re-renders around the selected observation in history mode

### Phase 1 — Real-time Sync (in progress)
- Live polling loop now checks `/api/observations/latest` every 90 seconds and auto-refreshes the dashboard when a new observation is detected
- Real-Time Neighborhood Observation Pulse (next): after each new observation, rank SF neighborhoods by observation volume
- Optional push notifications (web push or SMS) when a species you've observed is spotted nearby

Detailed execution plan: [ROADMAP.md](./ROADMAP.md)

### Phase 2 — Community Layer
- See neighbor observations in your micro-zone (SF neighborhood-level)
- Shared species lists for walks/parks you frequent

---

## Setup & Deploy

```bash
# 1. Install deps
npm install

# 2. Authenticate with Cloudflare
npx wrangler login

# 3. Deploy
npm run deploy
# → prints your live *.workers.dev URL

# 4. Run tests (optional)
npm test
```

### Config (wrangler.toml)
```toml
name = "inat-app"
main = "src/worker.js"
compatibility_date = "2024-01-01"
compatibility_flags = ["nodejs_compat"]

[vars]
INAT_USERNAME = "praneet_koppula"
INAT_BIOREGION = "sf_bay_coast"
```

Change `INAT_USERNAME` to any iNat handle to run the dashboard for a different account.

### Bioregion Theme Selection

You can select the UI bioregion lens either by config or query param:

- Worker default: set `INAT_BIOREGION` in `wrangler.toml`
- Per-request override: visit `/?bioregion=<key>`

Supported keys:
- `sf_bay_coast`
- `pacific_northwest`
- `sonoran_desert`

Example:

```bash
https://<your-worker>.workers.dev/?bioregion=pacific_northwest
```

---

## Community Extension Ideas

See [BRAINSTORM.md](./BRAINSTORM.md) for 12 community-oriented product ideas that extend this foundation.

---

## Tech Stack
- **Runtime:** Cloudflare Workers (V8 isolates, ~0ms cold start)
- **API:** iNaturalist REST API v1 (public, no auth required)
- **Frontend:** Vanilla HTML/CSS/JS (no framework, < 30KB)
- **Fonts:** `Instrument Serif` + `Manrope` (loaded via Google Fonts)
- **Tests:** Node.js (no test runner dependency)
