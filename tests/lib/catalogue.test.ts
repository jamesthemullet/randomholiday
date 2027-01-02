import { describe, it, expect } from 'vitest'
import destinationFacts from '@/lib/data/destination-facts.json'
import londonRoutes from '@/lib/data/routes/london.json'
import birminghamRoutes from '@/lib/data/routes/birmingham.json'
import detailsData from '@/lib/data/destination-details.json'
import {
  buildCatalogue,
  catalogue,
  getPickableDestinations,
  getRoute,
  isPickable,
  joinFactsAndRoutes,
  pickableDestinations,
  type CatalogueEntry,
  type DestinationDetails,
  type DestinationFacts,
  type Route,
} from '@/lib/catalogue'
import { TRAVEL_STYLES } from '@/lib/types'
import type { Destination } from '@/lib/types'

const CONTINENTS = ['Europe', 'Africa', 'Asia', 'Americas', 'Oceania', 'Middle East']
// The allowed climate labels; add to this list deliberately.
const CLIMATES = [
  'cold desert',
  'continental',
  'hot desert',
  'humid continental',
  'humid subtropical',
  'mediterranean',
  'oceanic',
  'semi-arid',
  'subarctic',
  'subtropical highland',
  'subtropical',
  'temperate',
  'tropical',
]
const LONDON_AIRPORTS = ['LHR', 'LGW', 'STN', 'LTN', 'LCY', 'SEN']
const LONDON_ORIGIN = 'london-uk'

const route: Route = {
  direct: true,
  airports: ['LHR'],
  airlines: ['BA'],
  seasonalOnly: false,
}

function stub(
  overrides: Partial<DestinationFacts> = {}
): DestinationFacts & { routes: Record<string, Route> } {
  return {
    id: 'faro-portugal',
    name: 'Faro',
    country: 'Portugal',
    countryCode: 'PT',
    coordinates: { lat: 37.0144, lng: -7.9659 },
    continent: 'Europe',
    currency: 'EUR',
    routes: { [LONDON_ORIGIN]: route },
    ...overrides,
  }
}

const lisbonDetails = (detailsData as Record<string, DestinationDetails>)['lisbon-portugal']
const lisbon: Destination = { ...stub({ id: 'lisbon-portugal', name: 'Lisbon' }), ...lisbonDetails }

// What lib/catalogue.ts builds internally from the two generated files: a destination's shared
// facts joined with its London route, for every destination reachable from London.
const londonRoutesById = new Map(londonRoutes.map((route) => [route.id, route]))
const londonData = destinationFacts.flatMap((facts) => {
  const route = londonRoutesById.get(facts.id)
  return route ? [{ ...facts, routes: { [LONDON_ORIGIN]: route } }] : []
})

// Every destination reachable from at least one supported origin city today (London or
// Birmingham), for assertions about the combined catalogue below.
const reachableIds = new Set([
  ...londonRoutes.map((route) => route.id),
  ...birminghamRoutes.map((route) => route.id),
])

describe('generated London destination data', () => {
  it('has unique ids', () => {
    const ids = londonData.map((d) => d.id)
    expect(new Set(ids).size).toBe(ids.length)
  })

  it.each(londonData.map((d) => [d.id, d] as const))('%s has valid facts', (_, d) => {
    expect(d.name.length).toBeGreaterThan(0)
    expect(d.countryCode).toMatch(/^[A-Z]{2}$/)
    expect(d.currency).toMatch(/^[A-Z]{3}$/)
    expect(CONTINENTS).toContain(d.continent)
    expect(Math.abs(d.coordinates.lat)).toBeLessThanOrEqual(90)
    expect(Math.abs(d.coordinates.lng)).toBeLessThanOrEqual(180)
    const londonRoute = d.routes[LONDON_ORIGIN]
    expect(londonRoute.direct).toBe(true)
    expect(londonRoute.airports.length).toBeGreaterThan(0)
    londonRoute.airports.forEach((airport) => expect(LONDON_AIRPORTS).toContain(airport))
  })
})

describe('isPickable', () => {
  it('accepts a destination with every detail', () => {
    expect(isPickable({ ...lisbon, routes: { [LONDON_ORIGIN]: route } })).toBe(true)
  })

  it('rejects a generated destination with no details', () => {
    expect(isPickable(stub())).toBe(false)
  })

  it.each([
    'estimatedCosts',
    'travelStyles',
    'bestMonths',
    'description',
    'climate',
    'activities',
  ] as const)('rejects an entry missing %s', (field) => {
    const entry: CatalogueEntry = { ...lisbon, routes: { [LONDON_ORIGIN]: route } }
    delete entry[field]
    expect(isPickable(entry)).toBe(false)
  })

  it('rejects an entry with no travel styles', () => {
    expect(isPickable({ ...lisbon, routes: { [LONDON_ORIGIN]: route }, travelStyles: [] })).toBe(
      false
    )
  })
})

describe('joinFactsAndRoutes', () => {
  it('joins a fact with its matching route, keyed by origin city', () => {
    const facts: DestinationFacts[] = [stub()]
    const joined = joinFactsAndRoutes(facts, {
      [LONDON_ORIGIN]: [{ id: 'faro-portugal', ...route }],
    })
    expect(joined).toEqual([{ ...stub(), routes: { [LONDON_ORIGIN]: route } }])
  })

  it('merges routes from several origin cities for the same destination', () => {
    const facts: DestinationFacts[] = [stub()]
    const otherRoute: Route = { ...route, airports: ['MAN'] }
    const joined = joinFactsAndRoutes(facts, {
      [LONDON_ORIGIN]: [{ id: 'faro-portugal', ...route }],
      'manchester-uk': [{ id: 'faro-portugal', ...otherRoute }],
    })
    expect(joined).toEqual([
      { ...stub(), routes: { [LONDON_ORIGIN]: route, 'manchester-uk': otherRoute } },
    ])
  })

  it('drops a fact with no route from any origin', () => {
    const facts: DestinationFacts[] = [stub()]
    expect(joinFactsAndRoutes(facts, { [LONDON_ORIGIN]: [] })).toEqual([])
  })

  it("carries a connecting route's via hubs through, and omits via for a direct route", () => {
    const facts: DestinationFacts[] = [stub()]
    const connectingRoute: Route = { ...route, direct: false, via: ['DOH'] }
    const joined = joinFactsAndRoutes(facts, {
      [LONDON_ORIGIN]: [{ id: 'faro-portugal', ...connectingRoute }],
    })
    expect(joined).toEqual([{ ...stub(), routes: { [LONDON_ORIGIN]: connectingRoute } }])
    expect(joined[0].routes[LONDON_ORIGIN]?.via).toEqual(['DOH'])

    const directJoined = joinFactsAndRoutes(facts, {
      [LONDON_ORIGIN]: [{ id: 'faro-portugal', ...route }],
    })
    expect(directJoined[0].routes[LONDON_ORIGIN]?.via).toBeUndefined()
  })

  it("carries a gateway destination's route through, and omits gateway for a direct route", () => {
    const facts: DestinationFacts[] = [stub()]
    const gateway = { destinationId: 'naples-italy', transfer: '~1h 30m road' }
    const gatewayRoute: Route = { ...route, gateway }
    const joined = joinFactsAndRoutes(facts, {
      [LONDON_ORIGIN]: [{ id: 'faro-portugal', ...gatewayRoute }],
    })
    expect(joined[0].routes[LONDON_ORIGIN]?.gateway).toEqual(gateway)

    const directJoined = joinFactsAndRoutes(facts, {
      [LONDON_ORIGIN]: [{ id: 'faro-portugal', ...route }],
    })
    expect(directJoined[0].routes[LONDON_ORIGIN]?.gateway).toBeUndefined()
  })
})

describe('buildCatalogue', () => {
  it('merges each generated destination with its details', () => {
    const entries = buildCatalogue([stub()], { 'faro-portugal': lisbonDetails })
    expect(entries).toHaveLength(1)
    expect(entries[0]).toMatchObject({ id: 'faro-portugal', name: 'Faro', ...lisbonDetails })
    expect(isPickable(entries[0])).toBe(true)
  })

  it('leaves generated destinations without details unpickable', () => {
    const entries = buildCatalogue([stub()], {})
    expect(isPickable(entries[0])).toBe(false)
  })
})

describe('catalogue', () => {
  it('has exactly one entry per destination reachable from a supported origin', () => {
    expect(catalogue).toHaveLength(reachableIds.size)
  })

  it('only includes destinations reachable from London or Birmingham', () => {
    expect(catalogue.every((d) => reachableIds.has(d.id))).toBe(true)
  })

  it('has unique ids', () => {
    const ids = catalogue.map((d) => d.id)
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('only recommends complete destinations', () => {
    const pickable: Destination[] = pickableDestinations
    expect(pickable.every((d) => isPickable({ ...d, routes: { [LONDON_ORIGIN]: route } }))).toBe(
      true
    )
  })

  it('recommends exactly the detailed generated destinations', () => {
    const detailed = Object.keys(detailsData).filter((id) => {
      const entry = catalogue.find((d) => d.id === id)
      return entry !== undefined && isPickable(entry)
    })
    expect(pickableDestinations.map((d) => d.id).sort()).toEqual(detailed.sort())
  })
})

describe('getPickableDestinations', () => {
  it('returns only destinations reachable from London for the London origin', () => {
    const londonIds = new Set(londonRoutes.map((route) => route.id))
    const results = getPickableDestinations(LONDON_ORIGIN)
    expect(results.length).toBeGreaterThan(0)
    expect(results.every((d) => londonIds.has(d.id))).toBe(true)
  })

  it('returns only destinations reachable from Birmingham for the Birmingham origin', () => {
    const birminghamIds = new Set(birminghamRoutes.map((route) => route.id))
    const results = getPickableDestinations('birmingham-uk')
    expect(results.length).toBeGreaterThan(0)
    expect(results.every((d) => birminghamIds.has(d.id))).toBe(true)
  })

  it('returns nothing for an origin with no route data', () => {
    expect(getPickableDestinations('manchester-uk')).toEqual([])
  })
})

describe('getRoute', () => {
  it('returns the route for a destination from a supported origin', () => {
    const route = getRoute('lisbon-portugal', LONDON_ORIGIN)
    expect(route).toBeDefined()
    expect(route?.direct).toBe(true)
    expect(route?.airports).toContain('LHR')
  })

  it('returns undefined for an origin with no route data at all', () => {
    expect(getRoute('lisbon-portugal', 'manchester-uk')).toBeUndefined()
  })

  it('returns undefined for an unknown destination id', () => {
    expect(getRoute('nowhere', LONDON_ORIGIN)).toBeUndefined()
  })
})

describe('destination details data', () => {
  const generatedIds = reachableIds
  const details = detailsData as Record<string, Partial<DestinationDetails>>
  const entries = Object.entries(details)

  it('only has details for generated destinations', () => {
    entries.forEach(([id]) => expect(generatedIds.has(id)).toBe(true))
  })

  it('has a valid, complete entry for every destination', () => {
    entries.forEach(([, entry]) => {
      expect(entry.description?.length).toBeGreaterThan(20)
      expect(CLIMATES).toContain(entry.climate)
      expect(entry.travelStyles?.length).toBeGreaterThan(0)
      entry.travelStyles?.forEach((style) => expect(TRAVEL_STYLES).toContain(style))
      expect(new Set(entry.travelStyles).size).toBe(entry.travelStyles?.length)
      expect(entry.bestMonths?.length).toBeGreaterThan(0)
      entry.bestMonths?.forEach((month) => {
        expect(Number.isInteger(month)).toBe(true)
        expect(month).toBeGreaterThanOrEqual(1)
        expect(month).toBeLessThanOrEqual(12)
      })
      expect(entry.estimatedCosts?.flightFromEurope).toBeGreaterThan(0)
      expect(entry.estimatedCosts?.hotelPerNight).toBeGreaterThan(0)
      expect(entry.estimatedCosts?.dailySpending).toBeGreaterThan(0)
      expect(entry.activities?.length).toBeGreaterThanOrEqual(3)
    })
  })
})
