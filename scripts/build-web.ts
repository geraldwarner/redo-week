// Strips types and copies everything the page needs into docs/, which GitHub Pages can serve.
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { stripTypeScriptTypes } from 'node:module'

const at = (p: string) => new URL(`../${p}`, import.meta.url)
rmSync(at('docs'), { recursive: true, force: true })
mkdirSync(at('docs/data'), { recursive: true })
for (const f of ['src/engine', 'src/teams', 'src/moments', 'web/rating', 'web/app']) {
  const js = stripTypeScriptTypes(readFileSync(at(`${f}.ts`), 'utf8')).replace(/(from '\.)\.?\/(?:src\/)?([\w-]+)\.ts'/g, "$1/$2.js'")
  writeFileSync(at(`docs/${f.split('/')[1]}.js`), js)
}
for (const f of ['index.html', 'style.css']) cpSync(at(`web/${f}`), at(`docs/${f}`))
for (const f of ['pool', 'teams', 'odds', 'plays', 'redo']) cpSync(at(`data/${f}.json`), at(`docs/data/${f}.json`))
writeFileSync(at('docs/.nojekyll'), '')
console.log('built docs/')
