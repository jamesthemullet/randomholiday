import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import {
  listSavedTrips,
  saveTrip,
  removeSavedTrip,
  isTripSaved,
  type SavedTrip,
} from '@/lib/savedTrips'
import { encodeShareableResult, type ShareableResult } from '@/lib/shareableResult'

const result: ShareableResult = {
  destinationId: 'lisbon-portugal',
  originId: 'london',
  maxBudgetPerPerson: 800,
  maxFlightHours: 4,
  nights: 5,
  groupSize: 2,
}

const otherResult: ShareableResult = {
  ...result,
  destinationId: 'rome-italy',
}

beforeEach(() => {
  window.localStorage.clear()
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('listSavedTrips', () => {
  it('returns an empty list when nothing is saved', () => {
    expect(listSavedTrips()).toEqual([])
  })

  it('returns an empty list when the stored value is not valid JSON', () => {
    window.localStorage.setItem('randomholiday:saved-trips', 'not-json')
    expect(listSavedTrips()).toEqual([])
  })

  it('returns an empty list when the stored value is not an array', () => {
    window.localStorage.setItem('randomholiday:saved-trips', JSON.stringify({ foo: 'bar' }))
    expect(listSavedTrips()).toEqual([])
  })

  it('filters out malformed entries', () => {
    const valid = saveTrip(result)
    window.localStorage.setItem(
      'randomholiday:saved-trips',
      JSON.stringify([valid, { id: 'missing-fields' }, null, 'not-an-object'])
    )
    expect(listSavedTrips()).toEqual([valid])
  })

  it('returns an empty list when localStorage throws', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('storage disabled')
    })
    expect(listSavedTrips()).toEqual([])
  })
})

describe('saveTrip', () => {
  it('saves a new trip keyed by its encoded query string', () => {
    const trip = saveTrip(result, '2026-01-01T00:00:00.000Z')
    expect(trip).toEqual<SavedTrip>({
      id: encodeShareableResult(result),
      destinationId: result.destinationId,
      encodedResult: encodeShareableResult(result),
      savedAt: '2026-01-01T00:00:00.000Z',
    })
    expect(listSavedTrips()).toEqual([trip])
  })

  it('defaults savedAt to the current time', () => {
    vi.setSystemTime(new Date('2026-06-15T12:00:00.000Z'))
    const trip = saveTrip(result)
    expect(trip.savedAt).toBe('2026-06-15T12:00:00.000Z')
    vi.useRealTimers()
  })

  it('returns the existing entry instead of duplicating an already-saved trip', () => {
    const first = saveTrip(result, '2026-01-01T00:00:00.000Z')
    const second = saveTrip(result, '2026-02-02T00:00:00.000Z')
    expect(second).toEqual(first)
    expect(listSavedTrips()).toHaveLength(1)
  })

  it('appends alongside other saved trips', () => {
    saveTrip(result)
    saveTrip(otherResult)
    expect(listSavedTrips()).toHaveLength(2)
  })

  it('silently drops the save when localStorage throws on write', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota exceeded')
    })
    expect(() => saveTrip(result)).not.toThrow()
    expect(listSavedTrips()).toEqual([])
  })
})

describe('isTripSaved', () => {
  it('is false for a result that has not been saved', () => {
    expect(isTripSaved(result)).toBe(false)
  })

  it('is true for a result that has been saved', () => {
    saveTrip(result)
    expect(isTripSaved(result)).toBe(true)
  })
})

describe('removeSavedTrip', () => {
  it('removes a saved trip by id', () => {
    const trip = saveTrip(result)
    saveTrip(otherResult)
    removeSavedTrip(trip.id)
    expect(listSavedTrips()).toEqual([saveTrip(otherResult)])
  })

  it('is a no-op when the id is not found', () => {
    saveTrip(result)
    removeSavedTrip('does-not-exist')
    expect(listSavedTrips()).toHaveLength(1)
  })
})
