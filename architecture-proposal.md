# Iron Bird | Component boundaries

Requirements proposal, not an implemented interface. Companion to CR-001.

## Shared language, separate installations

Use versioned portable records, not a mandatory hub plugin or shared database. A project can identify a system, assembly, process or service. Distinguish design revision, physical specimen, as-built configuration and operating conditions. A claim states scope, assumptions and limits. An assurance case connects claims to reasoning, evidence, objections and decisions. Preserve authorship, source, time and revision. Separate verification against specification from validation against intended use.

* Review Board owns the formal Checkride lifecycle: freeze scope, collect independent sealed findings, reveal, challenge, verify and report dissent. Standalone: accept supplied evidence and export a review packet.
* Proof evaluates contracts and tracks dependencies. Standalone: ingest inspection records, measurements, analyses or test results; explain uncertainty and missing evidence. Rerun authorized automated checks only; request new observations for physical checks.
* Black Box records linked append-only events and reconstructs decisions. Standalone: record a human decision with alternatives and rationale.
* Skills describe methods and produce portable work products even without plugins. Never represent an informal review as an enforced independent process.
* Agent templates define responsibilities, expected outputs and proposed tool limits. Enforce permissions and separation of duties outside prompts. Project templates supply terms, milestones, evidence requirements and suggested roles; protected policy overrides defaults.
* Optional adapters translate external sources and units, retaining original values. Distribution bundles select components; they confer no authority.

## Proposed CR-002 | Bench inspection, synthetic, no Git

1. Supply drawing B, specimen S1 built to B, and inspection record 10.04 ± 0.03 mm (expanded uncertainty). Requirement 10.00 ± 0.05 mm. Declare a conservative decision rule: accept only if the entire interval is inside tolerance; reject if wholly outside; otherwise inconclusive.
2. Challenge a seeded pass based on nominal reading. Expect 10.01–10.07 mm, inconclusive, neither verified nor proven defective. Preserve reasoning. No automated remeasurement.
3. Supply a new measurement of S1, 10.03 ± 0.01 mm. Expect acceptance of that dimension only. No inference of fitness for use or batch conformity.
4. Introduce drawing C with tighter tolerance and new specimen S2. Preserve B history; no transfer of S1 evidence to S2. Require fresh inspection. Keep unrelated checks current.
5. Repeat with each component alone, then together. Compare exported IDs, units, provenance, disputed finding and disposition. No repository, CI, course, or agent authorized to approve release required.
