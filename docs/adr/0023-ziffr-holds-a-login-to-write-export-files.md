# Ziffr holds a login to a team's storage, to write export files there

A Scheduled Export (spec 0132) must reach a BI system without any code on the receiving side. **So Ziffr stores the login to the team's S3-compatible storage or SFTP server and writes the files there.** This is an exception to ADR 0006, where Ziffr never holds a Feed's credentials for another system. ADR 0006 still holds for Feeds.

The difference that makes it acceptable: the login only has to write, to one folder, and Ziffr runs no code and no query of the team's. It never reads, lists or deletes there, apart from the connection test.

## Considered Options

- **The receiver fetches from the API:** kept as a second way, but alone it needs a program that handles outages and readiness on the team's side.
- **A webhook alone:** rejected. It is lost when the receiver is down, and something still has to fetch the file.
- **Loading into warehouse tables:** rejected. It needs far wider rights and a driver per warehouse.

## Consequences

- The login is sealed with the Workspace Key, never read back, and the Installation Admin can switch push off.
- Whoever operates the Installation and holds its keys could use a stored login. The user guide asks for a write-only login limited to one folder.
- Destinations are untrusted addresses: they pass the outbound request guard (ADR 0007), and the server's own cloud credentials are never used.
