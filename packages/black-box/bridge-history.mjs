// CR-003: a build finding anchors its field evidence via Black Box findingId.
// Event timestamp is the source instant, not the order of ingestion.
const fields = ['specimen', 'adhesive', 'cure']
const present = value => typeof value === 'string' && value.trim().length > 0

export function replayBridgeHistory(box, scope) {
  const { projectId, revision, source } = scope
  if (!fields.every(key => present(scope[key])) ||
      (source !== undefined && !present(source))) {
    throw new TypeError('Specify specimen, adhesive, cure and a nonblank source if filtering')
  }
  const matches = event => event.revision === revision &&
    fields.every(key => event.payload[key] === scope[key])
  const events = box.replay(projectId)
  const builds = events.filter(event => event.type === 'finding' &&
    event.payload.kind === 'bridge-build' && matches(event))
  if (builds.length !== 1) throw new RangeError('Expected exactly one matching bridge build')

  const [build] = builds
  const timeline = [{ event: build, predatesBuild: false }]
  for (const event of events) {
    if (event.type !== 'evidence' || event.payload.kind !== 'bridge-observation') continue
    const linked = event.payload.findingId === build.id
    if (linked !== matches(event)) throw new RangeError('Observation conflicts with build reference')
    if (!linked || (source !== undefined && event.source !== source)) continue
    timeline.push({ event, predatesBuild: Date.parse(event.timestamp) < Date.parse(build.timestamp) })
  }
  return timeline.sort((a, b) => Date.parse(a.event.timestamp) - Date.parse(b.event.timestamp))
}
