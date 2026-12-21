// What to know about chat apps in a Practice Workspace (spec 0063; GLOSSARY: Practice Workspace, Quick add). The same
// chat account may be linked here and in a real Workspace, so the words say where messages come from and typed numbers go.

/** The notice. Show it only where a Practice Workspace is meant: the caller decides. */
export function PracticeChatNotice() {
  return (
    <p className="max-w-prose text-sm text-muted-foreground">
      Messages from your Practice Workspace come from the practice data. Your other Workspaces keep sending you theirs. If you link Telegram in your Practice Workspace and in another one, send /workspace and choose one before you type a number on your own. Until you do, nothing is recorded, unless only one of them has Quick add switched on: then the number goes there. A Slack that is already connected to another Workspace cannot be connected here too.
    </p>
  );
}
