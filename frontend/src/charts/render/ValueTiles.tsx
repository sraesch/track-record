import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { Surface } from '../../ui'
import type { ChartTree } from './data'
import type { Value } from './spec'
import { valuePanels } from './value'

/** The single values of a chart run (ADR 0022): a tile per point. */
export function ValueTiles({
  viz,
  tree,
  label,
}: {
  viz: Value
  tree: ChartTree
  label: string
}) {
  const { t } = useTranslation()
  const panels = useMemo(() => valuePanels(viz, tree, t), [viz, tree, t])
  return (
    <div className="tr-charts-tables">
      {panels.map((panel) => (
        <section
          key={panel.id}
          aria-label={[label, panel.title].filter(Boolean).join(', ')}
        >
          {panel.title && <h3 className="title-3 ui-heading">{panel.title}</h3>}
          <ul className="tr-charts-tiles">
            {panel.tiles.map((tile) => (
              <li key={tile.key}>
                <Surface className="tr-charts-tile">
                  {tile.name && (
                    <div className="tr-charts-tile-name">{tile.name}</div>
                  )}
                  <div
                    className={
                      tile.noValue
                        ? 'tr-charts-tile-value tr-charts-no-value'
                        : 'tr-charts-tile-value'
                    }
                    title={tile.exact}
                  >
                    {tile.value}
                  </div>
                  {tile.compare && (
                    <div className="tr-charts-tile-compare">
                      {tile.compare.absolute === null
                        ? t('charts.value.notComputable', {
                            compare: tile.compare.value,
                          })
                        : tile.compare.relative === null
                          ? t('charts.value.differenceAbsolute', {
                              absolute: tile.compare.absolute,
                              compare: tile.compare.value,
                            })
                          : t('charts.value.difference', {
                              absolute: tile.compare.absolute,
                              relative: tile.compare.relative,
                              compare: tile.compare.value,
                            })}
                    </div>
                  )}
                </Surface>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  )
}
