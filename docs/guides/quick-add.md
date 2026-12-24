# Quick add

Quick add lets you send a value without being asked: write the Metric's name and the number, such as "Trial sign-ups 14", and Ziffr records it. Use it when you have a number and do not want to wait for the next Prompt.

## Send a value in Ziffr

1. Open **[Send a value](https://app.ziffr.net/send)**. The Schedule has a button for it too.
2. Under **Your value**, write the name and the number: `Trial sign-ups 14`.
3. Press **Send**.

You see "Recorded 14 for Trial sign-ups, Week of 21 Dec 2026." with **Undo**. **Your Metrics** on the page lists the names you can use: only Metrics you send values for count.

## Send from a chat app or by email

| Where | How |
| --- | --- |
| Telegram | Write in your private chat with the bot. |
| Slack | Write in your direct message with the Ziffr app, not in a thread. |
| Microsoft Teams | Write in your private chat with the Ziffr app. |
| Email | Write a new email to your own Quick add address. |

Chat apps must be connected first: see [Chat apps](chat-apps.md). Messages in groups or channels, forwarded messages, messages with a file and commands are never taken.

## Get your email address

1. Open **[Your settings → Channels](https://app.ziffr.net/settings/deliveries)**.
2. Beside **By email** press **Make my address**.
3. Save the address in your contacts. Ziffr shows it only once.

The button shows only where this Ziffr can receive email. The Metric must tick **Mail** under **Values arrive by**. Ziffr answers at your own address, with the new total where you may see it.

## What Ziffr does with what you write

| You write | Ziffr |
| --- | --- |
| A name and a number | Records it, says what it recorded and offers **Undo**. |
| `flowers 450 euros` for a Metric in euros or pounds | Takes the currency word too. |
| `mood 4 energy 3` without commas | Reads two values. If it cannot tell which number belongs to which Metric, it records nothing and asks. |
| A name that could mean several Metrics | Asks with buttons. By email it names the choices and you send the value again. |
| A name that fits no Metric | Offers to create one, if you may create Metrics. Nothing is made until you press **Yes, create it**. |

## Limits

- Up to 10 a minute and 200 a day for each person.
- A new Metric is offered only for a name and one number. With a unit ("75 kg"), a day ("yesterday") or a longer sentence, create the Metric in Ziffr instead.
- A Guest or a Contact gets no offer to create a Metric.
- An Owner or Admin can turn Quick add off under **Workspace settings → General → Quick add**. Replies to Prompts and the API keep working.

## Related

- The full rules: [Sending a value unasked](../user-guide/11-adding-values.md#sending-a-value-unasked).
- All the ways in: [Ways in and out](ways-in-and-out.md).
