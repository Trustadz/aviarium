parent.postMessage({ type: 'probe', probe: 'selfNavigationAttempted', result: { ok: true, value: 'attempted' } }, '*')
setTimeout(() => { location.href = '/api/me?probe=self-navigation' }, 100)
