// The n8n workflow that runs a Feed's workflow again on value.missing (spec 0148; GLOSSARY: Automation Template, Feed,
// Webhook). It calls the "Something changed" webhook the Feed templates already carry. generate.mjs writes it.

/** The workflow, as the file holds it. */
export const runFeedAgain = () => ({
  "name": "Ziffr: run a Feed again",
  "nodes": [
    {
      "parameters": {
        "content": "Run a Feed's workflow again when a number is missing\n\n1. In the Feed's workflow switch on the node \"Something changed\" (its note \"How it updates\" says how; leave the schedule on).\n2. Fill in Settings: the Feed's name in Ziffr, the Webhook's secret, and the Production URL of \"Something changed\".\n3. Give the node \"Call the Feed's workflow\" the same credential, \"Ziffr change call\".\n4. Replace the Webhook path with a long random string, activate, and put the production URL into the Webhook in Ziffr (event: value.missing).\n\nSelf-hosted n8n: set NODE_FUNCTION_ALLOW_BUILTIN=crypto. Details: docs/automations/run-feed-again.md",
        "width": 460,
        "height": 300
      },
      "id": "7a1e0148-0000-4000-8000-000000000001",
      "name": "Read me",
      "type": "n8n-nodes-base.stickyNote",
      "typeVersion": 1,
      "position": [
        -60,
        -60
      ]
    },
    {
      "parameters": {
        "httpMethod": "POST",
        "path": "ziffr-REPLACE-WITH-A-LONG-RANDOM-STRING",
        "responseMode": "responseNode",
        "options": {
          "rawBody": true
        }
      },
      "id": "7a1e0148-0000-4000-8000-000000000002",
      "name": "Ziffr event",
      "type": "n8n-nodes-base.webhook",
      "typeVersion": 2,
      "position": [
        0,
        300
      ],
      "webhookId": "7a1e0148-0000-4000-8000-000000000099"
    },
    {
      "parameters": {
        "assignments": {
          "assignments": [
            {
              "id": "feed",
              "name": "feedName",
              "value": "REPLACE-WITH-THE-FEED-NAME",
              "type": "string"
            },
            {
              "id": "secret",
              "name": "secret",
              "value": "REPLACE-WITH-THE-WEBHOOK-SECRET",
              "type": "string"
            },
            {
              "id": "url",
              "name": "feedWorkflowUrl",
              "value": "REPLACE-WITH-THE-PRODUCTION-URL-OF-SOMETHING-CHANGED",
              "type": "string"
            }
          ]
        },
        "includeOtherFields": true,
        "options": {
          "includeBinary": true
        }
      },
      "id": "7a1e0148-0000-4000-8000-000000000003",
      "name": "Settings",
      "type": "n8n-nodes-base.set",
      "typeVersion": 3.4,
      "position": [
        220,
        300
      ]
    },
    {
      "parameters": {
        "jsCode": "// Ziffr -> run a Feed's workflow again: checks the signature, drops repeats, and lets one run through for this Feed.\n// Needs NODE_FUNCTION_ALLOW_BUILTIN=crypto on a self-hosted n8n.\nconst crypto = require('crypto');\nconst input = $input.first().json;\nconst headers = Object.fromEntries(Object.entries(input.headers || {}).map(([k, v]) => [k.toLowerCase(), String(v)]));\nconst raw = (await this.helpers.getBinaryDataBuffer(0, 'data')).toString('utf8');\nconst out = (httpStatus, run = false, why = '') => [{ json: { httpStatus, run, why } }];\n\n// 1. The signature, over the raw body, within five minutes; a secret replaced in the last 24 hours may sign too (oldSecret).\nconst settings = $('Settings').first().json;\nconst secrets = [settings.secret, settings.oldSecret].filter((s) => s && !String(s).startsWith('REPLACE'));\nconst timestamp = headers['x-ziffr-timestamp'] || '';\nconst given = (headers['x-ziffr-signature'] || '').split(',').map((h) => h.trim()).filter((h) => /^sha256=[0-9a-f]{64}$/.test(h));\nconst fresh = /^\\d{1,12}$/.test(timestamp) && Math.abs(Date.now() / 1000 - Number(timestamp)) <= 300;\nlet match = false;\nfor (const secret of secrets) {\n  const expected = Buffer.from('sha256=' + crypto.createHmac('sha256', secret).update(timestamp + '.' + raw).digest('hex'));\n  for (const g of given) if (g.length === expected.length && crypto.timingSafeEqual(Buffer.from(g), expected)) match = true;\n}\nif (!fresh || !match) return out(401);\n\nlet event;\ntry { event = JSON.parse(raw); } catch (e) { return out(400); }\nif (!event || event.type !== 'value.missing' || typeof event.id !== 'string' || !event.data) return out(200);\n\n// 2. Only the Feed this workflow looks after. The name is compared, never used to choose what runs.\nconst wanted = String(settings.feedName || '').trim().toLowerCase();\nif (!wanted || wanted.startsWith('replace') || !event.data.feed || String(event.data.feed.name || '').trim().toLowerCase() !== wanted) return out(200, false, 'not this Feed');\n\n// 3. Once per delivery, and at most one run an hour: several Metrics of one Feed are missing at the same moment.\n// Static data only lasts while the workflow is active.\nconst state = $getWorkflowStaticData('global');\nconst now = Date.now();\nstate.seen = state.seen || {};\nfor (const [k, t] of Object.entries(state.seen)) if (now - t > 86400000) delete state.seen[k];\nif (state.seen[event.id]) return out(200, false, 'repeat');\nstate.seen[event.id] = now;\nif (state.ran && now - state.ran < 3600000) return out(200, false, 'ran within the hour');\nstate.ran = now;\nreturn out(200, true);\n"
      },
      "id": "7a1e0148-0000-4000-8000-000000000004",
      "name": "Verify and filter",
      "type": "n8n-nodes-base.code",
      "typeVersion": 2,
      "position": [
        440,
        300
      ]
    },
    {
      "parameters": {
        "respondWith": "noData",
        "options": {
          "responseCode": "={{ $json.httpStatus }}"
        }
      },
      "id": "7a1e0148-0000-4000-8000-000000000005",
      "name": "Answer Ziffr",
      "type": "n8n-nodes-base.respondToWebhook",
      "typeVersion": 1.1,
      "position": [
        660,
        300
      ]
    },
    {
      "parameters": {
        "conditions": {
          "options": {
            "caseSensitive": true,
            "leftValue": "",
            "typeValidation": "strict"
          },
          "conditions": [
            {
              "id": "run",
              "leftValue": "={{ $json.run }}",
              "rightValue": "",
              "operator": {
                "type": "boolean",
                "operation": "true",
                "singleValue": true
              }
            }
          ],
          "combinator": "and"
        },
        "options": {}
      },
      "id": "7a1e0148-0000-4000-8000-000000000006",
      "name": "Run it?",
      "type": "n8n-nodes-base.if",
      "typeVersion": 2.2,
      "position": [
        880,
        300
      ]
    },
    {
      "parameters": {
        "method": "POST",
        "url": "={{ $('Settings').first().json.feedWorkflowUrl }}",
        "authentication": "genericCredentialType",
        "genericAuthType": "httpHeaderAuth",
        "options": {}
      },
      "id": "7a1e0148-0000-4000-8000-000000000007",
      "name": "Call the Feed's workflow",
      "type": "n8n-nodes-base.httpRequest",
      "typeVersion": 4.2,
      "position": [
        1100,
        300
      ],
      "credentials": {
        "httpHeaderAuth": {
          "name": "Ziffr change call"
        }
      }
    }
  ],
  "connections": {
    "Ziffr event": {
      "main": [
        [
          {
            "node": "Settings",
            "type": "main",
            "index": 0
          }
        ]
      ]
    },
    "Settings": {
      "main": [
        [
          {
            "node": "Verify and filter",
            "type": "main",
            "index": 0
          }
        ]
      ]
    },
    "Verify and filter": {
      "main": [
        [
          {
            "node": "Answer Ziffr",
            "type": "main",
            "index": 0
          }
        ]
      ]
    },
    "Answer Ziffr": {
      "main": [
        [
          {
            "node": "Run it?",
            "type": "main",
            "index": 0
          }
        ]
      ]
    },
    "Run it?": {
      "main": [
        [
          {
            "node": "Call the Feed's workflow",
            "type": "main",
            "index": 0
          }
        ]
      ]
    }
  },
  "settings": {
    "executionOrder": "v1"
  },
  "pinData": {},
  "active": false,
  "tags": []
});
