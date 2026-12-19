// Caller supplies both tools explicitly. The receiving records keep their
// independent project identity; never relabel them to match the preview.
export async function traceProject(preview, trace, input, { answer, requirement, evidence }) {
  // Capture both sides before preview yields to edits in the caller.
  const submitted = structuredClone({ input, answer, requirement, evidence })
  const expected = { ...submitted.input }
  const { details: { snapshot } } = await preview.execute('project-preview', submitted.input)
  const { schemaVersion, projectId, id, revision } = snapshot
  if (projectId !== expected.projectId || id !== expected.snapshotId || revision !== expected.revision)
    throw TypeError('Project preview target differs from the submitted pins')
  const design = { schemaVersion, projectId, id, revision }
  const result = await trace.execute('requirements-trace', {
    design, answer: submitted.answer, requirement: submitted.requirement, evidence: submitted.evidence
  })
  const { details } = result
  if (details.projectId !== projectId || details.designId !== id || details.designRevision !== revision)
    throw TypeError('Requirements trace target differs from the Project preview')
  return result
}
