/** Package the same production build for a file:// briefcase without a server.
 * Only the compact model and known file fingerprints are available in this edition.
 */
import { readFile, writeFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'

const read = (file) => readFile('dist/' + file, 'utf8')
const base = async (file) => (await readFile('dist/' + file)).toString('base64')
const html = await read('index.html')
const bundle = html.match(
  /<script type="module" crossorigin src="\.\/(assets\/index-[\w-]+\.js)"><\/script>/,
)
const css = html.match(/<link rel="stylesheet" crossorigin href="\.\/(assets\/index-[\w-]+\.css)">/)
assert.ok(bundle && css, 'Missing the production entry, build with Vite first')
const logo = 'data:image/svg+xml;base64,' + (await base('mark.svg'))
const code = (await read(bundle[1])).replaceAll('./mark.svg', logo)
const style = (await read(css[1])).replaceAll(
  '../fonts/title.woff2',
  'data:font/woff2;base64,' + (await base('fonts/title.woff2')),
)
assert.ok(!/<\/script/i.test(code) && !/<\/style/i.test(style))
assert.ok(!style.includes('../fonts/'))
const hash = createHash('sha256').update(code).digest('base64')
const csp =
  "default-src 'none'; connect-src 'none'; script-src 'sha256-" +
  hash +
  "'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; object-src 'none'; base-uri 'none'; form-action 'none'"
const licenses = await Promise.all(
  [
    'fonts/OFL.txt',
    'model/LICENSE.txt',
    'licenses/lucide-react.txt',
    'licenses/fflate.txt',
    'licenses/react.txt',
    'licenses/react-dom.txt',
    'licenses/scheduler.txt',
  ].map(async (f) => f + '\n' + (await read(f))),
)
const safe = licenses
  .join('\n\n')
  .replaceAll('&', '&amp;')
  .replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;')
const assets =
  '<div id="packed-evidence" hidden>' +
  (await base('evidence.json')) +
  '</div><pre id="license-text" hidden>' +
  safe +
  '</pre>'
const output = html
  .replace('见微 · 投资事件追踪', '见微 · 离线核对')
  .replace(/content="default-src [^"]+"/, () => 'content="' + csp + '"')
  .replace('./mark.svg', logo)
  .replace(css[0], () => '<style>' + style + '</style>')
  .replace(bundle[0], '')
  .replace('</body>', () => assets + '<script type="module">' + code + '</script></body>')
assert.ok(!output.includes('<script type="module" crossorigin') && !output.includes('href="./'))
await writeFile('dist/offline.html', output)
console.log('Self-contained HTML:', Buffer.byteLength(output), 'bytes')
