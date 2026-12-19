// Pure helpers for scripts/fetch-route-destinations.mjs's connecting-wishlist handling
// (ROADMAP.md feature 10), split out so they can be unit tested without pulling in that
// script's filesystem/network side effects.

const EARTH_RADIUS_KM = 6371

function toRadians(degrees) {
  return (degrees * Math.PI) / 180
}

/** Great-circle distance between two coordinates in kilometres (Haversine formula). */
export function calculateDistance(from, to) {
  const dLat = toRadians(to.lat - from.lat)
  const dLng = toRadians(to.lng - from.lng)

  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRadians(from.lat)) *
      Math.cos(toRadians(to.lat)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2)

  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))

  return EARTH_RADIUS_KM * c
}

/**
 * Among the hub codes that fly to a wishlist place directly, picks the one with the shortest
 * total distance: origin→hub plus hub→place. A hub code with no entry in `hubCoordinatesByCode`
 * is ignored rather than throwing, since `lib/data/hubs.json` is hand-seeded and may lag the
 * hub table in ROADMAP.md. Returns `null` when no hub code resolves.
 */
export function pickBestHub(
  hubCodesServing,
  hubCoordinatesByCode,
  originCoordinates,
  placeCoordinates
) {
  let best = null
  for (const code of hubCodesServing) {
    const hub = hubCoordinatesByCode[code]
    if (!hub) continue
    const distance =
      calculateDistance(originCoordinates, hub.coordinates) +
      calculateDistance(hub.coordinates, placeCoordinates)
    if (!best || distance < best.distance) best = { code, distance }
  }
  return best?.code ?? null
}
