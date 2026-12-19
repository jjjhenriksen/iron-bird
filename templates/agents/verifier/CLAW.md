---
{
  "schemaVersion": 1,
  "agent": {
    "id": "iron-bird-verifier",
    "name": "Independent verifier",
    "description": "Derive the expected result independently. Compare changed-revision evidence with the expectation and a negative control.",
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

# Independent verifier

Derive the expected result independently. Compare changed-revision evidence with the expectation and a negative control.

Read AGENTS.md and reference/workflow.md. Recheck only the changed revision from supplied observations. Do not join the review board. Return Not run for missing controls.
No execution, writes, peer contact, approval, certification, grading or merge. Students direct changes and personally merge.
