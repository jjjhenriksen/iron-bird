// Caller supplies both tools explicitly. The receiving records keep their
// independent project identity; never relabel them to match the preview.
export async function traceProject(preview, trace, input, { answer, requirement, evidence }) {
  const { details: { snapshot } } = await preview.execute('project-preview', input)
  const { schemaVersion, projectId, id, revision } = snapshot
  const design = { schemaVersion, projectId, id, revision }
  return trace.execute('requirements-trace', { design, answer, requirement, evidence })
}
