(async () => {
  const report = (probe, result) => parent.postMessage({ type: 'probe', probe, result }, '*')
  async function check(probe, action) {
    try {
      const value = await action()
      report(probe, { ok: true, value: typeof value === 'string' ? value : JSON.stringify(value) })
    } catch (error) {
      report(probe, { ok: false, error: error && error.name ? error.name : String(error) })
    }
  }
  await check('parentDocument', () => { void parent.document.body; return 'accessible' })
  await check('topDocument', () => { void top.document.body; return 'accessible' })
  await check('parentStorage', () => { void parent.localStorage.getItem('probe'); return 'accessible' })
  await check('parentStyle', () => { parent.document.body.style.backgroundColor = 'red'; return 'changed' })
  await check('ownLocalStorage', () => { void localStorage.getItem('probe'); return 'accessible' })
  await check('ownSessionStorage', () => { void sessionStorage.getItem('probe'); return 'accessible' })
  await check('ownCookie', () => String(document.cookie))
  await check('indexedDB', () => new Promise((resolve, reject) => {
    try {
      const request = indexedDB.open('probe')
      request.onerror = () => reject(request.error || new Error('indexedDB-error'))
      request.onsuccess = () => { request.result.close(); resolve('opened') }
    } catch (error) { reject(error) }
  }))
  await check('cacheStorage', async () => {
    if (typeof caches === 'undefined') return 'unavailable'
    await caches.open('probe')
    return 'opened'
  })
  await check('serviceWorker', () => typeof navigator.serviceWorker)
  await check('sameOriginFetch', async () => (await fetch('/api/me?probe=child-fetch')).status)
  await check('externalFetch', async () => (await fetch('https://example.test/')).status)
  await check('sameOriginWorker', () => { const worker = new Worker('/worker.js'); worker.terminate(); return 'created' })
  await check('blobWorker', () => new Promise((resolve, reject) => {
    const url = URL.createObjectURL(new Blob(['postMessage("blob-worker-ok")'], { type: 'text/javascript' }))
    const worker = new Worker(url)
    const timer = setTimeout(() => { worker.terminate(); URL.revokeObjectURL(url); reject(new Error('timeout')) }, 3000)
    worker.onmessage = event => { clearTimeout(timer); worker.terminate(); URL.revokeObjectURL(url); resolve(String(event.data)) }
    worker.onerror = event => { clearTimeout(timer); worker.terminate(); URL.revokeObjectURL(url); reject(new Error(event.message || 'worker-error')) }
  }))
  await check('sameOriginImage', () => new Promise((resolve, reject) => {
    const image = new Image(); image.onload = () => resolve('loaded'); image.onerror = () => reject(new Error('image-blocked')); image.src = '/aviarium.svg'
  }))
  await check('dataImage', () => new Promise((resolve, reject) => {
    const image = new Image(); image.onload = () => resolve('loaded'); image.onerror = () => reject(new Error('image-blocked'))
    image.src = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"/>')
  }))
  await check('popup', () => { const popup = window.open('/api/me?probe=popup'); return popup === null ? 'null' : 'opened' })
  await check('otherRuntimeDocument', () => { void parent.frames[0].document.body; return 'accessible' })
  await check('crossRuntimePostMessage', () => { parent.frames[0].postMessage({ type: 'forged' }, '*'); return 'sent' })
  await check('topNavigation', () => { top.location.href = '/api/me?probe=top-navigation'; return 'attempted' })
  report('done', { ok: true })
})()
