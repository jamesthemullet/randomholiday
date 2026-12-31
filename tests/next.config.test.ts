import { describe, it, expect } from 'vitest'
import nextConfig from '../next.config.mjs'

describe('next.config redirects', () => {
  it('permanently redirects the retired /discover page to the homepage form', async () => {
    if (!nextConfig.redirects) throw new Error('nextConfig.redirects is not defined')
    const rules = await nextConfig.redirects()

    expect(rules).toContainEqual({ source: '/discover', destination: '/', permanent: true })
  })

  it('permanently redirects destination pages whose id changed to their generated id', async () => {
    if (!nextConfig.redirects) throw new Error('nextConfig.redirects is not defined')
    const rules = await nextConfig.redirects()

    expect(rules).toContainEqual({
      source: '/destination/new-york-usa',
      destination: '/destination/new-york-united-states',
      permanent: true,
    })
    const { pickableDestinations } = await import('@/lib/catalogue')
    const pickableIds = new Set(pickableDestinations.map((d) => d.id))
    rules
      .filter((rule) => rule.source.startsWith('/destination/'))
      .forEach((rule) => {
        expect(pickableIds.has(rule.destination.replace('/destination/', ''))).toBe(true)
      })
  })
})

describe('next.config headers', () => {
  it('keeps every route out of search results until launch', async () => {
    if (!nextConfig.headers) throw new Error('nextConfig.headers is not defined')
    const rules = await nextConfig.headers()

    expect(rules[0].source).toBe('/:path*')
    expect(rules[0].headers).toContainEqual({ key: 'X-Robots-Tag', value: 'noindex' })
  })

  it('applies baseline security headers to every route', async () => {
    if (!nextConfig.headers) throw new Error('nextConfig.headers is not defined')
    const rules = await nextConfig.headers()

    expect(rules).toHaveLength(1)
    expect(rules[0].source).toBe('/:path*')

    const headerMap = Object.fromEntries(rules[0].headers.map(({ key, value }) => [key, value]))

    expect(headerMap['X-Content-Type-Options']).toBe('nosniff')
    expect(headerMap['X-Frame-Options']).toBe('DENY')
    expect(headerMap['Referrer-Policy']).toBe('strict-origin-when-cross-origin')
    expect(headerMap['Permissions-Policy']).toBe('camera=(), microphone=(), geolocation=()')
    expect(headerMap['Strict-Transport-Security']).toBe(
      'max-age=63072000; includeSubDomains; preload'
    )
    expect(headerMap['Content-Security-Policy-Report-Only']).toBe(
      [
        "default-src 'self'",
        "script-src 'self' 'unsafe-inline'",
        "style-src 'self' 'unsafe-inline'",
        "img-src 'self' data: blob:",
        "font-src 'self' data:",
        "connect-src 'self'",
        "frame-ancestors 'self'",
        "base-uri 'self'",
        "form-action 'self'",
      ].join('; ')
    )
  })
})
