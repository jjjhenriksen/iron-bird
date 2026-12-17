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

## Ecosystem requirements | Make evidence load-bearing.

Scope, not a release inventory. At 7107d63 the repository contains three
plugin manifests, two skills, nine specialist reviewer prompts and two
generic prompts. Those prompts are not a professional role catalog.
Discipline packs are not project templates. See [implementation boundaries](docs/plugin-architecture.md).

### Shared model

A **Project** identifies the **System** under study. A **Requirement**
defines a measurable obligation; a **Constraint** limits design choices.
An **Artifact** is produced or examined in a specific **Configuration**.
A **Decision** records alternatives and rationale, including any **Assumption**
and **Risk**. A **Claim** can have supporting or contradictory **Evidence**.
**Verification** checks specifications; **Validation** checks intended use.
A **Finding** invites a response. A **Change** triggers dependency review.
An **Assurance case** links the argument, objections and scoped conclusions.
Preserve stable references in both directions. Git, files, conversations
and tests can supply records; none is the organizing unit.

### 1. Plugin responsibilities

Require deterministic enforcement, not prompt compliance. The first three
have plugin entry points, not complete coverage. Packaging the rest is open.

- Review Board: coordinate independent multidisciplinary Checkrides and challenges.
- Black Box: reconstruct decisions and provenance from immutable history.
- Proof: bind verification contracts and evidence to assurance arguments.
- Project: identify systems, artifact relationships and as-built configurations.
- Requirements: trace needs to criteria, checks and results and back again.
- Risk: connect hazards and failure modes to mitigations, owners and residual risk.
- Test Stand: coordinate authorized experiments, simulations and tests; distinguish plans from runs.
- Continuous Improvement: evaluate reviewers and trial changes independently before any authorized promotion.

### 2. Standalone skill catalog

Each method must produce a usable work product without any Iron Bird plugin.
Include inputs, procedure, limits, an example and the next decision.

- Systems: requirements elicitation; requirements decomposition; functional decomposition; interface analysis; trade studies; architecture evaluation; design reviews; verification and validation planning; configuration management.
- Reliability and safety: FMEA; fault tree analysis; hazard identification; root cause analysis; Five Whys; risk assessment; corrective and preventive action.
- Experimental: design of experiments; measurement uncertainty; calibration assessment; statistical analysis; experimental reproducibility; simulation validation; test procedure development.
- Judgment: assumption identification; counterexample generation; independent verification; evidence evaluation; adversarial design review; technical decision-making; assurance case construction.
- Agentic: problem specification; agent delegation; implementation supervision; agent output verification; agent performance evaluation; recursive self-improvement.

For example, standalone failure mode and effects analysis (FMEA) yields a
worksheet of causes, effects, controls, uncertainties and follow-up checks.
With Review Board, Black Box and Proof, track challenges, record dispositions
and bind mitigations to verification obligations that reopen on relevant change.

### 3. Professional agent templates

General roles: Chief Engineer; Systems Engineer; Design Engineer; Verification Engineer; Validation Engineer; Reliability Engineer; Safety Engineer; Human Factors Engineer; Configuration Manager; Technical Author; Independent Examiner.

Discipline engineers: aerospace; electrical; civil; mechanical; software.
All five must be able to join one Checkride.

Specify expertise and responsibilities, required and recommended skills,
tool capabilities, authority, independence, deliverables, evidence standards,
escalation and performance criteria. Enforce separation by principal and
work item across sessions: a designer cannot independently verify the same
work or approve its release. Reviewers recommend only. Deny formal status
when identity or separation cannot be established.

### 4. Composable project templates

Each starting configuration suggests artifacts, specialists, methods, review
milestones, evidence and integrations. Combine robotics with mechanical,
electrical and software defaults. Expose conflicts; never weaken protected policy.

- Software: source, APIs, tests and deployments.
- Mechanical: CAD, drawings, tolerances and materials.
- Electrical: schematics, layouts and measurements.
- Aerospace: models, simulations, test cards and performance envelopes.
- Civil: plans, calculations and site observations.
- Industrial: process maps, throughput studies and quality records.
- Robotics: firmware, assemblies and sensor data.
- AI/ML: datasets, models, evaluations and inference results.
- Experimental: protocols, observations, instruments and results.
- Engineering education: assignments, journals and student projects.

### 5. Optional integrations

Manual observations, photographs and measurements must work without a vendor
account. A breadboard, multimeter and photo are valid inputs, not automatic
proof. Candidate adapters, not launch commitments: GitHub/GitLab, CAD and
manufacturing systems, MATLAB/Simulink, Jupyter, circuit simulators, lab
instruments, spreadsheets/CSV, document and requirements management systems.

## Proposed CR-003 | ENGR 100 stick bridge, synthetic, no Git

1. Clarify span, supports, load placement, duration, failure rule, measurement uncertainty and cost basis before deciding. Require support for a 20 kg mass, bridge mass below 500 g and cost below $15. Exactly 500 g or $15 fails its respective criterion.
2. Combine civil and education defaults. Assign design, safety and independent verification to distinct principals. Reject the designer returning under another role as verifier.
3. Compare two truss designs on predicted capacity, mass and cost. Keep assumptions and the rejected alternative.
4. Use standalone FMEA to identify joint separation. Link the proposed control to a check without assuming the control works.
5. Challenge the joint-strength assumption in Checkride. Preserve dissent and student direction.
6. Draft a supervised procedure with qualified human oversight, stop conditions and authorization required. A plan is not a physical test.
7. Accept supplied synthetic photographs, measurements and observations for specimen A, including adhesive and cure state. A photograph alone cannot establish load duration.
8. Compare predictions with observations. A sustained 20 kg under agreed conditions can satisfy the load criterion alone; missing cost evidence stays unknown.
9. In an alternative early-failure run, investigate joint separation against competing explanations. Do not infer the cause from the failure alone.
10. Substitute adhesive for build B. Keep A's original result and rationale. Mark reliance on A's load result stale for B, reopen the mitigation check and request new supervised evidence. Reassess mass and cost where affected. Preserve unrelated evidence such as an unchanged fixture calibration within validity. B is neither passed nor proven defective.

Replay the decisions without a repository, compiler, CI or coding. Fail the
scenario if old evidence silently transfers, disappears, or invalidates
every unrelated claim. No physical run or live isolation is asserted here.
