import { readFileSync } from 'node:fs'
export const load = (name: string) => JSON.parse(readFileSync(new URL(`../data/${name}`, import.meta.url), 'utf8'))
