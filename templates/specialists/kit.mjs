import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'

// Detect distribution drift, not replacement of this module.
const pins = {
  "systems": [
    "systems.md",
    "1f81e63810d8c5895be7e7b13d2f486bf3fd42f05851e602d87333e215a3cd49"
  ],
  "requirements": [
    "requirements.md",
    "4d4616a8ce096f3d90dceb1d14ee9a122ecec877b119c1de4f76f3d68c4b420f"
  ],
  "safety": [
    "safety.md",
    "794cae0112225d48c81f58fc24e1bd75eac5b9771c0eaeae50c2bec812a90a4a"
  ],
  "verification-validation": [
    "verification-validation.md",
    "e5b6a30ddf3e4c187a91088a54596c3cbd7b8bd909a92ee271ab81779cbc1d28"
  ],
  "incident-investigator": [
    "incident-investigator.md",
    "a216d38bc506ecbb32c25a27847b0b2d77243a1dfe9d890f0a99aa6766f8e8e9"
  ],
  "formal-methods": [
    "formal-methods.md",
    "25173c17e76041d5915dfc686520162da6f2ff6b6bf70941566c4b07a2d41ba7"
  ],
  "configuration-custodian": [
    "configuration-custodian.md",
    "bf176e455892a25df9ff31ac79535ef68e8193413a5f502f905ea0e5d839dc1d"
  ],
  "metrologist": [
    "metrologist.md",
    "4587bdc00e76f5fcda63ab5b7ae3905d79c79de972fe0fef98f2f11526b2a889"
  ],
  "manufacturing": [
    "manufacturing.md",
    "a93f1304e35d20b10c0424778198fb504e478dfeeaa12f318a362e11ec3fbf3f"
  ],
  "supplier-quality": [
    "supplier-quality.md",
    "7b443706772b823f24e55a8b71e359199b926ed674b6a5e3f18b2135b3c286fd"
  ],
  "software": [
    "software.md",
    "e3b6eb36f96a3cc541b70d89c404c9f6f8ff135bc23df16e91cc99d6e228c65f"
  ],
  "human-factors": [
    "human-factors.md",
    "50ba96e090be479174889c97188b4ffd71f54651c54ad0aa317f28ca951e396f"
  ],
  "standards-compliance": [
    "standards-compliance.md",
    "8ccce50921e79ae54231a4c8269e73f0d518d3682abd0aa440519dd45a416ae6"
  ],
  "engineering-education": [
    "engineering-education.md",
    "a60aa95f8d719cafbc580a4863e485f3934a5ceee5b94c01ffc038ba1954b164"
  ]
}

export function loadTemplates() {
  return Object.freeze(Object.fromEntries(Object.entries(pins).map(([role, [file, expected]]) => {
    const bytes = readFileSync(new URL(file, import.meta.url))
    if (createHash('sha256').update(bytes).digest('hex') !== expected)
      throw Error('Template mismatch: ' + role)
    return [role, bytes.toString('utf8')]
  })))
}
