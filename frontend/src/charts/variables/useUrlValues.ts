import { useMemo } from 'react'
import { useSearchParams } from 'react-router'
import { parseValues, type UrlValues, type Variable } from './variables'

/** The values of the variables in the URL of the page (`?v.<name>=`, FR-21). */
export function useUrlValues(variables: readonly Variable[]): UrlValues {
  const [searchParams] = useSearchParams()
  return useMemo(
    () => parseValues(variables, searchParams),
    [variables, searchParams],
  )
}
