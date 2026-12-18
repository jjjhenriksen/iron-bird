import { triggers } from '../packages/checkride/policy.mjs'

// Parsed GitHub REST pull request, not a webhook or an authenticated event.
// Caller supplies independent pins and a protected threshold in changed lines.
export function planPullRequest(snapshot, { repository, number, head, threshold }) {
  if (typeof repository !== 'string' || !/^[\w.-]+\/[\w.-]+$/.test(repository) ||
      !Number.isSafeInteger(number) || number < 1 ||
      typeof head !== 'string' || !/^[a-f0-9]{40}$/.test(head) ||
      snapshot?.state !== 'open' || snapshot.number !== number ||
      snapshot.base?.repo?.full_name !== repository || snapshot.head?.sha !== head)
    throw new TypeError('Expected pinned open pull request')

  const { additions, deletions } = snapshot
  if (![additions, deletions].every(n => Number.isSafeInteger(n) && n >= 0) ||
      !Number.isSafeInteger(additions + deletions))
    throw new TypeError('Expected exact changed line counts')

  const plan = triggers({ pr: true, change: additions + deletions }, threshold)
  return { source: 'github-rest', repository, number, head, additions, deletions,
    threshold, ...plan, status: 'Not run' }
}
