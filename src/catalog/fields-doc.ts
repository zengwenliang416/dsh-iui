/** Compact field lists generated from the block schemas, so validation and documentation never diverge. */

/** The schema node fields this generator reads. */
interface FieldSchema {
  readonly type?: string
  readonly required?: boolean
  readonly description?: string
  readonly enum?: readonly unknown[]
  readonly items?: FieldSchema
  readonly properties?: Readonly<Record<string, FieldSchema>>
  readonly oneOf?: readonly FieldSchema[]
}

const INLINE_NOTE = 'Fields marked inline Markdown accept **bold**, `inline code`, and [text](https://…) links; any other Markdown or HTML shows as typed.'

function typeName(schema: FieldSchema): string {
  if (schema.enum !== undefined) return schema.enum.map(value => JSON.stringify(value)).join(' | ')
  if (schema.oneOf !== undefined) return schema.oneOf.map(typeName).join(' | ')
  if (schema.type === 'array') return schema.items?.properties === undefined ? `${typeName(schema.items ?? {})}[]` : 'list of objects'
  return schema.type ?? 'value'
}

function lines(fields: Readonly<Record<string, FieldSchema>>, indent: string, prefix: string, inline: ReadonlySet<string>): string[] {
  return Object.entries(fields).flatMap(([name, schema]) => {
    const path = `${prefix}${name}`
    const traits = [typeName(schema), ...inline.has(path) ? ['inline Markdown'] : [], ...schema.required === true ? ['required'] : []].join(', ')
    const head = `${indent}- ${name} (${traits})${schema.description === undefined ? '' : `: ${schema.description}`}`
    const nested = schema.properties ?? schema.items?.properties
    return nested === undefined ? [head] : [head, ...lines(nested, `${indent}  `, `${path}.`, inline)]
  })
}

/**
 * Render a block type's fields as an indented list.
 * @param fields - The block's field schemas.
 * @param inline - Dotted paths of the fields that render inline Markdown; they are marked, and a note explains the subset.
 * @returns One line per field, nested fields indented below their parent.
 */
export function describeFields(fields: Readonly<Record<string, FieldSchema>>, inline: readonly string[] = []): string {
  const list = lines(fields, '', '', new Set(inline))
  return (inline.length === 0 ? list : [...list, INLINE_NOTE]).join('\n')
}
