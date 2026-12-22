import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { loadTemplates } from '../../templates/specialists/kit.mjs'

export function loadBoardBriefs() {
  const kit = loadTemplates()
  const bytes = readFileSync(new URL('./statistics.md', import.meta.url))
  const pin = 'be382b3d13e37bc5c951bcf34c788e84af3d947c204e1ffc2968554a09d46037'
  if (createHash('sha256').update(bytes).digest('hex') !== pin ||
      !kit.metrologist || Object.hasOwn(kit, 'metrology') || Object.hasOwn(kit, 'statistics'))
    throw Error('Invalid calibration briefs')
  return Object.freeze({ ...kit, metrology:kit.metrologist, statistics:bytes.toString('utf8') })
}
