function validRevision(value) {
  return (typeof value === 'string' && value.trim().length > 0) ||
    (Number.isSafeInteger(value) && value > 0)
}

// Synthetic convention for a mode sourced from one requirement. The Risk
// snapshot has its own revision. Never regenerate its source during review.
export function requirementSource({ synthetic, projectId, rows, draft }) {
  if (synthetic !== true || rows.length !== 1) throw TypeError('Expected one synthetic trace')
  const [{ id, revision }] = rows
  if (!draft || draft.projectId !== projectId || draft.id !== id || draft.revision !== revision)
    throw TypeError('Requirements draft pins differ from the trace')
  if (![projectId, id].every(value => typeof value === 'string' && value.trim()))
    throw TypeError('Expected a complete requirement source identity')
  if (!validRevision(revision)) throw TypeError('Expected a requirement revision')
  return JSON.stringify(['requirement/v1', projectId, id, revision])
}

// Inputs are the two registered tools' details, not independent attestations.
export function reviewRequirementLink(requirements, risk) {
  if (risk.synthetic !== true || !risk.paths.length) throw TypeError('Expected synthetic Risk paths')
  if (typeof risk.modeId !== 'string' || !risk.modeId.trim()) throw TypeError('Expected a Risk mode ID')
  const { residualRisk, revision: riskRevision } = risk
  if (!validRevision(riskRevision))
    throw TypeError('Expected a Risk snapshot revision')
  if (residualRisk !== 'unresolved') throw TypeError('Expected unresolved residual risk')
  const source = risk.paths[0].chain[0].source
  const expected = requirementSource(requirements)
  const matches = risk.projectId === requirements.projectId && source === expected &&
    risk.paths.every(({ chain: [mode] }) =>
      mode.kind === 'mode' && mode.id === risk.modeId && mode.source === source)
  return { modeId: risk.modeId, riskRevision, source, expected,
    link: matches ? 'resolved' : 'needs-review', residualRisk }
}
