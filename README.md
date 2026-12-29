# Ziffr

[![Latest release](https://img.shields.io/github/v/release/ziffr/ziffr?label=release)](https://github.com/ziffr/ziffr/releases/latest)
[![License: BSL 1.1](https://img.shields.io/badge/license-BSL%201.1-blue)](LICENSE)
[![Good first issues](https://img.shields.io/github/issues/ziffr/ziffr/good%20first%20issue?label=good%20first%20issues)](https://github.com/ziffr/ziffr/labels/good%20first%20issue)

**Ziffr keeps the record of your numbers.** Paperless keeps your documents; Ziffr keeps your numbers. Define the numbers you care about. Ziffr asks people for them when they are due, or people and systems send them in on their own. Every value is kept with its history, where it came from and what people said about it, so a person or an AI assistant can look up any number from any month, without a data warehouse or a BI system. For one person, a team or a business.

- **Ask once, keep it.** A Workflow asks the right people each period, reminds whoever forgets, has unusual values approved and can lock the period. People answer where they already are: a form link, an email reply, Slack, Telegram or Microsoft Teams. No account needed.
- **Look it up, also for agents.** Search for "cost august" and get the value, how it came to be and the discussion about it. An AI assistant reads the same numbers through the MCP server, with the rights of its person, instead of running a live query on every question.
- **Yours to run.** Two commands start it with Docker. Source-available, with every version turning AGPL after three years.

![The Home page in Ziffr: the key numbers as charts against their targets, and the questions waiting for an answer](docs/images/home.webp)

## Try it

**[demo.ziffr.net](https://demo.ziffr.net)** is a made-up online shop: nothing to install, no account. For numbers of your own, [hosted Ziffr](https://app.ziffr.net) has a 14-day trial. The [user guide](docs/user-guide/01-what-ziffr-is.md) explains Ziffr without technical words.

## Run it yourself

```sh skip="installs Ziffr with Docker"
curl -fsSL https://github.com/ziffr/ziffr/releases/latest/download/compose.yml -o compose.yml
docker compose up -d                       # http://localhost
```

You need Docker with Compose 2.24 or newer and about 1 GB of free memory. No clone of this repository. The [Docker guide](docker/README.md) explains how to sign in the first time, use your own domain, upgrade and back up.

**Building automations or Starter Kits?** The [builder setup](docker/README.md#a-developer-stack) is the same Ziffr with automation and a test mail inbox ready to use. The automation is n8n, which is not part of Ziffr and has [its own terms](https://docs.n8n.io/sustainable-use-license/), which can change: check them and that your use complies. Ready-made setups are on the [Marketplace](https://marketplace.ziffr.net).

Ziffr is in its `0.x` releases: used and tested, but names and settings may still change between [versions](https://github.com/ziffr/ziffr/releases).

## Contributing

You only need to clone this repository to change Ziffr itself. [CONTRIBUTING.md](CONTRIBUTING.md) says how to set it up and how we work.

## License

Ziffr is **source-available** under the [Business Source License 1.1](LICENSE): run it for your own organisation, but do not offer it to others as a hosted or managed service. Each version becomes AGPL-3.0 three years after release. The paid features in [`ee/`](ee/README.md) have a [license of their own](ee/LICENSE), and the SDK, MCP server and other packages for programs are MIT. [What you may and may not do](docs/guides/self-hosting.md#the-license).
