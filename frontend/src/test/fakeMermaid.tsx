// Stands in for src/help/MermaidView.tsx in tests: jsdom cannot lay out the
// text Mermaid measures to draw. Shows the source of the diagram.
export default function MermaidView({ source }: { source: string }) {
  return (
    <figure data-testid="mermaid">
      <pre>{source}</pre>
    </figure>
  )
}
