import { describe, it, expect, vi } from 'vitest'
import { filterDestinations, MIN_DISTANCE_KM } from '@/lib/filterEngine'
import type { FilterParams } from '@/lib/filterEngine'
import type { Destination } from '@/lib/types'

vi.mock('@/lib/travelAdvisory', () => ({
  getSafetyStatus: (id: string) => (id === 'excluded-place' ? 'exclude' : 'ok'),
}))

// ── Fixtures ──────────────────────────────────────────────────────────────────

/** London, UK — used as the default origin */
const LONDON: { lat: number; lng: number } = { lat: 51.5074, lng: -0.1278 }

function makeDestination(overrides: Partial<Destination> & { id: string }): Destination {
  return {
    name: overrides.id,
    country: 'Testland',
    countryCode: 'TL',
    coordinates: { lat: 0, lng: 0 },
    continent: 'Europe',
    description: 'A test destination.',
    climate: 'temperate',
    travelStyles: ['city'],
    bestMonths: [6, 7, 8],
    estimatedCosts: {
      flightFromEurope: 100,
      hotelPerNight: 80,
      dailySpending: 50,
    },
    activities: ['sightseeing'],
    currency: 'USD',
    ...overrides,
  }
}

/**
 * Paris (~341 km from London). flightFromEurope: $100.
 * Budget for 7 nights, 2 people:
 *   flights: 100 × 2 = 200
 *   hotel:   80 × 7  = 560
 *   daily:   50 × 2 × 7 = 700
 *   total:   1460   → perPerson: 730
 */
const PARIS = makeDestination({
  id: 'paris',
  name: 'Paris',
  coordinates: { lat: 48.8566, lng: 2.3522 },
  travelStyles: ['city', 'culture'],
  estimatedCosts: { flightFromEurope: 100, hotelPerNight: 80, dailySpending: 50 },
})

/**
 * New York (~5 570 km from London). flightFromEurope: $600.
 * Budget for 7 nights, 2 people:
 *   flights: 600 × 2  = 1 200
 *   hotel:   150 × 7  = 1 050
 *   daily:   100 × 2 × 7 = 1 400
 *   total:   3 650  → perPerson: 1 825
 */
const NEW_YORK = makeDestination({
  id: 'new-york',
  name: 'New York',
  coordinates: { lat: 40.7128, lng: -74.006 },
  travelStyles: ['city'],
  estimatedCosts: { flightFromEurope: 600, hotelPerNight: 150, dailySpending: 100 },
})

/**
 * Tokyo (~9 560 km from London). flightFromEurope: $800.
 * Budget for 7 nights, 2 people:
 *   flights: 800 × 2   = 1 600
 *   hotel:   200 × 7   = 1 400
 *   daily:   120 × 2 × 7 = 1 680
 *   total:   4 680  → perPerson: 2 340
 */
const TOKYO = makeDestination({
  id: 'tokyo',
  name: 'Tokyo',
  coordinates: { lat: 35.6762, lng: 139.6503 },
  travelStyles: ['city', 'culture'],
  estimatedCosts: { flightFromEurope: 800, hotelPerNight: 200, dailySpending: 120 },
})

/** A beach-only destination close to London (Malaga, ~2 000 km). perPerson (7n/2pax): 885 */
const MALAGA = makeDestination({
  id: 'malaga',
  name: 'Malaga',
  coordinates: { lat: 36.7213, lng: -4.4214 },
  travelStyles: ['beach'],
  estimatedCosts: { flightFromEurope: 150, hotelPerNight: 90, dailySpending: 60 },
})

const ALL = [PARIS, NEW_YORK, TOKYO, MALAGA]

/** Default params used in most tests — generous limits so all pass by default */
const DEFAULT_PARAMS: FilterParams = {
  origin: LONDON,
  maxBudgetPerPerson: 5000,
  maxFlightHours: 19.25,
  nights: 7,
  groupSize: 2,
}

// ── filterDestinations ────────────────────────────────────────────────────────

describe('filterDestinations', () => {
  // ── validation ──────────────────────────────────────────────────────────────

  it('throws when maxFlightHours is negative', () => {
    expect(() => filterDestinations(ALL, { ...DEFAULT_PARAMS, maxFlightHours: -1 })).toThrow(
      'maxFlightHours must be non-negative'
    )
  })

  it('throws when maxBudgetPerPerson is negative', () => {
    expect(() => filterDestinations(ALL, { ...DEFAULT_PARAMS, maxBudgetPerPerson: -1 })).toThrow(
      'maxBudgetPerPerson must be non-negative'
    )
  })

  it('throws when nights is negative', () => {
    expect(() => filterDestinations(ALL, { ...DEFAULT_PARAMS, nights: -1 })).toThrow(
      'nights must be non-negative'
    )
  })

  it('throws when groupSize is less than 1', () => {
    expect(() => filterDestinations(ALL, { ...DEFAULT_PARAMS, groupSize: 0 })).toThrow(
      'groupSize must be at least 1'
    )
  })

  // ── empty input ─────────────────────────────────────────────────────────────

  it('returns empty result when given an empty list', () => {
    const result = filterDestinations([], DEFAULT_PARAMS)
    expect(result.passed).toEqual([])
    expect(result.removedByFlightTime).toEqual([])
    expect(result.removedByAdvisory).toEqual([])
    expect(result.removedByBudget).toEqual([])
    expect(result.removedByStyle).toEqual([])
  })

  // ── distance filter ─────────────────────────────────────────────────────────

  it('removes destinations beyond maxFlightHours', () => {
    // 2 000 km only keeps Paris (~341 km) and Malaga (~2 000 km boundary);
    // New York (~5 570) and Tokyo (~9 560) are removed.
    const result = filterDestinations(ALL, { ...DEFAULT_PARAMS, maxFlightHours: 3.25 })
    const passedIds = result.passed.map((d) => d.id)
    expect(passedIds).toContain('paris')
    expect(passedIds).toContain('malaga')
    expect(result.removedByFlightTime.map((d) => d.id)).toContain('new-york')
    expect(result.removedByFlightTime.map((d) => d.id)).toContain('tokyo')
  })

  it('keeps all destinations when maxFlightHours is very large', () => {
    const result = filterDestinations(ALL, { ...DEFAULT_PARAMS, maxFlightHours: 25.5 })
    expect(result.passed).toHaveLength(ALL.length)
    expect(result.removedByFlightTime).toHaveLength(0)
  })

  it('removes all destinations when maxFlightHours is 0', () => {
    const result = filterDestinations(ALL, { ...DEFAULT_PARAMS, maxFlightHours: 0 })
    expect(result.passed).toHaveLength(0)
    expect(result.removedByFlightTime).toHaveLength(ALL.length)
  })

  it('removes destinations closer than MIN_DISTANCE_KM to the origin', () => {
    // Brighton, ~75 km from London — too local to be a "holiday", and this is also how a
    // departure city stops recommending itself when it shares coordinates with a destination.
    const brighton = makeDestination({
      id: 'brighton',
      coordinates: { lat: 50.8225, lng: -0.1372 },
    })
    const result = filterDestinations([...ALL, brighton], DEFAULT_PARAMS)
    expect(result.passed.map((d) => d.id)).not.toContain('brighton')
    expect(result.removedByFlightTime.map((d) => d.id)).toContain('brighton')
  })

  it('keeps a destination just beyond MIN_DISTANCE_KM away', () => {
    // Place a destination due north of London, comfortably past MIN_DISTANCE_KM (1 degree
    // latitude ≈ 111.2 km) so the assertion isn't sensitive to Haversine vs. flat-earth rounding.
    const justBeyond = makeDestination({
      id: 'just-beyond',
      coordinates: { lat: LONDON.lat + (MIN_DISTANCE_KM + 20) / 111.2, lng: LONDON.lng },
    })
    const result = filterDestinations([justBeyond], DEFAULT_PARAMS)
    expect(result.passed.map((d) => d.id)).toContain('just-beyond')
  })

  it('removes a destination that sits exactly at the origin', () => {
    const sameLocation = makeDestination({ id: 'london-itself', coordinates: { ...LONDON } })
    const result = filterDestinations([sameLocation], DEFAULT_PARAMS)
    expect(result.passed).toHaveLength(0)
    expect(result.removedByFlightTime.map((d) => d.id)).toContain('london-itself')
  })

  // ── travel advisory filter ──────────────────────────────────────────────────

  it('removes destinations the FCDO advises against all travel to', () => {
    const excluded = makeDestination({
      id: 'excluded-place',
      coordinates: { lat: 48.8566, lng: 2.3522 },
    })
    const result = filterDestinations([...ALL, excluded], DEFAULT_PARAMS)
    expect(result.passed.map((d) => d.id)).not.toContain('excluded-place')
    expect(result.removedByAdvisory.map((d) => d.id)).toEqual(['excluded-place'])
  })

  it('keeps destinations with no exclude advisory', () => {
    const result = filterDestinations(ALL, DEFAULT_PARAMS)
    expect(result.removedByAdvisory).toHaveLength(0)
    expect(result.passed).toHaveLength(ALL.length)
  })

  it('advisory filter runs only on destinations that passed the distance filter', () => {
    // Too close to the origin to clear the distance filter even without the advisory override.
    const excludedAndTooClose = makeDestination({
      id: 'excluded-place',
      coordinates: { lat: LONDON.lat + 0.01, lng: LONDON.lng },
    })
    const result = filterDestinations([excludedAndTooClose], DEFAULT_PARAMS)
    expect(result.removedByFlightTime.map((d) => d.id)).toContain('excluded-place')
    expect(result.removedByAdvisory).toHaveLength(0)
  })

  // ── budget filter ───────────────────────────────────────────────────────────

  it('removes destinations that exceed maxBudgetPerPerson', () => {
    // Paris per-person for 7n/2pax: (100×2 + 80×7 + 50×2×7) / 2 = 730
    // New York:                      (600×2 + 150×7 + 100×2×7) / 2 = 1 825
    // Set budget to 800 to pass Paris but fail New York (and Tokyo)
    const result = filterDestinations([PARIS, NEW_YORK], {
      ...DEFAULT_PARAMS,
      maxBudgetPerPerson: 800,
    })
    expect(result.passed.map((d) => d.id)).toEqual(['paris'])
    expect(result.removedByBudget.map((d) => d.id)).toEqual(['new-york'])
  })

  it('keeps destinations exactly at the budget limit', () => {
    // Paris per-person: 730 — set budget to exactly 730
    const result = filterDestinations([PARIS], {
      ...DEFAULT_PARAMS,
      maxBudgetPerPerson: 730,
    })
    expect(result.passed.map((d) => d.id)).toEqual(['paris'])
    expect(result.removedByBudget).toHaveLength(0)
  })

  it('removes destinations one cent above the budget limit', () => {
    // Paris per-person: 730 — set budget to 729
    const result = filterDestinations([PARIS], {
      ...DEFAULT_PARAMS,
      maxBudgetPerPerson: 729,
    })
    expect(result.passed).toHaveLength(0)
    expect(result.removedByBudget.map((d) => d.id)).toEqual(['paris'])
  })

  it('budget filter runs only on destinations that passed the distance filter', () => {
    // Tokyo is too far; ensure it only appears in removedByFlightTime, not removedByBudget
    const result = filterDestinations([PARIS, TOKYO], {
      ...DEFAULT_PARAMS,
      maxFlightHours: 3,
      maxBudgetPerPerson: 5000,
    })
    expect(result.removedByFlightTime.map((d) => d.id)).toContain('tokyo')
    expect(result.removedByBudget.map((d) => d.id)).not.toContain('tokyo')
  })

  // ── travel-style filter ─────────────────────────────────────────────────────

  it('keeps destinations with at least one matching style', () => {
    const result = filterDestinations(ALL, {
      ...DEFAULT_PARAMS,
      travelStyles: ['beach'],
    })
    expect(result.passed.map((d) => d.id)).toContain('malaga')
    expect(result.passed.map((d) => d.id)).not.toContain('paris')
    expect(result.passed.map((d) => d.id)).not.toContain('new-york')
  })

  it('tracks destinations removed by the style filter', () => {
    const result = filterDestinations([PARIS, MALAGA], {
      ...DEFAULT_PARAMS,
      travelStyles: ['beach'],
    })
    expect(result.removedByStyle.map((d) => d.id)).toEqual(['paris'])
  })

  it('keeps all destinations when travelStyles is undefined', () => {
    const result = filterDestinations(ALL, {
      ...DEFAULT_PARAMS,
      travelStyles: undefined,
    })
    expect(result.passed).toHaveLength(ALL.length)
    expect(result.removedByStyle).toHaveLength(0)
  })

  it('keeps all destinations when travelStyles is an empty array', () => {
    const result = filterDestinations(ALL, {
      ...DEFAULT_PARAMS,
      travelStyles: [],
    })
    expect(result.passed).toHaveLength(ALL.length)
    expect(result.removedByStyle).toHaveLength(0)
  })

  it('keeps destinations matching any of multiple requested styles', () => {
    const result = filterDestinations(ALL, {
      ...DEFAULT_PARAMS,
      travelStyles: ['beach', 'culture'],
    })
    // Paris: city+culture ✓, New York: city ✗, Tokyo: city+culture ✓, Malaga: beach ✓
    const passedIds = result.passed.map((d) => d.id)
    expect(passedIds).toContain('paris')
    expect(passedIds).toContain('tokyo')
    expect(passedIds).toContain('malaga')
    expect(passedIds).not.toContain('new-york')
  })

  it('style filter runs only on destinations that passed distance + budget', () => {
    // Restrict distance so New York and Tokyo are removed first
    const result = filterDestinations(ALL, {
      ...DEFAULT_PARAMS,
      maxFlightHours: 3.25,
      travelStyles: ['beach'],
    })
    // New York and Tokyo should only appear in removedByFlightTime
    expect(result.removedByFlightTime.map((d) => d.id)).toContain('new-york')
    expect(result.removedByStyle.map((d) => d.id)).not.toContain('new-york')
  })

  // ── combined filters ────────────────────────────────────────────────────────

  it('applies all three filters in sequence', () => {
    // Distance: Tokyo (~9 560 km) passes maxFlightHours 10 000; New York (~5 570 km) passes.
    // Budget (7n/2pax): Paris ~730, Malaga ~885, New York ~1825, Tokyo ~2340.
    //   → maxBudgetPerPerson 1200 removes New York and Tokyo; Paris and Malaga pass.
    // Style ['city']: Paris (city+culture) passes; Malaga (beach only) → removedByStyle.
    const result = filterDestinations(ALL, {
      origin: LONDON,
      maxFlightHours: 13,
      maxBudgetPerPerson: 1200,
      nights: 7,
      groupSize: 2,
      travelStyles: ['city'],
    })
    expect(result.passed.map((d) => d.id)).toContain('paris')
    expect(result.removedByBudget.map((d) => d.id)).toContain('new-york')
    expect(result.removedByStyle.map((d) => d.id)).toContain('malaga')
  })

  it('returns empty passed list when nothing matches', () => {
    const result = filterDestinations(ALL, {
      ...DEFAULT_PARAMS,
      maxBudgetPerPerson: 0,
    })
    expect(result.passed).toHaveLength(0)
  })

  // ── groupSize and nights affect budget ──────────────────────────────────────

  it('reflects higher group size in per-person cost calculation', () => {
    // With 1 person Paris cost = (100×1 + 80×7 + 50×1×7) / 1 = 100+560+350 = 1010
    // With 2 people = (100×2 + 80×7 + 50×2×7) / 2 = (200+560+700)/2 = 730
    const solo = filterDestinations([PARIS], {
      ...DEFAULT_PARAMS,
      groupSize: 1,
      maxBudgetPerPerson: 1100, // 1010 per-person for 1 pax, so 1100 passes
    })
    expect(solo.passed.map((d) => d.id)).toContain('paris')

    const couple = filterDestinations([PARIS], {
      ...DEFAULT_PARAMS,
      groupSize: 2,
      maxBudgetPerPerson: 700, // below the 730 per-person for 2pax
    })
    expect(couple.passed).toHaveLength(0)
  })

  it('reflects longer trip duration in per-person cost', () => {
    // For 1 night Paris (1pax): 100 + 80 + 50 = 230 → well within 500
    const shortTrip = filterDestinations([PARIS], {
      ...DEFAULT_PARAMS,
      nights: 1,
      groupSize: 1,
      maxBudgetPerPerson: 500,
    })
    expect(shortTrip.passed).toHaveLength(1)

    // For 20 nights (1pax): 100 + 80×20 + 50×20 = 100+1600+1000 = 2700 → exceeds 500
    const longTrip = filterDestinations([PARIS], {
      ...DEFAULT_PARAMS,
      nights: 20,
      groupSize: 1,
      maxBudgetPerPerson: 500,
    })
    expect(longTrip.passed).toHaveLength(0)
    expect(longTrip.removedByBudget).toHaveLength(1)
  })
})

describe('direct flights only', () => {
  // London → Doha → Kathmandu: ~9h 40m in a straight line, ~14h with the detour and layover.
  const KATHMANDU = makeDestination({
    id: 'kathmandu',
    coordinates: { lat: 27.6966, lng: 85.3591 },
    via: ['DOH'],
  })
  const PARAMS: FilterParams = {
    origin: LONDON,
    maxBudgetPerPerson: 100000,
    maxFlightHours: 30,
    nights: 7,
    groupSize: 2,
  }
  const search = (overrides: Partial<FilterParams>) =>
    filterDestinations([PARIS, KATHMANDU], { ...PARAMS, ...overrides })

  it.each([undefined, true])('leaves out one-stop destinations when directOnly is %s', (value) => {
    const result = search({ directOnly: value })
    expect(result.passed).toEqual([PARIS])
    expect(result.removedByConnection).toEqual([KATHMANDU])
  })

  it('includes one-stop destinations when turned off', () => {
    const result = search({ directOnly: false })
    expect(result.passed).toEqual([PARIS, KATHMANDU])
    expect(result.removedByConnection).toEqual([])
  })

  it('counts the detour and layover towards the flight-time limit', () => {
    expect(search({ directOnly: false, maxFlightHours: 12 }).removedByFlightTime).toEqual([
      KATHMANDU,
    ])
    expect(search({ directOnly: false, maxFlightHours: 15 }).passed).toContain(KATHMANDU)
  })
})
