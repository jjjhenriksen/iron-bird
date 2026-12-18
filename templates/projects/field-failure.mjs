// Synthetic worked example only; no authorization or live side effects.
export function review({ incident, repair, followUp } = {}) {
  if (incident?.serial !== 'S7' || incident.revision !== 'A' || incident.log !== 'L2')
    return 'need incident'
  if (repair?.serial !== 'S7' || repair.id !== 'R3' || repair.from !== 'A' || repair.to !== 'B')
    return 'need repair'
  if (followUp?.serial !== 'S7' || followUp.revision !== 'B' ||
      followUp.after !== 'R3' || followUp.profile !== 'L2' ||
      !Number.isSafeInteger(followUp.cycles) || followUp.cycles < 1 ||
      !Number.isSafeInteger(followUp.resets) || followUp.resets < 0)
    return 'open'
  if (followUp.resets > 0) return 'reopen'
  return followUp.cycles >= 100 ? 'effective in observed window' : 'open'
}
