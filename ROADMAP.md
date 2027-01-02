# Product Roadmap — RandomHoliday

The core loop already works: pick preferences, get a scored, filtered, budget-aware destination
suggestion. What's missing is anything that survives past a single visit — nothing is saved,
shared, or indexable, and the pro tier has no visible upsell moment. Everything below is scored
against four jobs:

- **Acquisition** — brings new visitors in
- **Engagement** — deepens a single visit
- **Retention** — earns a repeat visit
- **Fun** — no metric, just delight
- **Trust** — keeps users safe and the site credible

Every feature is broken into a **PR sequence** — each step small enough for a human to review in
about 15 minutes. Genuinely atomic changes are left as one PR. Tick a step off in the PR that
implements it.

## Now (ship in weeks — reuses existing infra)

### 1. Shareable result — _Acquisition, Fun_

A shareable link/URL for a result so "you got Lisbon" can be sent to a friend instead of only
seen once in `/results`.

- [x] Encode the result's inputs (destination + preferences) into a URL query param or slug — pure
      function + tests, reusing the existing `recommendationEngine`/`scoringEngine` output shape.
      (`lib/shareableResult.ts`, tested in `tests/lib/shareableResult.test.ts`)
- [x] `/results` reads that param on load and re-renders the same result deterministically instead
      of only working from live form state. (`app/results/ResultsClient.tsx`'s `pinnedDestinationId`/
      `pinnedRecommendation`, tested in `tests/app/ResultsClient.test.tsx`; wired into the Share button
      in PR #146)

### 2. "Spin again" exclusion — _Engagement, Fun_

Re-rolling currently can repeat the same destination. Exclude the last N results so re-rolling
feels like discovery, not repetition.

- [x] Track recently-shown destination IDs client-side (session state) — pure function + tests
      extending `recommendationEngine.ts`'s selection logic to accept an exclusion list.
      (`excludeDestinationIds` on `RecommendationParams` in `lib/recommendationEngine.ts`, tested in
      `tests/lib/recommendationEngine.test.ts`)
- [x] Wire the exclusion list into the "spin again" action on `/results`.
      (`app/results/ResultsClient.tsx` tracks the last 5 shown destinations and passes them as
      `excludeDestinationIds` on shuffle, tested in `tests/app/ResultsClient.test.tsx`)

### 3. Destination structured data — _Acquisition_

Each suggested destination already has data (`lib/destinations.ts`) but no crawlable page — SEO
needs _something_ indexable.

- [x] **One PR.** Static per-destination pages (`/destination/[slug]`) built from
      `lib/destinations.ts`, with basic JSON-LD — self-contained, reuses existing destination data.
      (`app/destination/[slug]/page.tsx`, built from `pickableDestinations` in `lib/catalogue.ts` so
      only destinations the app actually recommends get a page; `TouristDestination` JSON-LD and the
      new routes added to `app/sitemap.ts`, tested in `tests/app/destination-page.test.tsx`)

### 4. Pro tier upsell moment — _Acquisition_

`lib/proTier.ts` exists but there's no visible moment prompting a free user toward `/pricing`.
The upsell attaches to a perk Pro already offers ("Save trip") rather than withholding a filter
from free users — degrading free recommendations works against _Fun_ and the affiliate links,
which earn on every result.

- [x] **One PR.** Replace the inline "Pro" message in `components/TripActions/TripActions.tsx` with
      the existing (unused) `components/UpgradePrompt/UpgradePrompt.tsx` for the `save-trip`
      feature, linking to `/pricing`. Resolves the matching AUDIT.md item about `ProGate`/
      `UpgradePrompt` never being imported. (`components/TripActions/TripActions.tsx` now renders
      `UpgradePrompt`, with `onUpgrade` routing to `/pricing`, tested in
      `tests/components/TripActions.test.tsx`)

Note: nothing sets a user's status to `'pro'` yet, so checkout currently unlocks nothing — see
**Pro status** under Mise en place before adding further gates (e.g. a shuffle limit).

### 5. Recommendation quality — _Engagement, Fun_

A simulation of every departure city with the homepage defaults ($1,500, 7 nights, 2 people,
next month, 10,000 km) showed the engine favours cheap, nearby trips. 27 of 56 destinations
(Paris, Rome, Kyoto, Reykjavik…) never reach the top-10 pool from any city. Istanbul, Cairo,
Petra, Kathmandu and Marrakech appear for 26–28 of the 35 cities, and 20 shuffles from London
give only 9 distinct places. Root causes are all small, contained fixes in `lib/`:

- Hotel cost is charged once per night regardless of group size. From London, a solo traveller
  qualifies for 26 destinations and a group of 6 for 45.
- The budget score rewards unspent budget. Raising London's budget from $1,500 to $5,000 returns
  almost the same pool.
- The distance score rewards nearness, and with no style picked everyone gets the full 40 style
  points, so cheap and close decide almost everything.
- A departure city can recommend itself: Cairo → Cairo, Bangkok → Bangkok, Buenos Aires →
  Buenos Aires.

- [x] **Baseline first.** Add an engine diagnostics test that runs every `departureCities` origin
      through `getRecommendations` and records pool coverage, self-matches and distinct shuffle
      results. Thresholds start at today's numbers, so each later step tightens them.
      (`lib/engineDiagnostics.ts`'s `runEngineDiagnostics`, baselined against `pickableDestinations`/
      `departureCities` in `tests/lib/engineDiagnostics.test.ts`)
- [x] Exclude destinations within ~100 km of the origin in `filterEngine.ts`, plus tests.
      (`MIN_DISTANCE_KM` in `lib/filterEngine.ts`, tested in `tests/lib/filterEngine.test.ts`; also
      removes same-location self-matches, baseline updated in `tests/lib/engineDiagnostics.test.ts`)
- [x] Present the flight cost as a rough guide. In the destination detail modal's breakdown, show
      it as "from ~£X" (or a range) and point people to the Skyscanner link for real prices.
      (`components/DestinationDetailModal/DestinationDetailModal.tsx`'s Flights row now reads
      "from ~£X" with a "Rough guide — see live prices on Skyscanner" link, tested in
      `tests/components/DestinationDetailModal.test.tsx`)
- [x] Charge hotels per room (roughly one room per 2 travellers) in `calculateBudget`, plus tests.
      (`estimateRooms`/`rooms` in `lib/budgetCalculator.ts`, tested in
      `tests/lib/budgetCalculator.test.ts`)
- [x] Change `calculateBudgetScore` to reward how closely the trip fits the budget rather than how
      far it undercuts it, so a bigger budget unlocks bigger trips.
      (`calculateBudgetScore` in `lib/scoringEngine.ts` now scores `perPersonCost / maxBudgetPerPerson`
      — 0 if over budget, 1 at a perfect fit — tested in `tests/lib/scoringEngine.test.ts`)
- [x] Rebalance `DEFAULT_WEIGHTS`, softening or dropping distance. Distance is already a hard
      filter, and for a "random holiday" nearer isn't better. (distance weight is now 0)
- [x] Sample by score instead of uniformly in `recommendationEngine.ts`. (widened from the top 10
      to every destination that passes the filters)
      Session-level "don't show me that again" is feature 2.
- [x] **Content, not code.** Superseded (#285). The catalogue is now generated from London's
      direct routes, and only UK departure cities are planned, so Sydney, Melbourne and Auckland
      no longer need more options. Growing into places London doesn't fly to directly is feature
      10's wishlist.

### 9. Travel advisories — _Trust_

Nothing stops a spin from suggesting a place at war. The London route data already includes
Beirut, Tel Aviv and Iraq, and a direct flight doesn't make a place safe. Follow UK government
(FCDO) travel advice rather than making our own calls. Users are UK-based, and travel insurance
is usually void where the FCDO advises against all travel. The same mechanism covers disasters,
outbreaks and entry bans, so call it a `travelAdvisory`, not anything war-specific.

| FCDO status                                     | Behaviour                                                |
| :---------------------------------------------- | :------------------------------------------------------- |
| Against all / all but essential travel, country | Never picked. Detail page stays up with a banner.        |
| Against travel to parts of the country          | Pickable, with a warning badge linking to the FCDO page. |
| No warnings                                     | Normal.                                                  |

- [x] Add `lib/data/safety-overrides.json`, mapping destination id to `exclude | warn | ok` with a
      reason and date, plus a typed loader. Seed it by hand (Lebanon, Israel, Iraq…). Per-city
      overrides matter because FCDO advice is regional: Erbil isn't Baghdad, and Sharm el-Sheikh
      isn't North Sinai. (`lib/data/safety-overrides.json` seeded with `warn` entries for
      `beirut-lebanon`, `erbil-iraq` and `tel-aviv-israel` based on current FCDO regional advice;
      `getSafetyOverride`/`getSafetyStatus` loader in `lib/travelAdvisory.ts`, tested in
      `tests/lib/travelAdvisory.test.ts`. Not yet wired into `filterEngine.ts` — that's the next
      step.)
- [x] Filter `exclude` destinations out in `lib/filterEngine.ts`, alongside the 100 km rule, plus
      tests. Update the baseline in `tests/lib/engineDiagnostics.test.ts`. (`meetsAdvisoryFilter`/
      `removedByAdvisory` in `lib/filterEngine.ts`, applied right after the distance filter and
      before budget, tested in `tests/lib/filterEngine.test.ts`; no baseline change needed since
      `lib/data/safety-overrides.json` has no `exclude` entries yet, only `warn`)
- [x] Show a warning badge (reusing `components/Badge`) on `warn` results, linking to the
      country's FCDO page. Use neutral wording: "FCDO advises against travel to parts of
      <country>. Check the latest advice before booking." (`components/ResultsReveal/ResultsReveal.tsx`'s
      `Postcard` now renders a `Badge` plus a link to `getFcdoUrl` from `lib/travelAdvisory.ts`
      when `getSafetyStatus` is `warn`, tested in `tests/components/ResultsReveal.test.tsx`)
- [x] Add a banner on `/destination/[slug]` for excluded places ("Currently excluded from picks
      due to FCDO travel advice"). Keep the page indexed, and drop its flight and hotel affiliate
      links (`lib/affiliateLinks.ts`). (`app/destination/[slug]/page.tsx` shows a danger-styled
      banner with an FCDO link when `getSafetyStatus` is `exclude`; the page has no affiliate
      links to drop today — `lib/affiliateLinks.ts` is only used in the destination detail modal —
      tested in `tests/app/destination-page.test.tsx`)
- [x] **Infra (Mise en Place):** add a `yarn data:advisories` script that fetches each route-data
      country's alert status from the GOV.UK content API
      (`https://www.gov.uk/api/content/foreign-travel-advice/<country-slug>`) and writes
      `lib/data/travel-advisories.json`. The filter merges the overrides on top. Check the exact
      field names against a live response first. Store advice by country with a `source` field so
      a second source (e.g. France Diplomatie) can be added when non-UK departure cities go live.
      (`scripts/fetch-travel-advisories.mjs`, `yarn data:advisories`; pure slug/status mapping
      tested in `tests/scripts/fetch-travel-advisories.test.ts`. This sandbox's network policy
      blocks `www.gov.uk`, so the exact `details.alert_status` field name could not be checked
      against a live response — the script logs a warning and skips a country rather than
      writing bad data if the shape doesn't match; verify against a real response before relying
      on it. Not yet wired into `lib/travelAdvisory.ts`/`filterEngine.ts` — that's the next step,
      once there's real data to merge.)
- [x] Run the script daily from the scheduled routine. It opens a PR only when a status changes,
      so every change to the excluded list gets reviewed in a diff, and the site never calls
      GOV.UK at runtime. (`.github/workflows/travel-advisories.yml` runs `yarn data:advisories`
      daily and opens a PR via `peter-evans/create-pull-request` only when
      `lib/data/travel-advisories.json` changes. Merging that data into
      `lib/travelAdvisory.ts`/`filterEngine.ts` is still outstanding — see the note on the
      `yarn data:advisories` step above.)

No user override ("show me risky places anyway"). It invites trouble for no real gain.

## Next (this quarter — moderate new build)

### 6. Saved trips — _Retention_

Let a user save a result to come back to later — the first feature that needs persistence.

- [x] **Infra (Mise en Place):** pick and wire a lightweight persistence layer (no DB/auth exists
      yet — could be as simple as `localStorage` for v1, or a real DB if accounts are wanted).
      (`lib/savedTrips.ts`, a `localStorage`-backed module keyed by the trip's encoded
      shareable-result query string, tested in `tests/lib/savedTrips.test.ts`)
- [x] Save/unsave action on `/results`, storing the result's encoded state from feature 1.
      (`TripActions` now accepts a `result`/`status` pair; a Pro user toggles `saveTrip`/
      `removeSavedTrip` from `lib/savedTrips.ts`, while a free user still sees the existing
      Pro upsell — no caller sets `status="pro"` yet, same as `AdSlot`, pending the "Pro status"
      Mise en Place item. `DestinationDetailModal` and `ResultsClient` forward the
      `ShareableResult` already built for the Share button. Tested in
      `tests/components/TripActions.test.tsx`,
      `tests/components/DestinationDetailModal.test.tsx`.)
- [x] A "saved trips" list page. (`app/saved-trips/page.tsx` + `app/saved-trips/SavedTripsClient.tsx`,
      reading `lib/savedTrips.ts`'s `localStorage` list client-side with View/Remove actions per
      trip, linked from the Header nav; tested in `tests/app/SavedTripsClient.test.tsx`.)

The steps above keep trips on one device, and only for Pro users, which nobody can be yet. The
steps below open saving to everyone and move it to a real database.

**Decided (#300):** Cloudflare D1 for storage, because the app already runs on Cloudflare
Workers, and Better Auth with Google sign-in, storing users in the same D1 database. Everyone can
save 5 trips for free; Pro makes it unlimited. Email magic links can come later, as they need an
email provider.

**Blocked on #348:** "D1 setup" needs the database IDs from that issue, and every step after it
needs D1. Until they are posted there, skip to the next feature.

- [x] **5 free saves.** Let free users save up to 5 trips with the existing `lib/savedTrips.ts`,
      and show `UpgradePrompt` only when they try to save a sixth. Change the `save-trip` label in
      `lib/proTier.ts` and any matching `/pricing` copy to "Unlimited saved trips". Not blocked.
      (`FREE_SAVED_TRIPS_LIMIT` in `lib/savedTrips.ts`; `TripActions`'s `handleSave` now saves
      directly for a free user under the limit and only shows `UpgradePrompt` at the limit;
      `save-trip` label updated and a matching "Save up to 5 trips" bullet added to
      `PricingPlans`'s free-plan copy. Tested in `tests/components/TripActions.test.tsx`,
      `tests/lib/proTier.test.ts`, `tests/components/PricingPlans.test.tsx`,
      `tests/components/UpgradePrompt.test.tsx`.)
- [ ] **D1 setup.** Add the D1 binding to `wrangler.jsonc`, with the separate preview database
      under `previews`, plus a migrations folder and a typed `lib/db.ts`. No user-facing change.
- [ ] **Accounts.** Add Better Auth with its D1 tables, Google sign-in and sign-out, and a header
      button. The site must keep working signed out, and when the auth secrets are missing.
- [ ] **Saved trips in D1.** Add a `saved_trips` table (user id, destination id, encoded result,
      saved date) and an API to list, save and remove trips. Users can only reach their own trips,
      and the 5-trip limit is enforced on the server.
- [ ] **Use D1 when signed in.** `TripActions` and `/saved-trips` use the API for signed-in users
      and stay on `localStorage` for signed-out ones. On first sign-in, copy the device's trips to
      the account without duplicates.
- [ ] **Account deletion and privacy notice.** Let users delete their account and its trips, and
      add a page saying what is stored and why. Ship this before announcing accounts.
- [ ] **Pro status.** Link checkout to the signed-in user, have the Stripe webhook store their
      status in D1, and pass it to the components that take `status`. Needs the keys in #108.

### 8. More departure cities — _Acquisition_

Only London can be chosen today. It's the only city in `SUPPORTED_DEPARTURE_CITY_IDS`
(`lib/departureCities.ts`) with route data (`lib/data/routes/london.json`, from
`yarn data:routes london`). The other UK cities are already in `departureCities` but can't be
chosen.
Only UK departure cities are planned, because randomholiday.co.uk is for people leaving from the
UK. Each
city goes live as its own PR: route data only, no prices. New destinations it adds join the
catalogue as stubs and stay unpickable until their details land in
`lib/data/destination-details.json`.

- [x] **Infra (Mise en Place):** generalise the London script into
      `yarn data:routes <city-id>`. It takes a config of each city's airports (IATA code plus
      Wikipedia page) and writes `lib/data/routes/<city-id>.json`. The facts (country, coordinates,
      currency, continent) move to one shared destinations file, so a destination served from
      several cities is stored once. London's output must match today's.
      (`scripts/fetch-route-destinations.mjs`, `lib/data/destination-facts.json`)
- [x] Make the catalogue and engine origin-aware. A destination's `london` field becomes
      `routes: Record<originId, Route>`, and `getRecommendations` only picks destinations reachable
      from the chosen origin. "Reachable" means direct or one stop through a hub (feature 10),
      which matters most for small airports: Inverness flies to very few places directly. Also stop
      a city recommending itself (Edinburgh → Edinburgh). (`routes` on `CatalogueEntry` in
      `lib/catalogue.ts`, keyed by departure city id; `getPickableDestinations(originId)` filters to
      destinations with a route from that origin, and `app/results/ResultsClient.tsx` now calls it
      instead of the global `pickableDestinations`. One-stop reachability is feature 10; a city
      recommending itself was already excluded by `filterEngine.ts`'s `MIN_DISTANCE_KM`, which
      applies per-origin regardless of city. Tested in `tests/lib/catalogue.test.ts`.)

**UK first.** For each city: add its airports to the config, run `yarn data:routes <city-id>`,
check the new stubs and the merges with existing destinations (watch for airport-named cities,
like Newark vs New York), then add the id to `SUPPORTED_DEPARTURE_CITY_IDS`.

- [ ] Manchester (MAN)
- [ ] Birmingham (BHX)
- [ ] Edinburgh (EDI)
- [ ] Glasgow (GLA, PIK)
- [ ] Bristol (BRS)
- [ ] Newcastle (NCL)
- [ ] Liverpool (LPL)
- [ ] Leeds (LBA)
- [ ] East Midlands (EMA)
- [ ] Belfast (BFS, BHD)
- [ ] Aberdeen (ABZ)
- [ ] Cardiff (CWL)
- [ ] Southampton (SOU)
- [ ] Exeter (EXT)
- [ ] Bournemouth (BOH)
- [ ] Norwich (NWI)
- [ ] Inverness (INV)

### 10. One-stop destinations — _Acquisition, Fun_

Only places with a direct London flight can be picked, which leaves out some of the most
appealing holidays: Bali, Kyoto, Cusco, Queenstown, Siem Reap, Luang Prabang. Add destinations
reachable with one connection, without hand-picking routes or flight times.

How it works: **a hand-kept wishlist decides which places are worth adding; the route script
checks that a connection exists.** One stop from a handful of hubs reaches thousands of airports,
so the script can't choose by itself. But it already reads Wikipedia's "Airlines and
destinations" tables, and the same parsing works for a hub's table. For each wishlist place it
finds the hubs London flies to directly that also serve the place. It keeps the one with the
shortest total distance and writes a stub with `direct: false` and `via: ['DOH']`. The
destination-details routine then fills it in like any other stub.

**Hubs.** Pick hubs for what they reach that London doesn't, not for size. A hub only counts if
the script finds a direct London route to it, so a dead entry drops out on its own.

| Hub                         | Reaches                                                        |
| :-------------------------- | :------------------------------------------------------------- |
| Doha (DOH), Dubai (DXB)     | Seychelles, Bali, Kathmandu, the Indian Ocean, much of Asia    |
| Istanbul (IST)              | Central Asia, the Caucasus, Africa, Kathmandu                  |
| Bangkok (BKK)               | Chiang Mai, Luang Prabang, Siem Reap, mainland South-East Asia |
| Singapore (SIN)             | Bali, Yogyakarta, the rest of Indonesia, Fiji                  |
| Delhi (DEL)                 | Kathmandu, Leh, Bhutan (Paro)                                  |
| Addis Ababa (ADD)           | Most of Africa                                                 |
| Nairobi (NBO)               | East Africa, Zanzibar                                          |
| Johannesburg (JNB)          | Victoria Falls, southern Africa                                |
| Madrid (MAD)                | Havana, Medellín, Cartagena, Latin America                     |
| Lisbon (LIS)                | Brazil, Cape Verde, the Azores                                 |
| Bogotá (BOG)                | Cartagena, Medellín, the rest of Colombia                      |
| Lima (LIM)                  | Cusco. Only if London still has a direct Lima flight           |
| Mexico City (MEX)           | Mexico, Central America                                        |
| Miami (MIA), New York (JFK) | The Caribbean, Central America                                 |
| Los Angeles (LAX)           | Fiji, Tahiti                                                   |
| Tokyo (HND)                 | Japanese domestic: Okinawa, Hokkaido                           |

Left out: Frankfurt, Amsterdam and Paris CDG mostly overlap with London's own routes. Auckland
has no nonstop London flight, which is why Queenstown is two-stop. Add a hub only when a
wishlist place needs it.

**Gateways.** Some wishlist places have no useful airport of their own but sit near one that
London flies to directly. These get `gateway: { destinationId, transfer }` instead of a
connection search. The stub copies the gateway's route and the results show the transfer, e.g.
"~2h 35m + ~1h 30m by road". A place is a gateway entry when all of these hold:

1. It has no direct London route of its own.
2. The gateway is already in the catalogue with a direct London route.
3. The transfer is about 3h or less by road or rail.
4. It's the airport people actually fly into, not just the nearest one (Amalfi uses Naples,
   not Salerno).

When a place qualifies both ways, the gateway wins over a connection, because a direct flight
plus a short transfer is cheaper and more reliable. Decided gateways: Amalfi Coast via Naples
(~1h 30m road), Petra via Amman (~3h road), Kyoto via Tokyo (~2h 15m Shinkansen).

The engine side builds on the flight-time filter (`estimateFlightHours` in `lib/flightTime.ts`).
A connecting trip's time is the sum of its legs plus about 2.5h per stop, so "Up to 12h" leaves
out Bali (~19h).

**Direct flights only is a filter, and it's on by default.** One-stop places are only ever picked
when someone turns it off; the flight-time limit then applies as well. Gateways count as direct,
because there's no change of flight. Links without the setting mean direct only.

- [x] **Route shape:** add `via?: string[]` (hub IATA codes) to `LondonRoute` and a small
      `lib/data/hubs.json` of hub coordinates. `estimateFlightHours` sums the legs plus a layover
      per stop. `calculateBudget` prices the flight on the total leg distance, not the straight
      line. No behaviour change yet, because every route is still direct. Tests cover a one-stop
      and a direct route. (`via` added to `Route` in `lib/catalogue.ts`; `lib/data/hubs.json` +
      `lib/hubs.ts` loader, tested in `tests/lib/hubs.test.ts`; `totalLegDistanceKm` and the
      optional `viaHubs` param on `estimateFlightHours` in `lib/flightTime.ts`, tested in
      `tests/lib/flightTime.test.ts`; `calculateBudget`'s `distanceKm` doc comment in
      `lib/budgetCalculator.ts` updated to say it's the total leg distance. No existing call site
      passes `via`/`viaHubs` yet, so behaviour is unchanged.)
- [x] **Script:** add `scripts/connecting-wishlist.json` (place name + its airport's Wikipedia
      page, or a `gateway`) and the hub list above. Extend `yarn data:routes` to write connecting
      and gateway stubs alongside direct ones, and to report wishlist places it couldn't connect
      with one stop. Seed the wishlist with the 16 destinations dropped when `lib/destinations.ts`
      was retired (Bali, Kyoto, Chiang Mai, Kathmandu, Cusco, Havana, Patagonia, Cartagena,
      Medellín, Queenstown, Fiji, Luang Prabang, Seychelles, Bora Bora, Petra, Amalfi), with
      Amalfi, Petra and Kyoto as gateways. Expect Queenstown and Bora Bora in the unreachable
      report. (`scripts/connecting-wishlist.json` seeded with the 16 places, 3 as `gateway`
      entries with hand-seeded coordinates; `HUB_AIRPORTS`/`CITY_COORDINATES` and the
      connecting/gateway stub logic added to `scripts/fetch-route-destinations.mjs`, picking the
      hub with the shortest total origin→hub→place distance via the new pure
      `scripts/connecting-hub-matching.mjs`, tested in
      `tests/scripts/connecting-hub-matching.test.ts`; `gateway` added to `Route` in
      `lib/catalogue.ts` and carried through `joinFactsAndRoutes`, tested in
      `tests/lib/catalogue.test.ts`. This sandbox's network policy blocks `en.wikipedia.org`/
      `www.wikidata.org`, so the script could not be run for real — a wrong hub/wishlist
      Wikipedia page title just makes that hub or wishlist place log a warning and get skipped
      (not written), matching the `yarn data:advisories` precedent above. Run
      `yarn data:routes london` with network access and check the new stubs/unreachable report
      before relying on this; expect to find and fix a few page-title mismatches.)
- [x] **Results label:** show "~19h · 1 stop via Doha" on the results card and in the destination
      modal; direct trips keep "~2h 10m". (`describeFlightTime` in `lib/flightTime.ts` formats the
      label from a route's `via` hubs, looked up via the new `getRoute` in `lib/catalogue.ts`;
      computed once in `app/results/ResultsClient.tsx` and passed to `ResultsReveal`'s postcard
      stats and `DestinationDetailModal`'s flights note. No route in `lib/data/routes/london.json`
      has `via` yet — see issue #312 — so every result still shows a direct time like "~2h 10m"
      today; the one-stop label will appear once that data lands. Tested in
      `tests/lib/flightTime.test.ts`, `tests/lib/catalogue.test.ts`,
      `tests/components/ResultsReveal.test.tsx`, `tests/components/DestinationDetailModal.test.tsx`.)
- [ ] **Routine:** update the destination-details routine to fill connecting stubs after direct
      ones. Also drop its references to `lib/destinations.ts` and `HAND_WRITTEN_ALIASES`.
- [x] **Hub routes:** run `yarn data:routes` for each hub, the same way as for London, instead of
      hand-adding places to the wishlist. (`HUB_CITIES` in `scripts/fetch-route-destinations.mjs`;
      one `lib/data/routes/<hub>.json` per hub. The table parser moved to
      `scripts/parse-airport-routes.mjs`, tested in `tests/scripts/parse-airport-routes.test.ts`.
      Not read by the app yet.)
- [x] **Direct flights only filter:** a switch beside the flight-time slider, on by default, saved
      in the results link as `direct=0` when off. Must be in place before hub routes are combined
      below. The flight-time and budget filters, scoring and the price shown now include the detour
      and layover, instead of the straight line from London. (`directOnly` in `lib/filterEngine.ts`;
      `via` on `Destination`, set by `getPickableDestinations`; `tripDistanceKm` and
      `tripFlightHours` in `lib/flightTime.ts`. No London route has a stop yet, so the switch
      doesn't change any results today.)
- [ ] **Combine hub routes with London's:** a place is one stop away if London flies direct to a hub
      that flies direct to it; use the shortest route. Leave out UK places and spare airports for
      cities London already reaches (e.g. Paris Beauvais). Rename airport cities to the place people
      know (Denpasar → Bali, Nadi → Fiji, Papeete → Tahiti, Mahé → Seychelles). Cut
      `scripts/connecting-wishlist.json` down to the gateways (Kyoto, Petra, Amalfi). Don't add
      more places to it.
- [ ] **Fill in details** for one-stop stubs, starting with the original wishlist places, then those
      served by the most hubs.

Out of scope for now: two-stop trips (Bora Bora via Papeete, Galápagos via Quito/Guayaquil).
They'll need a two-leg search, so the script reports them as unreachable rather than guessing.

## Mise en place — infrastructure prerequisites

| Investment                                      | Unlocks                                                                       |
| :---------------------------------------------- | :---------------------------------------------------------------------------- |
| **D1 + accounts** (feature 6)                   | Saved Trips, and any future accounts/history feature.                         |
| **Destination pages** (feature 3)               | SEO acquisition and a linkable target for Shareable Result.                   |
| **Engine diagnostics test** (feature 5 step 1)  | A before/after measure for every change to filtering, scoring or sampling.    |
| **Per-city route script** (feature 8 step 1)    | Every departure city after London, one `yarn data:routes <city-id>` each.     |
| **Pro status** (Stripe webhook → stored status) | Any Pro gate actually unlocking after checkout; feature 6's last step.        |
| **Advisory sync** (feature 9 step 5)            | Exclusions that track FCDO advice without hand-editing; reviewed via PRs.     |
| **Multi-leg routes** (feature 10 step 1)        | One-stop destinations, and a fairer "reachable" rule for smaller UK airports. |

---

_RandomHoliday — product roadmap, 2 September 2026 (feature 5 added 17 October 2026, feature 8
added 18 October 2026, feature 9 added 6 November 2026, feature 10 added 16 November 2026,
feature 6 extended with D1 and accounts 29 December 2026)_
