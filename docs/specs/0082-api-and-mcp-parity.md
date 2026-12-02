# 0082 API, SDK and MCP parity

**Status:** draft. **Tracking issue:** #1727 (tickets #1728 to #1734).

Built from an audit on 2026-12-02 that compared what a person can do in the app with the REST API (`/api/v1`), `@ziffr/sdk` and the MCP tools (`packages/mcp`). `docs/api-coverage.md` is the standing record of what is deliberately app-only and stays the source for that.

## Problem Statement

The app has grown faster than its programmable surface. A program or an assistant cannot do some things a person can, and the SDK lags the REST routes. Some of these are choices on record; the rest are gaps.

## Solution

Close the gaps below, across the REST route, the SDK method and the MCP tool together, so a capability never exists in one layer only. Each ticket updates `docs/api-coverage.md`, which a test already checks.

## In scope

1. **SDK:** `usage` and `installation/usage` (the only REST routes with no SDK method).
2. **View Links in MCP:** list and revoke. Creating one stays with `propose_share`, which only prepares a Share Proposal that the person confirms in Ziffr. A key never makes a View Link on its own for an assistant.
3. **Workflows:** run now, and create from a template, in REST, SDK and MCP. Closing a period stays out of MCP: it is the kind of act that text in a Thread must not talk an assistant into, so it is for programs' keys only, behind its own scope.
4. **Bulk values:** one call that takes a table (periods by Metrics) well beyond the 50 values of `submit_values`, in REST, SDK and MCP. Same checks as a single value, one refusal per cell.
5. **Analyze, read only first:** list the analyses, run one, list Takeaways and Heads-ups, in REST, SDK and MCP.
6. **Feeds:** create, rename and delete, in REST, SDK and MCP. Feed Keys stay app-only (a key must not make keys), so a Feed made this way has no key until a person makes one in the app. The owner of the Feed is the key's creator.
7. **Tags:** rename and merge, in REST, SDK and MCP. Deleting a Tag stays in the app.
8. **Value Notes:** already ticketed as #1313 (spec 0064). Not repeated here.

## Out of scope, on purpose

Decks (spec 0069, ADR 0017), Packs and the Marketplace (spec 0073), Webhooks and Personal Webhooks, Access Keys and Feed Keys, approving values, deciding Corrections, Shares, Groups and invitations by an assistant, deleting a Metric, Retention, Workspace and Installation settings, trial and billing admin, the canvas, Themes, a person's own settings. Each stays as `docs/api-coverage.md` records it.

## Rules every ticket follows

- A new REST route has its scope, its refusal codes and its place in the generated OpenAPI file. Something a key may not see is not found.
- The SDK method and the MCP tool come in the same pull request as the route.
- Only operations that go through `packages/core` with an Actor first. No new path to the database.
- Every ticket that changes who can see or do what, or sends messages, gets a security review by risk.

## Testing

A database test for each new operation (allowed, refused, not found), and the existing coverage test must pass with the new lines in `docs/api-coverage.md`.
