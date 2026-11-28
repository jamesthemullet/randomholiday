// Pure helpers for scripts/fetch-travel-advisories.mjs, split out so they can be unit tested
// without pulling in that script's filesystem/network side effects.

// GOV.UK's foreign-travel-advice slug doesn't always match a plain kebab-case of the country
// name sourced from Wikidata for destination-facts.json.
const SLUG_OVERRIDES = {
  "People's Republic of China": 'china',
  'The Gambia': 'gambia',
  'The Bahamas': 'bahamas',
  'United States': 'usa',
}

export function slugify(text) {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
}

export function countrySlug(country) {
  return SLUG_OVERRIDES[country] ?? slugify(country)
}

/**
 * Maps a GOV.UK foreign-travel-advice page's `details.alert_status` codes to our three-state
 * status (ROADMAP.md feature 9's table). An empty/missing list means no warning (`ok`). Any
 * code naming the whole country means `exclude`; anything else recognised (regional codes,
 * `hostile_environment`) means `warn`. An unrecognised code also means `warn` rather than `ok`,
 * so a new FCDO status never silently disappears.
 */
export function mapAlertStatus(alertStatus) {
  if (!Array.isArray(alertStatus) || alertStatus.length === 0) return 'ok'
  return alertStatus.some((code) => code.includes('whole_country')) ? 'exclude' : 'warn'
}
