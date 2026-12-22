// One-off (spec 0129): closes the chat ways of every Practice Workspace made before the Inbox existed. It revokes a Slack install
// at Slack, then clears chat links, codes, connections and "send here" switches. Safe to run again.
// Run on the server, in the app's environment (the database and secrets settings the app uses), from the repository root:
//   pnpm --filter @ziffr/core exec tsx ../../scripts/close-practice-chat-ways.mjs
import { closeChatWaysOfPracticeWorkspaces } from "../packages/core/src/practice-workspace.ts";

const n = await closeChatWaysOfPracticeWorkspaces();
console.log(`Closed the chat ways of ${n} Practice Workspace(s).`);
