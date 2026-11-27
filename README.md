# dsh-mimo-video

Video understanding for [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness), powered by [Xiaomi MiMo](https://mimo.mi.com)'s video API.

The agent passes a video and a question; MiMo samples frames, watches it, and answers in text. There is also a **Settings → MiMo video** page for the call recipe.

> 中文说明见 [README.zh.md](README.zh.md)。

## What it adds

| | |
|---|---|
| **Tool** | `mimo_video` — one video plus one question in, a written answer out |
| **Settings page** | Model id, endpoint, frame rate, resolution tier, timeout, size cap |
| **Credential** | Resolved from DSH credentials, then the environment — never stored in config |

## Install

```bash
dsh plugin --profile web add @vainhappy/dsh-mimo-video
```

Or from the DSH GUI: **Plugins → Add plugin**, and paste the package name.

Then open **Settings → MiMo video** and confirm the API-key badge is green. If it is not, store a MiMo key first — see [Credentials](#credentials) below.

## Use

Just ask, in chat:

```
Summarise this video https://cdn.example.com/demo.mp4
Describe what happens in /path/to/clip.mp4
```

Or the agent may call the tool directly:

```json
{
  "video": "https://cdn.example.com/demo.mp4",
  "question": "Summarise with approximate timestamps.",
  "fps": 3,
  "media_resolution": "max"
}
```

### Video requirements

**Direct media links only.** The URL must serve the video bytes, not a page that plays them.
A video-site watch page (Bilibili, YouTube, …), a cloud-drive preview, or an SPA player returns
HTML, and the provider receives no video at all. Resolve such a page to its real media URL first.

**Supported containers:** MP4, MOV, AVI, WMV.

**Size — the two routes differ:**

| | Local file | Public URL |
|---|---|---|
| How it travels | base64 in the request body | the provider downloads it |
| Inflation | **4/3 (×1.33)** | none |
| Limit | **37.5 MB** original | **300 MB** original |
| Checked by | this plugin, before sending | MiMo's server |

Base64 encodes every 3 bytes into 4 characters, so the encoded string is exactly 4/3 the file
size; MiMo caps that string at 50 MB, which puts the hard ceiling for a local file at 37.5 MB.
The plugin's own default cap is 35 MB, which leaves a little headroom.

### Asking for a useful answer

Only text comes back, and **timestamps are not included by default**:

- ask for them explicitly (`with approximate timestamps`)
- state the shape you need (a list, N points, per-scene)
- audio is not transcribed unless you ask
- the call is synchronous and can take tens of seconds

### The two knobs that matter

| Parameter | Range | Default | When to raise it |
|---|---|---|---|
| `fps` | 0.1 – 10 | `2` | fast motion, ordering, timing detail |
| `media_resolution` | `default` / `max` | `default` | small text, small objects, fine texture |

Both raise token cost.

## Credentials

MiMo issues **a different Base URL and key per account region, and they do not interoperate**:

| Plan | Key format | Endpoint |
|---|---|---|
| Token Plan | `tp-xxxxx` / `ttp-xxxxx` | `https://token-plan-{cn,sgp,ams}.xiaomimimo.com/v1` |
| Pay as you go | `sk-…` | `https://api.xiaomimimo.com/v1` |

A Token Plan key sent to the pay-as-you-go host returns `401 Invalid API Key`.

The plugin looks for the key in this order, and uses the first one configured:

1. `XIAOMI_TOKEN_PLAN_CN_API_KEY` — the reference the Models page derives for a `xiaomi-token-plan-cn` provider
2. `MIMO_API_KEY`

Each is resolved through DSH credentials first, then the process environment, then `.env`. So if
you already configured xiaomi on **Settings → Models**, nothing more is needed.

### Reusing a provider from Settings > Models

If your MiMo account is already configured on **Settings > Models** (for example both `xiaomi` and
`xiaomi-token-plan-cn`), you do not need to enter the key again: the **Model provider** dropdown on
**Settings > MiMo video** lists every MiMo-related provider, and the selected one supplies both its
credential and its endpoint.

Switching providers takes effect on the next call. If the chosen provider has no API key yet, the error
names it, so you know exactly where to fix it.

With no provider selected, the credential and endpoint fields below apply, as before.

### Multiple accounts or subscriptions

If you have more than one MiMo account or plan (for example a Token Plan subscription with pay-as-you-go
as an overflow), configure named **account presets**:

```yaml
accounts:
  main:
    apiKeyEnv: XIAOMI_TOKEN_PLAN_CN_API_KEY
    baseURL: https://token-plan-cn.xiaomimimo.com/v1
  metered:
    apiKeyEnv: MIMO_API_KEY
    baseURL: https://api.xiaomimimo.com/v1
activeAccount: main
```

Each preset **binds a credential to its endpoint**, so the pair can never be mixed up. The Settings page
shows which account is in use.

**A selected account is exclusive**: only its own credential reference is read, never another account's
key. You cannot spend a subscription you did not pick, and a missing key names the account that needs it.

**No automatic failover**: on HTTP 429 the error lists the other accounts you could switch to. Switching
silently would spend a second subscription without telling you.

Without `accounts`, the single `apiKeyEnv` / `baseURL` pair applies, exactly as before.

MiMo also offers an Anthropic-protocol endpoint and a Batch API; **neither accepts video**, so this
plugin uses the OpenAI-compatible protocol only.

## Configuration

Every field is live, so settings apply to the next call without a restart.

| Field | Default | Meaning |
|---|---|---|
| `model` | `mimo-v2.6-flash` | MiMo model id (`mimo-v2.6-flash`, `mimo-v2.6-pro`, `mimo-v2.6-pro-ultraspeed`) |
| `baseURL` | Token Plan CN host | Endpoint; `/chat/completions` is appended |
| `apiKeyEnv` | `XIAOMI_TOKEN_PLAN_CN_API_KEY` | Credential reference |
| `fps` | `2` | Default frames per second, 0.1–10 |
| `mediaResolution` | `default` | `default` or `max` |
| `timeoutSeconds` | `600` | This plugin's own budget, not a MiMo limit (1–3600) |
| `maxLocalMegabytes` | `35` | Pre-flight cap for local files (max 37) |

## Errors

| Code | Meaning |
|---|---|
| `MIMO_VIDEO_NOT_FOUND` / `MIMO_VIDEO_NOT_FILE` | The local path is missing or is not a file |
| `MIMO_VIDEO_UNSUPPORTED_FORMAT` | Container not in MP4/MOV/AVI/WMV |
| `MIMO_VIDEO_TOO_LARGE` | Above a size limit — compress, or use a URL |
| `MIMO_VIDEO_MISSING_CREDENTIAL` | No API key found |
| `MIMO_VIDEO_PROVIDER_ERROR` | Non-2xx from MiMo; 401/403 usually means key and endpoint disagree |
| `MIMO_VIDEO_EMPTY_RESPONSE` | No text answer — rephrase and retry |
| `MIMO_VIDEO_INVALID_ARGS` | Bad `fps` or `media_resolution` |

## Privacy

Videos and questions are sent to Xiaomi's servers for analysis. With the plugin disabled, the
tool disappears and no video leaves the machine.

## Development

The package is plain ESM with no build step:

```
src/index.js     entry: resolves the Host's shared packages, exports apply + Config
src/runtime.js   tool implementation and the Config schema
src/client.js    the Settings page (browser module)
cordis.patch.yml the bundle patch
```

`runtime.js` must stay a **static** import of `index.js`: HMR builds its reload graph from Node's
static link table, so a dynamic `import()` would hide the edge and editing it would never reload
the plugin.

Check syntax with `node --check src/*.js`. There is no test suite yet.

## License

MIT