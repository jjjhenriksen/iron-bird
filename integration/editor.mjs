import { readFileSync, writeFileSync } from 'node:fs'
import { createInterface } from 'node:readline'
import { encodeManifest, normalizeConfiguration } from '../packages/core/index.mjs'

async function edit(source, destination) {
  if (!source || !destination) throw Error('Usage: node integration/editor.mjs INPUT.json NEW.json')
  const project = normalizeConfiguration('file', readFileSync(source, 'utf8'))
  console.log('Project:', JSON.stringify(project.projectId), 'Revision:', JSON.stringify(project.revision))
  console.log('Current name:', JSON.stringify(project.name))
  const keyboard = createInterface({ input:process.stdin, output:process.stdout })
  try {
    const lines = keyboard[Symbol.asyncIterator]()
    process.stdout.write('New name (Enter cancels): ')
    const name = (await lines.next()).value?.trim()
    if (!name) return console.log('Cancelled.')
    const next = normalizeConfiguration('ui', { ...project, name })
    console.log('Preview:', JSON.stringify(next.name), '→', JSON.stringify(destination))
    process.stdout.write('Type SAVE to create the file, or Enter to cancel: ')
    if ((await lines.next()).value !== 'SAVE') return console.log('Cancelled.')
    writeFileSync(destination, encodeManifest(next), { flag:'wx', mode:0o600 })
    console.log('Saved.')
  } finally {
    keyboard.close()
  }
}

try {
  await edit(...process.argv.slice(2))
} catch (error) {
  console.error(error.code === 'EEXIST' ? 'File exists. Choose a new destination.' :
    'Editor stopped: ' + JSON.stringify(error.message))
  process.exitCode = 1
}
