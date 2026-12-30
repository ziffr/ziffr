# A spreadsheet in OneDrive, SharePoint or Google Drive

For a Spreadsheet Source: you confirmed once in Ziffr where each number is in your file, and now want the next versions
to arrive by themselves. The workflow only transports the file; Ziffr finds the numbers.

Download one:

- [OneDrive](spreadsheet-onedrive-feed.json)
- [SharePoint](spreadsheet-sharepoint-feed.json)
- [Google Drive](spreadsheet-google-drive-feed.json)

## Set up

1. Import the file into n8n.
2. Settings node: your Ziffr address and the folder (SharePoint also needs the id of the document library).
3. Add your Microsoft or Google credential on the steps that read the folder.
4. Add a Header Auth credential named `Ziffr Spreadsheet Key` (name `Authorization`, value `Bearer` and the key of
   your Spreadsheet Source) on the two steps that send to Ziffr.
5. Run it once by hand, then activate it.

## What it does

Once a day it looks at one folder and hands over the spreadsheet that changed since the last look. If two changed, both
are sent, and Ziffr holds any number they disagree on. Ziffr reads a file in memory, keeps only the values at your
confirmed places and does not store or log the file. What it holds back is reported to whoever looks after the Source.

If a run fails, save the file again: it is sent on the next run.
