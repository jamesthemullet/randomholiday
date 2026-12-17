import { describe, it, expect } from 'vitest'
import { metadata } from '@/app/saved-trips/page'

describe('saved trips page metadata', () => {
  it('excludes the page from search indexing', () => {
    expect(metadata.robots).toEqual({ index: false })
  })

  it('has its own title and description', () => {
    expect(metadata.title).toBe('Saved Trips — RandomHoliday')
    expect(metadata.description).toBe('Your saved holiday destination matches.')
  })
})
