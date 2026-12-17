import { describe, it, expect, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderToString } from 'react-dom/server'
import { SavedTripsClient } from '@/app/saved-trips/SavedTripsClient'
import { pickableDestinations } from '@/lib/catalogue'
import { saveTrip, listSavedTrips } from '@/lib/savedTrips'
import type { ShareableResult } from '@/lib/shareableResult'

const [destinationA, destinationB] = pickableDestinations

const resultA: ShareableResult = {
  destinationId: destinationA.id,
  originId: 'london-uk',
  maxBudgetPerPerson: 800,
  maxFlightHours: 4,
  nights: 5,
  groupSize: 2,
}

const resultB: ShareableResult = {
  ...resultA,
  destinationId: destinationB.id,
}

beforeEach(() => {
  window.localStorage.clear()
})

describe('SavedTripsClient', () => {
  it('shows a loading message during server rendering, to avoid a hydration mismatch', () => {
    saveTrip(resultA)

    const html = renderToString(<SavedTripsClient />)

    expect(html).toContain('Loading your saved trips…')
    expect(html).not.toContain(destinationA.name)
  })

  it('shows an empty state with a link back to the homepage when nothing is saved', () => {
    render(<SavedTripsClient />)

    expect(screen.getByText("You haven't saved any trips yet.")).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Find a random holiday' })).toHaveAttribute(
      'href',
      '/'
    )
  })

  it('lists a saved trip with the destination name, country and saved date', () => {
    saveTrip(resultA, '2026-03-14T00:00:00.000Z')

    render(<SavedTripsClient />)

    expect(
      screen.getByText(`${destinationA.name}, ${destinationA.country}`)
    ).toBeInTheDocument()
    expect(screen.getByText('Saved 14 Mar 2026')).toBeInTheDocument()
  })

  it('lists every saved trip', () => {
    saveTrip(resultA)
    saveTrip(resultB)

    render(<SavedTripsClient />)

    expect(
      screen.getByText(`${destinationA.name}, ${destinationA.country}`)
    ).toBeInTheDocument()
    expect(
      screen.getByText(`${destinationB.name}, ${destinationB.country}`)
    ).toBeInTheDocument()
  })

  it('falls back to the raw destination id when it is no longer in the catalogue', () => {
    saveTrip({ ...resultA, destinationId: 'not-a-real-destination' })

    render(<SavedTripsClient />)

    expect(screen.getByText('not-a-real-destination')).toBeInTheDocument()
  })

  it('links View to the results page pinned to that trip', () => {
    const trip = saveTrip(resultA)

    render(<SavedTripsClient />)

    expect(screen.getByRole('link', { name: 'View' })).toHaveAttribute(
      'href',
      `/results?${trip.encodedResult}`
    )
  })

  it('removes a trip from the list and from storage when Remove is clicked', async () => {
    const user = userEvent.setup()
    saveTrip(resultA)

    render(<SavedTripsClient />)

    await user.click(
      screen.getByRole('button', {
        name: `Remove ${destinationA.name}, ${destinationA.country} from saved trips`,
      })
    )

    expect(
      screen.queryByText(`${destinationA.name}, ${destinationA.country}`)
    ).not.toBeInTheDocument()
    expect(screen.getByText("You haven't saved any trips yet.")).toBeInTheDocument()
    expect(listSavedTrips()).toHaveLength(0)
  })

  it('removes only the clicked trip when several are saved', async () => {
    const user = userEvent.setup()
    saveTrip(resultA)
    saveTrip(resultB)

    render(<SavedTripsClient />)

    await user.click(
      screen.getByRole('button', {
        name: `Remove ${destinationA.name}, ${destinationA.country} from saved trips`,
      })
    )

    expect(
      screen.queryByText(`${destinationA.name}, ${destinationA.country}`)
    ).not.toBeInTheDocument()
    expect(
      screen.getByText(`${destinationB.name}, ${destinationB.country}`)
    ).toBeInTheDocument()
    expect(listSavedTrips()).toHaveLength(1)
  })
})
