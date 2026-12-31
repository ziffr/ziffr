/**
 * The folder workflows of a Spreadsheet Source (spec 0147): once a day they hand the newest spreadsheet of one OneDrive,
 * SharePoint or Google Drive folder to Ziffr. They only transport: nothing is opened or calculated. They are no Feed
 * templates: they send files, with the Source's own key, and core/spreadsheet-workflow.ts fills them in.
 */

/** The places a folder can be, as they are written for a person. */
const LABELS = { onedrive: "OneDrive", sharepoint: "SharePoint", "google-drive": "Google Drive" };
const PATTERN = "^(?!~[$]).*[.](xlsx|xlsm|xls|ods|csv)$";
const GOOGLE_SHEET = "application/vnd.google-apps.spreadsheet";
const XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const SEND_KEY = "Ziffr Spreadsheet Key";
const RETRY = { retryOnFail: true, maxTries: 3, waitBetweenTries: 5000, onError: "continueErrorOutput" };

const note = (label, place, google) => `${label} spreadsheet to Ziffr

What it does: takes the newest file from one folder and hands it to Ziffr. It only transports: it does not open the file, calculate or choose a value. Ziffr finds the numbers at the places you confirmed there, reads the file in memory and does not keep it.

Set up
1. Settings node: your Ziffr address and ${google ? "the folder" : "the folder's share token (the download in Ziffr fills both in)"}.
2. Add the ${google ? "Google Drive" : "Microsoft OneDrive"}${place === "sharepoint" ? " (it also reads the SharePoint libraries you can open)" : ""} credential on the steps that read the folder.
3. Add a Header Auth credential named "${SEND_KEY}" (name Authorization, value Bearer <the key of your Spreadsheet Source>) on the two steps that send to Ziffr.
4. Press Execute workflow once to try it, then activate it: it looks every day at 9 (UTC).

A file is handed over once: again only after it changed. When two files changed since the last look, both are sent; Ziffr holds what they disagree on. If a run fails, the run shows as failed and the files are sent again on the next run.`;

/** Builds one folder workflow into `w`; `nid` derives the ids from names, so regenerating changes nothing. */
function folderFlow(w, place, nid) {
  const google = place === "google-drive";
  const modified = google ? "modifiedTime" : "lastModifiedDateTime";
  const id = (name) => nid(w.key, name);
  const node = (name, type, parameters, x, y, version, extra) => w.add(name, `n8n-nodes-base.${type}`, parameters, x, y, version, extra);
  const conditions = (list, combinator, caseSensitive) => ({
    options: { caseSensitive, leftValue: "", typeValidation: "strict", version: 2 },
    conditions: list.map(([name, leftValue, rightValue, type, operation]) => ({ id: id(name), leftValue, rightValue, operator: { type, operation } })),
    combinator,
  });
  // "Every day at 9" says UTC, so the file says it too.
  w.timezone = "UTC";
  const driveLogin = google
    ? { credentials: { googleDriveOAuth2Api: { name: "Google Drive account" } } }
    : { credentials: { microsoftOneDriveOAuth2Api: { name: "Microsoft Drive account" } } };
  const graph = (url, options = {}) => ({ method: "GET", url, authentication: "predefinedCredentialType", nodeCredentialType: "microsoftOneDriveOAuth2Api", options });

  node("Note", "stickyNote", { content: note(LABELS[place], place, google), height: 560, width: 520 }, -600, 0, 1);
  node("Every day at 9", "scheduleTrigger", { rule: { interval: [{ triggerAtHour: 9 }] } }, 0, 200, 1.2);
  const fields = [["ziffrUrl", "https://REPLACE-WITH-YOUR-ZIFFR-ADDRESS"], ["folderId", "REPLACE-WITH-THE-FOLDER-ID"]];
  node("Settings", "set", { assignments: { assignments: fields.map(([name, value]) => ({ id: id("set" + name), name, value, type: "string" })) }, options: {} }, 220, 300, 3.4);

  if (google) {
    node("List the folder", "googleDrive", {
      resource: "fileFolder", operation: "search", searchMethod: "query", queryString: "trashed = false", returnAll: true,
      filter: { folderId: { __rl: true, mode: "id", value: "={{ $('Settings').first().json.folderId }}" }, whatToSearch: "files" },
      options: { fields: ["id", "name", "mimeType", "modifiedTime"] },
    }, 450, 300, 3, driveLogin);
  } else {
    node("List the folder", "httpRequest", graph("=https://graph.microsoft.com/v1.0/shares/{{ encodeURIComponent($('Settings').first().json.folderId) }}/driveItem/children?$top=999&$select=id,name,lastModifiedDateTime,file,parentReference"), 450, 300, 4.2, driveLogin);
    node("One per file", "splitOut", { fieldToSplitOut: "value", options: {} }, 680, 300, 1);
  }
  const names = [["spreadsheet name", "={{ $json.name }}", PATTERN, "string", "regex"]];
  if (google) names.push(["google sheet", "={{ $json.mimeType }}", GOOGLE_SHEET, "string", "equals"]);
  node("Spreadsheets only", "filter", { conditions: conditions(names, google ? "or" : "and", false), options: {} }, 900, 300, 2.2);
  node("Changed since the last look", "removeDuplicates", { operation: "removeItemsSeenInPreviousExecutions", dedupeValue: `={{ $json.id + ' ' + $json.${modified} }}`, options: { historySize: 10000, scope: "workflow" } }, 1120, 300, 2);
  node("Newest first", "sort", { sortFieldsUi: { sortField: [{ fieldName: modified, order: "descending" }] }, options: {} }, 1340, 300, 1);
  node("At most two", "limit", { maxItems: 2 }, 1560, 300, 1);

  const download = google
    ? { resource: "file", operation: "download", fileId: { __rl: true, mode: "id", value: "={{ $json.id }}" }, options: { binaryPropertyName: "data", fileName: `={{ $json.mimeType === '${GOOGLE_SHEET}' ? $json.name + '.xlsx' : $json.name }}`, googleFileConversion: { conversion: { sheetsToFormat: XLSX } } } }
    : graph("=https://graph.microsoft.com/v1.0/drives/{{ encodeURIComponent($json.parentReference.driveId) }}/items/{{ encodeURIComponent($json.id) }}/content", { response: { response: { responseFormat: "file", outputPropertyName: "data" } } });
  node("Download", google ? "googleDrive" : "httpRequest", download, 1780, 300, google ? 3 : 4.2, { ...driveLogin, ...RETRY });
  node("Together", "aggregate", { aggregate: "aggregateAllItemData", options: { includeBinaries: true } }, 2000, 300, 1);
  node("Two files?", "if", { conditions: conditions([["two files", "={{ Object.keys($binary).length }}", 1, "number", "gt"]], "and", true), options: {} }, 2220, 300, 2.2);

  const file = (n) => [
    { parameterType: "formBinaryData", name: "file", inputDataFieldName: n ? `data_${n}` : "data" },
    { parameterType: "formData", name: "modified", value: `={{ $json.data[${n}].${modified} }}` },
  ];
  const send = (name, parameters, y) => node(name, "httpRequest", {
    method: "POST", url: "={{ $('Settings').first().json.ziffrUrl }}/api/v1/spreadsheet-files", authentication: "genericCredentialType", genericAuthType: "httpHeaderAuth",
    sendBody: true, contentType: "multipart-form-data", bodyParameters: { parameters }, options: { timeout: 120000 },
  }, 2440, y, 4.2, { credentials: { httpHeaderAuth: { name: SEND_KEY } }, ...RETRY });
  send("Send both to Ziffr", [...file(0), ...file(1)], 180);
  send("Send to Ziffr", file(0), 420);
  node("Try these again next time", "removeDuplicates", { operation: "clearDeduplicationHistory", mode: "cleanDatabase", options: { scope: "workflow" } }, 2440, 660, 2);
  node("Show that it failed", "stopAndError", { errorMessage: "The file did not get to Ziffr. It is sent again on the next run. If this stays, download the workflow again in Ziffr." }, 2660, 660, 1);

  const chain = ["Every day at 9", "Settings", "List the folder", ...(google ? [] : ["One per file"]), "Spreadsheets only", "Changed since the last look", "Newest first", "At most two", "Download", "Together", "Two files?", "Send both to Ziffr"];
  for (let i = 1; i < chain.length; i++) w.link(chain[i - 1], chain[i]);
  w.link("Two files?", "Send to Ziffr", 1);
  // What did not arrive is forgotten, so the next run takes it again.
  for (const from of ["Download", "Send both to Ziffr", "Send to Ziffr"]) w.link(from, "Try these again next time", 1);
  w.link("Try these again next time", "Show that it failed");
  return w;
}

/** Every folder workflow by the name of its file; `flow` makes an empty workflow of a key and a name. */
export const folderFlows = (flow, nid) =>
  Object.fromEntries(Object.entries(LABELS).map(([place, label]) => [`spreadsheet-${place}-folder.json`, folderFlow(flow(`spreadsheet-${place}`, `${label} spreadsheet to Ziffr`), place, nid)]));
