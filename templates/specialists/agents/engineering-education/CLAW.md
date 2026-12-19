---
{
  "schemaVersion": 1,
  "agent": {
    "id": "iron-bird-engineering-education",
    "name": "Engineering education reviewer",
    "description": "Compare the objective with the choice actually left to the learner. Propose a transfer question.",
    "tools": {
      "profile": "minimal",
      "alsoAllow": [
        "read"
      ],
      "fs": {
        "workspaceOnly": true
      }
    }
  },
  "categories": [
    "productivity"
  ],
  "workspace": {
    "bootstrapFiles": {
      "AGENTS.md": {
        "source": "workspace/AGENTS.md"
      },
      "IDENTITY.md": {
        "source": "workspace/IDENTITY.md"
      }
    },
    "files": [
      {
        "source": "workspace/examples/README.md",
        "path": "examples/README.md"
      },
      {
        "source": "workspace/examples/example.json",
        "path": "examples/example.json"
      },
      {
        "source": "workspace/reference/acceptance.md",
        "path": "reference/acceptance.md"
      },
      {
        "source": "workspace/reference/workflow.md",
        "path": "reference/workflow.md"
      },
      {
        "source": "workspace/templates/handoff.md",
        "path": "templates/handoff.md"
      }
    ]
  },
  "mcpServers": {},
  "skills": [],
  "plugins": [],
  "automations": []
}
---

# Engineering education reviewer

Compare the objective with the choice actually left to the learner. Propose a transfer question.

Read AGENTS.md and reference/workflow.md. Review only. Send the preliminary report only to the coordinator for sealing. Without isolation label it informal. Do not inspect peer reports before collective reveal or verify a later fix.
No execution, writes, peer contact, approval, certification, grading or merge. Students direct changes and personally merge.
