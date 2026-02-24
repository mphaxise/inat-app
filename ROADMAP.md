# iNat App Roadmap

## Objective

Build a personal iNaturalist dashboard that transitions from static snapshots to a near-real-time local biodiversity signal.

## Current Sprint (February 24, 2026)

### Goal
Ship the first real-time behavior and define the shortest path to neighborhood-level rankings.

### Completed
- [x] Add live polling for `/api/observations/latest` on a fixed interval (90 seconds)
- [x] Add in-dashboard refresh status + manual refresh control
- [x] Tune latest endpoint cache policy for faster refresh cycles

### In Progress
- [ ] Define SF neighborhood GeoJSON source and normalization strategy

### Next 3 Milestones
1. **Neighborhood data foundation**
   - Add neighborhood polygons (GeoJSON) and cache them in Worker memory/cache.
   - Output: validated polygon dataset + loader utility.
2. **Species neighborhood aggregation**
   - Compute observation counts per neighborhood for a taxon/date window.
   - Output: deterministic aggregation function + tests with sample coordinates.
3. **Neighborhood ranking API + panel**
   - Add `/api/neighborhoods/rankings` endpoint with species-specific and all-species modes.
   - Output: ranked list rendered in dashboard with last-refresh timestamp.

## Prioritization Rule

Pick tasks that maximize this score:

`Priority = User impact + momentum - implementation risk`

Where:
- User impact: immediate clarity or usefulness for daily nature tracking
- Momentum: how strongly it unblocks the next milestone
- Implementation risk: API rate limits, geospatial complexity, and operational overhead

## Definition of Done (for each milestone)

- Endpoint/feature is documented in `README.md` or `NEXT_STEPS.md`
- Basic failure mode is handled with user-visible messaging
- Contract or unit test exists for the primary happy path
- Follow-up task is captured before closing the milestone
