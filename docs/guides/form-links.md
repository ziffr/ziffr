# The personal form link

A form link lets a person send a number with no account, password or app: they open the link, type the number and press **Submit**. Use it for people who are not in your Workspace, such as an outside bookkeeper or a shop manager (a Contact in Ziffr's words).

In the app your own links are under **Connections → Coming in → [Your form links](https://app.ziffr.net/connectors/coming-in/form-links)**. A person you ask by email or chat also gets their link with the Prompt.

## Ask a person who has no account

Example: Greta Lund keeps the books for Northwind and reports Revenue.

1. Open **[Members and Groups](https://app.ziffr.net/team)**, choose **Contacts**, fill in **Name** and **Email** (or **Slack handle**, or **Phone**) and press **Add contact**.
2. Open the Metric, choose the **Settings** tab and go to **Who submits**.
3. Under **Add a person**, choose her in **Who?** (she shows as "Greta Lund (Contact)") and press **Add…**.
4. Read the question and press **Add as Submitter**. **Ask them for the current value now** is ticked; untick it if she should not be asked at once.

She now appears under **Who submits** with **Open form link**. A request goes by a way that reaches her; if none does, it waits in the Outbox.

The form names the Metric, shows its description and the current value, and has a field for the number and an optional **Note**. After **Submit** it says "Thank you" and what was recorded. **Change it** goes back to the form.

## Send someone the link yourself

When Ziffr cannot reach a person, for example because their emails stopped, their row under **Who submits** offers **Copy a link to send …**. Owners, Admins and the Metric's owner can do this.

## Find your own links

Open **[Your form links](https://app.ziffr.net/connectors/coming-in/form-links)**. There is one link for each Metric you submit.

## Rules

| Topic | Rule |
| --- | --- |
| Who it is for | One person and one Metric. |
| Which period | The current one, or an earlier one Ziffr asked for. |
| Checks | The same as any other way in: In-period Aggregation, Locks and Approval of Unusual Values. |
| Reading numbers | As in a reply: `1,5` and `1.5` both work. See [How Ziffr reads a number you send](../user-guide/06-connecting.md#how-ziffr-reads-a-number-you-send). |
| Web form off | A Metric that does not tick **Web form** under **Values arrive by** has no link. |
| Demo | Only the Metrics the demo came with open a form. |

The link is the permission. Anyone who has it can send values for that Metric, so send it to that person only, never to a group chat. If it gets out, remove the person from **Who submits** and add them again to get a new link.

## Related

- On the Metric screen: [The personal form link](../user-guide/11-adding-values.md#the-personal-form-link).
- Replies by email or chat: [Email](email.md), [Chat apps](chat-apps.md).
- All the ways in: [Ways in and out](ways-in-and-out.md).
