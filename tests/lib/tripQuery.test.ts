import { describe, it, expect } from 'vitest'
import {
  buildResultsQuery,
  getDefaultTripQuery,
  getMonthOptions,
  getNextMonth,
  parseDirectOnly,
  parseTripQuery,
  type TripQuery,
} from '@/lib/tripQuery'
import type { DepartureCity } from '@/lib/departureCities'

const london: DepartureCity = {
  id: 'london-uk',
  name: 'London',
  country: 'United Kingdom',
  coordinates: { lat: 51.5072, lng: -0.1276 },
}

const trip: TripQuery = {
  city: london,
  budget: 1500,
  month: 6,
  nights: 7,
  travelStyles: ['beach', 'city'],
  maxFlightHours: 12,
  directOnly: false,
  groupSize: 2,
}

describe('getMonthOptions', () => {
  it('returns all twelve months with 1-indexed values', () => {
    const options = getMonthOptions()
    expect(options).toHaveLength(12)
    expect(options[0]).toEqual({ value: '1', label: 'January' })
    expect(options[11]).toEqual({ value: '12', label: 'December' })
  })
})

describe('getNextMonth', () => {
  it('returns the following month', () => {
    expect(getNextMonth(new Date(2026, 9, 17))).toBe(11)
  })

  it('wraps December round to January', () => {
    expect(getNextMonth(new Date(2026, 11, 5))).toBe(1)
  })
})

describe('getDefaultTripQuery', () => {
  it('defaults to a week for two from London next month, with any style', () => {
    expect(getDefaultTripQuery(new Date(2026, 9, 17))).toEqual({
      city: london,
      budget: 1500,
      month: 11,
      nights: 7,
      travelStyles: [],
      maxFlightHours: 12,
      directOnly: true,
      groupSize: 2,
    })
  })
})

describe('buildResultsQuery', () => {
  it('includes styles when travel styles are selected', () => {
    const params = new URLSearchParams(buildResultsQuery(trip))
    expect(params.get('originId')).toBe('london-uk')
    expect(params.get('budget')).toBe('1500')
    expect(params.get('hours')).toBe('12')
    expect(params.get('nights')).toBe('7')
    expect(params.get('groupSize')).toBe('2')
    expect(params.get('month')).toBe('6')
    expect(params.get('styles')).toBe('beach,city')
  })

  it('only writes the direct flights setting when it is off', () => {
    const query = (directOnly: boolean) =>
      new URLSearchParams(buildResultsQuery({ ...trip, directOnly }))
    expect(query(true).has('direct')).toBe(false)
    expect(query(false).get('direct')).toBe('0')
  })

  it('omits styles when no travel styles are selected', () => {
    const params = new URLSearchParams(buildResultsQuery({ ...trip, travelStyles: [] }))
    expect(params.has('styles')).toBe(false)
  })
})

describe('parseDirectOnly', () => {
  it.each([
    ['', true],
    ['direct=1', true],
    ['direct=nonsense', true],
    ['direct=0', false],
  ])('reads "%s" as %s', (query, expected) => {
    expect(parseDirectOnly(new URLSearchParams(query))).toBe(expected)
  })
})

describe('parseTripQuery', () => {
  it('round-trips a query built by buildResultsQuery', () => {
    const values = parseTripQuery(new URLSearchParams(buildResultsQuery(trip)))
    expect(values).toEqual({ ...trip, city: expect.objectContaining({ id: 'london-uk' }) })
  })

  it('returns no values for an empty query', () => {
    expect(parseTripQuery(new URLSearchParams())).toEqual({})
  })

  it('drops unknown cities, non-numeric, non-positive and out-of-range values', () => {
    const values = parseTripQuery(
      new URLSearchParams({
        originId: 'atlantis',
        budget: 'lots',
        month: '13',
        nights: '0',
        hours: '-5',
        groupSize: 'NaN',
      })
    )
    expect(values).toEqual({})
  })

  it('reads the older distance param as the equivalent flight time', () => {
    // 0.5h + 8,000 km at 800 km/h, so links made before the switch keep their results.
    expect(parseTripQuery(new URLSearchParams({ distance: '8000' })).maxFlightHours).toBe(10.5)
  })

  it('prefers hours over the older distance param', () => {
    const values = parseTripQuery(new URLSearchParams({ hours: '5', distance: '8000' }))
    expect(values.maxFlightHours).toBe(5)
  })

  it('drops a known city that has no route data yet', () => {
    expect(parseTripQuery(new URLSearchParams({ originId: 'paris-france' })).city).toBeUndefined()
  })

  it('rejects a fractional month', () => {
    expect(parseTripQuery(new URLSearchParams({ month: '6.5' })).month).toBeUndefined()
  })

  it('keeps only valid travel styles', () => {
    const values = parseTripQuery(new URLSearchParams({ styles: 'beach,space,culture' }))
    expect(values.travelStyles).toEqual(['beach', 'culture'])
  })

  it('omits travel styles when none are valid', () => {
    const values = parseTripQuery(new URLSearchParams({ styles: 'space' }))
    expect(values.travelStyles).toBeUndefined()
  })
})
