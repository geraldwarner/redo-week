// Strips types and copies everything the page needs into docs/, which GitHub Pages can serve.
import { createHash } from 'node:crypto'
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { stripTypeScriptTypes } from 'node:module'

const at = (p: string) => new URL(`../${p}`, import.meta.url)
const CODE = ['src/engine', 'src/teams', 'src/moments', 'web/rating', 'web/app'], PAGE = ['index.html', 'style.css'], DATA = ['pool', 'teams', 'odds', 'plays', 'redo', 'box']
// One fingerprint of everything shipped, added to every file address. Any change gets new addresses.
const hash = createHash('sha256')
for (const f of [...CODE.map(f => `${f}.ts`), ...PAGE.map(f => `web/${f}`), ...DATA.map(f => `data/${f}.json`)]) hash.update(readFileSync(at(f)))
const v = hash.digest('hex').slice(0, 10)
rmSync(at('docs'), { recursive: true, force: true })
mkdirSync(at('docs/data'), { recursive: true })
for (const f of CODE) {
  const js = stripTypeScriptTypes(readFileSync(at(`${f}.ts`), 'utf8')).replace(/(from '\.)\.?\/(?:src\/)?([\w-]+)\.ts'/g, `$1/$2.js?v=${v}'`).replace("VERSION = 'dev'", `VERSION = '${v}'`)
  writeFileSync(at(`docs/${f.split('/')[1]}.js`), js)
}
cpSync(at('web/style.css'), at('docs/style.css'))
writeFileSync(at('docs/index.html'), readFileSync(at('web/index.html'), 'utf8').replace('"style.css"', `"style.css?v=${v}"`).replace('"app.js"', `"app.js?v=${v}"`))
for (const f of DATA) cpSync(at(`data/${f}.json`), at(`docs/data/${f}.json`))
writeFileSync(at('docs/.nojekyll'), '')
console.log('built docs/', v)
