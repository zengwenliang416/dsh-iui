/** Blocks the reader operates: choice, calculator, steps, checklist, faq, and sections. */

import {
  CheckboxList, CheckboxListItem, Collapsible, NumberInput, RadioList, RadioListItem, SegmentedControl, SegmentedControlItem, SelectableCard,
  Selector, Slider, Step, Stepper, Switch, Tab, TabList,
} from '@astryxdesign/core'
import { evaluateFormula } from '../../src/catalog/formula.ts'
import type {
  CalculatorBlock, CalculatorInput, ChecklistBlock, ChoiceBlock, FaqBlock, SectionsBlock, StepsBlock,
} from '../../src/catalog/spec.ts'
import { formatValue, Icon, Inline, Mark, Meter, Section, useCopy } from './shared.tsx'

function Feedback({ block, selected }: { block: ChoiceBlock; selected: string | undefined }) {
  const copy = useCopy()
  const option = block.options.find(candidate => candidate.id === selected)
  if (option === undefined) return null
  const isRight = option.id === block.correct
  const answer = isRight ? undefined : block.options.find(candidate => candidate.id === block.correct)
  return (
    <div className="iui-feedback">
      {block.correct !== undefined && <Mark tone={isRight ? 'success' : 'danger'}>{isRight ? copy.correct : copy.incorrect}</Mark>}
      <p className="iui-text is-muted"><Inline text={option.detail} /></p>
      {answer !== undefined && (
        <div className="iui-answer">
          <p className="iui-text"><Mark tone="success">{copy.answer}</Mark> {answer.label}</p>
          <p className="iui-text is-muted"><Inline text={answer.detail} /></p>
        </div>
      )}
    </div>
  )
}

/** Choice as a segmented control, selectable rows, or a radio list; the selection reveals its detail. */
export function ChoiceView({ block, component, selected, select }: {
  block: ChoiceBlock; component: string; selected: string | undefined; select: (id: string) => void
}) {
  if (component === 'segmented') {
    return (
      <Section title={block.title}>
        <p className="iui-text is-strong" aria-hidden>{block.prompt}</p>
        <SegmentedControl label={block.prompt} value={selected ?? ''} onChange={select} layout="fill">
          {block.options.map(option => <SegmentedControlItem key={option.id} value={option.id} label={option.label} />)}
        </SegmentedControl>
        <Feedback block={block} selected={selected} />
      </Section>
    )
  }
  if (component === 'radio-list') {
    return (
      <Section title={block.title}>
        <p className="iui-text is-strong" aria-hidden>{block.prompt}</p>
        <RadioList label={block.prompt} isLabelHidden value={selected ?? ''} onChange={select}>
          {block.options.map(option => <RadioListItem key={option.id} value={option.id} align="first-line" label={<span className="iui-text">{option.label}</span>} />)}
        </RadioList>
        <Feedback block={block} selected={selected} />
      </Section>
    )
  }
  return (
    <Section title={block.title}>
      <p className="iui-text is-strong">{block.prompt}</p>
      <div className="iui-options">
        {block.options.map(option => (
          <SelectableCard key={option.id} className={selected === option.id ? 'iui-option is-selected' : 'iui-option'} label={option.label} isSelected={selected === option.id}
            onChange={() => { select(option.id) }} padding={3}>
            <span className="iui-text is-strong">{option.label}</span>
            {selected === option.id && <Feedback block={block} selected={selected} />}
          </SelectableCard>
        ))}
      </div>
    </Section>
  )
}

function CalculatorField({ input, value, change, component }: {
  input: CalculatorInput; value: number; change: (value: number) => void; component: string
}) {
  const { locale } = useCopy()
  switch (input.kind ?? 'number') {
    case 'toggle':
      return <Switch label={input.label} value={value === 1} onChange={(checked) => { change(checked ? 1 : 0) }} />
    case 'options': {
      const options = (input.options ?? []).map(option => ({ value: String(option.value), label: option.label }))
      if (options.length <= 4) {
        return (
          <div className="iui-field">
            <p className="iui-text" aria-hidden>{input.label}</p>
            <SegmentedControl label={input.label} value={String(value)} onChange={(next) => { change(Number(next)) }} layout="fill">
              {options.map(option => <SegmentedControlItem key={option.value} value={option.value} label={option.label} />)}
            </SegmentedControl>
          </div>
        )
      }
      return <Selector label={input.label} value={String(value)} onChange={(next) => { change(Number(next)) }} options={options} />
    }
    case 'number':
      return component === 'sliders'
        ? (
            <Slider label={input.label} value={value} min={input.min ?? 0} max={input.max ?? 100} step={input.step ?? 1} valueDisplay="text"
              formatValue={next => formatValue(next, locale, input.unit)} onChange={(next: number) => { change(next) }} />
          )
        : (
            <NumberInput label={input.label} value={value} min={input.min ?? null} max={input.max ?? null} step={input.step ?? null}
              {...input.unit === undefined ? {} : { units: input.unit }} onChange={change} />
          )
  }
}

/** Calculator: inputs on top, live results below. */
export function CalculatorView({ block, component, values, change }: {
  block: CalculatorBlock; component: string; values: Readonly<Record<string, number>>; change: (key: string, value: number) => void
}) {
  const { locale } = useCopy()
  const current = Object.fromEntries(block.inputs.map(input => [input.key, values[input.key] ?? input.value]))
  return (
    <Section title={block.title}>
      <div className="iui-fields">
        {block.inputs.map(input => (
          <CalculatorField key={input.key} input={input} value={current[input.key] ?? input.value} component={component} change={(value) => { change(input.key, value) }} />
        ))}
      </div>
      <dl className="iui-rows iui-flush">
        {block.outputs.map((output) => {
          let result: string
          try {
            result = formatValue(evaluateFormula(output.formula, current), locale, output.unit, output.decimals ?? 0)
          } catch (_error) {
            // A value the reader entered can make a validated formula non-finite; the result shows as unavailable.
            result = '—'
          }
          return (
            <div key={output.label} className="iui-row is-total">
              <dt>{output.label}</dt>
              <dd className="iui-amount">{result}</dd>
            </div>
          )
        })}
      </dl>
    </Section>
  )
}

function Folds({ items }: { items: readonly { readonly key: string; readonly heading: string; readonly body: string | undefined; readonly isOpen: boolean }[] }) {
  return (
    <div className="iui-rows iui-flush">
      {items.map(item => (
        <div key={item.key} className="iui-row is-fold">
          <Collapsible trigger={<span className="iui-text is-strong">{item.heading}</span>} defaultIsOpen={item.isOpen}>
            {item.body !== undefined && <p className="iui-text is-muted"><Inline text={item.body} /></p>}
          </Collapsible>
        </div>
      ))}
    </div>
  )
}

/** Steps as a clickable stepper, a numbered list, or collapsible steps. */
export function StepsView({ block, component, active, activate }: {
  block: StepsBlock; component: string; active: number; activate: (index: number) => void
}) {
  if (component === 'stepper') {
    const step = block.steps[active]
    return (
      <Section title={block.title}>
        <Stepper activeStep={active} onStepClick={activate}>
          {block.steps.map((entry, index) => <Step key={index} step={index} label={entry.title} />)}
        </Stepper>
        {step?.detail !== undefined && (
          <p className="iui-text is-muted"><span className="iui-count">{active + 1} / {block.steps.length}</span><Inline text={step.detail} /></p>
        )}
      </Section>
    )
  }
  if (component === 'accordion') {
    return (
      <Section title={block.title}>
        <Folds items={block.steps.map((entry, index) => ({ key: String(index), heading: `${String(index + 1)}. ${entry.title}`, body: entry.detail, isOpen: index === active }))} />
      </Section>
    )
  }
  return (
    <Section title={block.title}>
      <ol className="iui-steps">
        {block.steps.map((entry, index) => (
          <li key={index}>
            <p className="iui-text is-strong">{entry.title}</p>
            {entry.detail !== undefined && <p className="iui-text is-muted"><Inline text={entry.detail} /></p>}
          </li>
        ))}
      </ol>
    </Section>
  )
}

/** Checklist as a checkbox list or selectable cards; ticks stay in the card. */
export function ChecklistView({ block, component, checked, change }: {
  block: ChecklistBlock; component: string; checked: readonly string[]; change: (ids: string[]) => void
}) {
  const copy = useCopy()
  const done = `${String(checked.length)} / ${String(block.items.length)}`
  const progress = (isSpoken: boolean) => (
    <span className="iui-progress" {...isSpoken ? {} : { 'aria-hidden': true }}>
      <Meter value={checked.length} max={block.items.length} />
      <span>{done} {copy.done}</span>
    </span>
  )
  if (component === 'cards') {
    return (
      <Section title={block.title} aside={progress(true)}>
        <div className="iui-options">
          {block.items.map((item) => {
            const isChecked = checked.includes(item.id)
            return (
              <SelectableCard key={item.id} className={isChecked ? 'iui-option iui-task is-checked' : 'iui-option iui-task'} label={item.label} isSelected={isChecked}
                padding={3} onChange={(isSelected) => { change(isSelected ? [...checked, item.id] : checked.filter(id => id !== item.id)) }}>
                <span className="iui-tick" aria-hidden>{isChecked && <Icon name="check" />}</span>
                <span className="iui-text is-strong">{item.label}</span>
                {item.detail !== undefined && <span className="iui-text is-muted"><Inline text={item.detail} /></span>}
              </SelectableCard>
            )
          })}
        </div>
      </Section>
    )
  }
  return (
    <Section title={block.title} aside={progress(false)}>
      <CheckboxList label={block.title ?? done} isLabelHidden value={[...checked]} onChange={change} description={done}>
        {block.items.map(item => (
          <CheckboxListItem key={item.id} className="iui-check" value={item.id} align="first-line" label={<span className="iui-text">{item.label}</span>}
            {...item.detail === undefined ? {} : { description: <span className="iui-note"><Inline text={item.detail} /></span> }} />
        ))}
      </CheckboxList>
    </Section>
  )
}

/** Questions as collapsibles or a plain list. */
export function FaqView({ block, component }: { block: FaqBlock; component: string }) {
  if (component === 'list') {
    return (
      <Section title={block.title}>
        <dl className="iui-rows iui-flush">
          {block.items.map(item => (
            <div key={item.question} className="iui-row is-stacked">
              <dt className="iui-text is-strong">{item.question}</dt>
              <dd className="iui-text is-muted"><Inline text={item.answer} /></dd>
            </div>
          ))}
        </dl>
      </Section>
    )
  }
  return (
    <Section title={block.title}>
      <Folds items={block.items.map(item => ({ key: item.question, heading: item.question, body: item.answer, isOpen: true }))} />
    </Section>
  )
}

/** Sections as tabs, a radio list, or collapsibles; the chosen section's text shows below. */
export function SectionsView({ block, component, selected, select }: {
  block: SectionsBlock; component: string; selected: string | undefined; select: (id: string) => void
}) {
  const copy = useCopy()
  const current = block.sections.find(section => section.id === selected) ?? block.sections[0]
  if (component === 'accordion') {
    return (
      <Section title={block.title}>
        <Folds items={block.sections.map((section, index) => ({ key: section.id, heading: section.label, body: section.text, isOpen: index === 0 }))} />
      </Section>
    )
  }
  if (component === 'radio-list') {
    return (
      <Section title={block.title}>
        <RadioList label={block.title ?? copy.chooseSection} isLabelHidden value={current?.id ?? ''} onChange={select}>
          {block.sections.map(section => <RadioListItem key={section.id} value={section.id} align="first-line" label={<span className="iui-text">{section.label}</span>} />)}
        </RadioList>
        {current !== undefined && <div className="iui-panel iui-flush"><p className="iui-text"><Inline text={current.text} /></p></div>}
      </Section>
    )
  }
  return (
    <Section title={block.title}>
      <TabList value={current?.id ?? ''} onChange={select} hasDivider isFullBleed>
        {block.sections.map(section => <Tab key={section.id} value={section.id} label={section.label} />)}
      </TabList>
      {current !== undefined && <p className="iui-text"><Inline text={current.text} /></p>}
    </Section>
  )
}
