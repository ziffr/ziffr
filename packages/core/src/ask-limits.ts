// Limits on asking (GLOSSARY: Action, Question, Task, Access Key): abuse safeguards on the core operation that creates a
// Question or Task, the same at every plan and never a price. Constants in one file, as webhook-limits.ts, so they are
// tuned in one place; defaults are conservative because an assistant can ask in a loop and every Action sends a message.

/** Questions and Tasks one person may create in a Workspace in 24 hours by hand in the app. Generous: a person typing never
 * reaches it; it stops a runaway script that uses a signed-in session. */
export const ASKS_PER_PERSON_PER_DAY = 100;
/** The same for a call made through an Access Key or an assistant. Lower on purpose: a key can act without a person watching.
 * Actions carry no key, so this is checked against all the Actions of the key's creator in the 24 hours. */
export const ASKS_PER_KEY_CREATOR_PER_DAY = 20;
/** Questions and Tasks one person may be sent in 24 hours when the asker is a key or an assistant, so one assignee cannot be
 * pestered by a loop. Counted over all their Actions of that day. */
export const ASKS_PER_ASSIGNEE_PER_DAY_FROM_KEYS = 10;

/** Replies one person may write in Threads in 24 hours when the call is made through an Access Key or an assistant (each reply tells the other
 * person). The same number as for asking; counted over all the person's replies of that day, since a reply carries no key. Replying by hand
 * in the app has no such limit. */
export const REPLIES_PER_KEY_CREATOR_PER_DAY = ASKS_PER_KEY_CREATOR_PER_DAY;
