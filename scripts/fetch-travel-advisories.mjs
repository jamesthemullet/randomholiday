// Fetches each route-data country's current FCDO advisory status from the GOV.UK content API
// and writes lib/data/travel-advisories.json, keyed by country name. This is the country-level
// baseline; lib/data/safety-overrides.json stays the hand-seeded source of truth for per-city
// overrides, since FCDO advice is regional (ROADMAP.md feature 9). Merging the two into the
// filter is a later step.
//
// NOTE: the exact shape of a GOV.UK content-api response (`details.alert_status` below) hasn't
// been checked against a live response from inside this script's development environment — the
// ROADMAP step asks for that check, and it still needs doing against a real response before this
// is relied on. `main()` degrades to writing nothing for a country rather than crashing if the
// shape doesn't match, so a wrong assumption here is visible (empty/short output, logged
// warnings) rather than silently corrupting lib/data/travel-advisories.json.
//
// Usage: yarn data:advisories

/* eslint-disable no-console -- a CLI script that reports its progress */

import { readFile, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { countrySlug, keepDateIfUnchanged, mapAlertStatus } from './travel-advisory-mapping.mjs'

const FACTS_INPUT = fileURLToPath(new URL('../lib/data/destination-facts.json', import.meta.url))
const OUTPUT = fileURLToPath(new URL('../lib/data/travel-advisories.json', import.meta.url))
const USER_AGENT =
  'RandomHolidayTravelAdvisorySync/0.1 (https://github.com/jamesthemullet/randomholiday)'
const SOURCE = 'gov.uk'

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

async function fetchAdvisory(slug, attempt = 1) {
  await sleep(300)
  const response = await fetch(`https://www.gov.uk/api/content/foreign-travel-advice/${slug}`, {
    headers: { 'User-Agent': USER_AGENT },
  })
  if (response.status === 404) return null
  if (response.status === 429 && attempt < 5) {
    await sleep(5000 * attempt)
    return fetchAdvisory(slug, attempt + 1)
  }
  if (!response.ok) throw new Error(`${response.status} for ${slug}`)
  return response.json()
}

async function main() {
  const facts = JSON.parse(await readFile(FACTS_INPUT, 'utf8'))
  const previous = JSON.parse(await readFile(OUTPUT, 'utf8'))
  const countries = [...new Set(facts.map((fact) => fact.country))].sort()

  const advisories = {}
  const notFound = []
  const unexpectedShape = []
  const failed = []
  for (const country of countries) {
    const slug = countrySlug(country)
    try {
      const content = await fetchAdvisory(slug)
      if (!content) {
        notFound.push(`${country} (${slug})`)
        continue
      }
      const alertStatus = content.details?.alert_status
      if (!Array.isArray(alertStatus)) {
        unexpectedShape.push(country)
        continue
      }
      advisories[country] = keepDateIfUnchanged(previous[country], {
        status: mapAlertStatus(alertStatus),
        alertStatus,
        countrySlug: slug,
        source: SOURCE,
        fetchedAt: new Date().toISOString().slice(0, 10),
      })
    } catch (error) {
      failed.push(`${country}: ${error.message}`)
    }
  }

  const sorted = Object.fromEntries(
    Object.entries(advisories).sort(([a], [b]) => a.localeCompare(b))
  )
  await writeFile(OUTPUT, JSON.stringify(sorted, null, 2) + '\n')
  console.log(`${Object.keys(sorted).length}/${countries.length} countries written to ${OUTPUT}`)
  if (notFound.length) console.log(`No FCDO page found (check slug): ${notFound.join(', ')}`)
  if (unexpectedShape.length)
    console.log(
      `Unexpected response shape, no "details.alert_status": ${unexpectedShape.join(', ')}`
    )
  if (failed.length) console.log(`Failed: ${failed.join(', ')}`)
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
