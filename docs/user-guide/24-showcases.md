<!-- part: Run your Workspace -->
<!-- screens: apps/web/src/app/showcase/partner/** -->
<!-- covers: packages/core/src/showcase-partner-page.ts, packages/core/src/showcase-service.ts, packages/core/src/showcase-keys.ts, packages/core/src/showcase-word-api.ts, packages/core/src/showcase-partner-signin.ts; terms: Showcase Partner, Showcase Admin, Showcase Builder, Showcase Key, Access Word -->
# Showcases

A Showcase is a made-up company in Ziffr that you show to a prospect. If you work for a **Showcase Partner**, you use the Partner screen to hand out Access Words, see who looked and upload a newer Showcase File.

The screen is at [/showcase/partner](app:/showcase/partner). Only your Partner's people can see it, and only on an Installation set up for Showcases. To make a new Showcase, see [Running Showcases with a Showcase Key](../guides/showcase-service.md).

## Sign in to the Partner screen

A Showcase Installation has no password and sends no mail. You sign in with a one-time link from your Showcase Key.

1. Run `showcase login` on your machine (your Key needs all scopes and must not be limited to one Showcase).
2. Open the link it prints. It works once, for ten minutes.
3. On the page **Open the Partner screen**, press **Sign in**. Opening the link alone does nothing.

If you are signed in to the Installation with your own account and hold a role in the Partner, the screen opens without a link.

You see the page headed "Showcases of" your Partner, with how many Showcases you use. It stays open for eight hours; **Sign out** ends it at once. It can do what your Key can do, nothing more: it makes no Key, manages no people and lists neither (the Showcase command does that).

## Give a prospect an Access Word

Say Anna at Northwind Trading should see your Northwind Showcase.

1. Under **Your Showcases**, open **Words, visits and more** next to the Showcase.
2. Under **Access Words**, fill in "Who it opens (their id in the Showcase File)" and "Label (for your own records)", for example "Anna at Northwind". Optionally set "Days it works (optional)" (1 to 365) and "Lookup tag (optional, no @)".
3. Press **Make an Access Word**.

The word appears once, with the person it opens. Copy it then: it is not shown again. Send it to Anna with the address of the Showcase service. She opens it, types the word under "Your word" and presses **Open**.

Each word shows its label, end date, who it opens, last use and number of uses, never the word. Press **Revoke** to end one; the visits it opened end too. Do not put a prospect's full name in a label unless you can justify keeping it.

A reset (the nightly one too), and a build that rebuilds a Workspace, remove the words that open people of that Workspace. Look at the list afterwards and make a new one where a word is gone.

## See who looked

1. Open **Words, visits and more**.
2. Read **Visits**.

You see how many visits in the last 90 days, when it was last opened, the devices and pages, and the latest ten visits. No visitor's name or address is kept.

## Extend or delete a Showcase

1. Open **Words, visits and more**.
2. Press **Extend by 30 days**. You see the new end date. A Showcase lasts at most 180 days from its start.

To delete a Showcase, run `showcase teardown <name>` on your machine. It takes down the made-up companies and removes the Showcase with its words and visits. On the screen, "Delete this Showcase" and **Delete for good** work only for a Showcase that has no companies.

## Upload a newer Showcase File

You can change a Showcase that already exists from the browser. Make a new one with the Showcase command.

1. Above **Your Showcases**, press **Upload a Showcase File**.
2. Choose the "Showcase" and the "Showcase File (a zip of your folder, or a JSON bundle)", up to 3.9 MB. Bigger files (up to 5 MB) go with the Showcase command.
3. Press **Check only** to see every mistake, with the place in the file, what is allowed and how to fix it. Nothing is stored.
4. Press **Check and build** to store a clean file and build it. The line below says **Waiting its turn**, **Building**, **Done** or **Failed** with the reason.
5. When it is done, follow the link to the Showcase's words and visits.

One person can check at most 60 files an hour here. Your Partner's limits on uploads, builds and Workspaces also apply, and a refusal says which.

## Who can do what

| | Showcase Builder | Showcase Admin |
| --- | --- | --- |
| Open, extend, delete and upload to any Showcase of the Partner | yes | yes |
| Make and revoke Access Words, see visits | yes | yes |
| **Showcase Keys** (first characters only, **Revoke** ends one) | own Keys | all of the Partner's |
| **People** (the Partner's people) | no | yes |

You only see your own Partner. No screen makes a Key or adds a person: your operator does that ([commands](../guides/showcase-service.md#the-operator-makes-a-partner-and-a-first-key)). Revoking the Key that signed you in, removing you from the Partner, blocking you or pausing the Partner closes the screen.

## Older Versions, the writing skill and suggestions

These are done with the Showcase command:

- Every build is a **Version**. You can list them, compare them, apply an older one again, or pin one to hold the Showcase: [Go back to an older Version](../guides/showcase-service.md#go-back-to-an-older-version-or-hold-one).
- `showcase skill install` sets up the skill that teaches Claude to write a Showcase File. Install it once; it fetches the current text each time: [the skill](../guides/showcases.md#the-skill-and-the-mcp-check-tool).
- `showcase kpis --industry retail --use-type company-dashboard` (or `--function finance`) lists numbers usually asked for, with their source, so an interview can propose them. You agree or change each one. The list is empty where your operator keeps none, or your Key is not a Partner's own.

## Proposed against built numbers

A Showcase File may hold the key numbers the interview proposed, and each Metric built from one says so. Where your operator has switched recording on for your Partner, a build keeps, for each: industry, what the Showcase is for, name, unit, direction, and whether it was kept, changed, removed or added. A number whose name holds a word of a made-up company or person is left out. A new build replaces what was kept, deleting the Showcase removes it, and it never appears in the handover document.

## Related

- [Writing a Showcase File](../guides/showcases.md)
- [Running Showcases with a Showcase Key](../guides/showcase-service.md)
