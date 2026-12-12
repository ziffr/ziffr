# Home Assistant: your home's energy in Ziffr

Home Assistant can send your home's energy to Ziffr once a day: what your panels made, what you took from the grid and gave back, what the house and the car used, and the battery's charge. It does this with a **REST command** and a **daily automation**, through a [Feed](feeds.md). Ziffr never calls your Home Assistant and never holds its password.

The **Home energy starter kit** names the ten Metrics this guide fills. It is made for Home Assistant, and it is still a draft: it is not on the Marketplace yet. You can make the same Metrics by hand, as the table below shows.

## What leaves your home

**Only daily totals.** Each day Home Assistant sends one number for each Metric: kWh for the day, and the battery's charge at the end of the day. It sends no live readings, no device names and no times of day. Ziffr never reads anything from your Home Assistant.

Even a daily total says something. A day of very low use can mean nobody was home. Share a dashboard only with people who may know that.

The Feed Key is a secret. It can record values for its Feed's Metrics and see which days have one. It cannot read a value or touch anything else. Give it an end date within a year.

## Before you start

You need to be an Owner or Admin, and your Ziffr must be reachable from your home (`https://app.ziffr.net` is).

1. Make the Metrics. The starter kit makes all ten; by hand, make these seven that take values, each with the period **day**, the Submission Rule **overwrite**, and the slug in the second column:

   | Metric | Slug | Aggregation |
   |---|---|---|
   | PV production (kWh) | `pv-production` | sum |
   | Grid import (kWh) | `grid-import` | sum |
   | Grid export (kWh) | `grid-export` | sum |
   | House consumption (kWh) | `house-consumption` | sum |
   | Battery level (%) | `battery-level` | last |
   | EV charging (kWh) | `ev-charging` | sum |
   | Price per kWh | `price-per-kwh` | last |

   The kit adds three more that Ziffr calculates: Self-consumption share, Autarky share and Money saved.
2. **Connectors → Coming in → Feeds**: make a Feed named "Home Assistant" and a **Feed Key** with an end date within a year. Copy the key. It is shown once.
3. On each of the seven Metrics, open **Who submits** and add the Feed.

## The REST command

In Home Assistant's `secrets.yaml`, store the key with the word `Bearer` in front. Replace `zk_...` with your key:

```yaml skip="Home Assistant file"
ziffr_auth: "Bearer zk_..."
```

In `configuration.yaml`, add the command. It sends the seven numbers you give it, as a JSON body:

```yaml skip="Home Assistant file"
rest_command:
  ziffr_daily_energy:
    url: "https://app.ziffr.net/api/v1/feed/observations"
    method: POST
    content_type: "application/json"
    headers:
      Authorization: !secret ziffr_auth
    payload: >-
      {"items": [
        {"metric": "pv-production", "value": {{ pv }}},
        {"metric": "grid-import", "value": {{ grid_import }}},
        {"metric": "grid-export", "value": {{ grid_export }}},
        {"metric": "house-consumption", "value": {{ house }}},
        {"metric": "battery-level", "value": {{ battery }}},
        {"metric": "ev-charging", "value": {{ ev }}},
        {"metric": "price-per-kwh", "value": {{ price }}}
      ]}
```

Use your own address if Ziffr runs on your own server. Restart Home Assistant, or reload the REST commands.

## The daily automation

This one runs at five minutes to midnight and sends the day's totals. Change each `sensor.` name to your own **daily** energy sensor: one that counts kWh since midnight, such as a Utility Meter helper set to daily. Change `0.30` to what you pay for one kWh:

```yaml skip="Home Assistant file"
automation:
  - alias: "Send the day's energy to Ziffr"
    trigger:
      - platform: time
        at: "23:55:00"
    condition:
      - condition: template
        value_template: "{{ states('sensor.pv_energy_today') not in ['unavailable', 'unknown'] }}"
    action:
      - action: rest_command.ziffr_daily_energy
        data:
          pv: "{{ states('sensor.pv_energy_today') | float(0) | round(2) }}"
          grid_import: "{{ states('sensor.grid_import_today') | float(0) | round(2) }}"
          grid_export: "{{ states('sensor.grid_export_today') | float(0) | round(2) }}"
          house: "{{ states('sensor.house_energy_today') | float(0) | round(2) }}"
          battery: "{{ states('sensor.battery_level') | float(0) | round(0) }}"
          ev: "{{ states('sensor.ev_energy_today') | float(0) | round(2) }}"
          price: 0.30
```

If you have no battery or no car, leave out its line in both files. The shares that need that number stay empty.

## Check that it works

Run the automation once by hand (**Settings → Automations**, the three dots, **Run actions**). Then:

- **Connectors → Coming in → Feeds** shows the call and how many values were recorded or refused.
- Each Metric shows today's value under the Feed's name.
- You can also try the call from a computer. This is the same call the REST command makes:

```sh skip="needs your own Feed Key"
curl -X POST https://app.ziffr.net/api/v1/feed/observations \
  -H "Authorization: Bearer $ZIFFR_FEED_KEY" \
  -H "Content-Type: application/json" \
  -d '{ "items": [{ "metric": "pv-production", "value": 12.4 }] }'
```

A reply of 200 can still hold an item that was not taken: look at each `status`, as [Connect any system](connect-any-system.md#the-one-call) explains. Send the same day again and the new number replaces the old one.

## If a day is missing

Home Assistant was off, or Ziffr could not be reached at five to midnight. Run the automation again the next morning: a value is for the **running** day unless you send a `period`. To fill an earlier day, add `"period": "2026-12-01"` to the items of a call from a computer, as [Connect any system](connect-any-system.md#which-period-a-value-goes-to) says. Whether Home Assistant's long-term statistics can fill the days before you started has not been checked.

## More

[Feeds](feeds.md) · [Connect any system](connect-any-system.md) · [Ways in and out](ways-in-and-out.md)
