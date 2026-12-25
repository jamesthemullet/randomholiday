// Reads the "Airlines and destinations" table out of an airport's Wikipedia page, for
// scripts/fetch-route-destinations.mjs. Split out so it can be unit tested without that script's
// filesystem/network side effects.

function stripRefsAndComments(text) {
  return text
    .replace(/<ref[^>/]*\/>/g, '')
    .replace(/<ref[^>]*>[\s\S]*?<\/ref>/g, '')
    .replace(/<!--[\s\S]*?-->/g, '')
}

/** Returns the bodies of every {{name ...}} template, honouring nested braces. */
function findTemplates(text, name) {
  const bodies = []
  let start = text.indexOf(`{{${name}`)
  while (start >= 0) {
    let depth = 0
    let i = start
    while (i < text.length) {
      if (text.startsWith('{{', i)) {
        depth++
        i += 2
      } else if (text.startsWith('}}', i)) {
        depth--
        i += 2
        if (depth === 0) break
      } else {
        i++
      }
    }
    bodies.push(text.slice(start + 2 + name.length, i - 2))
    start = text.indexOf(`{{${name}`, i)
  }
  return bodies
}

/**
 * Splits template parameters on top-level pipes (not those inside links or nested templates).
 * Empty parameters are kept, since a cell's position decides its column.
 */
function splitTopLevel(text) {
  const parts = []
  let depth = 0
  let current = ''
  for (let i = 0; i < text.length; i++) {
    const two = text.slice(i, i + 2)
    if (two === '{{' || two === '[[') {
      depth++
      current += two
      i++
    } else if (two === '}}' || two === ']]') {
      depth--
      current += two
      i++
    } else if (text[i] === '|' && depth === 0) {
      parts.push(current)
      current = ''
    } else {
      current += text[i]
    }
  }
  parts.push(current)
  return parts.map((part) => part.trim())
}

const LINK = /\[\[([^\]|]+)\|?([^\]]*)\]\]/g

// The route table's template, and the short alias many airport pages use for it.
const TABLE_TEMPLATES = ['Airport destination list', 'Airport-dest-list']

/** Returns route entries for one airport: { name, article, airline, seasonal } per destination link. */
export function parseAirportRoutes(wikitext) {
  // Headings may or may not have spaces inside the equals signs.
  const start = wikitext.search(/^==\s*Airlines and destinations\s*==/m)
  if (start < 0) throw new Error('No "Airlines and destinations" section')
  const fromStart = wikitext.slice(start)
  const cargo = fromStart.search(/^===\s*Cargo/m)
  const section = stripRefsAndComments(cargo > 0 ? fromStart.slice(0, cargo) : fromStart)

  const routes = []
  const tables = TABLE_TEMPLATES.flatMap((name) => findTemplates(section, name))
  for (const body of tables) {
    // Whatever precedes the first pipe isn't a cell, and nor are named parameters.
    const parameters = splitTopLevel(body).slice(1)
    const positional = parameters.filter((cell) => !/^[\w ]+=/.test(cell))
    // Some tables have a third column, usually references. It's usually empty once references are
    // stripped but can hold other text, so it has to be stepped over rather than ignored.
    const hasThirdColumn = parameters.some((cell) => /^3rdcoltitle\s*=/.test(cell))
    const columns = hasThirdColumn ? 3 : 2
    const cells = hasThirdColumn ? positional : positional.filter(Boolean)
    for (let i = 0; i + 1 < cells.length; i += columns) {
      const airline = [...cells[i].matchAll(LINK)].map((m) => m[2] || m[1])[0] ?? cells[i]
      // Bold labels split the cell into regular, "Seasonal:" and "Charter:" groups.
      const segments = cells[i + 1].split(/'''\s*([^']+?)\s*:?\s*'''/)
      const groups = [['regular', segments[0]]]
      for (let s = 1; s + 1 < segments.length; s += 2) groups.push([segments[s], segments[s + 1]])
      for (const [label, text] of groups) {
        const kind = label.toLowerCase()
        if (kind.includes('charter')) continue
        for (const match of text.matchAll(LINK)) {
          routes.push({
            name: (match[2] || match[1]).trim(),
            article: match[1].trim(),
            airline: airline.trim(),
            seasonal: kind !== 'regular',
          })
        }
      }
    }
  }
  return routes
}
