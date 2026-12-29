'use client'

import React, { useState } from 'react'
import { useRouter } from 'next/navigation'
import { UpgradePrompt } from '@/components/UpgradePrompt'
import { isProUnlocked, type ProTierStatus } from '@/lib/proTier'
import {
  FREE_SAVED_TRIPS_LIMIT,
  isTripSaved,
  listSavedTrips,
  removeSavedTrip,
  saveTrip,
} from '@/lib/savedTrips'
import { encodeShareableResult, type ShareableResult } from '@/lib/shareableResult'
import styles from './TripActions.module.css'

export interface TripActionsProps {
  destinationName: string
  /** Absolute or site-relative URL to share. Falls back to `window.location.href` when omitted. */
  shareUrl?: string
  /** The exact result being shown, so Save trip can persist it. Save is a no-op without it. */
  result?: ShareableResult
  /** Pro tier status for the current user. Save trip is a Pro perk; defaults to 'free'. */
  status?: ProTierStatus
  className?: string
}

export function TripActions({
  destinationName,
  shareUrl,
  result,
  status = 'free',
  className,
}: TripActionsProps) {
  const router = useRouter()
  const [showUpsell, setShowUpsell] = useState(false)
  const [shareStatus, setShareStatus] = useState<string | null>(null)
  const canSave = result !== undefined
  // TripActions unmounts and remounts whenever the modal showing a different result opens, so a
  // lazy initial read is enough — no effect needed to keep it in sync with later prop changes.
  const [saved, setSaved] = useState(() => result !== undefined && isTripSaved(result))
  const [saveStatus, setSaveStatus] = useState<string | null>(null)

  const handleSave = () => {
    if (!result) return

    if (saved) {
      removeSavedTrip(encodeShareableResult(result))
      setSaved(false)
      setSaveStatus('Trip removed from your saved trips.')
      return
    }

    if (!isProUnlocked(status) && listSavedTrips().length >= FREE_SAVED_TRIPS_LIMIT) {
      setShowUpsell(true)
      return
    }

    saveTrip(result)
    setSaved(true)
    setSaveStatus('Trip saved!')
  }

  const handleShare = async () => {
    const url = shareUrl
      ? new URL(shareUrl, window.location.origin).toString()
      : window.location.href
    setShareStatus(null)

    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: `${destinationName} — RandomHoliday`,
          text: `Check out my random holiday match: ${destinationName}!`,
          url,
        })
      } catch {
        // user cancelled the native share sheet — no action needed
      }
      return
    }

    try {
      await navigator.clipboard.writeText(url)
      setShareStatus('Link copied to clipboard!')
    } catch {
      setShareStatus('Unable to copy link. Please copy the URL from your browser.')
    }
  }

  const classes = [styles.wrapper, className].filter(Boolean).join(' ')

  return (
    <div className={classes}>
      <div className={styles.buttons}>
        <button
          type="button"
          className={styles.save}
          onClick={handleSave}
          aria-pressed={canSave ? saved : undefined}
        >
          {canSave && saved ? 'Saved' : 'Save trip'}
        </button>
        <button type="button" className={styles.share} onClick={handleShare}>
          Share
        </button>
      </div>

      {showUpsell && (
        <UpgradePrompt feature="save-trip" onUpgrade={() => router.push('/pricing')} />
      )}

      {shareStatus && (
        <p className={styles.message} role="status">
          {shareStatus}
        </p>
      )}

      {saveStatus && (
        <p className={styles.message} role="status">
          {saveStatus}
        </p>
      )}
    </div>
  )
}
