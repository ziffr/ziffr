// Which Thread replies offer **Add as note** (GLOSSARY: Thread, Value Note; spec 0064).

/** False for the words of a send-back ("Sent back: …", or "Rejected: …" for a held value) and of a proposed Correction:
 * they stay in the Thread, which may be limited to a Group, and are never copied into a Value Note. */
export function replyMayBecomeNote(reply: { body: string; correction_value: number | null; status_line?: boolean }): boolean {
  return !reply.status_line && reply.correction_value === null && !/^(Sent back|Rejected):/.test(reply.body) && reply.body.trim() !== "";
}
