import { describe, it, expect } from 'vitest'
import { calculateDistance, pickBestHub } from '../../scripts/connecting-hub-matching.mjs'

const LONDON = { lat: 51.5072, lng: -0.1276 }
const DOHA = { lat: 25.2731, lng: 51.608 }
const DUBAI = { lat: 25.2532, lng: 55.3657 }
const KATHMANDU = { lat: 27.7172, lng: 85.324 }

describe('calculateDistance', () => {
  it('returns 0 for identical coordinates', () => {
    expect(calculateDistance(LONDON, LONDON)).toBe(0)
  })

  it('returns the great-circle distance between two coordinates', () => {
    // London–Doha is roughly 5200km.
    expect(calculateDistance(LONDON, DOHA)).toBeGreaterThan(5000)
    expect(calculateDistance(LONDON, DOHA)).toBeLessThan(5400)
  })
})

describe('pickBestHub', () => {
  it('returns null when no hub serves the place', () => {
    expect(pickBestHub([], { DOH: { coordinates: DOHA } }, LONDON, KATHMANDU)).toBeNull()
  })

  it('returns the only candidate hub', () => {
    expect(pickBestHub(['DOH'], { DOH: { coordinates: DOHA } }, LONDON, KATHMANDU)).toBe('DOH')
  })

  it('picks the hub with the shortest total origin→hub→place distance', () => {
    // Kathmandu is reachable via both Doha and Dubai; Dubai's shorter hub→Kathmandu leg wins
    // out over Doha's shorter London→hub leg.
    const hubCoordinatesByCode = { DOH: { coordinates: DOHA }, DXB: { coordinates: DUBAI } }
    expect(pickBestHub(['DOH', 'DXB'], hubCoordinatesByCode, LONDON, KATHMANDU)).toBe('DXB')
    expect(pickBestHub(['DXB', 'DOH'], hubCoordinatesByCode, LONDON, KATHMANDU)).toBe('DXB')
  })

  it('ignores a hub code missing from hubCoordinatesByCode', () => {
    expect(pickBestHub(['XXX', 'DXB'], { DXB: { coordinates: DUBAI } }, LONDON, KATHMANDU)).toBe(
      'DXB'
    )
  })
})
