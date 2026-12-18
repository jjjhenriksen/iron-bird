import { readFileSync } from 'node:fs'
import { compose } from './index.mjs'

function exact(row, keys, path) {
  if (!row || typeof row !== 'object' || Array.isArray(row) ||
      Object.keys(row).length !== keys.length || !keys.every(k => Object.hasOwn(row, k)))
    throw TypeError(path + ': expected only ' + keys.join(', '))
}

const label = s => typeof s === 'string' && s.length && s.trim() === s

export function parseExercise(json) {
  if (typeof json !== 'string') throw TypeError('Expected JSON text')
  const exercise = JSON.parse(json, (key, value, { source }) => {
    if (['schemaVersion', 'revision'].includes(key) && typeof value === 'number' &&
        source !== String(value)) throw TypeError('Invalid numeric pin: ' + key)
    return value
  })
  exact(exercise, ['header', 'packs', 'units', 'inputs'], '$')
  const { header, packs, units, inputs } = exercise
  compose(header, packs)
  if (!Array.isArray(units) || !units.length || !units.every(label) || new Set(units).size !== units.length)
    throw TypeError('$.units: expected distinct unit symbols')
  if (!Array.isArray(inputs) || !inputs.length) throw TypeError('$.inputs: expected measurements')
  const names = new Set()
  for (const [i, input] of inputs.entries()) {
    const path = '$.inputs[' + i + ']'
    exact(input, ['name', 'value', 'unit'], path)
    if (!label(input.name) || names.has(input.name)) throw TypeError(path + '.name: expected unique name')
    names.add(input.name)
    if (!Number.isFinite(input.value)) throw TypeError(path + '.value: expected finite number')
    if (!units.includes(input.unit)) throw TypeError(path + '.unit: undeclared unit')
  }
  return exercise
}

export function loadExercise(file) {
  return parseExercise(new TextDecoder('utf-8', { fatal: true }).decode(readFileSync(file)))
}

if (import.meta.main) {
  try {
    if (process.argv.length !== 3) throw Error('Usage: node sdk.mjs exercise.json')
    const exercise = loadExercise(process.argv[2])
    console.log('Valid exercise: ' + exercise.packs.length + ' pack(s)')
  } catch (error) {
    console.error(error.message)
    process.exitCode = 1
  }
}
