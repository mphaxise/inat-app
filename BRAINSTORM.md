# 🌍 Community Extension Ideas

Extensions to the iNat dashboard that turn personal observation into collective intelligence — connecting neighbors, enabling place-based learning, and triggering community action.

---

## Working Log (What Is Already Shipped)

### 2026-02-24 — Observation and Species Context Upgrades
- Added latest-card history navigation (`Older`, `Newer`, `Jump to latest`) so the dashboard can pivot around prior observations.
- Added `/api/observations/latest?observation_id=<id>` to load a selected observation as the dashboard anchor.
- Added same-species photo neighbors strip with timeline-aware placement.
- Added graceful fallback handling for missing photos, missing coordinates, and missing newer observations.
- Distances in species widgets now display in miles.
- Added a global map widget under the strip, with route lines and observation legend.
- Added `Photos / Map / Split` layout control for the species widget.
- Made map markers and legend rows clickable to open the source iNaturalist observation.

### 2026-02-24 — Real-Time Foundation
- Added auto-polling of latest observation every 90 seconds.
- Added manual refresh + live refresh status indicator.
- Added clearer status behavior for history mode vs live mode when new observations appear.

---

## New Idea Log (2026-02-24 Refresh)

These were added after seeing the current sandbox widgets in action:

1. **Neighborhood Pulse Mini-Panel**
   - Inline panel under the same-species strip showing top 3 neighborhoods for the current species.
   - Fast bridge between personal observation context and community context.
2. **Species Timeline Scrubber**
   - Horizontal date scrubber that lets you shift the current anchor observation across time.
   - Dashboard re-renders all cards/widgets around the selected point in time.
3. **Map Layer Switches**
   - Toggle overlays for weather, habitat type, and conservation flags on the global/local map panels.
4. **Observation Story Mode**
   - A narrative mode that strings together the five same-species neighbor photos as a mini story arc.
5. **Field Mission Prompts**
   - Contextual prompts like “Find one closer sighting” or “Capture one newer observation this week.”

---

## 1. Nature Walk Matchmaker
You input your recent observations → get matched with people in your neighborhood who observe similar species. The app suggests a shared walk route based on where both of you have seen things.

- **iNat hook:** Nearby observers with overlapping taxon lists
- **Social layer:** Opt-in profiles, walk invite + RSVP
- **MVP scope:** Match algorithm + shared map view

---

## 2. Neighborhood Biodiversity Leaderboard
SF (or any city) broken into micro-zones. Which neighborhood has the most documented species this month? Bernal vs. Noe vs. the Sunset — live ranked board pulling from iNat.

- **iNat hook:** `/observations` filtered by bounding box + date range
- **Civic angle:** Turns passive observation into neighborhood pride
- **MVP scope:** Static neighborhood polygons + live species count per zone
- **Status:** Not started, but data model is aligned with current roadmap direction.

---

## 3. BioBlitz Organizer
Tool for running community BioBlitz events — set a location + time window, invite participants, track species logged in real-time on a shared map. Leaderboard updates live as people submit.

- **iNat hook:** Project API (iNat already supports projects/collections)
- **Partner angle:** SF Rec & Park, Bay Nature, local schools
- **MVP scope:** Event creation + live species counter during window

---

## 4. Invasive Species Alert Network
When someone logs an invasive species (ivy, eucalyptus, Himalayan blackberry, etc.), it pings nearby users with plain-English "why it matters" context + a prompt to confirm sighting or join a removal event.

- **iNat hook:** Observation webhook filtered by conservation status / taxon lists
- **Action layer:** Push notification → RSVP to removal event
- **MVP scope:** Hardcoded invasive taxon list + geo-radius alerts

---

## 5. Nature Mentorship Platform
Novice observers matched with local experts by taxonomy interest + geography. Experts annotate novice observations with field corrections and notes. iNat already has AI ID suggestions — this makes it human and relational.

- **iNat hook:** Identification API + user profiles
- **Social layer:** Async annotation thread per observation
- **MVP scope:** Expert opt-in + match by taxon overlap in same city

---

## 6. Seasonal Phenology Calendar
Community-built calendar: "the first California Poppy of the year was spotted March 3rd in Bernal Heights." Built from years of iNat data, crowd-refined each season.

- **iNat hook:** Historical observation data by taxon + place
- **UX:** Monthly calendar view, species cards with first-sighting dates
- **MVP scope:** 10 iconic Bay Area species + auto-updating "first of year" dates

---

## 7. Urban Biodiversity Corridor Mapper
Visualize "nature highways" — paths connecting parks and green spaces where biodiversity is highest based on observation density. Useful for urban planners AND walkers.

- **iNat hook:** Observation heatmap data + taxon richness per grid cell
- **Civic tech angle:** Export as GeoJSON for planning tools
- **MVP scope:** SF map with heatmap layer + richest-route pathfinder

---

## 8. Species Story Archive
For each species documented locally, community members contribute the cultural, historical, or personal story behind it — an elder shares what a plant meant to their family, a kid draws the first butterfly they ever saw.

- **iNat hook:** Taxon as anchor; stories layered on top
- **Cultural angle:** Multilingual, intergenerational, hyperlocal
- **MVP scope:** Single species (e.g. California Poppy) with story submission form

---

## 9. School Citizen Science Dashboard
Teachers plug in school coordinates → auto-pull all iNat observations within 1-mile radius → generate curriculum-aligned field lessons. Students submit via Seek; class species count updates in real time.

- **iNat hook:** Bounding box query + Seek's school project feature
- **Education angle:** Aligns with NGSS life sciences standards
- **MVP scope:** School dashboard with live species counter + 3 lesson templates

---

## 10. Migration Wave Tracker
Detects when migratory species (monarchs, migratory birds, fish runs) are moving through your region using iNat data — then sends a community alert: "Monarchs spotted 40 miles north, headed your way."

- **iNat hook:** Real-time observation feed filtered by migratory taxa + direction of spread
- **Alert layer:** Web push or SMS when wave is < 50 miles out
- **MVP scope:** 5 migratory species + SF Bay Area geo-fence

---

## 11. Restoration Progress Tracker *(Bonus)*
Pick a degraded site (a creek, a hillside) and document it over time with iNat observations. The app shows before/after species richness over months and years. Restoration orgs, volunteers, and neighbors all contribute.

- **iNat hook:** Place-based project with longitudinal observation data
- **Partner angle:** SF Urban Watershed, Save the Bay, Caltrans
- **MVP scope:** Single site, time-series richness chart, volunteer log

---

## 12. Real-Time Neighborhood Observation Pulse
As soon as someone posts an observation (for example, Lily Magnolia), show a live San Francisco dashboard ranking neighborhoods by observation volume for that species, with an option to switch to all-species totals.

- **iNat hook:** New observation event + taxon-filtered `/observations` aggregation by neighborhood polygon
- **Community angle:** Instant neighborhood context after every upload
- **MVP scope:** SF neighborhood map + ranked list refreshed on each new observation
- **Status:** Foundation started (live polling + species-centered dashboard state is already implemented).

---

## Prioritization Notes

| Idea | Community Impact | Build Complexity | iNat API Fit | Current Status |
|------|-----------------|-----------------|--------------|----------------|
| Neighborhood Leaderboard | High | Low | ⭐⭐⭐ | Planned |
| Phenology Calendar | Medium | Low | ⭐⭐⭐ | Planned |
| Invasive Species Alerts | High | Medium | ⭐⭐⭐ | Planned |
| BioBlitz Organizer | High | Medium | ⭐⭐⭐ | Planned |
| School Dashboard | High | Medium | ⭐⭐⭐ | Planned |
| Migration Tracker | Medium | Medium | ⭐⭐⭐ | Planned |
| Corridor Mapper | Medium | High | ⭐⭐ | Planned |
| Matchmaker | High | High | ⭐⭐ | Planned |
| Mentorship Platform | High | High | ⭐⭐ | Planned |
| Story Archive | High | Medium | ⭐ | Planned |
| Restoration Tracker | Medium | Medium | ⭐⭐ | Planned |
| Real-Time Observation Pulse | High | Medium | ⭐⭐⭐ | Foundation started |

**Suggested next extension:** Real-Time Neighborhood Observation Pulse — it now has the strongest implementation runway because real-time polling and species-centered dashboard state are already shipped.
