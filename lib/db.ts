import 'server-only'
import { getCloudflareContext } from '@opennextjs/cloudflare'

/**
 * Returns the `DB` binding from wrangler.jsonc (schema changes live in
 * migrations/). Returns null instead of throwing outside the Cloudflare
 * Workers runtime — e.g. `next dev` without `initOpenNextCloudflareForDev`,
 * or a Node test process — so callers can fall back to a "not configured"
 * response the same way getStripeClient does.
 */
export function getDb(): D1Database | null {
  try {
    return getCloudflareContext().env.DB ?? null
  } catch {
    return null
  }
}
