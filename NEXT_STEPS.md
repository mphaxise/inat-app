# Next Steps

## Current Snapshot (February 24, 2026)

- Worker is live-ready with canonical API routes: `/api/me`, `/api/observations`, `/api/observations/latest`, `/api/species/:id/global`
- Legacy aliases are still supported: `/me`, `/observations`, `/latest`, `/species/:id/recent`
- Frontend dashboard renders latest observation, global species pulse, same-species neighbors, and paginated history
- Same-species widget now supports `Photos / Map / Split` modes with clickable map pins + legend links
- Species timeline fallback behavior is stronger (missing photos/coordinates/newer slots degrade gracefully)
- Distances in species widgets are displayed in miles
- Dashboard now auto-polls `/api/observations/latest` every 90 seconds and refreshes on newly detected observations
- Dashboard supports history mode navigation (`Older`, `Newer`, `Jump to latest`) and selected observation loading via `observation_id`
- Input validation and structured error handling are implemented in the worker
- Contract tests pass against live iNaturalist API

---

## Deploy Checklist

1. Install Node.js if needed: https://nodejs.org
2. Clone the repo: `git clone https://github.com/mphaxise/inat-app`
3. `cd inat-app && npm install`
4. `npx wrangler login`
5. `npm run deploy`
6. `npm test`

Optional quick smoke checks after deploy:
1. `curl -sS <your-workers-url>/api/me`
2. `curl -sS <your-workers-url>/api/observations/latest`
3. `curl -sS "<your-workers-url>/api/observations/latest?observation_id=<one-of-your-ids>"`

---

## Phase 1 — Real-Time Observation Pulse

Primary goal: when a new observation is posted (for example, Lily Magnolia), immediately show which San Francisco neighborhoods have the highest observation volume.

- [x] Add a lightweight poller that checks for a new latest observation on a fixed interval
- [ ] Load SF neighborhood polygons (GeoJSON) and cache them in the worker
- [ ] Add neighborhood aggregation logic keyed by taxon ID and date window
- [ ] Expose a new route for neighborhood rankings (species-specific + all-species toggle)
- [ ] Add dashboard panel for ranked neighborhoods with last-refresh timestamp

---

## Phase 2 — Personal UX Improvements

- [ ] Full map view for personal observation history (beyond the same-species strip widget)
- [ ] Species detail view (Wikipedia link, status metadata, recent global trend)
- [ ] Observation streaks and simple milestones
- [ ] CSV/JSON export for your own observation history

---

## Phase 3 — Community Layer

Use [BRAINSTORM.md](./BRAINSTORM.md) as the feature backlog. Current recommended first community builds:

1. Real-Time Neighborhood Observation Pulse
2. Neighborhood Biodiversity Leaderboard
3. Invasive Species Alert Network

---

## Known Constraints

- iNat public API rate limits are finite; neighborhood rollups should be cached and batched
- Cloudflare Workers free tier is enough for personal use, but shared/community traffic may need an upgraded plan
- Seek-to-iNat sync can lag by 1 to 5 minutes
- Exact coordinates for sensitive species are intentionally obscured by iNat

---

## Repo Structure

```text
inat-app/
├── src/
│   └── worker.js          # Cloudflare Worker: API routes + HTML frontend
├── test/
│   └── api.test.js        # 6-check contract suite against live iNat API
├── wrangler.toml          # Worker config + INAT_USERNAME var
├── package.json
├── package-lock.json
├── README.md              # Architecture, API reference, setup
├── ROADMAP.md             # 1-page execution plan and milestone order
├── BRAINSTORM.md          # 12 community extension ideas
└── NEXT_STEPS.md          # This file
```
