# Brief: a small air-rescue service, internal only

Who they are: Alpenflug Rescue, a made-up non-profit air-rescue service in an Alpine region. About 22 people, three helicopters (Falke 1, 2 and 3) and two bases, North and South. It is mission-critical: a helicopter is in the air within minutes, day and night. No real names, people, addresses or figures; every address ends in `.invalid`.

Workspaces: one Organisation with one Workspace, on purpose. There are no outside Guests and no Offers: everyone who sees these numbers works there. It is the smallest case, and the one a team of this size would start with.

People: the executive director (Owner); the medical director, the chief pilot, the operations lead (who runs the dispatch room), the quality and safety officer, and the finance lead (Admins); the two base managers, the maintenance lead, the fundraising coordinator and the communications officer; and a crew of pilots, paramedics, HEMS crew, a dispatcher and a technician, who are Members and Submitters. Two Groups: Leadership sees every Metric, Crew sees the operational ones but not the money.

Channels: pilots, paramedics and base managers answer in Telegram (the format has no WhatsApp value, so Telegram stands in), the maintenance lead and the quality and safety officer by email reply, the operations lead and the HEMS crew by web form, finance in Slack, the executive director in Teams. The maintenance system posts its figures through a simulated Feed. The dispatch system's monthly export arrives as a spreadsheet import.

Numbers that matter, in the units of the work:

- Response: alarm to take-off time in minutes, for emergency missions (Target 5) and for urgent transfers (Target 8); missions flown, a Total of rescue missions, interhospital transfers and avalanche missions (tagged by mission type); flight hours; weather-related aborts.
- Readiness: mission readiness 24/7 in percent, and aircraft availability calculated from the airframe-days ready and required (a Derived Metric, Target 95).
- Maintenance: overdue maintenance tasks (Target 0), unscheduled maintenance events, and the flight hours of each helicopter since its last inspection, against the inspection interval of 100 hours.
- Crew and safety: the highest pilot duty hours of the month against the limit of 100, training currency, patient handover time at the hospital, fuel reserve in days, safety reports filed and open, near-miss reports.
- Funding: monthly donations, supporting members, sponsor renewals; operating cost, cost above budget, and cost per flight hour and cost per mission calculated from them.

The story, in one sentence: Falke 3 has been in the hangar for a long inspection since October, so availability slips under its Target, readiness drops under 90 and the duty hours that were already close to the limit in the summer peak stay tight, while one safety report is overdue and its Approval is stuck.

- Seasons: a summer peak (July and August) and a winter-sports peak (December to March), with a bad-weather February in the middle of last winter (missions down, aborts and take-off times up).
- The hangar: Falke 3 reaches its 100 hours in September and stays at the limit; three maintenance tasks are overdue; a corrosion finding adds unscheduled events; operating cost and the budget overrun climb.
- Safety: the open safety reports rise to seven; the medical director has not yet approved the latest figure, and a To-do for the overdue hoist-cable report is open.

Who decides: the executive director approves the monthly close (readiness, aborts, training, donations, cost and budget); the medical director approves the safety figures. The chief pilot has a Stand-in, the senior pilot, while away over the holiday month.

History: some Prompts answered late, with reminders; one safety Prompt still waiting; a figure sent back with a reason and one corrected with a note; threads and To-dos between the people.

Alerts: mission readiness below 90, any overdue maintenance task, duty hours at or above 95, a helicopter at 95 hours since inspection, emergency take-off time at or above 6 minutes, six or more open safety reports, cost above budget at or above 5 percent.

Decks: a monthly operations Deck for the operations lead and a Deck for the board, owned by the executive director.

Look: a rescue red (#B5122B) on white, a small original mark (a rotor over a cross), the Editorial font set.

Connections (intent only): the dispatch export as a Spreadsheet Link, the maintenance system as a simulated Feed, email for maintenance and safety, Slack for finance and the operations Deck, Teams for the executive director.
