# 0152: Your settings as one short list

Status: done

## What and why

"Your profile" had grown to a column of up to eleven cards, and finding one matter meant reading past all the others. It is now one short page, "Your settings": grouped rows that each show what they are set to, with that matter's form in a Slide-over (full screen on a phone). The side menu keeps its entry "Profile".

| Group | Rows |
| --- | --- |
| About you | Name and colour; Your job here; Sign-in address (read only) |
| How much Ziffr sends and shows you | Messages and calendar |
| Your data | Spreadsheet connections; Download or move |
| More | Practice with example data; Tools for developers |

Under the groups: Sign out and, quieter, Delete my account.

## How

- The forms and the core operations are the ones that were there. Nothing new can be seen or changed.
- A row a person may not have is left out, as its card was before.
- The open panel is the address's `#hash` (`name`, `job`, `limits`, `spreadsheet-links`, `data`, `practice`, `developer`, `delete-account`), so links reach it and the browser's Back closes it. A hash without a row opens nothing.
- A pending account deletion is also said on the page itself, not only inside its panel.

## Done when

Owner and Guest reach every matter they had before at 1280, 390 and 320 wide, light and dark, and `/settings/profile#spreadsheet-links` opens its panel.
