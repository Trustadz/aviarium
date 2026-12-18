window.addEventListener('message', event => {
  if (event.data && event.data.type === 'forged') {
    parent.postMessage({ type: 'probe', probe: 'forgedMessageReceived', result: { ok: true, value: 'received' } }, '*')
  }
})
parent.postMessage({ type: 'probe', probe: 'secondRuntimeReady', result: { ok: true, value: 'ready' } }, '*')
