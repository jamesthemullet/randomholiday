// Builds lib/data/routes/<city-id>.json: every destination with a scheduled direct flight from
// one of a departure city's airports. Facts that are true regardless of which city you fly from
// (name, country, coordinates, continent, currency) are looked up once and merged into the
// shared lib/data/destination-facts.json, so a destination reachable from several cities is
// stored once.
//
// For a city with coordinates in CITY_COORDINATES, also resolves scripts/connecting-wishlist.json
// (ROADMAP.md feature 10): a connecting entry gets a one-stop stub via whichever configured hub
// (HUB_AIRPORTS) reaches it directly with the shortest total distance; a gateway entry copies an
// existing direct destination's route, tagged with the onward transfer. A wishlist place neither
// a direct route nor any hub can reach is reported, not written.
//
// Routes come from each airport's "Airlines and destinations" table on English Wikipedia
// (CC BY-SA); country, coordinates and currency come from Wikidata (CC0).
//
// Usage: yarn data:routes <city-id>

/* eslint-disable no-console -- a CLI script that reports its progress */

import { readFile, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { pickBestHub } from './connecting-hub-matching.mjs'

const FACTS_OUTPUT = fileURLToPath(new URL('../lib/data/destination-facts.json', import.meta.url))
const HUBS_INPUT = fileURLToPath(new URL('../lib/data/hubs.json', import.meta.url))
const WISHLIST_INPUT = fileURLToPath(new URL('./connecting-wishlist.json', import.meta.url))
const USER_AGENT =
  'RandomHolidayRouteResearch/0.1 (https://github.com/jamesthemullet/randomholiday)'

// Each departure city's airports: IATA code → the airport's English Wikipedia page.
const CITY_AIRPORTS = {
  london: {
    LHR: 'Heathrow Airport',
    LGW: 'Gatwick Airport',
    STN: 'London Stansted Airport',
    LTN: 'Luton Airport',
    LCY: 'London City Airport',
    SEN: 'London Southend Airport',
  },
}

// A city's own coordinates, for picking the shortest one-stop hub for the connecting wishlist
// below (ROADMAP.md feature 10). Only cities with an entry here get wishlist/gateway stubs;
// the hub table in ROADMAP.md is scoped to what London itself can't reach directly.
const CITY_COORDINATES = {
  london: { lat: 51.5072, lng: -0.1276 },
}

// One-stop hubs (ROADMAP.md feature 10's table): IATA code → the hub airport's English Wikipedia
// page, used to check whether it flies to a connecting-wishlist place directly.
const HUB_AIRPORTS = {
  DOH: 'Hamad International Airport',
  DXB: 'Dubai International Airport',
  IST: 'Istanbul Airport',
  BKK: 'Suvarnabhumi Airport',
  SIN: 'Singapore Changi Airport',
  DEL: 'Indira Gandhi International Airport',
  ADD: 'Bole International Airport',
  NBO: 'Jomo Kenyatta International Airport',
  JNB: 'O. R. Tambo International Airport',
  MAD: 'Adolfo Suárez Madrid–Barajas Airport',
  LIS: 'Lisbon Airport',
  BOG: 'El Dorado International Airport',
  LIM: 'Jorge Chávez International Airport',
  MEX: 'Benito Juárez International Airport',
  MIA: 'Miami International Airport',
  JFK: 'John F. Kennedy International Airport',
  LAX: 'Los Angeles International Airport',
  HND: 'Haneda Airport',
}

const cityId = process.argv[2]
const airportsForCity = CITY_AIRPORTS[cityId]
if (!airportsForCity) {
  console.error(
    `Usage: yarn data:routes <city-id>\nKnown city ids: ${Object.keys(CITY_AIRPORTS).join(', ')}`
  )
  process.exit(1)
}
const ROUTES_OUTPUT = fileURLToPath(new URL(`../lib/data/routes/${cityId}.json`, import.meta.url))

// The app groups these countries as "Middle East" rather than by Wikidata's continent.
const MIDDLE_EAST = new Set([
  'AE',
  'BH',
  'IL',
  'IQ',
  'IR',
  'JO',
  'KW',
  'LB',
  'OM',
  'PS',
  'QA',
  'SA',
  'SY',
  'TR',
  'YE',
])

// Wikidata has no currency for these territories; they use their parent country's.
const CURRENCY_OVERRIDES = { IM: 'GBP', JE: 'GBP', GG: 'GBP', FO: 'DKK' }

// Airport-specific names Wikipedia uses that don't split on an en dash.
const NAME_OVERRIDES = { 'Tenerife-South': 'Tenerife' }

const CONTINENTS = {
  Q46: 'Europe',
  Q15: 'Africa',
  Q48: 'Asia',
  Q49: 'Americas',
  Q18: 'Americas',
  Q538: 'Oceania',
  Q55643: 'Oceania',
  Q3960: 'Oceania',
}
// When a country spans several continents (Russia, Egypt, Turkey…), the first match wins.
const CONTINENT_PRIORITY = ['Europe', 'Africa', 'Americas', 'Oceania', 'Asia']

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

// Wikimedia rate-limits bursts, so requests are spaced out and retried on a 429.
async function getJson(url, attempt = 1) {
  await sleep(1000)
  const response = await fetch(url, { headers: { 'User-Agent': USER_AGENT } })
  if (response.status === 429 && attempt < 5) {
    await sleep(5000 * attempt)
    return getJson(url, attempt + 1)
  }
  if (!response.ok) throw new Error(`${response.status} for ${url}`)
  return response.json()
}

function chunk(items, size) {
  const out = []
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size))
  return out
}

function stripRefsAndComments(text) {
  return text
    .replace(/<ref[^>/]*\/>/g, '')
    .replace(/<ref[^>]*>[\s\S]*?<\/ref>/g, '')
    .replace(/<!--[\s\S]*?-->/g, '')
}

/** Returns the bodies of every {{name ...}} template, honouring nested braces. */
function findTemplates(text, name) {
  const bodies = []
  let start = text.indexOf(`{{${name}`)
  while (start >= 0) {
    let depth = 0
    let i = start
    while (i < text.length) {
      if (text.startsWith('{{', i)) {
        depth++
        i += 2
      } else if (text.startsWith('}}', i)) {
        depth--
        i += 2
        if (depth === 0) break
      } else {
        i++
      }
    }
    bodies.push(text.slice(start + 2 + name.length, i - 2))
    start = text.indexOf(`{{${name}`, i)
  }
  return bodies
}

/** Splits template parameters on top-level pipes (not those inside links or nested templates). */
function splitTopLevel(text) {
  const parts = []
  let depth = 0
  let current = ''
  for (let i = 0; i < text.length; i++) {
    const two = text.slice(i, i + 2)
    if (two === '{{' || two === '[[') {
      depth++
      current += two
      i++
    } else if (two === '}}' || two === ']]') {
      depth--
      current += two
      i++
    } else if (text[i] === '|' && depth === 0) {
      parts.push(current)
      current = ''
    } else {
      current += text[i]
    }
  }
  parts.push(current)
  return parts.map((part) => part.trim()).filter(Boolean)
}

const LINK = /\[\[([^\]|]+)\|?([^\]]*)\]\]/g

/** Returns route entries for one airport: { name, article, airline, seasonal } per destination link. */
function parseAirportRoutes(wikitext) {
  const start = wikitext.indexOf('Airlines and destinations==')
  if (start < 0) throw new Error('No "Airlines and destinations" section')
  const cargo = wikitext.indexOf('\n===Cargo', start)
  const section = stripRefsAndComments(wikitext.slice(start, cargo > 0 ? cargo : undefined))

  const routes = []
  for (const body of findTemplates(section, 'Airport destination list')) {
    // Named parameters (e.g. 3rdcoltitle=) aren't airline/destination cells.
    const cells = splitTopLevel(body).filter((cell) => !/^[\w ]+=/.test(cell))
    for (let i = 0; i + 1 < cells.length; i += 2) {
      const airline = [...cells[i].matchAll(LINK)].map((m) => m[2] || m[1])[0] ?? cells[i]
      // Bold labels split the cell into regular, "Seasonal:" and "Charter:" groups.
      const segments = cells[i + 1].split(/'''\s*([^']+?)\s*:?\s*'''/)
      const groups = [['regular', segments[0]]]
      for (let s = 1; s + 1 < segments.length; s += 2) groups.push([segments[s], segments[s + 1]])
      for (const [label, text] of groups) {
        const kind = label.toLowerCase()
        if (kind.includes('charter')) continue
        for (const match of text.matchAll(LINK)) {
          routes.push({
            name: (match[2] || match[1]).trim(),
            article: match[1].trim(),
            airline: airline.trim(),
            seasonal: kind !== 'regular',
          })
        }
      }
    }
  }
  return routes
}

function slugify(text) {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
}

function claimIds(entity, property) {
  return (entity.claims?.[property] ?? [])
    .filter((claim) => claim.rank !== 'deprecated' && claim.mainsnak.datavalue)
    .sort((a, b) => (b.rank === 'preferred') - (a.rank === 'preferred'))
    .map((claim) => claim.mainsnak.datavalue.value)
}

/**
 * A country's ISO 3166-1 alpha-2 code. Falls back to a deprecated claim because Wikidata moved
 * "NL" from the Netherlands to the Kingdom of the Netherlands, which airports don't reference.
 */
function isoCode(country) {
  const current = claimIds(country, 'P297')[0]
  if (current) return current
  return (country.claims?.P297 ?? []).find((claim) => claim.mainsnak.datavalue)?.mainsnak.datavalue
    .value
}

async function getEntities(ids) {
  const entities = {}
  // Country entities are very large, so batches stay small to keep responses manageable.
  for (const batch of chunk([...new Set(ids)], 10)) {
    const data = await getJson(
      `https://www.wikidata.org/w/api.php?action=wbgetentities&ids=${batch.join('|')}&props=claims|labels&languages=en&format=json`
    )
    if (data.error) throw new Error(`Wikidata: ${data.error.info}`)
    Object.assign(entities, data.entities)
  }
  return entities
}

/** Resolves a batch of Wikipedia article titles to their Wikidata item (QID), following
 * normalisation and redirects so several requested titles can resolve to the same page. */
async function resolveQids(articles) {
  const qidByArticle = new Map()
  for (const batch of chunk(articles, 50)) {
    const data = await getJson(
      `https://en.wikipedia.org/w/api.php?action=query&prop=pageprops&ppprop=wikibase_item&redirects=1&titles=${encodeURIComponent(batch.join('|'))}&format=json`
    )
    const normalized = new Map((data.query.normalized ?? []).map((n) => [n.from, n.to]))
    const redirects = new Map((data.query.redirects ?? []).map((r) => [r.from, r.to]))
    const qidByTitle = new Map(
      Object.values(data.query.pages).map((page) => [page.title, page.pageprops?.wikibase_item])
    )
    for (const article of batch) {
      const title = normalized.get(article) ?? article
      const qid = qidByTitle.get(redirects.get(title) ?? title)
      if (qid) qidByArticle.set(article, qid)
    }
  }
  return qidByArticle
}

/**
 * Resolves one place's own Wikipedia article (an airport for a connecting wishlist entry, or
 * the place itself for a gateway) straight to its facts, for `connecting-wishlist.json`
 * (ROADMAP.md feature 10). Returns `null` when Wikidata has no usable country/coordinates for
 * it, the same bar the main pipeline below uses for its own destinations.
 */
async function resolvePlaceFacts(article) {
  const qid = (await resolveQids([article])).get(article)
  if (!qid) return null
  const entity = (await getEntities([qid]))[qid]
  if (!entity) return null
  const countryIds = claimIds(entity, 'P17').map((v) => v.id)
  const countries = await getEntities(countryIds)
  const country = countryIds.map((id) => countries[id]).find((c) => c && isoCode(c))
  const coords = claimIds(entity, 'P625')[0]
  const countryCode = country && isoCode(country)
  if (!country || !coords || !countryCode) return null

  const continentNames = claimIds(country, 'P30')
    .map((v) => CONTINENTS[v.id])
    .filter(Boolean)
  const continent = MIDDLE_EAST.has(countryCode)
    ? 'Middle East'
    : (CONTINENT_PRIORITY.find((c) => continentNames.includes(c)) ?? null)
  const currencyId = claimIds(country, 'P38')[0]?.id
  const currency =
    CURRENCY_OVERRIDES[countryCode] ??
    ((currencyId && claimIds((await getEntities([currencyId]))[currencyId] ?? {}, 'P498')[0]) ||
      null)

  return {
    qid,
    countryCode,
    country: country.labels.en.value,
    coordinates: {
      lat: Math.round(coords.latitude * 1e4) / 1e4,
      lng: Math.round(coords.longitude * 1e4) / 1e4,
    },
    continent,
    currency,
  }
}

/**
 * Parses every configured hub's "Airlines and destinations" table and resolves each listed
 * destination to a Wikidata item, so a connecting-wishlist place can be checked against each
 * hub by QID rather than by exact article title (titles can differ by redirect).
 * Returns a Map from hub IATA code to a Map from QID to that leg's `{ airline, seasonalOnly }`.
 * A hub whose page can't be fetched or parsed is logged and left out, rather than failing the
 * whole run.
 */
async function fetchHubDestinationIndex() {
  const index = new Map()
  for (const [code, page] of Object.entries(HUB_AIRPORTS)) {
    try {
      const data = await getJson(
        `https://en.wikipedia.org/w/api.php?action=parse&page=${encodeURIComponent(page)}&prop=wikitext&format=json&redirects=1`
      )
      const routes = parseAirportRoutes(data.parse.wikitext['*'])
      const qidByArticle = await resolveQids([...new Set(routes.map((r) => r.article))])
      const byQid = new Map()
      for (const route of routes) {
        const qid = qidByArticle.get(route.article)
        if (!qid) continue
        const existing = byQid.get(qid)
        if (!existing || (existing.seasonalOnly && !route.seasonal)) {
          byQid.set(qid, { airline: route.airline, seasonalOnly: route.seasonal })
        }
      }
      index.set(code, byQid)
    } catch (error) {
      console.log(`Hub ${code} (${page}): ${error.message}`)
    }
  }
  return index
}

async function main() {
  // 1. Every route from every one of the city's airports, keyed by the destination's article.
  const byArticle = new Map()
  for (const [code, page] of Object.entries(airportsForCity)) {
    const data = await getJson(
      `https://en.wikipedia.org/w/api.php?action=parse&page=${encodeURIComponent(page)}&prop=wikitext&format=json&redirects=1`
    )
    const routes = parseAirportRoutes(data.parse.wikitext['*'])
    console.log(`${code}: ${new Set(routes.map((r) => r.name)).size} destinations`)
    for (const route of routes) {
      const entry = byArticle.get(route.article) ?? {
        name: route.name,
        article: route.article,
        airports: new Set(),
        airlines: new Set(),
        yearRound: false,
      }
      entry.airports.add(code)
      entry.airlines.add(route.airline)
      if (!route.seasonal) entry.yearRound = true
      byArticle.set(route.article, entry)
    }
  }

  // 2. Resolve each destination airport's article to its Wikidata item.
  const articles = [...byArticle.keys()]
  const qidByArticle = await resolveQids(articles)

  // 3. Airport → country + coordinates; country → ISO code, continent, currency.
  const airports = await getEntities([...qidByArticle.values()])
  const airportCountryIds = (airport) => claimIds(airport, 'P17').map((v) => v.id)
  const countries = await getEntities(Object.values(airports).flatMap(airportCountryIds))
  const currencyIds = Object.values(countries).flatMap((c) =>
    claimIds(c, 'P38')
      .slice(0, 1)
      .map((v) => v.id)
  )
  const currencies = await getEntities(currencyIds)

  // 4. One destination per city: "Paris–Orly" and "Paris–Charles de Gaulle" become "Paris".
  const destinations = new Map()
  const skipped = []
  for (const entry of byArticle.values()) {
    const qid = qidByArticle.get(entry.article)
    const airport = qid && airports[qid]
    // The first country claim with an ISO code (e.g. skipping a historical or umbrella state).
    const country =
      airport &&
      airportCountryIds(airport)
        .map((id) => countries[id])
        .find((c) => c && isoCode(c))
    const coords = airport && claimIds(airport, 'P625')[0]
    const countryCode = country && isoCode(country)
    if (!country || !coords || !countryCode) {
      const reason = !qid ? 'no Wikidata item' : !coords ? 'no coordinates' : 'no ISO country'
      skipped.push(`${entry.name} (${reason})`)
      continue
    }
    const continentNames = claimIds(country, 'P30')
      .map((v) => CONTINENTS[v.id])
      .filter(Boolean)
    const continent = MIDDLE_EAST.has(countryCode)
      ? 'Middle East'
      : (CONTINENT_PRIORITY.find((c) => continentNames.includes(c)) ?? null)
    const currencyId = claimIds(country, 'P38')[0]?.id
    const currency =
      CURRENCY_OVERRIDES[countryCode] ??
      ((currencyId && claimIds(currencies[currencyId] ?? {}, 'P498')[0]) || null)
    const shortName = entry.name.split('–')[0].trim()
    const name = NAME_OVERRIDES[shortName] ?? shortName
    const countryName = country.labels.en.value
    const id = `${slugify(name)}-${slugify(countryName)}`

    const existing = destinations.get(id)
    if (existing) {
      entry.airports.forEach((a) => existing.route.airports.add(a))
      entry.airlines.forEach((a) => existing.route.airlines.add(a))
      existing.route.seasonalOnly &&= !entry.yearRound
      continue
    }
    destinations.set(id, {
      id,
      name,
      country: countryName,
      countryCode,
      coordinates: {
        lat: Math.round(coords.latitude * 1e4) / 1e4,
        lng: Math.round(coords.longitude * 1e4) / 1e4,
      },
      continent,
      currency,
      route: {
        airports: new Set(entry.airports),
        airlines: new Set(entry.airlines),
        seasonalOnly: !entry.yearRound,
      },
    })
  }

  const resolved = [...destinations.values()].sort((a, b) => a.id.localeCompare(b.id))

  const routes = resolved.map((d) => ({
    id: d.id,
    direct: true,
    airports: [...d.route.airports].sort(),
    airlines: [...d.route.airlines].sort(),
    seasonalOnly: d.route.seasonalOnly,
  }))

  // 5. The connecting/gateway wishlist (ROADMAP.md feature 10), only for a city whose own
  // coordinates are configured above — the hub table is scoped to what London can't reach
  // directly, so this is a no-op for any other city until it gets its own hub table.
  const wishlistFacts = []
  const wishlistRoutes = []
  const unreachable = []
  const originCoordinates = CITY_COORDINATES[cityId]
  if (originCoordinates) {
    const wishlist = JSON.parse(await readFile(WISHLIST_INPUT, 'utf8'))
    let hubCoordinatesByCode = {}
    try {
      hubCoordinatesByCode = JSON.parse(await readFile(HUBS_INPUT, 'utf8'))
    } catch (error) {
      if (error.code !== 'ENOENT') throw error
    }
    const hubIndex = await fetchHubDestinationIndex()

    for (const entry of wishlist) {
      if (entry.gateway) {
        const gatewayDestination = resolved.find((d) => d.id === entry.gateway.destinationId)
        if (!gatewayDestination) {
          console.log(
            `Gateway ${entry.name}: ${entry.gateway.destinationId} has no route from ${cityId} this run`
          )
          continue
        }
        const id = `${slugify(entry.name)}-${slugify(gatewayDestination.country)}`
        if (destinations.has(id)) continue
        wishlistFacts.push({
          id,
          name: entry.name,
          country: gatewayDestination.country,
          countryCode: gatewayDestination.countryCode,
          coordinates: entry.coordinates,
          continent: gatewayDestination.continent,
          currency: gatewayDestination.currency,
        })
        wishlistRoutes.push({
          id,
          direct: true,
          airports: [...gatewayDestination.route.airports].sort(),
          airlines: [...gatewayDestination.route.airlines].sort(),
          seasonalOnly: gatewayDestination.route.seasonalOnly,
          gateway: entry.gateway,
        })
        continue
      }

      let facts
      try {
        facts = await resolvePlaceFacts(entry.airport)
      } catch (error) {
        console.log(`Wishlist ${entry.name} (${entry.airport}): ${error.message}`)
        continue
      }
      if (!facts) {
        unreachable.push(`${entry.name} (no Wikidata country/coordinates for ${entry.airport})`)
        continue
      }
      const id = `${slugify(entry.name)}-${slugify(facts.country)}`
      if (destinations.has(id)) continue

      const servingHubs = [...hubIndex.entries()]
        .filter(([, byQid]) => byQid.has(facts.qid))
        .map(([code]) => code)
      const hub = pickBestHub(
        servingHubs,
        hubCoordinatesByCode,
        originCoordinates,
        facts.coordinates
      )
      if (!hub) {
        unreachable.push(entry.name)
        continue
      }
      const leg = hubIndex.get(hub).get(facts.qid)
      wishlistFacts.push({
        id,
        name: entry.name,
        country: facts.country,
        countryCode: facts.countryCode,
        coordinates: facts.coordinates,
        continent: facts.continent,
        currency: facts.currency,
      })
      wishlistRoutes.push({
        id,
        direct: false,
        airports: [],
        airlines: [leg.airline],
        seasonalOnly: leg.seasonalOnly,
        via: [hub],
      })
    }
  }

  const allRoutes = [...routes, ...wishlistRoutes]

  // Facts are shared across cities, so merge into whatever's already on disk rather than
  // overwriting destinations another city's run resolved.
  let existingFacts = []
  try {
    existingFacts = JSON.parse(await readFile(FACTS_OUTPUT, 'utf8'))
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
  }
  const factsById = new Map(existingFacts.map((f) => [f.id, f]))
  for (const d of resolved) {
    factsById.set(d.id, {
      id: d.id,
      name: d.name,
      country: d.country,
      countryCode: d.countryCode,
      coordinates: d.coordinates,
      continent: d.continent,
      currency: d.currency,
    })
  }
  for (const f of wishlistFacts) factsById.set(f.id, f)
  const facts = [...factsById.values()].sort((a, b) => a.id.localeCompare(b.id))

  await writeFile(FACTS_OUTPUT, JSON.stringify(facts, null, 2) + '\n')
  await writeFile(ROUTES_OUTPUT, JSON.stringify(allRoutes, null, 2) + '\n')
  console.log(
    `${byArticle.size} destination airports → ${allRoutes.length} destinations written to ${ROUTES_OUTPUT} (${facts.length} facts total in ${FACTS_OUTPUT})`
  )
  if (wishlistRoutes.length)
    console.log(
      `Connecting/gateway wishlist stubs added: ${wishlistRoutes.map((r) => r.id).join(', ')}`
    )
  if (unreachable.length) console.log(`Wishlist unreachable in one stop: ${unreachable.join(', ')}`)
  if (skipped.length)
    console.log(`Skipped (no Wikidata country/coordinates): ${skipped.join(', ')}`)
  const noContinent = resolved.filter((d) => !d.continent).map((d) => d.name)
  if (noContinent.length) console.log(`No continent: ${noContinent.join(', ')}`)
  const noCurrency = resolved.filter((d) => !d.currency).map((d) => d.name)
  if (noCurrency.length) console.log(`No currency: ${noCurrency.join(', ')}`)
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
