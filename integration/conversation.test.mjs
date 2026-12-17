import test from 'node:test'
import assert from 'node:assert/strict'
import { registerProjectConversation } from './conversation.mjs'
import { decodeManifest, encodeManifest, normalizeConfiguration } from '../packages/core/index.mjs'

const project = { schemaVersion: 1, id: 'settings', projectId: 'synthetic', revision: 1, name: 'Bench' }
const preview = data => '/project preview ' + JSON.stringify(data)

function conversation() {
  let command
  registerProjectConversation({ registerCommand(entry) { command = entry } })
  assert.equal(command.requireAuth, true)
  assert.equal(command.acceptsArgs, true)
  return message => {
    const [name, ...args] = message.split(' ')
    assert.equal(name, '/' + command.name)
    return command.handler({ args: args.join(' ') }).text
  }
}

function request(send, data) {
  const reply = send(preview(data))
  const expected = normalizeConfiguration('file', JSON.stringify(data))
  const [, json, confirm] = reply.match(/^Preview only:\n(.+)\nReply with (\/project confirm [\da-f-]+)$/)
  assert.deepEqual(JSON.parse(json), expected)
  return confirm
}

test('only the latest confirmation exports the normalized file, once and in its own conversation', () => {
  const send = conversation()
  const old = request(send, project)
  const edited = { ...project, name: 'Updated bench' }
  const confirm = request(send, edited)
  assert.match(send(old), /^No matching/)
  assert.match(conversation()(confirm), /^No matching/)
  const file = send(confirm)
  const expected = normalizeConfiguration('file', JSON.stringify(edited))
  assert.equal(file, encodeManifest(expected))
  assert.deepEqual(decodeManifest(file), expected)
  assert.match(send(confirm), /^No matching/)
})

test('policy edits cannot modify confirmation or leave an earlier preview usable', () => {
  const send = conversation()
  const confirm = request(send, project)
  assert.match(send(confirm + ' {"policy":{}}'), /^No matching/)
  assert.match(send(preview({ ...project, instructorPolicy: { minimum: 0 } })), /^Preview refused/)
  assert.match(send(confirm), /^No matching/)
})

test('an empty or whitespace-separated invalid preview retires the earlier export', () => {
  const send = conversation()
  for (const attempt of ['preview', 'preview\t{"instructorPolicy":{}}', 'preview\n{']) {
    const previous = request(send, project)
    const reply = send('/project ' + attempt)
    assert.match(send(previous), /^No matching/)
    assert.match(reply, /^Preview refused/)
  }
  assert.equal(JSON.parse(send(request(send, project))).name, project.name)
})
