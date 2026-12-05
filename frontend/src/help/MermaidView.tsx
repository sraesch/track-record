import { useTheme } from '@graphite/react'
import { useEffect, useId, useRef, useState } from 'react'

/**
 * A color of Graphite's tokens as `rgb(...)`, which Mermaid can derive
 * shades from (it does not read `oklch()` or `var()`).
 */
function tokenColor(name: string): string {
  const probe = document.createElement('span')
  probe.style.color = `var(${name})`
  document.body.append(probe)
  const resolved = getComputedStyle(probe).color
  probe.remove()
  const context = document.createElement('canvas').getContext('2d')
  if (!context) return resolved
  context.clearRect(0, 0, 1, 1)
  context.fillStyle = resolved
  context.fillRect(0, 0, 1, 1)
  const [r, g, b] = context.getImageData(0, 0, 1, 1).data
  return `rgb(${r}, ${g}, ${b})`
}

/** Mermaid's `base` theme in the colors of the app's tokens. */
function themeVariables(dark: boolean) {
  const text = tokenColor('--text-primary')
  return {
    darkMode: dark,
    fontFamily: getComputedStyle(document.body).fontFamily,
    fontSize: '14px',
    background: tokenColor('--bg-100'),
    textColor: text,
    primaryTextColor: text,
    titleColor: text,
    primaryColor: tokenColor('--bg-100'),
    primaryBorderColor: tokenColor('--accent-border'),
    nodeBorder: tokenColor('--accent-border'),
    mainBkg: tokenColor('--bg-100'),
    lineColor: tokenColor('--text-muted'),
    clusterBkg: tokenColor('--bg-200'),
    clusterBorder: tokenColor('--border-200'),
  }
}

type Props = {
  /** The diagram in Mermaid's syntax. */
  source: string
}

/**
 * A diagram of a help page (ADR 0026): Mermaid draws the source to SVG in
 * the colors of the resolved theme. Only this file imports Mermaid, so it
 * loads (lazily, see `MermaidDiagram`) with the first diagram a page shows.
 * The source is ours, and Mermaid's strict security level keeps HTML and
 * scripts out of what it draws anyway. Throws when the source is invalid,
 * for the error boundary around it.
 */
export default function MermaidView({ source }: Props) {
  const { resolved: theme } = useTheme()
  const id = `tr-mermaid-${useId().replace(/[^a-zA-Z0-9]/g, '')}`
  const host = useRef<HTMLDivElement>(null)
  const [error, setError] = useState<unknown>()

  useEffect(() => {
    let current = true
    void import('mermaid')
      .then(async ({ default: mermaid }) => {
        mermaid.initialize({
          startOnLoad: false,
          securityLevel: 'strict',
          theme: 'base',
          themeVariables: themeVariables(theme === 'dark'),
        })
        const { svg } = await mermaid.render(id, source)
        if (current && host.current) host.current.innerHTML = svg
      })
      .catch((reason: unknown) => {
        if (current) setError(reason)
      })
    return () => {
      current = false
    }
  }, [source, theme, id])

  if (error) throw error
  return <div ref={host} className="tr-help-diagram" />
}
