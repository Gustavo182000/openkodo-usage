# OpenKodo Usage for OpenChamber

Shows your [OpenKodo](https://openkodo.ai) plan usage inside [OpenChamber](https://openchamber.dev) as a native usage card, right next to the built-in providers (such as OpenCode Go).

Once installed, OpenChamber draws the card itself on the **Usage** page, in the header, in **Work Status**, on the phone and in the desktop tray. The extension does not add a separate window or ask for any configuration: it uses the OpenKodo API key OpenCode already holds for the `openkodo` provider.

## What you see

- **Plan** label (Lite, Go, Pro…) from your OpenKodo account.
- **5 hours** — used share of the current 5-hour block, with the reset countdown.
- **Weekly** — used share of the current 7-day block, with the reset countdown.
- **Monthly** — used share of the plan allowance for the current billing period, with the reset date.
- **Credits balance** — remaining plan credits in dollars.

OpenChamber calculates the remaining percentage, the reset countdown and the formatting for every window, so the extension card matches the built-in providers field for field.

## Requirements

- **OpenChamber** 2.10.2 or newer (desktop or web/Electron server). Extensions are not loaded in VS Code, and the phone shows the card but cannot install extensions.
- An **OpenKodo API key** (`ok_live_…`) already stored in OpenChamber for the `openkodo` provider. This is the same key you use to chat with OpenKodo models: add it in **Settings → Providers → OpenKodo** if you have not already.
- Your OpenKodo account needs the usage API available (it is the same endpoint used by OpenKodo's official Magpie plugin).

## Install

### One-click install (recommended)

Click this link (or paste it into your browser while OpenChamber is running):

```text
openchamber://extensions/install?url=https%3A%2F%2Fgithub.com%2FGustavo182000%2Fopencoko-usage
```

OpenChamber asks for confirmation before fetching the repository. After the extension is added, a setup step asks you to approve:

1. The **local service** the extension runs.
2. Access to the **credential OpenCode holds for the `openkodo` provider** — the extension receives only that key and nothing else from OpenCode's credential store.

Approve both, and the card appears on the Usage page.

### Install from Settings

1. Open **Settings → Extensions**.
2. Choose to add an extension from a git URL and enter `https://github.com/Gustavo182000/opencoko-usage`.
3. Approve the service and the `openkodo` credential when prompted.

### Install from a local clone

```bash
git clone https://github.com/Gustavo182000/opencoko-usage
```

Then in OpenChamber open **Settings → Extensions**, add the cloned folder, and approve the service and the `openkodo` credential.

## Using the card

1. Open **Settings → Usage** — **OpenKodo Usage** appears after the built-in providers.
2. Turn on **Show in Work Status** on the card to also see the limits in the header, in Work Status, on the phone and in the desktop tray.
3. Refresh is automatic: OpenChamber asks the extension for usage every three minutes while the Usage page is open, and at the same pace the built-ins use elsewhere. You can refresh manually from the Usage page.

The card is configured automatically when OpenCode holds a credential for `openkodo`. No key is typed into the extension itself.

## How it works

The extension is service-only. Its manifest declares a `quota` usage provider for the `openkodo` provider and nothing else:

```json
"service": { "entry": "service/main.js", "runtime": "host", "provides": ["quota"] },
"quota": { "providers": ["openkodo"] }
```

On every refresh OpenChamber posts `usage.read` to the service at `POST /quota` with the OpenCode credential for `openkodo`. The service then calls:

```text
GET https://api.openkodo.ai/api/plugin/usage
Authorization: Bearer <OpenKodo API key>
```

(falling back to `https://api.openkodo.dev/api/plugin/usage` if the first host is unavailable; redirects are refused so the key is never forwarded to another origin).

The response fields map to OpenChamber windows like this:

| OpenChamber window | OpenKodo API fields |
|---|---|
| `5h` | `window_5h_used_pct` / `cost_5h_micros` ÷ `credits_per_5h_micros`, resets at `resets_5h_at` |
| `weekly` | `window_7d_used_pct` / `cost_7d_micros` ÷ `credits_per_week_micros`, resets at `resets_7d_at` |
| `monthly` | `plan_used_pct` (or `credits_included_micros` − `credits_remaining_micros`), resets at `period_end` |
| `credits_balance` | `credits_remaining_micros` formatted as dollars |

`plan` becomes the card's plan label.

### Privacy and security

- The API key travels only from OpenChamber to the extension's local service on `127.0.0.1`, and from the service to OpenKodo's API over HTTPS. Nothing is sent anywhere else.
- The extension reads no cookies, talks to no browser session, stores no data and writes no files.
- The dashboard at `openkodo.ai/dashboard/usage` uses a login cookie that the service cannot and does not use; this extension relies only on the official API-key usage endpoint.

## Troubleshooting

| Symptom | What to do |
|---|---|
| Card says OpenKodo is not configured | OpenCode has no credential for `openkodo`. Add your OpenKodo API key in **Settings → Providers → OpenKodo**. |
| "OpenKodo refused the key" | The API key was revoked or is invalid. Create a new one in **OpenKodo Console → API keys** and save it for `openkodo` in **Settings → Providers**. |
| "OpenKodo did not answer" | Network issue or OpenKodo's API is down. The card keeps the last reading; try refreshing shortly. |
| "OpenKodo usage report had no usage windows to show" | The API answered without any recognizable usage data. Check for an OpenKodo API change or report an issue. |
| Card does not appear at all | In **Settings → Extensions** make sure **OpenKodo Usage** is enabled and the local service is approved. Also check that OpenChamber is 2.10.2 or newer. |
| Numbers look stale | The Usage page refreshes every three minutes while open; refresh the page to force a new read. |

## Development

Built `service/main.js` is committed, so installing never requires a build step. `node_modules` is not committed.

```bash
bun install

# bundle the service for the host runtime (Node/Electron)
bunx openchamber-guest-bundle --node service/main.ts service/main.js

# validate the package before adding or publishing
bunx openchamber-guest-check
```

Project layout:

```text
package.json      manifest (service + quota provider for openkodo)
icon.svg          OpenKodo mark shown on the usage card
service/main.ts   service source: POST /quota → GET OpenKodo usage → windows
service/main.js   bundled service (committed; loaded by OpenChamber)
tsconfig.json     TypeScript config
```

### Trying the service locally

```bash
OPENCHAMBER_SERVICE_PORT=4599 OPENCHAMBER_SERVICE_TOKEN=t node service/main.js
```

Then, in another terminal:

```bash
curl -H 'Authorization: Bearer t' http://127.0.0.1:4599/health

curl -X POST http://127.0.0.1:4599/quota \
  -H 'Authorization: Bearer t' \
  -H 'Content-Type: application/json' \
  -d '{"v":1,"requestId":"test","method":"usage.read","provider":"ext-openkodo-usage","input":{"credentials":{"openkodo":{"type":"api","key":"ok_live_your_key"}}}}'
```

Without a real key, the second call answers with a readable "OpenKodo refused the key" error instead of failing silently. Stop the process with `Ctrl+C` when done.

### Releasing an update

1. Bump `version` in `package.json`.
2. Rebuild `service/main.js` with the bundle command above.
3. Run `bunx openchamber-guest-check`.
4. Commit and push. OpenChamber offers the update in **Settings → Extensions**.
