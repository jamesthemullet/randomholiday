import { describe, it, expect } from 'vitest'
import { countrySlug, mapAlertStatus, slugify } from '../../scripts/travel-advisory-mapping.mjs'

describe('slugify', () => {
  it('kebab-cases a plain country name', () => {
    expect(slugify('Czech Republic')).toBe('czech-republic')
  })
})

describe('countrySlug', () => {
  it('overrides the known mismatches between Wikidata names and GOV.UK slugs', () => {
    expect(countrySlug("People's Republic of China")).toBe('china')
    expect(countrySlug('Czech Republic')).toBe('czechia')
    expect(countrySlug('Saint Kitts and Nevis')).toBe('st-kitts-and-nevis')
    expect(countrySlug('Saint Lucia')).toBe('st-lucia')
    expect(countrySlug('Saint Vincent and the Grenadines')).toBe('st-vincent-and-the-grenadines')
    expect(countrySlug('The Bahamas')).toBe('the-bahamas')
    expect(countrySlug('The Gambia')).toBe('the-gambia')
    expect(countrySlug('United States')).toBe('usa')
  })

  it('falls back to a plain slug for everything else', () => {
    expect(countrySlug('France')).toBe('france')
    expect(countrySlug('South Africa')).toBe('south-africa')
  })
})

describe('mapAlertStatus', () => {
  it('treats an empty or missing alert_status as ok', () => {
    expect(mapAlertStatus([])).toBe('ok')
    expect(mapAlertStatus(undefined)).toBe('ok')
  })

  it('treats a whole-country code as exclude', () => {
    expect(mapAlertStatus(['avoid_all_but_essential_travel_to_whole_country'])).toBe('exclude')
    expect(mapAlertStatus(['avoid_all_travel_to_whole_country'])).toBe('exclude')
  })

  it('treats a regional code as warn', () => {
    expect(mapAlertStatus(['avoid_all_but_essential_travel_to_parts'])).toBe('warn')
    expect(mapAlertStatus(['avoid_all_travel_to_parts'])).toBe('warn')
  })

  it('treats an unrecognised code as warn rather than silently dropping it', () => {
    expect(mapAlertStatus(['some_future_fcdo_code'])).toBe('warn')
  })
})
