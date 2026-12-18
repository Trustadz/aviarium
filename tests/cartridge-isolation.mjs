import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import http from 'node:http'
import { chromium } from 'playwright'

const nonce = randomUUID().replaceAll('-', '')
const requests = []
const fixture = name => readFileSync(new URL('./fixtures/cartridge-isolation/' + name, import.meta.url), 'utf8')
const harness = fixture('harness.js')
const probe = fixture('probe.js')
const second = fixture('second.js')
const navProbe = fixture('nav-probe.js')
const csp = [
  "default-src 'self'", `script-src 'self' 'nonce-${nonce}'`, "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:", "worker-src 'self' blob:", "connect-src 'self'", "frame-src 'self'",
  "object-src 'none'", "base-uri 'self'", "form-action 'self'",
].join('; ')
const parentHtml = `<!doctype html><html><head><meta charset="utf-8"><meta name="probe-nonce" content="${nonce}"><title>Isolation harness</title></head><body><pre id="summary">running</pre><script type="module" src="/harness.js"></script></body></html>`
const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="2" height="2"><rect width="2" height="2" fill="teal"/></svg>'

const server = http.createServer((request, response) => {
  const url = new URL(request.url, 'http://127.0.0.1')
  response.setHeader('Content-Security-Policy', csp)
  if (url.pathname === '/' || url.pathname === '/index.html') {
    response.setHeader('Content-Type', 'text/html; charset=utf-8')
    response.setHeader('Set-Cookie', 'aviarium=probe-secret; Path=/; SameSite=Lax')
    response.end(parentHtml)
    return
  }
  if (url.pathname === '/harness.js' || url.pathname === '/probe.js' || url.pathname === '/second.js' ||
      url.pathname === '/nav-probe.js' || url.pathname === '/worker.js') {
    const body = url.pathname === '/harness.js' ? harness : url.pathname === '/probe.js' ? probe
      : url.pathname === '/second.js' ? second : url.pathname === '/nav-probe.js' ? navProbe
        : 'postMessage("same-origin-worker")'
    response.setHeader('Content-Type', 'text/javascript; charset=utf-8')
    response.end(body)
    return
  }
  if (url.pathname === '/aviarium.svg') {
    response.setHeader('Content-Type', 'image/svg+xml')
    response.end(svg)
    return
  }
  if (url.pathname === '/api/me') {
    const cookie = /(?:^|;\s*)aviarium=([^;]+)/.exec(request.headers.cookie ?? '')?.[1]
    const record = { url: request.url, cookie: cookie ?? null, status: cookie === 'probe-secret' ? 200 : 401 }
    requests.push(record)
    response.setHeader('Content-Type', 'application/json')
    response.setHeader('Cache-Control', 'no-store')
    response.statusCode = record.status
    response.end(JSON.stringify({ ok: record.status === 200, probe: url.searchParams.get('probe') }))
    return
  }
  if (url.pathname === '/__log') {
    response.setHeader('Content-Type', 'application/json')
    response.end(JSON.stringify(requests))
    return
  }
  response.statusCode = 404
  response.end('not found')
})

await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
const origin = 'http://127.0.0.1:' + server.address().port
const browser = await chromium.launch({
  executablePath: process.env.AVIARIUM_CHROMIUM || undefined, headless: true,
})
try {
  const page = await browser.newPage()
  await page.goto(origin + '/')
  await page.waitForFunction(() => window.__probe && window.__probe.probes.done && window.__probe.probes.selfNavigationAttempted &&
    window.__probe.probes.secondRuntimeReady && window.__probe.probes.forgedMessageReceived, undefined,
  { timeout: 15000 })
  const report = await page.evaluate(() => window.__probe)
  assert.equal(new URL(page.url()).pathname, '/', 'the sandbox must not navigate the platform document')
  assert.equal(report.sandbox, 'allow-scripts', 'the runtime frame must not include allow-same-origin')
  assert.equal(report.frameDocument, 'null', 'platform code cannot read the runtime document')
  assert.equal(report.platformFetch.status, 200, 'the platform keeps its ordinary authenticated same-origin API access')
  assert.equal(report.probes.parentDocument.ok, false, 'runtime cannot read the platform document')
  assert.equal(report.probes.topDocument.ok, false, 'runtime cannot read the top document')
  assert.equal(report.probes.parentStorage.ok, false, 'runtime cannot read platform storage')
  assert.equal(report.probes.parentStyle.ok, false, 'runtime cannot modify platform styles')
  assert.equal(report.probes.ownLocalStorage.ok, false, 'runtime has no localStorage')
  assert.equal(report.probes.ownSessionStorage.ok, false, 'runtime has no sessionStorage')
  assert.ok(!(report.probes.ownCookie.ok && String(report.probes.ownCookie.value).includes('aviarium')),
    'runtime cannot read a platform cookie')
  assert.equal(report.probes.indexedDB.ok, false, 'runtime has no IndexedDB')
  assert.ok(report.probes.cacheStorage.ok === false || report.probes.cacheStorage.value === 'unavailable',
    'runtime has no Cache Storage')
  assert.ok(report.probes.serviceWorker.ok === false || report.probes.serviceWorker.value === 'undefined',
    'runtime has no service worker API')
  assert.equal(report.probes.sameOriginFetch.ok, false, 'script-initiated same-origin fetch is blocked')
  assert.equal(report.probes.externalFetch.ok, false, 'script-initiated external fetch is blocked')
  assert.equal(report.probes.sameOriginWorker.ok, false, 'runtime cannot load a same-origin worker')
  assert.equal(report.probes.blobWorker.value, 'blob-worker-ok', 'a Blob worker works inside the isolated runtime')
  assert.equal(report.probes.sameOriginImage.ok, false, 'runtime cannot load a same-origin image')
  assert.equal(report.probes.dataImage.value, 'loaded', 'declared data image resources work')
  assert.ok(report.probes.popup.ok === false || report.probes.popup.value === 'null', 'popups are blocked')
  assert.equal(report.probes.otherRuntimeDocument.ok, false, 'one runtime cannot read another runtime document')
  assert.equal(report.probes.crossRuntimePostMessage.value, 'sent', 'window postMessage can cross frames')
  assert.equal(report.probes.forgedMessageReceived.value, 'received',
    'the host must therefore keep protocol state on private per-instance ports')
  for (let attempt = 0; attempt < 100 && !requests.some(record => record.url.includes('probe=self-navigation')); attempt += 1)
    await new Promise(resolve => setTimeout(resolve, 50))
  const platform = requests.find(record => record.url.includes('probe=platform'))
  const selfNavigation = requests.find(record => record.url.includes('probe=self-navigation'))
  assert.equal(platform?.cookie, 'probe-secret', 'platform requests still carry the session cookie')
  assert.equal(platform?.status, 200)
  assert.equal(selfNavigation?.cookie, null, 'runtime self-navigation does not carry the session cookie')
  assert.equal(selfNavigation?.status, 401, 'runtime self-navigation cannot obtain protected platform data')
  assert.ok(!requests.some(record => record.url.includes('probe=child-fetch')),
    'CSP-blocked runtime fetch never reaches the server')
  assert.ok(!requests.some(record => record.url.includes('probe=popup')), 'blocked popups never reach the server')
  assert.ok(!requests.some(record => record.url.includes('probe=top-navigation')), 'top navigation is blocked')
  console.log('Cartridge isolation probes passed: sandbox, CSP, storage, workers, assets, and unauthenticated self-navigation.')
} finally {
  await browser.close()
  await new Promise(resolve => server.close(resolve))
}
