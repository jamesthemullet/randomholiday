import { encodeShareableResult, type ShareableResult } from './shareableResult'

const STORAGE_KEY = 'randomholiday:saved-trips'

/** How many trips a free user may save before Pro's "Unlimited saved trips" gates further saves. */
export const FREE_SAVED_TRIPS_LIMIT = 5

export interface SavedTrip {
  /** Unique within storage; the trip's encoded query string, since that already identifies a unique destination + preferences combination. */
  id: string
  destinationId: string
  encodedResult: string
  savedAt: string
}

function isSavedTrip(value: unknown): value is SavedTrip {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as SavedTrip).id === 'string' &&
    typeof (value as SavedTrip).destinationId === 'string' &&
    typeof (value as SavedTrip).encodedResult === 'string' &&
    typeof (value as SavedTrip).savedAt === 'string'
  )
}

/**
 * Reads saved trips from `localStorage`. Returns an empty list on the
 * server, in storage-blocking private-browsing modes, or if the stored
 * value is missing or malformed — none of those have anything safe to
 * recover.
 */
export function listSavedTrips(): SavedTrip[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed.filter(isSavedTrip) : []
  } catch {
    return []
  }
}

function writeAll(trips: SavedTrip[]): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(trips))
  } catch {
    // Storage full, disabled, or unavailable — nothing more we can do for this save.
  }
}

/** Whether a result (by its encoded query string) is already saved. */
export function isTripSaved(result: ShareableResult): boolean {
  const encodedResult = encodeShareableResult(result)
  return listSavedTrips().some((trip) => trip.encodedResult === encodedResult)
}

/** Saves a result, or returns the existing entry if it's already saved. */
export function saveTrip(
  result: ShareableResult,
  savedAt: string = new Date().toISOString()
): SavedTrip {
  const encodedResult = encodeShareableResult(result)
  const trips = listSavedTrips()
  const existing = trips.find((trip) => trip.encodedResult === encodedResult)
  if (existing) return existing

  const trip: SavedTrip = {
    id: encodedResult,
    destinationId: result.destinationId,
    encodedResult,
    savedAt,
  }
  writeAll([...trips, trip])
  return trip
}

export function removeSavedTrip(id: string): void {
  writeAll(listSavedTrips().filter((trip) => trip.id !== id))
}
