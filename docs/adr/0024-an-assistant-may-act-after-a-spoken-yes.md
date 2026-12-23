# An assistant may create, invite, share and send after a spoken yes

Spec 0134 lets the MCP Server be a complete front end without a screen. **So an assistant may create a Workspace, invite a person, share and send figures after it has read the action back and the person has said yes.** This loosens the earlier rule that sharing and new mail addresses are confirmed in Ziffr (specs 0082 and 0089).

Ziffr cannot know that the person said yes: it sees a call from a program with a valid token, and words returned by our own tools could steer the model. The design therefore assumes that a steered model will sometimes confirm, and limits what that can do.

## Considered Options

- **Keep the screen for everything new:** safest, but the person in a car cannot finish anything.
- **A spoken PIN:** the model hears it and can use it again, so it proves nothing.
- **A push to the phone to approve:** real proof, but it is a screen. It may later be an option for Workspaces that want it.

## Consequences

- A set-up from a file (spec 0135) may start its run through a key after the yes, as the person. This loosens the rule of spec 0068 that setting up is never done through a key.
- The permissions are off by default, and only the signed-in person can tick them.
- One Assistant Proposal holds the exact change; a one-time id confirms it, and everything is checked again.
- Limits per person, a 5-minute hold on anything leaving the Workspace, a notice that cannot be switched off, and undo.
- Never by spoken yes: Admin or Owner roles, removing people, changing roles, Groups, approving values, deleting, billing, keys.
- A person who ticks everything and whose assistant is steered can lose figures, within the limits, unless someone stops it within 5 minutes. The consent screen says so.
