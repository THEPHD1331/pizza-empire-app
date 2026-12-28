import { readFileSync, existsSync } from 'node:fs'
import { resolve } from 'node:path'

const config = JSON.parse(readFileSync('firebase.json', 'utf8'))
if (config.hosting?.public !== 'dist' ||
    !config.hosting.rewrites?.some((r) => r.source === '**' && r.destination === '/index.html')) {
  throw new Error('Hosting must serve dist with an index.html fallback.')
}
const html = readFileSync('dist/index.html', 'utf8')
const assets = [...html.matchAll(/(?:src|href)="(\/[^"]+)"/g)].map((m) => m[1])
for (const asset of assets) {
  if (!existsSync(resolve('dist', '.' + asset))) throw new Error('Missing build asset: ' + asset)
}
console.log('Hosting configuration and built entry assets verified.')
