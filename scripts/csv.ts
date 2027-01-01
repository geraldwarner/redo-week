import { createReadStream } from 'node:fs'
import { createInterface } from 'node:readline'
import { createGunzip } from 'node:zlib'

export type Row = Record<string, string>

function parse(line: string): string[] {
  const out: string[] = []
  let cur = '', quoted = false
  for (let i = 0; i < line.length; i++) {
    const c = line[i]
    if (c === '"') { if (quoted && line[i + 1] === '"') { cur += c; i++ } else quoted = !quoted }
    else if (c === ',' && !quoted) { out.push(cur); cur = '' }
    else cur += c
  }
  out.push(cur)
  return out
}

/** Reads the named columns from a gzipped nflverse CSV. */
export async function readRows(path: string, cols: string[]): Promise<Row[]> {
  const rl = createInterface({ input: createReadStream(path).pipe(createGunzip()), crlfDelay: Infinity })
  let idx: number[] | null = null
  const rows: Row[] = []
  for await (const line of rl) {
    const cells = parse(line)
    if (!idx) {
      idx = cols.map(c => cells.indexOf(c))
      const missing = cols.filter((_, i) => idx![i] < 0)
      if (missing.length) throw new Error(`${path} lacks columns: ${missing}`)
      continue
    }
    rows.push(Object.fromEntries(cols.map((c, i) => [c, cells[idx![i]]])))
  }
  return rows
}
