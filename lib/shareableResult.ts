import type { TravelStyle } from './types'

export interface ShareableResult {
  /** id of the destination that was shown */
  destinationId: string
  /** id of the departure city used to produce the result */
  originId: string
  /** Maximum total cost per person in GBP, as entered by the user */
  maxBudgetPerPerson: number
  /** Maximum estimated flight time from origin, in hours */
  maxFlightHours: number
  /** Number of nights at the destination */
  nights: number
  /** Total number of travellers */
  groupSize: number
  /** Preferred travel styles, if any were selected */
  travelStyles?: TravelStyle[]
  /** Month (1–12) of travel, if one was selected */
  travelMonth?: number
  /** False when the search allowed a change of flight; otherwise direct flights only */
  directOnly?: boolean
}

/**
 * Encodes a result (the destination shown plus the preferences that produced
 * it) into a URL query string. Param names match the individual preference
 * params `/results` already reads from the homepage search form, plus a
 * `destination` param pinning the specific destination that was shown.
 */
export function encodeShareableResult(result: ShareableResult): string {
  const params = new URLSearchParams()
  params.set('destination', result.destinationId)
  params.set('originId', result.originId)
  params.set('budget', String(result.maxBudgetPerPerson))
  params.set('hours', String(result.maxFlightHours))
  params.set('nights', String(result.nights))
  params.set('groupSize', String(result.groupSize))

  if (result.travelMonth !== undefined) {
    params.set('month', String(result.travelMonth))
  }

  if (result.travelStyles && result.travelStyles.length > 0) {
    params.set('styles', result.travelStyles.join(','))
  }

  // Only written when off: saved trips are matched on this string, so adding it to every result
  // would stop trips saved before the option existed from being recognised.
  if (result.directOnly === false) params.set('direct', '0')

  return params.toString()
}
