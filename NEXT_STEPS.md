# Next Steps

## Deploy (do this first)

The app is fully built. To get it live:

1. Install Node.js if you haven't: https://nodejs.org
2. Clone this repo: `git clone https://github.com/mphaxise/inat-app`
3. `cd inat-app && npm install`
4. `npx wrangler login` → opens browser to authenticate with Cloudflare
5. `npm run deploy` → prints your live URL (something like `inat-app.mphaxise.workers.dev`)

---

## Phase 1 — Personal Improvements

- [ ] **Auto-refresh** — poll iNat every 5 min so new Seek observations appear automatically without refreshing
- [ ] **Map view** — plot your observations on a Leaflet map (iNat returns lat/lng for each)
- [ ] **Species detail page** — click any observation → full species info (Wikipedia summary, IUCN status, range map)
- [ ] **Observation streaks** — "You've observed something new every day for 3 days" — gamify consistency
- [ ] **Export** — download your full observation history as CSV or JSON

## Phase 2 — Community Layer

Pick one idea from BRAINSTORM.md to build next. Recommended starting point:

### Neighborhood Biodiversity Leaderboard (lowest complexity, highest impact)

1. Define SF neighborhood polygons as GeoJSON (use SF OpenData)
2. Query iNat `/observations` with bounding box for each neighborhood
3. Rank by unique species count in the last 30 days
4. Display as a ranked list with neighborhood name, species count, top 3 observed species
5. Auto-refresh daily

**Estimated build time:** 1–2 days

---

## Known Constraints

- **iNat rate limits:** ~100 requests/min on public API. For leaderboard with 30+ neighborhoods, batch queries carefully or cache results
- **Cloudflare Workers free tier:** 100k requests/day — more than enough for personal use; may need to upgrade for community features
- **Seek sync delay:** There's a 1–5 min lag between Seek observation and iNat API visibility
- **Photo privacy:** iNat obscures exact coordinates for threatened species — this is intentional, don't try to override it

---

## Repo Structure

```
inat-app/
├── src/
│   └── worker.js          # Cloudflare Worker: all API routes + HTML frontend
├── test/
│   └── api.test.js        # 6-check contract test suite against live iNat API
├── wrangler.toml          # Cloudflare Worker config
├── package.json
├── README.md              # Architecture + setup guide
├── BRAINSTORM.md          # 11 community extension ideas
└── NEXT_STEPS.md          # This file
```
