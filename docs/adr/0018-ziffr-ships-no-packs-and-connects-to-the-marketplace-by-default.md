# Ziffr ships no Packs and connects to the Marketplace by default

Proposed (2026-11-28), for [spec 0070](../specs/0070-packs-from-the-marketplace.md). Packs come from the Marketplace or from a file, on self-hosted Ziffr too, and no release carries any. The connection to the Marketplace is on by default for a new Installation, said during setup and off with one switch; while on, it also sends a random Installation ID and the Ziffr version daily, so Installations can be counted roughly. The answer to that message changes nothing: Ziffr gains a count and no control. An upgrade connects every Installation that had not chosen off, since the owner knows of no self-hosted server yet.

We give up two things for this. Ziffr no longer works fully by itself: a new Workspace gets a ready-made set only while the Marketplace answers, or from a file someone fetched, and Ziffr must keep a service, a domain and signing keys running. And self-hosted Ziffr is no longer silent towards its makers unless its operator says otherwise (specs 0030 and 0031).

Rejected: giving the Marketplace to hosted Ziffr only, to move self-hosters to a subscription. A downloaded file would get around it, self-hosted Ziffr would lose its quick start and have little reason to stay connected, and it would hold a feature back, against ADR 0013. There is no distinction between free and premium Packs today; one would be a decision of its own.

Rejected: keeping built-in Packs as a fallback, which keeps two sources of the same Packs and ties their improvement to releases; leaving the connection off by default, which leaves most Installations without Packs and uncounted; and "Marketplace only", which would end private and offline Packs (spec 0059).

Every release ships the Packs inside the app until the Marketplace is up and running with the same Packs; then they are removed, as the spec defines it.
