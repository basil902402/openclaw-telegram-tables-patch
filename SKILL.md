---
name: openclaw-telegram-tables-patch
description: "Fix Telegram rich message tables to render with visible vertical column borders by sending raw Markdown instead of HTML through Bot API 10.1 sendRichMessage. Re-apply after every OpenClaw update."
metadata:
  openclaw:
    version: ">=2026.6"
---

# OpenClaw Telegram Tables Patch

> Fix Telegram rich message tables to render with visible vertical column borders by sending raw Markdown instead of HTML through Bot API 10.1 `sendRichMessage`.

## When to Use

- After any OpenClaw update (`npm update -g openclaw`)
- If Telegram tables don't show vertical column borders
- On any new machine without the patch

## Problem

OpenClaw converts Markdown tables to HTML internally, then sends them as `rich_message: {html: "..."}`. Telegram's rich HTML renderer does not display vertical column borders on tables, making them look like plain text without visual separation.

## Solution

Send `rich_message: {markdown: rawMarkdown}` instead of HTML. Telegram's Bot API 10.1 natively converts Markdown tables to `RichBlockTable` blocks with proper borders, alignment, and formatting.

## Steps

### 1. Enable Rich Messages (one-time)

```bash
openclaw config patch --stdin <<'json'
{"channels": {"telegram": {"richMessages": true}}}
json
```

### 2. Run the Patch Script

```bash
node scripts/telegram-rich-markdown.patch.js
```

The script auto-detects OpenClaw's installation path and applies two patches to `send-*.js` in `dist/`.

### 3. Restart the Gateway

```bash
systemctl --user restart openclaw-gateway
```

### 4. Verify

Send a Markdown table — vertical column borders should now appear.

## Patches Applied

### Patch 1: `buildTelegramRichMarkdown`

Sends `{markdown: rawMarkdown}` directly instead of converting to HTML first.

### Patch 2: `splitTelegramRichMessageTextChunks`

Passes Markdown chunks as-is instead of converting each chunk to HTML.

## Important Notes

- **Re-apply after every OpenClaw update** — updates overwrite the patched file
- The script finds the target `send-*.js` by its content (`buildTelegramRichMarkdown`), so the hashed filename changing after updates is fine. It searches common paths + `npm root -g` + `which openclaw`; to force a path: `node scripts/telegram-rich-markdown.patch.js /path/to/openclaw`
- If the target file isn't found, search manually: `find / -name "send-*.js" -path "*/openclaw/dist/*" 2>/dev/null`
- A backup of the original file is saved as `send-*.js.bak`
- If OpenClaw changes the code structure, manual patching may be needed