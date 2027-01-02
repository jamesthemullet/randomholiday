import { describe, it, expect, vi } from 'vitest'

const { getCloudflareContext } = vi.hoisted(() => ({ getCloudflareContext: vi.fn() }))

vi.mock('@opennextjs/cloudflare', () => ({ getCloudflareContext }))

describe('getDb', () => {
  it('returns null when getCloudflareContext throws (not on the Workers runtime)', async () => {
    getCloudflareContext.mockImplementation(() => {
      throw new Error('getCloudflareContext called outside of a Workers context')
    })
    const { getDb } = await import('@/lib/db')

    expect(getDb()).toBeNull()
  })

  it('returns null when the DB binding is not configured', async () => {
    getCloudflareContext.mockReturnValue({ env: {} })
    const { getDb } = await import('@/lib/db')

    expect(getDb()).toBeNull()
  })

  it('returns the D1 database when the DB binding is present', async () => {
    const db = {} as D1Database
    getCloudflareContext.mockReturnValue({ env: { DB: db } })
    const { getDb } = await import('@/lib/db')

    expect(getDb()).toBe(db)
  })
})
