import type { Coordinates, Destination } from './types'
import { calculateDistance } from './distanceCalculator'
import { getHub, type HubCode } from './hubs'

/** Taxi, climb and descent on every flight, in hours. */
export const FLIGHT_OVERHEAD_HOURS = 0.5
/** Typical airliner cruising speed over the ground, in km/h. */
export const CRUISE_SPEED_KMH = 800
/** Time added per stop on a connecting route: the layover, not just taxi/climb/descent. */
export const LAYOVER_HOURS = 2.5

/** The "Anywhere" limit: longer than any flight on Earth (the antipodes are ~25.5h away). */
export const ANYWHERE_FLIGHT_HOURS = 30
/** The limits offered in the search form, shortest first. */
export const FLIGHT_TIME_OPTIONS = [3, 4, 5, 6, 7, 8, 10, 12, ANYWHERE_FLIGHT_HOURS] as const
export const DEFAULT_MAX_FLIGHT_HOURS = 12

/** Estimated time in the air for a direct flight covering `distanceKm` of great-circle distance. */
export function flightHoursForDistance(distanceKm: number): number {
  return FLIGHT_OVERHEAD_HOURS + distanceKm / CRUISE_SPEED_KMH
}

/**
 * Total distance of a trip's legs: origin → each hub in order → destination. Equal to the
 * great-circle distance for a direct trip (no hubs), and always at least as long as it for a
 * connecting one, since a detour through a hub is never shorter than flying straight there.
 */
export function totalLegDistanceKm(
  origin: Coordinates,
  destination: Coordinates,
  viaHubs: Coordinates[] = []
): number {
  const legs = [origin, ...viaHubs, destination]
  let total = 0
  for (let i = 0; i + 1 < legs.length; i++) total += calculateDistance(legs[i], legs[i + 1])
  return total
}

/**
 * Estimated flight time from origin to destination, optionally via one or more hubs (ROADMAP.md
 * feature 10). A direct trip (no hubs, the default) behaves exactly as before: the great-circle
 * distance's flight time. A connecting trip sums each leg's flight time and adds `LAYOVER_HOURS`
 * per stop.
 */
export function estimateFlightHours(
  origin: Coordinates,
  destination: Coordinates,
  viaHubs: Coordinates[] = []
): number {
  const legsHours = flightHoursForDistance(totalLegDistanceKm(origin, destination, viaHubs))
  return legsHours + viaHubs.length * LAYOVER_HOURS
}

/** Coordinates of each hub code, leaving out any with no entry in `lib/data/hubs.json`. */
function getHubCoordinates(via: HubCode[] = []): Coordinates[] {
  return via
    .map((code) => getHub(code)?.coordinates)
    .filter((coordinates): coordinates is Coordinates => coordinates !== undefined)
}

/** Distance flown to a destination, including the detour through its hub when it has one. */
export function tripDistanceKm(
  origin: Coordinates,
  { coordinates, via }: Pick<Destination, 'coordinates' | 'via'>
): number {
  return totalLegDistanceKm(origin, coordinates, getHubCoordinates(via))
}

/** Estimated flight time to a destination, including the detour and layover when it has a stop. */
export function tripFlightHours(
  origin: Coordinates,
  { coordinates, via }: Pick<Destination, 'coordinates' | 'via'>
): number {
  return estimateFlightHours(origin, coordinates, getHubCoordinates(via))
}

/** "~2h 10m", rounded to the nearest 5 minutes. */
export function formatFlightTime(hours: number): string {
  const totalMinutes = Math.max(5, Math.round((hours * 60) / 5) * 5)
  const h = Math.floor(totalMinutes / 60)
  const m = totalMinutes % 60
  if (h === 0) return `~${m}m`
  return m === 0 ? `~${h}h` : `~${h}h ${m}m`
}

/** The form's label for a flight-time limit. */
export function formatFlightTimeLimit(hours: number): string {
  return hours >= ANYWHERE_FLIGHT_HOURS ? 'Anywhere' : `Up to ${hours}h`
}

/** The form option a limit falls under: the shortest option at least as long as `hours`. */
export function nearestFlightTimeOption(hours: number): number {
  return FLIGHT_TIME_OPTIONS.find((option) => option >= hours) ?? ANYWHERE_FLIGHT_HOURS
}

/**
 * "~2h 10m" for a direct route, or "~19h · 1 stop via Doha" for one through one or more hubs
 * (ROADMAP.md feature 10's one-stop destinations). A hub code with no entry in `lib/data/hubs.json`
 * still counts as a stop, shown by its code rather than dropped.
 */
export function describeFlightTime(
  origin: Coordinates,
  destination: Coordinates,
  via: HubCode[] = []
): string {
  const time = formatFlightTime(tripFlightHours(origin, { coordinates: destination, via }))
  if (via.length === 0) return time

  const hubNames = via.map((code) => getHub(code)?.name ?? code).join(', ')
  const stopWord = via.length === 1 ? 'stop' : 'stops'
  return `${time} · ${via.length} ${stopWord} via ${hubNames}`
}
