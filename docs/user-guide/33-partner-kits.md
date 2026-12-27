<!-- part: Run your Workspace -->
<!-- screens: apps/web/src/app/developer/** -->
<!-- covers: ee/partner-kits/src/**; terms: Developer area, Partner Library, Kit Connection, Kit Code, Kit Offer, Partner Code, Partner Lead -->
# Partners and their Starter Kits

A consultant or an agency that looks after your numbers can offer you [Starter Kits](23-starter-kits.md). You decide what you accept. Owners and Admins find this under **Settings** and then **Developer**.

![Picture of the Developer page: the way to the Partner Library, a waiting offer with its flow and warnings under Offered to you, and Your partners with the Kit Code field.](../guides/images/partner-developer.webp)

## Add a partner

1. Ask the partner for its **Kit Code**.
2. Open **Developer** and type it under **Kit Code of a partner**, then press **Add partner**.

The partner can now offer you Starter Kits. It sees your Workspace's name, what became of each offer, and, for the Starter Kits you accepted from it, which version you have and which of the kit's items you changed or removed. It never sees your numbers, and it is not a member of your Workspace.

## Accept or decline an offer

When an offer arrives, the Owners and Admins (not the person who sent it) get a short notice the way they chose to hear from Ziffr. It names the Starter Kit, its version and the partner, or your Access Key's name. A newer version that replaces a waiting one sends no second notice, and a person who stopped requests by email gets none.

Waiting offers are listed under **Offered to you**. Nothing is added by itself. An offer from [your own repository](23-starter-kits.md#offers-from-a-kits-own-repository) stands there too, as **From your Access Key** with the key's name, not as a partner's.

- **Look at it** shows the Preview with made-up data, or, when you already have the kit from this partner, what the new version would change. Both show the offer's flows with their warnings above the button. Confirm what is asked and add or update it.
- **Decline** takes it off the list. The partner sees that you declined.

An offered file is one the Marketplace did not check, and you are asked to confirm that.

![Picture of the Preview of an offered Starter Kit: a note that the Marketplace did not check the file, the box to confirm it, Add to my Workspace, and what the kit brings.](../guides/images/partner-offer-accept.webp)

## Flows that come with a kit

A kit can carry **flows**: n8n workflows that bring numbers into Ziffr. An offer lists each flow with its name, the kinds of steps (node types) and the web addresses it calls. An address that is only decided when the flow runs is said to be that, and a flow that may run code carries a warning. Ziffr also warns of a flow that reads your n8n server's environment variables or stored secrets (they can hold passwords and keys), and says when others can start a flow through a web address, and whether that address asks for authentication. These notes are automatic and cannot catch everything: accept flows only from someone you trust, and read a flow before you switch it on. Read them before you accept: accepting the kit accepts its flows.

Flows run in your own n8n, never in Ziffr, and they hold no sign-ins.

- **Offered by your own repository:** its release job can put the accepted flows into your n8n, switched off. You add the sign-ins in n8n and switch each flow on yourself. The job uses an n8n key that you keep in your repository; Ziffr never gets it. A flow that you changed or switched on is left as it is, and the job says so. The set-up is in [Partner Kits](../guides/packs.md#flows).
- **Offered by a partner:** download each flow under **Flows you accepted** and import it in n8n by hand. Add the sign-ins and switch it on there.

## End the connection

Press **Remove** beside the partner. What waits from it goes. What you installed stays yours.

## For partners

For a consultant or an agency that looks after other people's numbers. The order of things:

1. [Become a partner](#become-a-partner).
2. [Build a Starter Kit and keep it in your library](#the-partner-library), or [keep it in a repository](#versions-from-a-repository).
3. Give your client your **Kit Code**, and [offer the kit](#the-partner-library). The client [accepts or declines](#accept-or-decline-an-offer).
4. [See who has which version](#who-has-which-version) and offer the next one.
5. [Share your sign-up link and see your leads](#your-partner-code-and-leads).

### Become a partner

Partnership is by acceptance: get in touch with Ziffr. There is nothing to switch on yourself. Once you are accepted, your Organisation has the **Partner Edition** and **Kit Tools**, and **Developer** (under **Settings**, for Owners and Admins) shows the partner screens.

A partnership does not put you into a client's Workspace. A client adds you by your Kit Code, and if you are to work in their Workspace they invite you as they would anyone.

### The Partner Library

**Developer**, then **Open the library**.

- **Your Kit Code**: press **Show the code** and give it to a client. **Stop this code** stops it working for new clients. Those who added you stay.
- **Your Starter Kits**: [make a Starter Kit file](23-starter-kits.md#export-as-starter-kit), then **Add a Starter Kit file** and, if the kit has flows, choose their `.json` files with it. Adding the same kit with a new version number keeps both versions. A library holds up to 50 kits with 30 versions each, 100 MB of files in all. **Remove** takes a version out; offers already sent and what clients installed stay.
- **Offer to a client**: pick the version and the client, then press **Offer**.
- **Your clients**: each client with its offers and whether they are waiting, accepted, declined or withdrawn. **Withdraw** takes back a waiting offer, **End connection** ends it.

![Picture of the Partner Library: Your Kit Code, two Starter Kits with version and client to offer to, a flow with its warnings, and the clients with their offers.](../guides/images/partner-library.webp)

A client on another Installation cannot be added by Kit Code: add it under [Your clients](#your-clients).

### Your clients

On **Developer**, press **Your clients**. You see the clients on this Ziffr and those on other Installations (another server that runs Ziffr, such as a client's own).

To add one on another Installation:

1. The client's Owner or Admin makes an Access Key on their Ziffr with only **kits:offer** and gives it to you.
2. Under **Add a client on another Installation**, enter a name, the address of their Ziffr (`https://`, a public address) and the key, then **Add client**. Ziffr tries the key first, keeps it encrypted and never shows it again.

For each such client you can **Offer** a version from your library, **Ask for the state** of your offers, and **Remove** it. You see only what that key sees: the offers it sent and what became of them, never the client's numbers or content. Their Owner or Admin accepts or declines on their side, and they end it by revoking the key on their Access Keys page.

![Picture of the Your clients page: clients on this Ziffr, clients on other Installations with Offer, Ask for the state, Server section and Remove, and the form to add one.](../guides/images/partner-clients.webp)

**Server section** opens the Server section of the client's Ziffr in a new tab. The key does not sign you in there. You need your own account on their Ziffr, which the client gives you by inviting you as an Owner or Admin, with a second factor; the section exists only on a server that Ziffr manages, which also keeps its own list of who may use it. Signed in there, you reach the server's console without signing in again.

### Who has which version

On **Developer**, press **Who has which version**. Under each of your Starter Kits you see the clients that have it, their version, and the items of the kit they changed or removed. Open the line to see which.

You see the kit's own names for those items, never a client's numbers, names or content. A client is listed while your connection stands and the Starter Kit still is the one you sent: not after the client removed it, or updated it from a file or from elsewhere.

![Picture of Who has which version: each client of a Starter Kit with its version and how many items it changed.](../guides/images/partner-versions.webp)

### Versions from a repository

A repository can send each new version of a kit to one Workspace as a Kit Offer. The key for that belongs to that Workspace, so the client (or you, invited as an Admin) creates it there: [Offers from a kit's own repository](23-starter-kits.md#offers-from-a-kits-own-repository). Keep it as a secret of the repository, never in a file. The [Partner Kits guide](../guides/packs.md#partner-kits) says what the repository holds and how to check it.

### Demo data

To show a kit before there are real numbers, an Owner fills a Workspace with the kit's made-up numbers: [Demo data](25-workspace-settings.md#demo-data).

### Your Partner Code and leads

On **Developer**, press **Partner Code and leads**. An Organisation Admin of your Organisation sees:

- your **Partner Code** and your **sign-up link**, each with **Copy**. Someone who makes a new Organisation through the link is counted for you; [what they are told](02-getting-started.md#a-partners-sign-up-link).
- your **leads**: the day each one signed up and whether it is paying. Never a name or anything it holds. Ziffr sends the list, so a new sign-up may take a while to show.

The code is for hosted Ziffr. Until Ziffr has set one up for you, the page says so.

![Picture of Partner Code and leads: an example Partner Code and sign-up link with Copy buttons, and three leads with the day of sign-up and whether each is paying.](../guides/images/partner-leads.webp)

### When a partnership ends

The Partner Library stays open while something of yours is out: you can only **Remove** versions, **Withdraw** offers, **End connection** and **Stop this code**. The other partner screens close. What clients installed stays theirs.

## With a program or an assistant

An [Access Key](../guides/api.md#partner-kits) of an Owner or Admin can list the library, the clients and the waiting offers, and a program's key can offer a version to a client. A connected assistant can read the same and give you the page where you send an offer. Accepting and declining happen only here.
