// Ask Ziffr with a Workspace's own Model Key (GLOSSARY: Ask Ziffr, Model Key; spec 0119, Phase 2): the code step 5 of the chat router
// calls for an open question, once the plan includes `ask_with_own_key` (checked by the open core before this runs). For now it only
// registers the hook and answers "not available"; the key store, the model loop and the caps are later tickets.
import { registerAskOwnKey, type AskOwnKeyHook } from "@ziffr/core/ask-ziffr-hook";

/** The hook this package gives the open core: nothing can answer yet, so every question gets step 5's fixed reply. */
export const askOwnKey: AskOwnKeyHook = async () => ({ kind: "not_available" });

/** Registers the hook with the open core; called once when the server starts. */
export function registerAskZiffr(): void {
  registerAskOwnKey(askOwnKey);
}
