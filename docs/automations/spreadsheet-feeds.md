# A spreadsheet in OneDrive, SharePoint or Google Drive

For a Spreadsheet Source: you confirmed once in Ziffr where each number is in your file, and now want the next versions
to arrive by themselves. The workflow only transports the file; Ziffr finds the numbers.

## Download it from Ziffr

On your spreadsheet's page in Ziffr, choose where the file is, paste the link of the folder or of the file and press **Download my
workflow**. Your Ziffr address, the folder or file and a new key are already in the file, so there is nothing to type.

1. In n8n, create a workflow and import the file.
2. In the box **List the folder** (**Find the file** for one file), sign in with your Microsoft or Google account. Do the same in **Download**.
3. Press **Execute workflow** once, then **Publish**.

The file holds the key: keep it to yourself. Downloading again ends the earlier key, and you can cancel the key on the
same page. A key ends a year after it was made (up to two weeks later when the Source is yearly); the page shows the day, and downloading the workflow again makes a new
one. Owners and Admins can revoke it under Connectors, Going out, Keys, where they see whose it is and its dates, not the
spreadsheet. A Microsoft folder needs the Microsoft OneDrive credential, which also reads the SharePoint libraries you can
open. Signing in to Microsoft and Google is tried by hand: your IT may have to set it up or approve it once.

## Set it up by hand

The same workflows for a folder, looking every day, without your details: [OneDrive](spreadsheet-onedrive-folder.json),
[SharePoint](spreadsheet-sharepoint-folder.json), [Google Drive](spreadsheet-google-drive-folder.json).

1. Settings node: your Ziffr address, and the folder. For Google Drive this is the folder's id; for Microsoft it is the
   folder link's share token (`u!` followed by the link in base64url), which the download in Ziffr works out for you.
2. Add your Microsoft or Google credential on the steps that read the folder.
3. Add a Header Auth credential named `Ziffr Spreadsheet Key` (name `Authorization`, value `Bearer` and the key) on the
   two steps that send to Ziffr.

## What it does

It looks at the folder, or at the one file, shortly after each period of the quickest number has ended, and for some days
after (the note in the workflow says when), and hands over what changed since the last look. If two files changed, both
are sent, and Ziffr holds any number they disagree on. Ziffr reads a file in memory, keeps only the values at your
confirmed places and does not store or log the file. What it holds back is reported to whoever looks after the Source, in at most 3 mails a day for each.
On a Metric that adds values up, a period that already has a figure, also one waiting for approval, is left as it is.

If a file does not get to Ziffr, the run shows as failed and the files are sent again on the next run.
Ziffr takes at most 30 calls an hour per key and 60 per person, one delivery at a time per person and per Workspace and two at a time for the whole server, and files of at most 20 MB. A delivery must arrive within a minute, at 256 KB a second or more and without a pause of 10 seconds, and one person's deliveries may keep the server busy for 6 minutes an hour. A reverse proxy in front of your own Ziffr
must allow a request of about 40 MB.
