# Plans limit Guests, as they already limit people

ADR 0013 said Guests never cost anything and Members are unlimited. Plans have since come to limit people (the People Allowance: Free 3, Founder 5, Team and Business unlimited). That left a way round it: invite colleagues as Guests, who look and answer without limit. **The owner decided on 2026-12-08 that plans limit Guests too: Free 10, Founder 25, Team and Business unlimited.** This changes ADR 0013's "Guests never cost anything" for hosted Ziffr's smaller plans. Contacts are not limited by any plan (the existing safety cap stays), Trial Workspaces keep their Trial Limit for people, which already counts Guests, and no price changes.

The open code stays generic, as ADR 0013 asks: a **Guest Allowance** per Organisation (Feature Access key `guests`) with no limit by default, set by Ziffr Cloud or, for Organisations without a paid plan on a hosted Installation, by an Installation Setting. It follows the People Allowance: each Guest counts once, whoever is an Owner, Admin or Member somewhere in the Organisation counts there instead, open invitations do not count, and lowering it removes nobody.

## Considered Options

- **Count Guests in the People Allowance:** rejected. Free would allow only 3 people in total, and asking many people for numbers is the point of Ziffr.
- **Limit Contacts too:** rejected. A Contact only sends numbers in, which is what makes the record worth keeping.
- **A Guest limit per Workspace:** rejected. The People Allowance is per Organisation, and two rules for who counts would be hard to explain.

## Consequences

- Removing someone's last Owner, Admin or Member role can leave them a Guest elsewhere and the Organisation over its Guest Allowance. Removals are never refused.

**Accepted gap:** an Organisation with several Workspaces can end up holding more Guests than its allowance when someone who is also a Member elsewhere loses that membership. Removing a person is never refused. The plans with a Guest limit hold one Workspace, so it needs an Organisation that moved to a smaller plan.
