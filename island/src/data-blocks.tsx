/** Data blocks: comparison, metrics, and chart. */

import '@astryxdesign/charts/charts.css'
import { area, bar, Chart, ChartAxis, ChartGrid, dot, line } from '@astryxdesign/charts'
import type { ChartBlock, ComparisonBlock, MetricsBlock } from '../../src/catalog/spec.ts'
import { columns, formatValue, Meter, Section, useCopy } from './shared.tsx'

function isNumeric(value: unknown): boolean {
  return typeof value === 'number' || (typeof value === 'string' && /^[-+−≈~]?\s?[\d,.]+(?:\s?[-–—~～]\s?[\d,.]+)?\s?%?$/.test(value.trim()))
}

function numeric(flag: boolean): { className?: string } {
  return flag ? { className: 'is-num' } : {}
}

function ComparisonTable({ block }: { block: ComparisonBlock }) {
  const { locale } = useCopy()
  const cell = (value: unknown) => typeof value === 'string' || typeof value === 'number' ? formatValue(value, locale) : ''
  const attributeHead = (attribute: ComparisonBlock['attributes'][number]) => (
    <>{attribute.label}{attribute.unit !== undefined && <> <span className="iui-unit">{attribute.unit}</span></>}</>
  )
  const itemHead = (item: ComparisonBlock['items'][number]) => (
    <>{item.name}{item.note !== undefined && <span className="iui-cell-note">{item.note}</span>}</>
  )
  const transposed = block.items.length <= 3 && block.attributes.length > block.items.length + 1
  if (transposed) {
    return (
      <div className="iui-table-wrap iui-flush">
        <table className="iui-table is-transposed" style={columns(block.items.length + 1)}>
          <thead>
            <tr>
              <td />
              {block.items.map(item => <th key={item.name} scope="col">{itemHead(item)}</th>)}
            </tr>
          </thead>
          <tbody>
            {block.attributes.map((attribute) => {
              const numericRow = block.items.every(item => isNumeric(item.values[attribute.key]))
              return (
                <tr key={attribute.key}>
                  <th scope="row"><span className="iui-row-label">{attributeHead(attribute)}</span></th>
                  {block.items.map(item => <td key={item.name} {...numeric(numericRow)}>{cell(item.values[attribute.key])}</td>)}
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    )
  }
  const numericColumn = block.attributes.map(attribute => block.items.every(item => isNumeric(item.values[attribute.key])))
  return (
    <div className="iui-table-wrap iui-flush">
      <table className="iui-table" style={columns(block.attributes.length + 1)}>
        <thead>
          <tr>
            <td />
            {block.attributes.map((attribute, at) => <th key={attribute.key} scope="col" {...numeric(numericColumn[at] === true)}>{attributeHead(attribute)}</th>)}
          </tr>
        </thead>
        <tbody>
          {block.items.map(item => (
            <tr key={item.name}>
              <th scope="row">{itemHead(item)}</th>
              {block.attributes.map((attribute, at) => <td key={attribute.key} {...numeric(numericColumn[at] === true)}>{cell(item.values[attribute.key])}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/**
 * Comparison as a table or one column per item. A table of up to three items with more attributes than
 * items plus one is transposed: one column per item, attributes down the rows.
 */
export function ComparisonView({ block, component }: { block: ComparisonBlock; component: string }) {
  const { locale } = useCopy()
  if (component === 'table') return <Section title={block.title}><ComparisonTable block={block} /></Section>
  return (
    <Section title={block.title}>
      <div className="iui-cells iui-flush" style={columns(Math.min(block.items.length, 3))}>
        {block.items.map(item => (
          <div key={item.name} className="iui-cell">
            <p className="iui-text is-strong">{item.name}</p>
            {item.note !== undefined && <p className="iui-note">{item.note}</p>}
            <dl className="iui-facts">
              {block.attributes.map((attribute) => {
                const value = item.values[attribute.key]
                return value === undefined ? null : <div key={attribute.key}><dt>{attribute.label}</dt><dd>{formatValue(value, locale, attribute.unit)}</dd></div>
              })}
            </dl>
          </div>
        ))}
      </div>
    </Section>
  )
}

/** Metrics as large figures, a label and value list, or progress bars. */
export function MetricsView({ block, component }: { block: MetricsBlock; component: string }) {
  const { locale } = useCopy()
  if (component === 'progress') {
    return (
      <Section title={block.title}>
        <dl className="iui-rows iui-flush">
          {block.metrics.map(metric => (
            <div key={metric.label} className="iui-row is-gauge">
              <dt>{metric.label}</dt>
              {metric.max === undefined || typeof metric.value !== 'number'
                ? <dd className="iui-amount">{formatValue(metric.value, locale, metric.unit)}</dd>
                : (
                    <>
                      <dd className="iui-amount">{formatValue(metric.value, locale, metric.unit)} / {formatValue(metric.max, locale, metric.unit)}</dd>
                      <dd className="iui-gauge"><Meter value={metric.value} max={metric.max} label={metric.label} isData /></dd>
                    </>
                  )}
            </div>
          ))}
        </dl>
      </Section>
    )
  }
  if (component === 'metadata') {
    return (
      <Section title={block.title}>
        <dl className="iui-rows iui-flush">
          {block.metrics.map(metric => (
            <div key={metric.label} className="iui-row is-pair">
              <dt>{metric.label}</dt>
              <dd>{formatValue(metric.value, locale, metric.unit)}{metric.note !== undefined && <span className="iui-cell-note">{metric.note}</span>}</dd>
            </div>
          ))}
        </dl>
      </Section>
    )
  }
  return (
    <Section title={block.title}>
      <dl className="iui-cells is-figures iui-flush" style={columns(Math.min(block.metrics.length, 4))}>
        {block.metrics.map(metric => (
          <div key={metric.label} className="iui-cell">
            <dt className="iui-note">{metric.label}</dt>
            <dd className="iui-figure">
              <span className={isNumeric(metric.value) ? 'iui-figure-value is-num' : 'iui-figure-value'}>{formatValue(metric.value, locale)}</span>
              {metric.unit !== undefined && <> <span className="iui-figure-unit">{metric.unit}</span></>}
            </dd>
            {metric.note !== undefined && <dd className="iui-note">{metric.note}</dd>}
          </div>
        ))}
      </dl>
    </Section>
  )
}

const SERIES_COLORS = ['teal', 'orange', 'purple', 'pink'].map(hue => `var(--color-data-categorical-${hue})`)

/** Chart as bars, lines, areas, or dots over the x field. */
export function ChartView({ block, component }: { block: ChartBlock; component: string }) {
  const grouped = block.series.length > 1
  const series = block.series.map((entry, index) => {
    const color = SERIES_COLORS[index]
    switch (component) {
      // Straight segments: a smoothed curve would draw values between points that the data does not contain.
      case 'line': return line(entry.key, { label: entry.label, color, dots: true, curve: 'linear' })
      case 'area': return area(entry.key, { label: entry.label, color, curve: 'linear' })
      case 'scatter': return dot(entry.key, { label: entry.label, color })
      default: return bar(entry.key, { label: entry.label, color, ...grouped ? { group: 'series' } : {} })
    }
  })
  const unit = block.unit
  // Bars need a category axis, so their x values are drawn as labels even when numeric.
  const data = block.data.map(row => component === 'bar' ? { ...row, [block.x.key]: String(row[block.x.key]) } : { ...row })
  return (
    <Section title={block.title}>
      <Chart data={data} xKey={block.x.key} series={series} height={260} margin={{ left: unit === undefined ? 48 : 72 }}
        grid={<ChartGrid horizontal />}
        axes={(
          <>
            <ChartAxis position="bottom" />
            <ChartAxis position="left" {...unit === undefined ? {} : { tickFormat: (value: unknown) => `${String(value)} ${unit}` }} />
          </>
        )}
        legend={grouped} tooltip />
      <p className="iui-note">{block.x.label}{unit === undefined ? '' : ` · ${unit}`}</p>
    </Section>
  )
}
