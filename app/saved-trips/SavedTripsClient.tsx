'use client'

import React, { useMemo, useState, useSyncExternalStore } from 'react'
import Link from 'next/link'
import { pickableDestinations } from '@/lib/catalogue'
import { listSavedTrips, removeSavedTrip, type SavedTrip } from '@/lib/savedTrips'
import { getPosterTheme } from '@/lib/destinationImage'
import styles from './saved-trips.module.css'

const subscribeToNothing = () => () => {}
const getClientSnapshot = () => true
const getServerSnapshot = () => false

function formatSavedAt(savedAt: string): string {
  return new Date(savedAt).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
}

function destinationLabel(trip: SavedTrip): string {
  const destination = pickableDestinations.find((d) => d.id === trip.destinationId)
  return destination ? `${destination.name}, ${destination.country}` : trip.destinationId
}

export function SavedTripsClient() {
  // Saved trips live only in `localStorage`, which the server can't read — reading it during the
  // server render (or the client's first render, before hydration) would mismatch. `isClient` is
  // false until hydration completes, then true, same pattern as app/results/ResultsClient.tsx.
  const isClient = useSyncExternalStore(subscribeToNothing, getClientSnapshot, getServerSnapshot)

  // Bumped after a removal so the list below is recomputed from storage, since `listSavedTrips`
  // is read directly during render rather than mirrored into state.
  const [version, setVersion] = useState(0)

  const trips = useMemo(
    () => (isClient ? listSavedTrips() : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `version` forces a re-read after a removal
    [isClient, version]
  )

  const handleRemove = (trip: SavedTrip) => {
    removeSavedTrip(trip.id)
    setVersion((v) => v + 1)
  }

  return (
    <main id="main-content" className={styles.page}>
      <div className={styles.wrapper}>
        <h1 className={styles.heading}>Saved trips</h1>

        {trips === null && <p className={styles.status}>Loading your saved trips…</p>}

        {trips !== null && trips.length === 0 && (
          <div className={styles.emptyState}>
            <p className={styles.emptyText}>You haven&apos;t saved any trips yet.</p>
            <Link href="/" className={styles.link}>
              Find a random holiday
            </Link>
          </div>
        )}

        {trips !== null && trips.length > 0 && (
          <ul className={styles.list}>
            {trips.map((trip) => {
              const label = destinationLabel(trip)
              return (
                <li key={trip.id} className={styles.card}>
                  <div
                    className={`${styles.poster} ${styles[getPosterTheme(trip.destinationId)]}`}
                    aria-hidden="true"
                  />
                  <div className={styles.details}>
                    <p className={styles.name}>{label}</p>
                    <p className={styles.savedAt}>Saved {formatSavedAt(trip.savedAt)}</p>
                  </div>
                  <div className={styles.actions}>
                    <Link href={`/results?${trip.encodedResult}`} className={styles.view}>
                      View
                    </Link>
                    <button
                      type="button"
                      className={styles.remove}
                      onClick={() => handleRemove(trip)}
                      aria-label={`Remove ${label} from saved trips`}
                    >
                      Remove
                    </button>
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </div>
    </main>
  )
}
