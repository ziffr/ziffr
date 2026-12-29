// The Installation Settings there are (spec 0025; GLOSSARY: Installation Settings): one section per thing the
// Installation talks to, and the settings in each, named as their environment variables. Pure, so the page can list
// them; the values and their checks live on the server (settings-in-effect.ts, installation-settings.ts).
import { FEEDBACK_INSTALLATION_CAP, FEEDBACK_INSTALLATION_CAP_HELP } from "./feedback-rules";
import { SENDING_LIMITS } from "./sending-limits";
import { TRIAL_LIMITS } from "./trial-limits";

/** A section of the Installation Settings page. */
export type SettingsSectionId = "mail" | "replies" | "mailbox" | "telegram" | "slack" | "teams" | "limits" | "sending" | "keep" | "marketplace" | "bots" | "trial_limits" | "trials" | "demo" | "usage" | "feedback" | "tips" | "organisations" | "analyze" | "ask_ziffr" | "exports" | "updates";

/** One setting: its environment variable, its words on the page, and whether its value is a secret. */
export type SettingDefinition = { name: string; section: SettingsSectionId; label: string; help: string; secret: boolean; placeholder?: string; choices?: { value: string; label: string }[]; /** The longest value taken, where the usual 1000 characters are too few. */ maxLength?: number; /** Set only by a button of its own, never typed: the page shows no field for it and a save refuses it. */ confirmedOnly?: boolean };

/** One section: what it is for, and whether the page can set it up yet (the others are listed as coming). */
export type SettingsSection = { id: SettingsSectionId; title: string; purpose: string; ready: boolean };

/** The sections, in the order the page shows them. */
export const SETTINGS_SECTIONS: SettingsSection[] = [
  { id: "mail", title: "Mail", purpose: "Every email Ziffr sends: sign-in links, requests for values, reminders, replies and invitations. Sign-in links go through it where Supabase Auth hands them to Ziffr, as Docker sets up.", ready: true },
  { id: "replies", title: "Replies by email", purpose: "People answer a Prompt, a question or a task by replying to its email. The replies come back in one of two ways.", ready: true },
  { id: "mailbox", title: "Mailbox for replies", purpose: "One ordinary mailbox only for Ziffr, such as ziffr@company.com, that replies come back to. Ziffr reads it over IMAP with TLS; the password is sealed and never shown again. Replies go to the mailbox's address with a plus and a code before the @.", ready: true },
  { id: "telegram", title: "Telegram", purpose: "A bot that asks for values and takes the answers in Telegram. Each Workspace turns it on for itself.", ready: true },
  { id: "slack", title: "Slack", purpose: "Ziffr's Slack app, which Workspaces connect to their Slack with one click.", ready: true },
  { id: "teams", title: "Microsoft Teams", purpose: "A bot of your own in Microsoft Teams that asks for values and takes the answers there. Each Workspace connects its own Teams organisation.", ready: true },
  { id: "limits", title: "Workspace Limits", purpose: "The most Metrics a Workspace may hold, Archived Metrics not counted. Without a default or a limit of its own, a Workspace has no limit.", ready: true },
  { id: "sending", title: "Sending limits", purpose: "How much one Workspace, person or key may send and store in a day: emails, chat messages, Alerts, values, calls, Webhooks, sign-in links. They keep one Workspace or one program from using up the mail provider, the chat apps or the server. Each has a range, and none can be switched off. Lowering one never deletes or stops what exists: only what is new waits. The same for every Workspace, whatever its Metrics limit.", ready: true },
  { id: "keep", title: "How long logs are kept", purpose: "How long the Audit Log, the log of calls by key, the log of Webhook sends and the View Counts are kept, and how many old values one night of Retention takes. What is older than this goes by itself; what is younger is never removed.", ready: true },
  { id: "marketplace", title: "Marketplace", purpose: "Owners and Admins find, install and update Starter Kits from the Marketplace. On unless switched off: this server, never a browser, asks the Marketplace for lists of Starter Kits, their files and which installed Starter Kits have newer versions. It sends a search, a Starter Kit's id and version, the list of Starter Kits installed on this Installation and Ziffr's version; never a Workspace's name, id or data, nor anyone's. It also tells the Marketplace of installs and favourites, without names, unless Anonymous counts is off. Every Starter Kit is checked in full, and its signature too, before it is shown. Once a day it also sends a random number for this server and the Ziffr version, so we can count how many servers run Ziffr.", ready: true },
  { id: "bots", title: "Check against bots", purpose: "Cloudflare Turnstile on the sign-in page: a bot cannot make Ziffr send sign-in links to any address it likes. Worth it on any Ziffr strangers can reach, and more so with trials.", ready: true },
  { id: "trial_limits", title: "Trial Limits", purpose: "The numbers that bound every trial: how long one lasts, how many run at once, and what one may hold and send. Ziffr Cloud may set them too; what it sets shows here and cannot be changed here. A change applies to running trials at once, except the days, which apply to trials made afterwards. Lowering one never deletes or stops what a trial has: only what is new waits.", ready: true },
  { id: "trials", title: "Trials", purpose: "What happens when a trial ends, whether trials may have Webhooks, and whether Installation Admins get a daily summary of new trials. Whether trials are offered at all, for how long and how many at once is set under Trial Limits: with a number of days there, every Workspace made here is a trial.", ready: true },
  { id: "usage", title: "Usage", purpose: "What this Installation is used for, as daily counts: Workspaces, people, Metrics, values by Source, calls and what was opened. Never a Workspace's or a Metric's name, a person or a value. A Usage Key lets a program read the counts and nothing else. Nothing leaves this Installation, except product analytics where its operator has set them up (see below).", ready: true },
  { id: "feedback", title: "Feedback", purpose: "Whether Ziffr now and then asks signed-in people if they like it, and points those who do to the repository on GitHub, where they can star it themselves. Nothing is sent to GitHub. What people say is missing is kept without their name and shown below to Installation Admins only.", ready: true },
  { id: "tips", title: "Tips", purpose: "Tips are short emails, to people who said yes, about one thing Ziffr can do that they have not used. Off until you switch them on: while off, nobody is asked, nobody sees the switch and no Tip is sent. The one welcome email to new people is switched on here too.", ready: true },
  { id: "organisations", title: "Organisations", purpose: "The Organisation Admin screens: who works in an Organisation's Workspaces, with counts and never content. Meant for hosted Ziffr; off until you switch it on, and it also needs the Organisation to hold the feature.", ready: true },
  { id: "analyze", title: "Analyze", purpose: "Which layout of the Analyze screen people see. Off until you choose the new one: every Installation shows the layout it had before, and nothing else about Analyze changes.", ready: true },
  { id: "ask_ziffr", title: "Ask Ziffr", purpose: "Whether Workspaces may ask Ziffr open questions in their chat apps with their own Model Key. On unless you switch it off here: the one switch for the whole Installation, for when a provider or a bill goes wrong. Each Workspace still has its own key, its own on and off and its own daily limits.", ready: true },
  { id: "exports", title: "Scheduled Exports", purpose: "Limits for Scheduled Exports, the files a Workspace writes on a schedule: whether they may be pushed to a team's own storage, how long they are kept and how large one file may be.", ready: true },
  { id: "updates", title: "Updates", purpose: "Once a day this server asks GitHub which Ziffr release is the newest (https://github.com/ziffr/ziffr/releases/latest). GitHub sees this server's IP address, as with any request; no Ziffr address, version or data is sent. When a newer one exists, signed-in people see Update available in the menu; an Installation Admin also sees how to update.", ready: true },
  { id: "demo", title: "Demo", purpose: "Whether the login page offers the demo: a made-up company anyone can look around without an account, where nothing is saved unless a demo-only Ziffr lets visitors try the everyday work.", ready: true },
];

/** The setting that holds the mail server's name once an Installation Admin confirmed it; the mailbox path's sender check reads it. */
export const MAILBOX_AUTHSERV_SETTING = "ZIFFR_MAILBOX_AUTHSERV_ID";

/** The setting that holds which mailbox (host and address, hashed) the confirmed name was found on; the sender check ignores the name where it differs from the mailbox in effect. Never typed. */
export const MAILBOX_AUTHSERV_FOR_SETTING = "ZIFFR_MAILBOX_AUTHSERV_FOR";

/** Every setting the page knows, in the order the page shows them. Only these are ever read from the database. */
export const INSTALLATION_SETTINGS: SettingDefinition[] = [
  { name: "ZIFFR_SMTP_URL", section: "mail", label: "Mail server", secret: true, placeholder: "smtps://user:password@smtp.example.com:465",
    help: "The SMTP server, with its user and password: smtps:// for port 465, smtp:// for 587 or 25." },
  { name: "ZIFFR_MAIL_FROM", section: "mail", label: "Sender", secret: false, placeholder: "Ziffr <ziffr@example.com>",
    help: "The address emails come from, with a name if you like. Your mail server must be allowed to send as it." },
  { name: "ZIFFR_DECK_MAIL_FROM", section: "mail", label: "Sender of mailed decks", secret: false, placeholder: "Ziffr <decks@send.example.com>",
    help: "An address only for decks mailed to people outside, best on a subdomain of its own. Your mail server must be allowed to send as it. Empty: hosted Ziffr mails no deck; a self-hosted one uses the usual sender." },
  { name: "ZIFFR_DECK_MAIL_SES_CONFIGURATION_SET", section: "mail", label: "Amazon SES configuration set for mailed decks", secret: false, placeholder: "ziffr-deck-mail",
    help: "Only with Amazon SES: the configuration set mailed decks are sent under. Empty: none." },
  { name: "ZIFFR_SES_SNS_TOPIC_ARN", section: "mail", label: "Amazon SNS topic for bounces and reports", secret: false, placeholder: "arn:aws:sns:eu-central-1:123456789012:ziffr-mail-feedback",
    help: "Only with Amazon SES: the topic SES tells about mail that bounced or was reported as spam. Ziffr then stops mailing those addresses. Empty: Ziffr learns nothing about them." },
  { name: "ZIFFR_INBOUND_DOMAIN", section: "replies", label: "Domain for replies", secret: false, placeholder: "in.ziffr.example.com",
    help: "The domain replies go to; its MX record points at your inbound mail provider." },
  { name: "ZIFFR_INBOUND_SECRET", section: "replies", label: "Signing secret", secret: true,
    help: "Signs what the provider forwards to Ziffr; 32 characters or more." },
  { name: "ZIFFR_INBOUND_AUTHSERV_ID", section: "replies", label: "Provider that vouches for senders", secret: false, placeholder: "mx.example.com",
    help: "The name your provider writes in Authentication-Results; with it, forwarded replies from vouched-for senders are taken at once; any other reply waits for the person to confirm it by a link. Replies by mailbox use the confirmed mail server name instead." },
  // Confirmed with a button after Receive a test email shows the name (spec 0083, decision 6); never typed (confirmedOnly).
  { name: MAILBOX_AUTHSERV_SETTING, section: "mailbox", label: "Mail server that vouches for senders", secret: false, confirmedOnly: true,
    help: "The name the mailbox's mail server wrote in the test message, confirmed with a button. Cleared when the mailbox host or address changes." },
  { name: MAILBOX_AUTHSERV_FOR_SETTING, section: "mailbox", label: "Mailbox the confirmed name belongs to", secret: false, confirmedOnly: true,
    help: "A fingerprint of the host and address the confirmed name was found on. Not shown." },
  { name: "ZIFFR_MAILBOX_ADDRESS", section: "mailbox", label: "Mailbox address", secret: false, placeholder: "ziffr@company.com",
    help: "The address of the mailbox, one plain address. It must accept addresses with a plus, such as ziffr+anything@company.com." },
  { name: "ZIFFR_MAILBOX_HOST", section: "mailbox", label: "IMAP host", secret: false, placeholder: "imap.company.com",
    help: "The host name of the IMAP server, nothing else: no port, user or ?options. Never inside this server's own network unless the server allows it." },
  { name: "ZIFFR_MAILBOX_PORT", section: "mailbox", label: "IMAP port", secret: false, placeholder: "993",
    help: "Empty: 993. Ziffr always uses TLS (IMAP over TLS); there is no plain-text option." },
  { name: "ZIFFR_MAILBOX_USER", section: "mailbox", label: "User", secret: false, placeholder: "ziffr@company.com",
    help: "What the mailbox's server asks you to sign in with; often the address." },
  { name: "ZIFFR_MAILBOX_PASSWORD", section: "mailbox", label: "Password", secret: true,
    help: "The mailbox's password: an app password where the provider requires one. Sealed on saving and never shown again." },
  { name: "ZIFFR_TELEGRAM_BOT_TOKEN", section: "telegram", label: "Bot token", secret: true, placeholder: "1234567890:AA…",
    help: "Make a bot with @BotFather in Telegram (/newbot) and paste the token it gives you. Ziffr checks it with Telegram and tells Telegram where to send answers." },
  { name: "ZIFFR_SLACK_CLIENT_ID", section: "slack", label: "Client ID", secret: false, placeholder: "1234567890.1234567890",
    help: "On the app's Basic Information page in Slack, under App Credentials." },
  { name: "ZIFFR_SLACK_CLIENT_SECRET", section: "slack", label: "Client Secret", secret: true,
    help: "Under App Credentials too: choose Show and copy it." },
  { name: "ZIFFR_SLACK_SIGNING_SECRET", section: "slack", label: "Signing Secret", secret: true,
    help: "Under App Credentials too. Slack signs every request it sends Ziffr with it." },
  { name: "ZIFFR_TEAMS_APP_ID", section: "teams", label: "App ID", secret: false, placeholder: "00000000-0000-0000-0000-000000000000",
    help: "The Application (client) ID of the app registration behind your Azure Bot." },
  { name: "ZIFFR_TEAMS_APP_SECRET", section: "teams", label: "Client secret", secret: true,
    help: "A client secret of that app registration: its value, not its Secret ID. It expires on the date you chose for it." },
  { name: "ZIFFR_TEAMS_TENANT_ID", section: "teams", label: "Tenant ID", secret: false, placeholder: "00000000-0000-0000-0000-000000000000",
    help: "The Directory (tenant) ID of the organisation the app registration belongs to." },
  { name: "ZIFFR_TURNSTILE_SITE_KEY", section: "bots", label: "Site key", secret: false, placeholder: "0x4AAAAAAA…",
    help: "In the Cloudflare dashboard, under Turnstile, add a widget for this Ziffr's domain (mode Managed) and copy its site key. It must be the same widget's as the secret key: a wrong one stops every sign-in until it is removed." },
  { name: "ZIFFR_TURNSTILE_SECRET", section: "bots", label: "Secret key", secret: true,
    help: "The widget's secret key. Ziffr asks Cloudflare whether it knows it before saving it." },
  { name: "ZIFFR_TRIAL_THEN", section: "trials", label: "When a trial ends", secret: false, choices: [{ value: "delete", label: "Close it, and delete it a week later" }, { value: "keep", label: "Keep it as a Workspace on the default limits" }],
    help: "Keep turns an ended trial into an ordinary Workspace on the default limits (set them under Workspace Limits): invitations open and every Connection reaches everyone. Empty: delete." },
  { name: "ZIFFR_TRIAL_WEBHOOKS", section: "trials", label: "Webhooks in trials", secret: false, choices: [{ value: "true", label: "Trials may have Webhooks" }, { value: "false", label: "Trials have no Webhooks" }],
    help: "On by default: a trial may hold 2 Webhooks (Workspace and personal together) and send 200 a day, to public addresses only; the hosts you list in ZIFFR_WEBHOOK_PRIVATE_HOSTS never apply to a trial. Off: trials cannot add Webhooks, and those they have send nothing. Ordinary Workspaces are not affected." },
  { name: "ZIFFR_TRIAL_SUMMARY", section: "trials", label: "New trials, daily summary", secret: false, choices: [{ value: "true", label: "Sent" }, { value: "false", label: "Off" }],
    help: "Sent: once a day, when a trial has started since the last one, an email to the Installation Admins with each new trial's Workspace name, Owners (name and email address) and end date, and how many trials are running and customers are paying. Empty: off." },
  { name: "ZIFFR_KEEP_AUDIT_DAYS", section: "keep", label: "Days the Audit Log is kept", secret: false, placeholder: "730",
    help: "365 to 3,650 (730 is two years). The Audit Log says who changed who may see or do what; below 730 days it is a weaker record. Never shorter than the age of an event that a Retention or an Approval still refers to." },
  { name: "ZIFFR_KEEP_ACCESS_LOG_DAYS", section: "keep", label: "Days the log of calls by key is kept", secret: false, placeholder: "90",
    help: "7 to 730. Which key called which address, and when. Shorter is more private; longer lets you answer for access a year back." },
  { name: "ZIFFR_KEEP_WEBHOOK_LOG_DAYS", section: "keep", label: "Days the Webhook send log is kept", secret: false, placeholder: "14",
    help: "1 to 90. The log an Owner reads to find out why a Webhook did not arrive. Shorter saves disk; longer gives time to find out why a partner stopped answering." },
  { name: "ZIFFR_KEEP_VIEW_COUNT_DAYS", section: "keep", label: "Days View Counts are kept", secret: false, placeholder: "400",
    help: "90 to 800. How often a dashboard, a deck or a Metric was opened per day, never by whom. Over a year lets you compare a quarter with last year's." },
  { name: "ZIFFR_RETENTION_VALUES_PER_RUN", section: "keep", label: "Values one Retention takes a night", secret: false, placeholder: "5000",
    help: "500 to 100,000. The most original values one Metric's Retention condenses in a night. Years of values take weeks to catch up at 5,000; more is more work for the database at night." },
  { name: "ZIFFR_EXPORT_PUSH", section: "exports", label: "Pushing files to a team's storage", secret: false, choices: [{ value: "true", label: "Allowed" }, { value: "false", label: "Not allowed" }],
    help: "Whether a Scheduled Export may send its files to S3-compatible storage or an SFTP server of the team's own. Empty: allowed." },
  { name: "ZIFFR_EXPORT_KEEP_HOURS", section: "exports", label: "Hours the files are kept", secret: false, placeholder: "48",
    help: "1 to 720. How long the files of one Export Run stay here to be fetched; then they are removed." },
  { name: "ZIFFR_EXPORT_MAX_MB", section: "exports", label: "Largest file, in MB", secret: false, placeholder: "50",
    help: "1 to 500. A larger file is not written. Larger files need more memory and disk." },
  { name: "ZIFFR_EXPORT_PRIVATE_HOSTS", section: "exports", label: "Private hosts a destination may name", secret: false, placeholder: "minio.internal,sftp.internal",
    help: "Exact host names, separated by commas, that are inside this server's network and may still receive files. Every other address inside it is refused. List only names your own DNS answers. Empty: none." },
  { name: "ZIFFR_FEEDBACK_PROMPT", section: "feedback", label: "Ask people whether they like Ziffr", secret: false, choices: [{ value: "true", label: "Ask now and then" }, { value: "false", label: "Never ask" }],
    help: "A small card, at most three times per person, after they have submitted values on a few different days; never in the demo, for Guests or on View Links. Empty: on for hosted Ziffr, off everywhere else." },
  { name: "ZIFFR_FEEDBACK_MODE", section: "feedback", label: "Feedback from people", secret: false, choices: [{ value: "direct", label: "Post directly" }, { value: "review", label: "Review first" }],
    help: "The central version (ziffr.net) only. Post directly (the default): each feedback is filed on GitHub as it arrives. Review first: each waits in the review queue until a maintainer approves it, edits it or rejects it with a reason. A change applies to new feedback; what already waits stays waiting." },
  { name: FEEDBACK_INSTALLATION_CAP.name, section: "feedback", label: FEEDBACK_INSTALLATION_CAP.label, secret: false, placeholder: String(FEEDBACK_INSTALLATION_CAP.default), help: FEEDBACK_INSTALLATION_CAP_HELP },
  { name: "ZIFFR_TIPS", section: "tips", label: "Tips by email", secret: false, choices: [{ value: "true", label: "Offered" }, { value: "false", label: "Off" }],
    help: "Offered: Home asks each Owner, Admin and Member once, after their first value, and the Emails page has the switch. Only a person's own yes counts, unless Tips are on by default in trials; never the demo, Guests or Contacts. Empty: off." },
  { name: "ZIFFR_TIPS_DEFAULT_FOR_TRIALS", section: "tips", label: "Tips on by default in trials", secret: false, choices: [{ value: "true", label: "On by default" }, { value: "false", label: "Only after a yes" }],
    help: "Meant for hosted Ziffr, and only while Tips are offered. On by default: Owners, Admins and Members of a running trial get Tips unless they said no or stopped Ziffr's emails; the sign-in and joining pages say so. Check what your law asks first. Empty: only after a yes." },
  { name: "ZIFFR_TIPS_MAIL_FROM", section: "tips", label: "Sender of Tips", secret: false, placeholder: "Ziffr Tips <tips@example.com>",
    help: "An address only for Tips, so that a complaint about one does not hurt the emails that ask for numbers. Your mail server must be allowed to send as it. Empty: the usual sender." },
  { name: "ZIFFR_WELCOME_MAIL", section: "tips", label: "Welcome email", secret: false, choices: [{ value: "true", label: "Sent" }, { value: "false", label: "Off" }],
    help: "Meant for hosted Ziffr: it links Ziffr's own user guide and YouTube channel. Sent: one email to each new Owner, Admin and Member who signs up from now on, never to people who are already here, the demo or Guests. It also switches on the two reminder emails to finish setting up (after 2 and 7 days, each with a stop link). Empty: off." },
  { name: "ZIFFR_ORGANISATION_ADMIN", section: "organisations", label: "Organisation Admin screens", secret: false, choices: [{ value: "true", label: "On" }, { value: "false", label: "Off" }],
    help: "Meant for hosted Ziffr, and only for an Organisation that holds the feature. On: its Organisation Admins see who works in its Workspaces and can make or step down Admins. A License on a self-hosted Ziffr cannot switch it on. Empty: off." },
  { name: "ZIFFR_BILLING_AT_ORGANISATION", section: "organisations", label: "Billing at the Organisation", secret: false, choices: [{ value: "true", label: "On" }, { value: "false", label: "Off" }],
    help: "Meant for hosted Ziffr. On: the Organisation's Billing Owner (the first Organisation Admin until someone is named) pays for the Plan, and the other Organisation Admins are told by email when something is wrong with it. Off: each Workspace's own Billing Owner pays, as before. Empty: off." },
  { name: "ZIFFR_ANALYZE_LAYOUT", section: "analyze", label: "New Analyze layout", secret: false, choices: [{ value: "new", label: "New layout" }, { value: "old", label: "Usual layout" }],
    help: "Meant for trying: the answer looks like the widget it becomes, you finish a sentence at the bottom, and answers stack as a timeline. Empty: the usual layout." },
  { name: "ZIFFR_UPDATE_CHECK", section: "updates", label: "Check for updates", secret: false, choices: [{ value: "true", label: "Once a day" }, { value: "false", label: "Never" }],
    help: "On unless you switch it off. GitHub sees this server's IP address, as with any request; no Ziffr address, version or data is sent." },
  { name: "ZIFFR_ASK_ZIFFR", section: "ask_ziffr", label: "Ask Ziffr", secret: false, choices: [{ value: "true", label: "On" }, { value: "false", label: "Off for the whole Installation" }],
    help: "Off: no Workspace gets an answer to an open question, whatever its key and plan; the chat apps give the usual reply instead. Nothing is deleted, and Workspaces keep their keys and limits. Empty: on." },
  { name: "ZIFFR_DEMO", section: "demo", label: "Offer the demo", secret: false, choices: [{ value: "1", label: "Offered on the login page" }, { value: "0", label: "Not offered" }],
    help: "Whether the login page has Try the demo." },
  { name: "ZIFFR_DEMO_CHANGES", section: "demo", label: "Visitors may change the demo", secret: false, choices: [{ value: "1", label: "Visitors may change the demo" }, { value: "0", label: "The demo is read-only" }],
    help: "Only in a demo-only Ziffr (ZIFFR_DEMO_ONLY on the server). What visitors change is seen by every visitor and gone when the demo starts fresh, every 15 minutes. Off, or in any other Ziffr, the demo is read-only." },
  { name: "ZIFFR_DEFAULT_METRICS_LIMIT", section: "limits", label: "Default limit", secret: false, placeholder: "No limit",
    help: "The most Metrics a Workspace may hold unless it has a limit of its own. Empty: no limit. Over it, a Workspace keeps everything and keeps collecting values; only new Metrics wait, after 14 days with room for 10 % more." },
  { name: "ZIFFR_DEFAULT_LIMIT_LABEL", section: "limits", label: "Name of the default", secret: false, placeholder: "Standard",
    help: "What Owners and Admins see the default called, such as Standard. At most 30 characters." },
  { name: "ZIFFR_DEFAULT_WORKSPACE_ALLOWANCE", section: "limits", label: "Workspaces without a plan", secret: false, placeholder: "No limit",
    help: "Hosted Installations only. The most Workspaces an Organisation without a paid plan may hold; trials are not counted. A grant from Ziffr Cloud wins. Empty: no limit. Nothing is removed; only another one waits." },
  { name: "ZIFFR_DEFAULT_PEOPLE_ALLOWANCE", section: "limits", label: "People without a plan", secret: false, placeholder: "No limit",
    help: "Hosted Installations only. The most Owners, Admins and Members an Organisation without a paid plan may hold; Guests and people in trials are not counted. A grant from Ziffr Cloud wins. Empty: no limit. Nobody is removed; only another person waits." },
  { name: "ZIFFR_DEFAULT_GUEST_ALLOWANCE", section: "limits", label: "Guests without a plan", secret: false, placeholder: "No limit",
    help: "Hosted Installations only. The most Guests an Organisation without a paid plan may hold; people in trials and Contacts are not counted. A grant from Ziffr Cloud wins. Empty: no limit. Nobody is removed; only another Guest waits." },
  ...TRIAL_LIMITS.map((l): SettingDefinition => ({ name: l.name, section: "trial_limits", label: l.label, secret: false, placeholder: String(l.default),
    help: `${l.help} ${l.min.toLocaleString("en-US")} to ${l.max.toLocaleString("en-US")}; empty: ${l.default.toLocaleString("en-US")}.` })),
  ...SENDING_LIMITS.map((l): SettingDefinition => ({ name: l.name, section: "sending", label: l.label, secret: false, placeholder: String(l.default),
    help: `${l.help} ${l.min.toLocaleString("en-US")} to ${l.max.toLocaleString("en-US")}; empty: ${l.default.toLocaleString("en-US")}.` })),
  { name: "ZIFFR_MARKETPLACE", section: "marketplace", label: "Connection", secret: false, choices: [{ value: "on", label: "On" }, { value: "off", label: "Off" }],
    help: "On, or empty: once set-up is finished, this server talks to the Marketplace and sends the daily message. Off, or anything else: no connection at all. Starter Kits can always be installed from a file." },
  { name: "ZIFFR_MARKETPLACE_URL", section: "marketplace", label: "Marketplace address", secret: false, placeholder: "https://marketplace.ziffr.net",
    help: "Where the Marketplace is; empty: Ziffr's own. https only, and never inside this server's own network." },
  { name: "ZIFFR_MARKETPLACE_SIGNALS", section: "marketplace", label: "Anonymous counts", secret: false, choices: [{ value: "on", label: "On" }, { value: "off", label: "Off" }],
    help: "While the connection is on, this server tells the Marketplace that a Starter Kit was installed, favourited or unfavourited: the kit's name and which of these, nothing about a person, a Workspace or this server. Off sends none. Empty: on." },
  { name: "ZIFFR_DELETE_UNUSED_AFTER_DAYS", section: "limits", label: "Delete unused Workspaces after", secret: false, placeholder: "Never",
    help: "Days without a sign-in and without values after which a Workspace on the default limit is warned; 14 days after the warning, still unused, it is deleted with its key. 30 to 3650; empty: never. Never a trial, the demo, a Workspace with a limit of its own or one of a paying Organisation." },
  { name: "ZIFFR_LIMIT_GRACE_DAYS", section: "limits", label: "Days over the limit", secret: false, placeholder: "14",
    help: "0 to 90. How long a Workspace may stay over its limit, within 10 % more, before new Metrics wait. 0: the limit holds at once." },
  { name: "ZIFFR_LIMIT_GRACE_EVERY_DAYS", section: "limits", label: "Days between two such periods", secret: false, placeholder: "90",
    help: "0 to 730. After a Workspace's days over the limit started, this many days must pass before it gets others. 0: a Workspace gets them again whenever it comes back under its limit." },
  { name: "ZIFFR_UNUSED_WAIT_DAYS", section: "limits", label: "Days from warning to deletion", secret: false, placeholder: "14",
    help: "7 to 90. How long after its warning an unused Workspace is deleted. The days promised in a warning that went out stay as they were told." },
  { name: "ZIFFR_USAGE_STATISTICS", section: "usage", label: "Product analytics", secret: false, choices: [{ value: "true", label: "On" }, { value: "false", label: "Off" }],
    help: "Only where the operator has set a PostHog key and a salt (hosted Ziffr does; most Installations do not, and then this does nothing). Sent from the server: a few named events such as a Metric or dashboard being created, with short fixed words or numbers, a salted hash instead of a person and the Workspace as a group. Never a name, a value, a note, a comment or an address, no IP address, nothing from the browser. Off sends nothing at all. Empty: on. Details: docs/guides/analytics.md." },
  { name: "ZIFFR_USAGE_EXCLUDE_WORKSPACE", section: "usage", label: "Workspace left out", secret: false, placeholder: "None",
    help: "One Workspace, usually your own for the numbers, that is left out of every figure and of the count of Workspaces. Pick it by name; the setting holds its id." },
];

/** The setting of this name, or undefined for any name the page does not know. */
export const settingNamed = (name: string): SettingDefinition | undefined => INSTALLATION_SETTINGS.find((s) => s.name === name);

/** Whether a setting is one that makes trials (the days and the cap), which only hosted Ziffr has (spec 0040): never
 * read from a stored row or a `_DEFAULT` without a Ziffr Cloud key. The settings for how an existing trial ends (then,
 * Webhooks, grace days) are not in it: without a key they only ever govern trials that already exist, so a stored
 * "keep" must not silently turn into "delete". */
export const isTrialSetting = (name: string): boolean => name === "ZIFFR_TRIAL_DAYS" || name === "ZIFFR_TRIAL_MAX";
