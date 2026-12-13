# PDF files come from an optional render service that is let in by a single-use pass

Ziffr writes PowerPoint files itself, but a deck's PDF has so far been made by the reader's browser. Assistants and Deck Mails need one made on the server (ticket #2732). **It is made by a second, optional service that opens one of Ziffr's own print pages in a headless browser.** The drawing stays the one on screen, and the app's image gets no browser.

The service is trusted with as little as possible:

- No database access and no secret but the one it shares with the app. No published port; its network has no way out and holds only the app.
- It is given a deck id and a Print Pass, never an address. The browser loads the app's own origin and nothing else: every other request is failed, no other name resolves, everything but the app goes to a proxy that is not there, and the network has no route.
- The pass is 256 random bits, stored as a hash, bound to person, Workspace and deck, taken once and gone in under a minute. When the page is opened, membership, the Workspace's state and the right to see the deck are checked again.
- The page it opens, `/print-pass/<deck>`, is not the signed-in print page. It reads no session and has no button, form or server action, so a pass can never become a session. The bundled proxy answers 404 for it.

The container runs as its own user with all capabilities dropped, a read-only file system, `no-new-privileges` and limits on memory and processes. Chromium's own sandbox is off in it (`--no-sandbox`), because it cannot be set up without extra rights; what it renders is Ziffr's own page, with no outside content. `ZIFFR_PDF_SANDBOX=1` keeps it on where the host allows it. **The risk this leaves:** without the sandbox, one browser exploit takes over the whole service: its secret, the passes and pages of every deck it is asked for afterwards, and whatever its network reaches. So the service holds nothing else, and its network has no way out.

The image is Microsoft's public `mcr.microsoft.com/playwright`, pinned, so the release builds and publishes nothing new. The script reaches it through a volume that the `init` step fills from Ziffr's own image, so both are always of one release.

## Considered Options

- **A browser in Ziffr's own image:** rejected. Every Installation would carry about 1 GB and a browser beside the database keys.
- **Drawing the PDF without a browser:** rejected. It is a second writer of the same slides, which would drift from the screen.
- **A published image of our own:** rejected for now. It needs a change to the release workflow for one script.
- **A ready-made headless browser with its protocol on the network** (such as `chromedp/headless-shell`): rejected. Whoever reaches that port owns the browser.
- **Passing the pass through the signed-in print page:** rejected. It would make the pass a way to sign in.

## Consequences

- A deck in a font Ziffr does not serve itself is set in a similar one, because the browser may not fetch it. Serving those fonts from Ziffr removes this.
- The Playwright version is pinned in `docker/compose.yml` and has to be moved by hand.
- Without the service, asking for a PDF is answered "PDF is not available on this Ziffr."
