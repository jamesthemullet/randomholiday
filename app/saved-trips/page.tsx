import type { Metadata } from 'next'
import { SavedTripsClient } from './SavedTripsClient'

export const metadata: Metadata = {
  title: 'Saved Trips — RandomHoliday',
  description: 'Your saved holiday destination matches.',
  robots: {
    index: false,
  },
}

export default function SavedTripsPage() {
  return <SavedTripsClient />
}
