# Brief: a process-industry company with a regulated batch plant

Who they are: Boreal Specialty Chemicals, a made-up maker of specialty polymers and coatings ingredients. About 260 employees, one batch plant, one QA laboratory, a tank farm and warehouse, and a headquarters. Heavily regulated, mission-critical processes and many outside partners. No real names, people, addresses or figures; every address ends in `.invalid`.

Workspaces: one Organisation with four.

- **HQ and Compliance**: executive and regulatory affairs. Owns the board dashboard, the compliance dashboard and the monthly EHS and QA pack; sees plant and laboratory numbers through Offers. An external auditor is a Guest who sees the compliance dashboard and nothing else. Its board and compliance dashboards also chart the plant's and the laboratory's offered numbers (batch yield, first-time-right, overdue CAPA, out-of-specification rate); the external auditor sees the compliance dashboard with those tiles reading "Not available".
- **Batch Plant Operations**: plant manager, process engineer, two shift supervisors, a reactor-line engineer and the EHS lead.
- **QA Laboratory**: the QA head, a second releaser and three analysts.
- **Partners**: a tolling manufacturer, two carriers, a raw-material supplier and the external auditor report their own figures. Each partner sees only its own Metrics.

Channels: shift supervisors answer in Telegram, analysts in Teams, the QA head by email, the plant's control-system historian posts yield and emissions as a simulated Feed, the laboratory system's sheet arrives as a Spreadsheet Link, carriers reply by email, the auditor uses a web form and finance uses Slack.

Numbers that matter, in the units of the industry:

- Batches: yield, first-time-right batches and the rate calculated from them, off-spec batches and their rate, cycle time in hours.
- Quality system: deviations opened and overdue, open and overdue CAPA (target 0), QA release lead time in days, laboratory turnaround in hours, out-of-specification results and the rate calculated from them, certificates of analysis on time.
- Environment: VOC emissions in kilograms per tonne against the permit (a limit, written as a lower-is-better Metric whose target is the permit value), wastewater COD in mg per litre, energy and steam per tonne, solvent recovery.
- Safety: Tier 1 and Tier 2 process safety events (target 0), near misses reported, recordable incident rate.
- Compliance: open and overdue audit findings, GMP training compliance, safety data sheets up to date (REACH), permits expiring.
- Partners: carrier on-time-in-full and damage claims, supplier on-time delivery and certificate conformity, the tolling manufacturer's on-time batches.
- Business: revenue, EBITDA margin, inventory days, working capital, and cost of poor quality calculated from scrap, rework and complaint cost.

Tags: Site (Batch Plant, QA Laboratory, HQ, Warehouse, Group), Regulation (GMP, REACH, ISO 14001) and Criticality (High, Medium, Low).

The story, in one sentence: the batch plant struggles with a reactor line, the laboratory is the benchmark, one carrier is getting worse, and the external audit is next month.

- Batch plant: off-spec batches climbing from 3 to 11, yield sliding from 96.6 to 93.4, six overdue CAPAs, a deviation release waiting for the plant manager, VOC emissions near the permit limit so that its Alert fires, a turnaround shutdown in April and a summer peak.
- Laboratory: turnaround falling to about 21 hours, few OOS results; the QA release lead time climbs past 5 days because the QA head is on holiday and the second releaser covers as Stand-in, and a two-stage QA release Approval waits for the QA head.
- Delta Tank Logistics: on-time-in-full from 95 down to 81, damage claims from 1 to 6, answers coming late, an overdue Prompt and a sent-back figure.
- Compliance: open audit findings from 8 to 15 and overdue findings from 0 to 4.

Who decides: the plant manager approves the monthly close and deviation releases; the QA head and the second releaser approve the QA release in two stages; the chief executive approves the board figures.

Alerts: VOC at or above 90 percent of the permit, any Tier 1 event, CAPA overdue at 4 or more, QA release lead time above 5 days, wastewater COD at 90 percent of its limit, a carrier below 88 percent on-time-in-full.

Look: a calm slate blue (#2F5D7C), a small original mark (a hexagon ring with a core, a molecule), the Plex font set.

What the file could not say: a loop over Workspaces fits sites that share one template (Kestrel's three plants), and these four differ, so none is used; WhatsApp has no stored channel, so Telegram stands in; a target takes one value, so a permit limit is the target of a lower-is-better Metric; Derived Metrics have no stored values and no Workflow.
