# @ziffr/feed-sql

A ready [Ziffr](https://github.com/ziffr/ziffr) Feed for SQL databases: one query per Metric gives each period's value, and the Feed records it in Ziffr. Use it when your numbers are in Postgres, BigQuery or Snowflake and you can run a command on a schedule.

There is no code to write. It is built on the [feed kit](../feed-kit/README.md), is MIT licensed and needs Node 20 or later.

## Choose the way for your database

| Your numbers are in | Use |
| --- | --- |
| Postgres | This Feed, below |
| BigQuery or Snowflake, and you can run a command on a schedule | This Feed with `dialect: bigquery` or `snowflake` ([Dialects](#dialects)) |
| BigQuery or Snowflake, and you already use n8n | The n8n templates ([BigQuery](../../docs/automations/bigquery-feed.md), [Snowflake](../../docs/automations/snowflake-feed.md)) |

The user guide's chapter [Fill from a data warehouse](../../docs/user-guide/12-managing-metrics.md#fill-from-a-data-warehouse) walks through each warehouse end to end: the read-only role, the cost limits and how to schedule it. Ziffr never holds the warehouse login.

## Set up the Feed in Ziffr

1. As an Owner or Admin, open **Connections → Coming in → Feeds** and create a Feed, for example "Warehouse".
2. Create a Feed Key for it and copy the key. It is shown once.
3. On each Metric the Feed should fill, its owner adds the Feed under **Who submits** on the Metric's **Description** tab.

## Write the queries

Write a file with one query per Metric slug (the last part of the Metric's address):

```yaml
# warehouse.yaml
name: Warehouse
# The environment variable that holds a read-only connection string. Never put the string itself in this file.
connection_env: WAREHOUSE_URL
metrics:
  monthly-revenue:
    # One row; its first column is the value. No row, or null, means no value yet.
    value: |
      select sum(amount) from orders
      where paid_at >= :period_start::date and paid_at < :period_end::date
    # Optional: rows of label and value, the value's Breakdown.
    breakdown: |
      select country, sum(amount) from orders
      where paid_at >= :period_start::date and paid_at < :period_end::date
      group by 1
```

## Run it

Try it first with `--dry-run`, which shows what would be sent. `--backfill 24` also fills the 24 periods before the current one where they are empty.

```sh skip="needs a Feed Key and a warehouse database"
export ZIFFR_URL=https://ziffr.example.com ZIFFR_FEED_KEY=zk_... WAREHOUSE_URL=postgres://readonly@warehouse:5432/db
npx @ziffr/feed-sql run warehouse.yaml --dry-run
npx @ziffr/feed-sql run warehouse.yaml --backfill 24
```

## What keeps it safe

- `:period_start` (the period's first day) and `:period_end` (the day after its last) are bound as query parameters, never pasted into the text. No other parameter is allowed.
- Every query runs in a read-only transaction, with a 30-second statement timeout (`statement_timeout_ms` in the file changes it). Still, give the Feed a database user that may only read the tables it needs.
- The file holds no secret, so you can keep it in git next to the schedule that runs it.

## Dialects

An optional `dialect` line in the file names the database language: `postgres` (the default), `bigquery` or `snowflake`. Queries always write `:period_start` and `:period_end`; the Feed turns them into the dialect's own bound parameters and hands the runner the two dates as `[period_start, period_end]`:

| Dialect | Parameters in the query sent | Runner |
| --- | --- | --- |
| `postgres` | `$1`, `$2` | built in, connection string from `connection_env` |
| `bigquery` | named `@period_start`, `@period_end` | the optional package `@google-cloud/bigquery` |
| `snowflake` | numbered binds `:1`, `:2` | the optional package `snowflake-sdk` |

The BigQuery and Snowflake drivers are optional: a file that names one when its package is not installed stops with a message naming what to install, and Postgres users install nothing new. Each driver is one file next to `src/index.ts` that exports `connect(config, env)` and gives back a `SqlRunner`; its connection comes from the environment, never from the file. To read another system, write your own Feed with [`@ziffr/feed-kit`](../feed-kit/README.md).

## Snowflake

Set `dialect: snowflake` and install the vendor package yourself, next to the Feed (`npm install snowflake-sdk`); it is not a dependency of `@ziffr/feed-sql`, which only loads it when the file asks for Snowflake. Login is by key pair and comes from the environment only; the file may name `warehouse`, `role`, `database` and `schema` (names, never secrets):

```yaml
name: Warehouse
dialect: snowflake
warehouse: FEED_WH
role: ZIFFR_FEED_RO
database: ANALYTICS
metrics:
  monthly-revenue:
    value: select sum(amount) from orders where paid_at >= :period_start and paid_at < :period_end
```

```sh skip="needs a Snowflake account"
export SNOWFLAKE_ACCOUNT=myorg-myaccount SNOWFLAKE_USER=ZIFFR_FEED
export SNOWFLAKE_PRIVATE_KEY_PATH=/secure/ziffr_feed.p8   # or SNOWFLAKE_PRIVATE_KEY with the PEM text
export SNOWFLAKE_PRIVATE_KEY_PASSPHRASE=...               # only if the key is encrypted
```

- **Key pair:** create the key with `openssl genrsa 2048 | openssl pkcs8 -topk8 -inform PEM -out ziffr_feed.p8` (add `-nocrypt` for none) and attach its public half to the user: `alter user ZIFFR_FEED set rsa_public_key=...`.
- **A read-only role:** give the user a role that may only read, for example `grant usage on warehouse FEED_WH`, `grant usage on database ANALYTICS` and `grant select on all tables in schema ANALYTICS.PUBLIC`, all `to role ZIFFR_FEED_RO`.
- **A small warehouse:** point the Feed at an X-Small warehouse with auto-suspend, so a run costs little.
- **The role is the real control.** Snowflake enforces what the role may do; the driver's text check (one `select` or `with ... select`, no `$$` blocks, none of the words call, procedure, execute, copy, put, get, create, alter, drop, grant, insert, update, delete, merge or truncate outside quoted strings) and the session setting `MULTI_STATEMENT_COUNT=1` (the server refuses batches) are backups, not a substitute.
- **Bounded:** each query binds the period as `:1` and `:2`, runs with a statement timeout (`statement_timeout_ms`, 30 seconds by default), and the driver refuses anything that is not one `select` (or `with ... select`) statement: no semicolon-separated batches, no DDL, DML, `call` or `copy`.

## BigQuery

Set `dialect: bigquery`, install the optional package (`npm install @google-cloud/bigquery`) and name the Google Cloud project to bill, in the file or as `GOOGLE_CLOUD_PROJECT`. The Feed signs in with application default credentials (`GOOGLE_APPLICATION_CREDENTIALS` or the machine's own identity); no key goes in the file.

```yaml
name: Warehouse
dialect: bigquery
project: my-company-data
max_bytes_billed: 10737418240 # optional; 10 GB is the default
metrics:
  monthly-revenue:
    value: |
      select sum(amount) from `my-company-data.sales.orders`
      where order_date >= :period_start and order_date < :period_end
```

- Give the identity the roles BigQuery Data Viewer (on the datasets it reads) and BigQuery Job User (on the project), nothing that can write.
- `:period_start` and `:period_end` are bound as `DATE` parameters. Only a single `select` (or `with ... select`) is allowed; anything else is refused before it reaches BigQuery.
- Every query is dry-run first. If the estimate is above `max_bytes_billed` the Feed stops with a message naming the estimate and the limit; otherwise the job runs with the same limit and a time limit (`statement_timeout_ms`, 60 seconds by default).
- BigQuery bills by bytes scanned, so filter on the table's partition column (as above) to keep a query far below the limit.

## Related

- [Feed kit](../feed-kit/README.md): what a run does, and how to write your own Feed.
- [Feeds guide](../../docs/guides/feeds.md).
