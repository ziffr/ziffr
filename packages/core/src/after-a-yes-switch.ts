// The one switch for the screen parts of acting after a yes (GLOSSARY: Assistants act after a yes; spec 0134, ticket #3598).
// Off until hold, notice and undo (ticket #3599) are merged: while off, no screen offers the new permissions or the
// Workspace setting, and the core grants none of them. Its own module so a test can turn it on.

/** Whether the permissions for acting after a yes are offered. */
export const AFTER_A_YES_OFFERED: boolean = false;
