const nonce = document.querySelector('meta[name="probe-nonce"]').content
const probeScript = await fetch('/probe.js').then(response => response.text())
const secondScript = await fetch('/second.js').then(response => response.text())
const navScript = await fetch('/nav-probe.js').then(response => response.text())
const report = { probes: {} }
window.__probe = report

function childHtml(script) {
  return '<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="' +
    "default-src 'none'; script-src 'nonce-" + nonce + "'; style-src 'unsafe-inline'; img-src data:; worker-src blob:; connect-src 'none'; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'" +
    '"></head><body><script type="module" nonce="' + nonce + '">' + script.replace(/<\/script/gi, '<\\/script') +
    '</script></body></html>'
}
function frame(srcdoc) {
  const element = document.createElement('iframe')
  element.setAttribute('sandbox', 'allow-scripts')
  element.srcdoc = srcdoc
  return element
}
const second = frame(childHtml(secondScript))
const probe = frame(childHtml(probeScript))
const selfNavigation = frame(childHtml(navScript))
document.body.append(second, probe, selfNavigation)
try { report.frameDocument = probe.contentDocument === null ? 'null' : 'accessible' }
catch (error) { report.frameDocument = error.name }
report.sandbox = probe.getAttribute('sandbox')
window.addEventListener('message', event => {
  const data = event.data
  if (!data || typeof data !== 'object') return
  if (data.type !== 'probe') return
  report.probes[data.probe] = { source: event.source === probe.contentWindow ? 'probe'
    : event.source === second.contentWindow ? 'second' : event.source === selfNavigation.contentWindow ? 'navigation' : 'unknown',
  ...data.result }
})
try {
  const response = await fetch('/api/me?probe=platform')
  report.platformFetch = { status: response.status, ok: response.ok }
} catch (error) { report.platformFetch = { error: String(error) } }
document.getElementById('summary').textContent = JSON.stringify(report)
