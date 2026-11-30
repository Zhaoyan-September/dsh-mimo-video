# MiMo video understanding

Send a video to Xiaomi MiMo's video-understanding model and get a **written answer** back. Agent calls reach it through the `mimo_video` tool; you can also just ask in chat, for example "summarise this video".

## 1. Supplying a video

`video` accepts two forms:

| Form | Example | Limit |
|---|---|---|
| Public URL | `https://example.com/demo.mp4` | **300 MB** |
| Local file | `/path/to/video.mp4`, or a path relative to the session workspace | see "Local files" below |

### It must be a direct link to the video

This is the most common mistake. The model needs an address it can **download video bytes** from, not a page that plays them:

| What you pass | Result |
|---|---|
| `https://cdn.example.com/a.mp4` | ✅ works |
| A Bilibili / YouTube watch or share page | ❌ the provider receives HTML |
| A cloud-drive preview page or web player | ❌ same |
| A signed link with a short-lived `?token=...` | ❌ usually fails |
| A link that needs a cookie or a specific `Referer` | ❌ the provider has no browser session |

**Resolve the real media URL first.** For Bilibili, fetch the direct link, download it, then pass a local file — those links additionally require `Referer: https://www.bilibili.com` and expire.

### Supported containers

**Video:** MP4, MOV, AVI, WMV. **Audio:** MP3, WAV, FLAC, M4A, OGG. **Image:** JPEG, PNG, GIF, WebP, BMP. For audio and images, fps and media_resolution are ignored. Any other format is rejected before the request is sent.

Prefer `h264 + aac` inside MP4 for the widest compatibility.

### Local files

A local video is encoded as base64 before it is embedded, and that conversion is worth understanding:

**Base64 encodes every 3 bytes into 4 characters, so the string is exactly 4/3 the file size (about 1.33×).**

MiMo caps the **encoded string** at 50 MB, which means:

| Original file | Encoded | Result |
|---|---|---|
| 30 MB | 40.0 MB | ✅ |
| 35 MB | 46.7 MB | ✅ |
| 37 MB | 49.3 MB | ✅ |
| **37.5 MB** | **50.0 MB** | ⚠️ exactly at the limit |
| 38 MB | 50.7 MB | ❌ over |

> **The absolute ceiling for a local file is 37.5 MB.** Above that, no configuration makes it work.

"Settings → MiMo video → Local video size cap" defaults to **35 MB**, which leaves a little headroom. It is this plugin's own pre-flight check, telling you before a full upload. Raising it to 37 uses the remaining margin; raising it beyond that changes nothing, because MiMo still refuses the request.

To send anything larger, **use a public URL** (up to 300 MB).

### The two paths follow different rules

| | Local file | Public URL |
|---|---|---|
| How it travels | base64 inside the request body | MiMo downloads it directly |
| 4/3 inflation | **yes** | **no** |
| Limit | 37.5 MB (original file) | Video 300 MB / Audio 100 MB / Image 50 MB |
| Who checks the size | this plugin (pre-flight) | MiMo's server |
| When an oversize file is caught | immediately, locally | only after the request is sent |

**The 300 MB figure is the video file's own size**, with no encoding step in between, so the 37.5 MB conversion does not apply.

**Compress large files, or use a URL.** An ffmpeg example that targets a size budget:

```bash
ffmpeg -i input.mp4 -vf "scale=854:-2" -c:v libx264 -preset veryfast \
       -crf 32 -c:a aac -b:a 64k -movflags +faststart output.mp4
```

## 2. Asking a question

Only text comes back, and **timestamps are not included by default**. Ask for the shape you want:

```
Summarise this video in one sentence.          ← coarse
Summarise with approximate timestamps.         ← needs an explicit request
Describe what the person does every 30 seconds. ← explicit cadence
List every place name mentioned.                ← structured output
```

Guidelines:

- **Ask for timestamps explicitly**; they are never volunteered.
- **State the structure you need** (list, table, N points).
- **Ask before expecting a transcript** — audio is not transcribed by default.
- **Split long videos**: call the tool several times with different questions, or compress to the interesting excerpt.

## 3. Two parameters that change the result

Set them per call, or as defaults on the settings page.

| Parameter | Range | Default | When to change it |
|---|---|---|---|
| `fps` | 0.1 – 10 | `2` | Fast motion, ordering, or timing detail → raise (3–5); only the gist → keep or lower |
| `media_resolution` | `default` / `max` | `default` | Small text, small objects, fine texture → `max` |

**Both raise token cost.** Latency and spend grow with frame count and resolution, so raise them deliberately.

## 4. Latency and timeouts

Calls are **synchronous** and can take tens of seconds. "Request timeout (s)" on the settings page is this plugin's own budget (600 s by default, 1–3600), **not a MiMo limit**.

If it times out, analyse a shorter excerpt or raise the budget.

## 5. Common errors

| Code | Meaning | Fix |
|---|---|---|
| `MIMO_VIDEO_NOT_FOUND` | Local path does not exist | Check it; relative paths resolve against the session workspace |
| `MIMO_VIDEO_NOT_FILE` | Path is not a regular file | Pass a file, not a directory |
| `MIMO_VIDEO_UNSUPPORTED_FORMAT` | Container not supported | Convert to MP4 |
| `MIMO_VIDEO_TOO_LARGE` | Above a size limit | Compress, or use a public URL |
| `MIMO_VIDEO_MISSING_CREDENTIAL` | No API key found | Configure it on Settings → Models, or export the same-named variable |
| `MIMO_VIDEO_PROVIDER_ERROR` | Provider returned non-2xx | Read the hint; 401/403 usually means the key and endpoint disagree |
| `MIMO_VIDEO_EMPTY_RESPONSE` | No text answer | Rephrase and retry |
| `MIMO_VIDEO_INVALID_ARGS` | Bad arguments | Check the `fps` range and the `media_resolution` values |

## 6. The key and the endpoint must match

Xiaomi MiMo issues **a different Base URL and key per account region, and they do not interoperate**.

- **Token Plan** (key looks like `tp-xxxxx` / `ttp-xxxxx`) → `https://token-plan-{cn,sgp,ams}.xiaomimimo.com/v1`
- **Pay as you go** → `https://api.xiaomimimo.com/v1`

Using a Token Plan key against the pay-as-you-go host returns `401 Invalid API Key`. Select the correct provider on Settings > MiMo video; its credential and endpoint are reused from Settings > Models automatically.

MiMo also offers an Anthropic-protocol endpoint and a Batch API, but **neither accepts video**; this plugin uses the OpenAI-compatible protocol only.

## 7. Privacy

The video and your question are sent to Xiaomi's servers (`api.xiaomimimo.com` or the matching Token Plan host) for analysis.

With the plugin disabled the tool disappears and no video leaves the machine.