import { isDeepStrictEqual } from 'node:util'
import { flightContract, verifyFlight } from './flight.mjs'
import { nonblank, result } from './records.mjs'

// The coordinator authenticates the receipt and supplies the reviewed pins.
export function verifyFlightReceipt(contract, review, receipt) {
  if (!isDeepStrictEqual(contract, flightContract(contract.projectId, contract.revision)))
    throw new TypeError('Unexpected CR-001 criteria')
  const block = reason => result(contract, 'blocked', reason)
  if (review?.authorized !== true) return block('Runner authorization required')
  const { runner, implementer, sha256, runId } = review
  if (![runner, implementer, runId, sha256].every(nonblank) || runner.trim() === implementer.trim() ||
      !/^[a-f0-9]{64}$/.test(sha256)) return block('Independent runner and reviewed pins required')
  const implementation = { ...contract.dependencies[0], sha256 }
  if (receipt?.runner !== runner || receipt.runId !== runId ||
      !isDeepStrictEqual(receipt.contract, contract) ||
      !isDeepStrictEqual(receipt.implementation, implementation))
    return block('Receipt does not match the reviewed run')
  const { outputs } = receipt
  if (!Array.isArray(outputs) || outputs.length !== contract.cases.length ||
      !contract.cases.every(({ id }, i) => outputs[i]?.id === id))
    return block('Expected one ordered output per case')
  const checked = verifyFlight(contract, { authorized: true,
    runner: ({ id }) => outputs.find(row => row.id === id) })
  return { ...checked, run: { runner, implementer, runId, implementation } }
}
