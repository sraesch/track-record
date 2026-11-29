// Statistics of the values of a frame, for a box plot, as
// `track-record-core::stats` computes them: linearly interpolated
// percentiles. No value is counted, never computed with (FR-12a).

/** The percentile `p` (0 to 100) of sorted values; null without values. */
export function percentileSorted(sorted: readonly number[], p: number) {
  if (sorted.length === 0 || p < 0 || p > 100) return null
  const rank = (p / 100) * (sorted.length - 1)
  const lo = Math.floor(rank)
  const hi = Math.ceil(rank)
  return sorted[lo]! + (sorted[hi]! - sorted[lo]!) * (rank - lo)
}

export type BoxStats = {
  min: number
  q1: number
  median: number
  q3: number
  max: number
}

/** The five numbers of a box, or null without values; and the counts. */
export function boxStats(values: readonly (number | null)[]): {
  box: BoxStats | null
  n: number
  noValue: number
} {
  const finite = values.filter(
    (v): v is number => v !== null && Number.isFinite(v),
  )
  const noValue = values.length - finite.length
  if (finite.length === 0) return { box: null, n: 0, noValue }
  const sorted = [...finite].sort((a, b) => a - b)
  return {
    box: {
      min: sorted[0]!,
      q1: percentileSorted(sorted, 25)!,
      median: percentileSorted(sorted, 50)!,
      q3: percentileSorted(sorted, 75)!,
      max: sorted[sorted.length - 1]!,
    },
    n: finite.length,
    noValue,
  }
}
