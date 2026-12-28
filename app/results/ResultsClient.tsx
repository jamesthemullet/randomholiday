'use client'

import React, { useCallback, useMemo, useState, useSyncExternalStore } from 'react'
import { useSearchParams } from 'next/navigation'
import Link from 'next/link'
import { getPickableDestinations, getRoute } from '@/lib/catalogue'
import { supportedDepartureCities } from '@/lib/departureCities'
import { getRecommendations } from '@/lib/recommendationEngine'
import { scoreDestination } from '@/lib/scoringEngine'
import type { DestinationScore } from '@/lib/scoringEngine'
import { calculateBudget } from '@/lib/budgetCalculator'
import { describeFlightTime, tripDistanceKm } from '@/lib/flightTime'
import { encodeShareableResult, type ShareableResult } from '@/lib/shareableResult'
import { parseDirectOnly, parseMaxFlightHours, parseTravelStyles } from '@/lib/tripQuery'
import { ResultsReveal } from '@/components/ResultsReveal'
import { DestinationDetailModal } from '@/components/DestinationDetailModal'
import { AdSlot } from '@/components/AdSlot'
import styles from './results.module.css'

const subscribeToNothing = () => () => {}
const getClientSnapshot = () => true
const getServerSnapshot = () => false

/** How many of the most recently shown destinations "Spin again" excludes from the next pick. */
const RECENT_EXCLUSION_LIMIT = 5

export function ResultsClient() {
  const searchParams = useSearchParams()

  const filterParams = useMemo(() => {
    const originId = searchParams.get('originId')
    const city = supportedDepartureCities.find((c) => c.id === originId)
    const budget = Number(searchParams.get('budget'))
    const maxFlightHours = parseMaxFlightHours(searchParams)
    const nights = Number(searchParams.get('nights'))
    const groupSize = Number(searchParams.get('groupSize'))
    const travelMonth = Number(searchParams.get('month'))
    const travelStyles = parseTravelStyles(searchParams.get('styles'))

    if (!city || !budget || !maxFlightHours || !nights || !groupSize) return null

    return {
      originId: city.id,
      originName: city.name,
      origin: city.coordinates,
      maxBudgetPerPerson: budget,
      maxFlightHours,
      directOnly: parseDirectOnly(searchParams),
      nights,
      groupSize,
      travelStyles,
      travelMonth: Number.isNaN(travelMonth) ? undefined : travelMonth,
    }
  }, [searchParams])

  // Only destinations reachable from the chosen origin can ever be recommended from it.
  const destinations = useMemo(
    () => (filterParams ? getPickableDestinations(filterParams.originId) : []),
    [filterParams]
  )

  const pinnedDestinationId = searchParams.get('destination')

  // The random pick must only happen in the browser: the server and client would each roll a
  // different destination and fail hydration. This is false while hydrating, then true.
  const isClient = useSyncExternalStore(subscribeToNothing, getClientSnapshot, getServerSnapshot)

  // A pinned destination involves no randomness, so it can render on the server too.
  const pinnedRecommendation = useMemo(() => {
    if (!filterParams || !pinnedDestinationId) return null
    const pinnedDestination = destinations.find((d) => d.id === pinnedDestinationId)
    return pinnedDestination ? scoreDestination(pinnedDestination, filterParams) : null
  }, [filterParams, pinnedDestinationId, destinations])

  const initialPick = useMemo(() => {
    if (!filterParams || pinnedRecommendation || !isClient) return null
    return getRecommendations(destinations, filterParams).recommendations[0] ?? null
  }, [filterParams, pinnedRecommendation, isClient, destinations])

  // undefined until the user shuffles; null means a shuffle found nothing.
  const [shuffledPick, setShuffledPick] = useState<DestinationScore | null | undefined>(undefined)
  const recommendation =
    shuffledPick !== undefined ? shuffledPick : (pinnedRecommendation ?? initialPick)
  const isPicking = shuffledPick === undefined && !pinnedRecommendation && !isClient
  const [isDetailModalOpen, setIsDetailModalOpen] = useState(false)

  // Tracks the last few destinations actually shown, so "Spin again" doesn't just re-roll back
  // to one of them. Updated during render (not an effect) so the very next shuffle already
  // excludes whatever is on screen right now.
  const [recentlyShown, setRecentlyShown] = useState<{ ids: string[]; lastId: string | null }>({
    ids: [],
    lastId: null,
  })
  if (recommendation && recommendation.destination.id !== recentlyShown.lastId) {
    const destinationId = recommendation.destination.id
    setRecentlyShown({
      ids: [...recentlyShown.ids, destinationId].slice(-RECENT_EXCLUSION_LIMIT),
      lastId: destinationId,
    })
  }

  const handleShuffle = useCallback(() => {
    if (!filterParams) return
    setShuffledPick(
      getRecommendations(destinations, {
        ...filterParams,
        excludeDestinationIds: recentlyShown.ids,
      }).recommendations[0] ?? null
    )
  }, [filterParams, recentlyShown.ids, destinations])

  const handleSelect = useCallback(() => {
    setIsDetailModalOpen(true)
  }, [])

  const distanceKm = useMemo(
    () =>
      filterParams && recommendation
        ? tripDistanceKm(filterParams.origin, recommendation.destination)
        : 0,
    [filterParams, recommendation]
  )

  // Reflects a one-stop route's hub(s) (ROADMAP.md feature 10); undefined falls back to a direct
  // flight time wherever the destination has no route data for this origin.
  const flightTimeLabel = useMemo(() => {
    if (!filterParams || !recommendation) return undefined
    const route = getRoute(recommendation.destination.id, filterParams.originId)
    return describeFlightTime(
      filterParams.origin,
      recommendation.destination.coordinates,
      route?.via
    )
  }, [filterParams, recommendation])

  const perPersonCost = useMemo(
    () =>
      filterParams && recommendation
        ? calculateBudget({
            destination: recommendation.destination,
            distanceKm,
            nights: filterParams.nights,
            groupSize: filterParams.groupSize,
          }).perPersonCost
        : undefined,
    [filterParams, recommendation, distanceKm]
  )

  // The destination shown plus the preferences that produced it — reused to pin the exact
  // result for both the Share button and the Save trip action, rather than the page's own URL
  // which re-rolls on a shuffled pick.
  const shareableResult = useMemo<ShareableResult | undefined>(() => {
    if (!filterParams || !recommendation) return undefined
    const originId = searchParams.get('originId')
    if (!originId) return undefined

    return {
      destinationId: recommendation.destination.id,
      originId,
      maxBudgetPerPerson: filterParams.maxBudgetPerPerson,
      maxFlightHours: filterParams.maxFlightHours,
      directOnly: filterParams.directOnly,
      nights: filterParams.nights,
      groupSize: filterParams.groupSize,
      travelStyles: filterParams.travelStyles,
      travelMonth: filterParams.travelMonth,
    }
  }, [filterParams, recommendation, searchParams])

  const shareUrl = useMemo(
    () => (shareableResult ? `/results?${encodeShareableResult(shareableResult)}` : undefined),
    [shareableResult]
  )

  if (!filterParams) {
    return (
      <main id="main-content" className={styles.page}>
        <div className={styles.wrapper}>
          <p className={styles.empty}>
            We couldn&apos;t find your trip details. Please start over.
          </p>
          <Link href="/" className={styles.link}>
            Start over
          </Link>
        </div>
      </main>
    )
  }

  return (
    <main id="main-content" className={styles.page}>
      <div className={styles.wrapper}>
        <ResultsReveal
          recommendation={recommendation}
          isPicking={isPicking}
          onShuffle={handleShuffle}
          onSelect={handleSelect}
          changeSearchHref={`/?${searchParams.toString()}`}
          originName={filterParams.originName}
          flightTimeLabel={recommendation ? flightTimeLabel : undefined}
          nights={filterParams.nights}
          perPersonCost={perPersonCost}
        />
        <AdSlot format="banner" className={styles.adSlot} />
        <DestinationDetailModal
          isOpen={isDetailModalOpen}
          onClose={() => setIsDetailModalOpen(false)}
          destination={recommendation?.destination ?? null}
          distanceKm={distanceKm}
          nights={filterParams.nights}
          groupSize={filterParams.groupSize}
          month={filterParams.travelMonth}
          originName={filterParams.originName}
          flightTimeLabel={flightTimeLabel}
          shareUrl={shareUrl}
          result={shareableResult}
        />
      </div>
    </main>
  )
}
