// Ziffr's answer to "What is filled", read before anything else (#3574): the node never fails on a status, so a refused key arrives as an item
// that holds Ziffr's error, and is said here in plain words instead of looking like a Feed without Metrics.
function checkFeedAnswer(pages) {
  for (const p of pages) {
    const e = p && typeof p === 'object' ? p.error : undefined;
    if (e === undefined || e === null) continue;
    const code = typeof e === 'object' ? String(e.code ?? '') : '';
    const message = String(typeof e === 'object' ? (e.message ?? code) : e).slice(0, 300);
    if (code === 'unauthorized' || code === 'forbidden' || /\b40[13]\b/.test(message)) {
      throw new Error('Ziffr refused the key: ' + message.replace(/\.?$/, '.') + ' Check the Feed Key in the credential "Ziffr Feed Key" (name Authorization, value Bearer <your Feed Key>) and the address in Settings; "Check my setup" on the Feed in Ziffr says whether the key is one of its keys. No figure was sent.');
    }
    throw new Error('Ziffr did not hand over the Feed\'s Metrics' + (code ? ' (' + code + ')' : '') + ': ' + message.replace(/\.?$/, '.') + ' No figure was sent.');
  }
  if (!pages.some((p) => p && typeof p === 'object' && p.metrics && Array.isArray(p.metrics.items))) {
    throw new Error('Ziffr did not answer with the Feed\'s Metrics. Check the address in Settings (the one you open Ziffr at) and the Feed Key; "Check my setup" on the Feed in Ziffr tells which. No figure was sent.');
  }
}
