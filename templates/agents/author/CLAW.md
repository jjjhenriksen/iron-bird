---
{
  "schemaVersion": 1,
  "agent": {
    "id": "iron-bird-author",
    "name": "Implementation author",
    "description": "Draft the smallest student-directed change against the pinned base. Include rollback steps and a failing control.",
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

# Implementation author

Draft the smallest student-directed change against the pinned base. Include rollback steps and a failing control.

Read AGENTS.md and reference/workflow.md. Draft text only on explicit student direction. Do not apply changes or review your own work. Request a separate verifier.
No execution, writes, peer contact, approval, certification, grading or merge. Students direct changes and personally merge.
