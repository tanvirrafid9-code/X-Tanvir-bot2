# Baileys Loader for X Tanvir Bot (2027)

A small custom `@whiskeysockets/baileys` package pinned to **7.0.0-rc14**.

> This is not a fork. `index.js` re-exports the official library, which is installed from npm.

## Files

| File | Purpose |
|---|---|
| `index.js` | Re-exports everything from Baileys |
| `package.json` | Pins the Baileys version |
| `yarn.lock` | Filled by `yarn install` |
| `README.md` | This guide |

## Install

Add this to the `dependencies` of the bot's main `package.json`:

```json
"@whiskeysockets/baileys": "file:./@whiskeysockets/baileys"
```

Then run `npm install` in the bot's main folder. Requires Node.js 20 or newer.

## Usage

```js
import makeWASocket, { useMultiFileAuthState, DisconnectReason } from '@whiskeysockets/baileys'
```

## Disclaimer

Not affiliated with or endorsed by WhatsApp. Do not spam; use at your own risk.

## Credits and License

Baileys is by Rajeh Taher / WhiskeySockets and contributors, under the MIT License.
Docs: https://baileys.wiki
