# 0140: Finding a Starter Kit

Status: approved by the owner. Built in three steps: data and rules (this repository), the screen (this repository), the public Marketplace site (private repository).

## The page

- Tabs: All, Favourites (new), Installed, Made by us. Made by us shows the installed Starter Kits the person published and leads to their drafts, which live under Developer, Starter Kits.
- A filter column, always visible on a desktop and folded behind a **Filter** button on a phone, with checkboxes and counts: Created by (From Ziffr, Partner, Community), Business function, Contains, Works with, Price (Free, Paid), Industry, Company size, Kind of customer.
- Only values that match at least one kit. Several values in a group mean either; groups combine. Filters are strict: a kit that names another value, or none, does not match.
- A group longer than five shows the first five and a **More (n)** control.
- Every classifying group (Business function, Industry, Company size, Kind of customer) has an **Unclassified** value, with a count, for kits that name nothing there. It is never behind More.
- A result count; sort by Suggested (default), A to Z or Newest.
- Every kit is a card: sample drawing or logo, name, one line, author, price, Installed mark, what it contains, what it works with, and a heart.
- The same design then goes to marketplace.ziffr.net.

The rules are pure functions in `packages/core/src/kit-browse.ts`, safe to run in the browser.

## Favourites

Per person, on the server (`kit_favourites`), across their Workspaces, at most 200. Own list only; an Access Key and a Feed are refused; a Guest and the demo have none. Not part of a Workspace Export (they are the person's, not the Workspace's). Part of the Personal Data Download and of a Person Move, and erased with the account.

## Contains and Works With

Both are read from the checked file, never typed (`@ziffr/pack/classify`); no new field in the format. **Contains** has a tag for every kind of `contents`, plus Hierarchies, Automation Templates, Workspaces and Offers. **Works With** is the systems of the file's Automation Templates, plus the system a Metric names where no template fills it.

An install keeps what the file contained. An older install shows what it added.

## Saying whom a kit is for

The `audience` gains `any`: the classifying parts that fit every value (needs Ziffr 0.55). A kit that says Any matches every value of that filter. **Unclassified** is only for a file that says neither, so only older files. Publishing from Ziffr refuses a draft until all four parts have values or Any (`preparePackHandOver`); installing never asks. Ziffr's own kits all have their answers. Since 2026-12-29 publishing asks only Business function and Industry; Company size and Kind of customer are no longer required.

The publish screen reads and saves the answers with `readPackDraftClassification` and `savePackDraftClassification`.

## What the Marketplace service adds

Listing fields, for display and filtering only (price and trial for an install are still read from the signed file):

- `contains`: `packContains(pack)` of the checked file
- `worksWith`: `packWorksWith(pack)` of the checked file
- `audience`, now including `any`
- `partner`: true when a partner published it, from the service's own records
- `published`: when this version was published

Its upload check refuses a file for which `classificationProblem(pack.audience)` returns a message, after `checkPack`. Both are exported from `@ziffr/pack/marketplace-publish`.
