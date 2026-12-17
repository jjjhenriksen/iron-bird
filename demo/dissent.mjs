// Synthetic display fixture only. The coordinator, not the browser, selects
// which document to send. No reviewer content in the sealed document.
export function dissentPage(stage) {
  if (!['sealed', 'revealed'].includes(stage)) throw Error('Unknown stage')
  const body = stage === 'sealed' ? '<p>2 of 2 reviews sealed</p>' : `
    <article><h2>Finding</h2><p>Remove the next-day label. Both timestamps fall on March 15 in UTC.</p></article>
    <article><h2>Dissent</h2><p>Keep the next-day label. Departure is March 14 locally and arrival is March 15 locally.</p></article>
    <p>Disputed · Check the local dates before deciding.</p>`
  return `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Iron Bird · Flight A</title>
<style>
body { margin:0; background:#1e252e; color:#f3f5f7; font:1.1rem/1.55 system-ui }
main { max-width:54rem; margin:auto; padding:1rem; overflow-wrap:anywhere }
header { border-bottom:2px solid #d9b46d; color:#c8d2da; padding-bottom:.7rem }
h1 { font-size:1.6rem }
section { display:grid; gap:1rem; grid-template-columns:repeat(auto-fit,minmax(min(20rem,100%),1fr)) }
article { background:#333b46; padding:1rem }
h2 { margin:0; font-size:1.25rem }
p { margin:.5rem 0 }
section > p { grid-column:1/-1 }
</style>
<main><header>Iron Bird · Synthetic · CR-001 · Revision A</header>
<h1>Flight A review</h1><section>${body}</section></main>
</html>`
}

if (import.meta.main) console.log(dissentPage(process.argv[2]))
