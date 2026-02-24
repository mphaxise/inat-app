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
        ├── GET /api/observations/latest    → latest obs + global cross-query for that species
        └── GET /api/species/:id/global     → recent global sightings of any taxon
```

Legacy aliases are also supported for compatibility: `/me`, `/observations`, `/latest`, `/species/:id/recent`.

All API calls proxy to `api.inaturalist.org/v1`. No auth tokens needed for read-only access — just your username.

---

## Implementation Strategy

### Phase 0 — Foundation ✅
- Cloudflare Worker serving a dark nature-themed frontend
- 4 API endpoints (+ root dashboard) wired to iNat's public REST API
- Hero card: your most recent observation with photo, taxon name, place, quality grade
- Global species pulse: "X total observations worldwide" + chips of most recent global sightings
- Full observation history list (paginated)
- Test suite (6 contract checks against live API)

### Phase 1 — Real-time Sync (next)
- Webhook / polling loop so dashboard auto-updates when you log a new Seek observation
- Push notifications (web push or SMS) when a species you've observed is spotted nearby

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
```

Change `INAT_USERNAME` to any iNat handle to run the dashboard for a different account.

---

## Community Extension Ideas

See [BRAINSTORM.md](./BRAINSTORM.md) for 11 community-oriented product ideas that extend this foundation.

---

## Tech Stack
- **Runtime:** Cloudflare Workers (V8 isolates, ~0ms cold start)
- **API:** iNaturalist REST API v1 (public, no auth required)
- **Frontend:** Vanilla HTML/CSS/JS (no framework, < 30KB)
- **Fonts:** System sans-serif stack
- **Tests:** Node.js (no test runner dependency)
