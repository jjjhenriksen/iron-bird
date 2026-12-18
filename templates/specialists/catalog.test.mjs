import test from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'

const roles = [
  'systems', 'requirements', 'safety', 'verification-validation',
  'incident-investigator', 'formal-methods', 'configuration-custodian', 'metrologist', 'manufacturing', 'supplier-quality', 'software', 'human-factors', 'standards-compliance',
  'engineering-education'
]
const files = readdirSync(import.meta.dirname).filter(name => name.endsWith('.md'))
const catalog = Object.fromEntries(files.map(name =>
  [name, readFileSync(new URL(name, import.meta.url), 'utf8')]))

function check(entries) {
  assert.deepEqual(Object.keys(entries).sort(), roles.map(role => role + '.md').sort())
  const seen = new Set()
  for (const [name, text] of Object.entries(entries)) {
    const questions = text.match(/^- .+\?$/gm) ?? []
    assert.equal(questions.length, 2, name)
    const example = text.match(/## Synthetic falsifier\n\n([^#]+)\n\n## Independent review/)?.[1]
    assert.ok(example?.trim(), name)
    for (const probe of [...questions, example]) {
      assert.ok(!seen.has(probe), name + ': repeated probe')
      seen.add(probe)
    }
    const normalized = text.replace(/\s+/g, ' ')
    for (const required of [
      '{scope}', '{criterion}', '{revision}', '{agentId}', 'pinned packet',
      'host must enforce read-only access and isolation', 'label the review informal',
      'Do not execute, write, contact peers', 'all reports are sealed and revealed',
      'only to the coordinator for sealing', 'Not run is not a pass',
      'Preserve dissent', 'Never implement, approve, merge, grade or certify',
      'Students direct fixes and personally merge'
    ]) assert.ok(normalized.includes(required), name + ': missing ' + required)
  }
}

test('fourteen standalone specialist profiles with distinct probes', () => check(catalog))

test('reject missing roles, copied probes and lost limits', () => {
  const { 'systems.md': systems, ...rest } = catalog
  assert.throws(() => check(rest), assert.AssertionError)
  assert.throws(() => check({ ...rest, 'systems.md': rest['software.md'] }), /repeated probe/)
  assert.throws(() => check({ ...rest, 'systems.md': systems.replace('or certify', '') }),
    /missing Never implement/)
})

test('supplier recommendations depend on lot traceability and reserve disposition', () => {
  const text = catalog['supplier-quality.md']
  function contract(prompt) {
    assert.match(prompt, /C4 identifies L8 .*70 Shore A\s+on L8\.[^\n]+recommend ACCEPT\./)
    assert.match(prompt, /Change only C4 to lot L9: recommend HOLD\./)
    assert.match(prompt, /The authorized acceptance owner decides\. Never accept or release a lot yourself\./)
  }
  contract(text)
  assert.throws(() => contract(text.replace('L9: recommend HOLD', 'L9: recommend ACCEPT')), assert.AssertionError)
  assert.throws(() => contract(text.replace('acceptance owner', 'reviewer')), assert.AssertionError)
})

test('metrologist keeps a straddling interval inconclusive despite an in-limit reading', () => {
  const prompt = catalog['metrologist.md']
  function checkTable(text) {
    assert.match(text, /Run M7 .*gauge G2 .*certificate C3 linked to standard\s+S1/)
    assert.match(text, /Budget U5 gives expanded uncertainty 4 µm \(k = 2\)/)
    assert.match(text, /D4 revision B .*at most 10000 µm at 20 °C/)
    const rows = [...text.matchAll(/^(\d+) \| \[(\d+), (\d+)\] \| (.+)$/gm)]
    assert.deepEqual(rows.map(row => Number(row[1])), [9996, 9998, 10005])
    for (const [, reading, low, high, finding] of rows) {
      assert.equal(Number(low), Number(reading) - 4)
      assert.equal(Number(high), Number(reading) + 4)
      assert.equal(finding, Number(high) <= 10000 ? 'within limit' :
        Number(low) > 10000 ? 'above limit' : 'inconclusive')
    }
  }
  checkTable(prompt)
  assert.throws(() => checkTable(prompt.replace('| inconclusive', '| within limit')), assert.AssertionError)
})

test('custodian reconstructs the cutover without substituting a revision for missing history', () => {
  const prompt = catalog['configuration-custodian.md']
  function checkHistory(text) {
    const rows = [...text.matchAll(/^(H\d+) \| (S\d+) \| ([A-Z]) \| (\d+) \| (\d+)$/gm)]
    const atIncident = records => records.filter(row => Number(row[4]) <= 8 && 8 < Number(row[5]))
      .map(row => row.slice(1, 4))
    assert.deepEqual(atIncident(rows), [['H2', 'S9', 'B']])
    assert.deepEqual(atIncident(rows.filter(row => row[1] !== 'H2')), [])
    assert.deepEqual(atIncident(rows.map(row => row[1] === 'H1' ? [...row.slice(0, 5), '9'] : row)),
      [['H1', 'S7', 'A'], ['H2', 'S9', 'B']])
    assert.match(text, /At tick 8 report S9 at D revision B from H2, different from approved A\./)
    assert.match(text, /Remove H2: unresolved\. Request the missing installation log/)
    assert.match(text, /change H1 removal to 9: ambiguous\./)
  }
  checkHistory(prompt)
  assert.throws(() => checkHistory(prompt.replace('H2: unresolved', 'H2: use C')), assert.AssertionError)
  assert.throws(() => checkHistory(prompt.replace('B | 8 |', 'B | 9 |')), assert.AssertionError)
})

test('formal reviewer challenges atomicity without extending the model verdict', () => {
  const prompt = catalog['formal-methods.md']
  function checkScope(text) {
    const traces = [...text.matchAll(/^(Model|Split) trace: (.+)$/gm)]
      .map(match => match[2].split(' -> '))
    assert.deepEqual(traces, [['10', '01', '10'], ['10', '11', '01']])
    const exclusive = bits => bits !== '11'
    assert.ok(traces[0].every(exclusive))
    assert.equal(traces[1].findIndex(bits => !exclusive(bits)), 1)
    assert.match(text, /Model verdict: I holds in M2 under A1\./)
    assert.match(text, /Challenge A1: no evidence rules out setting B before clearing A/)
    assert.match(text, /Deployment verdict: not established\./)
  }
  checkScope(prompt)
  for (const altered of [prompt.replace('not established', 'approved'),
    prompt.replace('10 -> 11', '10 -> 00')])
    assert.throws(() => checkScope(altered), assert.AssertionError)
})

test('incident investigator separates hypotheses and hands off corrective action', () => {
  const prompt = catalog['incident-investigator.md']
  function checkIncident(text) {
    assert.match(text, /^Fact F1: Receiver log L3 records frames 41 and 43 but no frame 42\.$/m)
    assert.match(text, /^Hypothesis H1: The sensor skipped frame 42\.$/m)
    assert.match(text, /^Hypothesis H2: The link dropped frame 42\.$/m)
    assert.match(text, /^Cause: unresolved\./m)
    const actors = [/Investigator (P\d+) reports/, /Effectiveness check: independent verifier (P\d+)/,
      /Corrective-action signoff: decision owner (P\d+)/].map(pattern => {
      const match = text.match(pattern)
      assert.ok(match)
      return match[1]
    })
    assert.equal(new Set(actors).size, 3)
  }
  checkIncident(prompt)
  for (const altered of [prompt.replace('Hypothesis H1', 'Fact H1'),
    prompt.replace('Cause: unresolved', 'Cause: link loss'), prompt.replace('P3', 'P1')])
    assert.throws(() => checkIncident(altered), assert.AssertionError)
})
