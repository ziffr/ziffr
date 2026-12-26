<!-- part: Run your Workspace -->
<!-- screens: apps/web/src/app/developer/** -->
<!-- covers: ee/partner-kits/src/**; terms: Developer area, Partner Library, Kit Connection, Kit Code, Kit Offer -->
# Partners and their Starter Kits

A consultant or an agency that looks after your numbers can offer you [Starter Kits](23-starter-kits.md). You decide what you accept. Owners and Admins find this under **Settings** and then **Developer**.

## Add a partner

1. Ask the partner for its **Kit Code**.
2. Open **Developer** and type it under **Kit Code of a partner**, then press **Add partner**.

The partner can now offer you Starter Kits. It sees your Workspace's name, what became of each offer, and, for the Starter Kits you accepted from it, which version you have and which of the kit's items you changed or removed. It never sees your numbers, and it is not a member of your Workspace.

## Accept or decline an offer

Waiting offers are listed under **Offered to you**. Nothing is added by itself. An offer from [your own repository](23-starter-kits.md#offers-from-a-kits-own-repository) stands there too, as **From your Access Key** with the key's name, not as a partner's.

- **Look at it** shows the Preview with made-up data, or, when you already have the kit from this partner, what the new version would change. Confirm what is asked and add or update it.
- **Decline** takes it off the list. The partner sees that you declined.

An offered file is one the Marketplace did not check, and you are asked to confirm that.

## Flows that come with a kit

A kit can carry **flows**: n8n workflows that bring numbers into Ziffr. An offer lists each flow with its name, the kinds of steps (node types) and the web addresses it calls. An address that is only decided when the flow runs is said to be that, and a flow that may run code carries a warning. Ziffr also warns of a flow that reads your n8n server's environment variables or stored secrets (they can hold passwords and keys), and says when others can start a flow through a web address, and whether that address asks for authentication. These notes are automatic and cannot catch everything: accept flows only from someone you trust, and read a flow before you switch it on. Read them before you accept: accepting the kit accepts its flows.

Flows run in your own n8n, never in Ziffr, and they hold no sign-ins.

- **Offered by your own repository:** its release job can put the accepted flows into your n8n, switched off. You add the sign-ins in n8n and switch each flow on yourself. The job uses an n8n key that you keep in your repository; Ziffr never gets it. A flow that you changed or switched on is left as it is, and the job says so. The set-up is in [Partner Kits](../guides/packs.md#flows).
- **Offered by a partner:** download each flow under **Flows you accepted** and import it in n8n by hand. Add the sign-ins and switch it on there.

## End the connection

Press **Remove** beside the partner. What waits from it goes. What you installed stays yours.

## For partners: the Partner Library

With the Partner Edition, **Developer** also opens your **Partner Library**.

- **Your Kit Code**: press **Show the code** and give it to a client. **Stop this code** stops it working for new clients. Those who added you stay.
- **Your Starter Kits**: **Add a Starter Kit file** (one you exported), and, if the kit has flows, choose their `.json` files with it. Adding the same kit with a new version number keeps both versions. A library holds up to 50 kits with 30 versions each, 100 MB of files in all. **Remove** takes a version out; offers already sent and what clients installed stay.
- **Offer to a client**: pick the version and the client, then press **Offer**.
- **Your clients**: each client with its offers and whether they are waiting, accepted, declined or withdrawn. **Withdraw** takes back a waiting offer, **End connection** ends it.

## For partners: who has which version

On **Developer**, press **Who has which version**. Under each of your Starter Kits you see the clients that have it, their version, and the items of the kit they changed or removed. Open the line to see which.

You see the kit's own names for those items, never a client's numbers, names or content. A client is listed while your connection stands and the Starter Kit still is the one you sent: not after the client removed it, or updated it from a file or from elsewhere.

If the Partner Edition ends, the Partner Library stays open while something of yours is out: you can only **Remove** versions, **Withdraw** offers, **End connection** and **Stop this code**.
