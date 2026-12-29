import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { TripActions } from '@/components/TripActions'
import { FREE_SAVED_TRIPS_LIMIT, saveTrip } from '@/lib/savedTrips'
import type { ShareableResult } from '@/lib/shareableResult'

const push = vi.fn()

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push }),
}))

const result: ShareableResult = {
  destinationId: 'bali-indonesia',
  originId: 'london',
  maxBudgetPerPerson: 800,
  maxFlightHours: 14,
  nights: 7,
  groupSize: 2,
}

describe('TripActions', () => {
  beforeEach(() => {
    window.localStorage.clear()
  })

  afterEach(() => {
    // @ts-expect-error -- cleaning up test-only navigator overrides
    delete navigator.share
    push.mockClear()
  })

  it('renders Save trip and Share buttons', () => {
    render(<TripActions destinationName="Bali, Indonesia" />)
    expect(screen.getByRole('button', { name: 'Save trip' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Share' })).toBeInTheDocument()
  })

  it('applies an additional className when provided', () => {
    const { container } = render(
      <TripActions destinationName="Bali, Indonesia" className="extra" />
    )
    expect(container.firstElementChild).toHaveClass('extra')
  })

  it('does nothing when a free user clicks Save trip without a result', async () => {
    const user = userEvent.setup()
    render(<TripActions destinationName="Bali, Indonesia" />)

    await user.click(screen.getByRole('button', { name: 'Save trip' }))

    expect(screen.queryByText(/RandomHoliday Pro/)).not.toBeInTheDocument()
    expect(window.localStorage.getItem('randomholiday:saved-trips')).toBeNull()
  })

  it('lets a free user save a trip while under the free save limit', async () => {
    const user = userEvent.setup()
    render(<TripActions destinationName="Bali, Indonesia" result={result} />)

    await user.click(screen.getByRole('button', { name: 'Save trip' }))

    expect(screen.queryByText(/RandomHoliday Pro/)).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Saved' })).toHaveAttribute('aria-pressed', 'true')
    expect(await screen.findByText('Trip saved!')).toBeInTheDocument()
  })

  it('shows a Pro upsell prompt when a free user is at the free save limit', async () => {
    const user = userEvent.setup()
    for (let i = 0; i < FREE_SAVED_TRIPS_LIMIT; i++) {
      saveTrip({ ...result, destinationId: `other-destination-${i}` })
    }

    render(<TripActions destinationName="Bali, Indonesia" result={result} />)

    await user.click(screen.getByRole('button', { name: 'Save trip' }))

    expect(screen.getByText(/RandomHoliday Pro/)).toBeInTheDocument()
    expect(screen.getByText('Pro')).toBeInTheDocument()
    expect(
      JSON.parse(window.localStorage.getItem('randomholiday:saved-trips') ?? '[]')
    ).toHaveLength(FREE_SAVED_TRIPS_LIMIT)
  })

  it('navigates to the pricing page when the upsell prompt is upgraded', async () => {
    const user = userEvent.setup()
    for (let i = 0; i < FREE_SAVED_TRIPS_LIMIT; i++) {
      saveTrip({ ...result, destinationId: `other-destination-${i}` })
    }

    render(<TripActions destinationName="Bali, Indonesia" result={result} />)

    await user.click(screen.getByRole('button', { name: 'Save trip' }))
    await user.click(screen.getByRole('button', { name: 'Upgrade to Pro' }))

    expect(push).toHaveBeenCalledWith('/pricing')
  })

  it('still lets a free user unsave an already-saved trip while at the free save limit', async () => {
    const user = userEvent.setup()
    for (let i = 0; i < FREE_SAVED_TRIPS_LIMIT; i++) {
      saveTrip({ ...result, destinationId: `other-destination-${i}` })
    }
    saveTrip(result)

    render(<TripActions destinationName="Bali, Indonesia" result={result} />)

    await user.click(screen.getByRole('button', { name: 'Saved' }))

    expect(screen.queryByText(/RandomHoliday Pro/)).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Save trip' })).toHaveAttribute(
      'aria-pressed',
      'false'
    )
  })

  it('saves the result when Save trip is clicked and the user is Pro', async () => {
    const user = userEvent.setup()
    render(<TripActions destinationName="Bali, Indonesia" result={result} status="pro" />)

    expect(screen.queryByText(/RandomHoliday Pro/)).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Save trip' }))

    expect(screen.getByRole('button', { name: 'Saved' })).toHaveAttribute('aria-pressed', 'true')
    expect(await screen.findByText('Trip saved!')).toBeInTheDocument()
    expect(window.localStorage.getItem('randomholiday:saved-trips')).not.toBeNull()
  })

  it('unsaves the result when Saved is clicked again', async () => {
    const user = userEvent.setup()
    render(<TripActions destinationName="Bali, Indonesia" result={result} status="pro" />)

    await user.click(screen.getByRole('button', { name: 'Save trip' }))
    await user.click(screen.getByRole('button', { name: 'Saved' }))

    expect(screen.getByRole('button', { name: 'Save trip' })).toHaveAttribute(
      'aria-pressed',
      'false'
    )
    expect(await screen.findByText('Trip removed from your saved trips.')).toBeInTheDocument()
  })

  it('shows Save trip as already saved when the result was saved previously', () => {
    saveTrip(result)

    render(<TripActions destinationName="Bali, Indonesia" result={result} status="pro" />)

    expect(screen.getByRole('button', { name: 'Saved' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('does nothing when a Pro user clicks Save trip without a result', async () => {
    const user = userEvent.setup()
    render(<TripActions destinationName="Bali, Indonesia" status="pro" />)

    await user.click(screen.getByRole('button', { name: 'Save trip' }))

    expect(screen.queryByText(/RandomHoliday Pro/)).not.toBeInTheDocument()
    expect(screen.queryByText('Trip saved!')).not.toBeInTheDocument()
  })

  it('uses the native share sheet when available', async () => {
    const user = userEvent.setup()
    const share = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'share', {
      value: share,
      configurable: true,
      writable: true,
    })

    render(<TripActions destinationName="Bali, Indonesia" shareUrl="https://example.com/trip" />)
    await user.click(screen.getByRole('button', { name: 'Share' }))

    expect(share).toHaveBeenCalledWith({
      title: 'Bali, Indonesia — RandomHoliday',
      text: 'Check out my random holiday match: Bali, Indonesia!',
      url: 'https://example.com/trip',
    })
    expect(screen.queryByText('Link copied to clipboard!')).not.toBeInTheDocument()
  })

  it('silently ignores a cancelled native share', async () => {
    const user = userEvent.setup()
    const share = vi.fn().mockRejectedValue(new Error('AbortError'))
    Object.defineProperty(navigator, 'share', {
      value: share,
      configurable: true,
      writable: true,
    })

    render(<TripActions destinationName="Bali, Indonesia" shareUrl="https://example.com/trip" />)
    await user.click(screen.getByRole('button', { name: 'Share' }))

    expect(share).toHaveBeenCalled()
    expect(screen.queryByText('Link copied to clipboard!')).not.toBeInTheDocument()
  })

  it('falls back to copying the link to the clipboard when native share is unsupported', async () => {
    const user = userEvent.setup()
    const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue(undefined)

    render(<TripActions destinationName="Bali, Indonesia" shareUrl="https://example.com/trip" />)
    await user.click(screen.getByRole('button', { name: 'Share' }))

    expect(writeText).toHaveBeenCalledWith('https://example.com/trip')
    expect(await screen.findByText('Link copied to clipboard!')).toBeInTheDocument()
  })

  it('resolves a site-relative shareUrl against the current origin', async () => {
    const user = userEvent.setup()
    const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue(undefined)

    render(<TripActions destinationName="Bali, Indonesia" shareUrl="/results?destination=bali" />)
    await user.click(screen.getByRole('button', { name: 'Share' }))

    expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/results?destination=bali`)
  })

  it('falls back to window.location.href when no shareUrl is provided', async () => {
    const user = userEvent.setup()
    const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue(undefined)

    render(<TripActions destinationName="Bali, Indonesia" />)
    await user.click(screen.getByRole('button', { name: 'Share' }))

    expect(writeText).toHaveBeenCalledWith(window.location.href)
  })

  it('shows an error message when copying to the clipboard fails', async () => {
    const user = userEvent.setup()
    vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValue(new Error('denied'))

    render(<TripActions destinationName="Bali, Indonesia" shareUrl="https://example.com/trip" />)
    await user.click(screen.getByRole('button', { name: 'Share' }))

    expect(
      await screen.findByText('Unable to copy link. Please copy the URL from your browser.')
    ).toBeInTheDocument()
  })
})
