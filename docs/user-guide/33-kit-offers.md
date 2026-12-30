<!-- part: Run your Workspace -->
<!-- screens: apps/web/src/app/kit-offers/** -->
<!-- covers: packages/core/src/kit-*.ts; terms: Kit Offer -->
# Kit offers

A [Starter Kit](23-starter-kits.md) kept in a repository can be offered to your Workspace, by you or by someone who looks after your numbers. You decide what you accept. Owners and Admins find this under **Settings** and then **Kit offers**.

## Let a repository offer kits

Make an [Access Key](27-connections-and-data.md) with only **Offer Starter Kits to this Workspace** and keep it as a secret of the repository: [Offers from a kit's own repository](23-starter-kits.md#offers-from-a-kits-own-repository). The key can send offers and ask what became of them. It reads none of your numbers. Revoke it to stop it.

## Accept or decline an offer

When an offer arrives, the Owners and Admins (but not the person whose Access Key sent it) get a short notice the way they chose to hear from Ziffr. It names the Starter Kit, its version and your Access Key's name. A newer version that replaces a waiting one sends no second notice, and a person who stopped requests by email gets none.

Waiting offers are listed under **Offered to you**, as **From your Access Key** with the key's name. Nothing is added by itself.

- **Look at it** shows the Preview with made-up data, or, when you already added the kit from a file, what the new version would change. Both show the offer's flows with their warnings above the button. Confirm what is asked and add or update it.
- **Decline** takes it off the list. Whoever sent it can see that you declined.

An offered file is one the Marketplace did not check, and you are asked to confirm that.

![Picture of the Preview of an offered Starter Kit: a note that the Marketplace did not check the file, the box to confirm it, Add to my Workspace, and what the kit brings.](../guides/images/kit-offer-accept.webp)

## Flows that come with a kit

A Starter Kit from the Marketplace can bring flows too.

A kit can carry **flows**: n8n workflows that bring numbers into Ziffr. An offer lists each flow with its name, the kinds of steps (node types) and the addresses it calls, reads from and sends to. **Check this before you accept the flow** lists what a person should check: every send to anywhere but your Ziffr (also to a Ziffr address written into the flow), a call to Ziffr that does not sign in with your own n8n credential alone, a copy by mail, chat message or file, code that is not from a Ziffr template, an answer to whoever calls the flow, a kind of step Ziffr does not know, and an address that is only decided while the flow runs (“cannot tell”). A list with nothing in it does not mean that a flow is harmless. A flow with such code, or with a kind of step Ziffr does not know, also says that it may call other addresses and that it could read your n8n server's environment variables or stored secrets (they can hold passwords and keys). The same is said of a flow whose expressions read them. Code in an unchanged step of a Ziffr Automation Template is not listed; change one character of it and it is. The other points are listed for Ziffr's templates too, such as the sends to the system the numbers come from. Ziffr also says when others can start a flow through a web address, and whether that address asks for authentication. These notes are automatic and cannot catch everything: accept flows only from someone you trust, and read a flow before you switch it on. Read them before you accept: accepting the kit accepts its flows.

A Starter Kit sent as an offer keeps no n8n tags, and is refused when a flow’s name still holds a Metric or Workspace name Ziffr added at a download.

Flows run in your own n8n, never in Ziffr, and they hold no sign-ins. The repository's release job can put the accepted flows into your n8n, switched off. You add the sign-ins in n8n and switch each flow on yourself. The job uses an n8n key that you keep in your repository; Ziffr never gets it. A flow that you changed or switched on is left as it is, and the job says so. The set-up is in [Starter Kit repositories](../guides/packs.md#flows). You can also connect each flow yourself under **Flows you accepted**, see below.

## Connect n8n

After you added a Starter Kit that brings a flow, the last screen of the set-up and the kit's page point to **Flows you accepted** on **Kit offers**. Press **Connect n8n** on a flow. Only an Owner or Admin can do this. What you are asked depends on the flow.

**A flow that sends values.** Choose the Metric it records into (the kit's own Metrics come first and are preselected; one you have not added yet is added to your Workspace, with the flow as its source), name the new Feed, and press **Make the Feed and key**. Ziffr always makes a new Feed, because a Feed Key reaches everything its Feed reaches. Ziffr then

- makes the Feed and a Feed Key that ends after a year,
- downloads the flow with Ziffr's address and your Metric filled in, switched off. The key is **not** in the file,
- shows the key once, with the steps to save it as a login in n8n. Paste it only into that login, never into a step. Ziffr names the steps that take this login; choose it in no other. The step that sends is called **Send to Ziffr**, and a step that only reads from Ziffr says so (such as **Ask Ziffr what is filled**),
- lists **Still to do in n8n**: every value it could not fill, such as the sign-in of your own system. The same list, without the key, is in the **Start here** note in the flow. A step that only starts the flow from outside and still needs your own login is switched off, so that the rest runs.

Then, in n8n (names as in n8n 3; older versions differ a little): in a new workflow, open the **…** menu, choose **Import JSON** (**Import from File** in older versions) and pick the flow. The Ziffr login is not chosen yet: open the first step that calls Ziffr and press **Connect to Header Auth** (if n8n shows **Select Credential**, open that and choose **Create new credential**). Call the login by the name Ziffr shows you, with header name `Authorization` and the value Ziffr shows you (`Bearer` and the key), and set **Allowed HTTP Request Domains** to **Specific Domains** with your Ziffr's address under **Allowed Domains**. n8n puts the login on the other steps that call Ziffr too; use it in no other step. Finish the list, run the flow once and switch it on with **Publish** (older versions have an **Active** switch). On the steps that call Ziffr, Ziffr writes its own address out and keeps only the settings they need; a proxy, paging and unchecked certificates are removed. **Download** still gives the flow exactly as the Starter Kit brought it, with its blanks.

**A task or export flow** (Ziffr's own [templates](../automations/README.md)). Give your n8n's address and press **Make the Webhook**. Where Ziffr comes with its own Automation, the address is filled in. For a flow that receives from Ziffr, Ziffr first checks that an n8n answers at the address; if none does, it says so and makes nothing, so trying again leaves no second Webhook. Wait a few seconds between two tries. Each try counts as one of the day's Webhook sends, and a Workspace that already has its most Webhooks is told so before anything is asked. Then Ziffr makes the [Webhook](../guides/webhooks.md), fills its id into the flow and shows its signing secret once; paste it only into **secret** in the step **Settings**. Where a kit has a flow that reports back, connect that one too, choose that Webhook and paste the same secret. If the secret is lost, open **Connections** → **Going out** → **Webhooks**, press **Replace secret** and paste the new one into both flows. Webhooks in the list show when each was made. An export flow's login is an Access Key that may export, saved as **Ziffr Access Key for exports**. No Feed or Feed Key is made.

Ziffr does not connect a flow that has a kind of step it does not know (such as one that runs another workflow or a command), two steps of one name, or no step that sends to a Feed. A flow that needs a signing secret is connected only when it is one of Ziffr's own, unchanged. The author's notes are removed from the connected copy.


## A kit with its own Workspaces

An offered Starter Kit can create several new Workspaces. Before you accept it, Ziffr shows the Workspaces, who fills each role and what would be shared. Where the kit carries flows, you also confirm them there; they are then listed under **Kit offers** in the first of the new Workspaces. See [Starter Kits](23-starter-kits.md).

A priced Starter Kit, or an update that adds or changes a price, is accepted only after you tick **I have read the price and the free trial.** under its price and trial days.
