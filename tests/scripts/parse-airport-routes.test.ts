import { describe, it, expect } from 'vitest'
import { parseAirportRoutes } from '../../scripts/parse-airport-routes.mjs'

const ROW =
  "| [[Thai Airways]] | [[Siem Reap Airport|Siem Reap]], '''Seasonal:''' [[Paro Airport|Paro]]"
const EXPECTED = [
  { name: 'Siem Reap', article: 'Siem Reap Airport', airline: 'Thai Airways', seasonal: false },
  { name: 'Paro', article: 'Paro Airport', airline: 'Thai Airways', seasonal: true },
]

describe('parseAirportRoutes', () => {
  it.each([
    ['==Airlines and destinations==', 'Airport destination list'],
    ['== Airlines and destinations ==', 'Airport destination list'],
    ['==Airlines and destinations==', 'Airport-dest-list'],
  ])('reads the table under "%s" using {{%s}}', (heading, template) => {
    expect(parseAirportRoutes(`Intro\n${heading}\n{{${template}\n${ROW}\n}}`)).toEqual(EXPECTED)
  })

  it.each(['===Cargo===', '=== Cargo ==='])('leaves out freight routes under "%s"', (cargo) => {
    const page = `==Airlines and destinations==\n{{Airport-dest-list\n${ROW}\n}}\n${cargo}\n{{Airport-dest-list\n| [[FedEx]] | [[Memphis Airport|Memphis]]\n}}`
    expect(parseAirportRoutes(page)).toEqual(EXPECTED)
  })

  it('ignores a references column and named parameters', () => {
    const page = `==Airlines and destinations==\n{{Airport destination list | 3rdcoltitle = Refs\n${ROW} | <ref>{{Cite web|title=A}}</ref>\n${ROW} | <ref name="b" />\n}}`
    expect(parseAirportRoutes(page)).toEqual([...EXPECTED, ...EXPECTED])
  })

  it('steps over a third column that holds text or is empty', () => {
    const page = `==Airlines and destinations==\n{{Airport destination list | 3rdcoltitle = Refs\n${ROW} | See [[Thai Airways]]\n${ROW} |\n${ROW} | <ref name="b" />\n}}`
    expect(parseAirportRoutes(page)).toEqual([...EXPECTED, ...EXPECTED, ...EXPECTED])
  })

  it('throws when the page has no routes section', () => {
    expect(() => parseAirportRoutes('==History==')).toThrow('Airlines and destinations')
  })
})
