/**
 * Unit tests for the pure parts of the MiMo video plugin.
 *
 * Run with `node --test`. These exercise the rules an agent or user can get
 * wrong — container support, the base64 size ceiling, endpoint/key pairing,
 * and response parsing — without booting a Harness or calling the provider.
 */

import assert from 'node:assert/strict'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, describe, it } from 'node:test'

import { internals } from '../src/runtime.js'
import { bind, apply } from '../src/runtime.js'

const {
  MEDIA_MIME,
  VIDEO_MIME,
  MIMO_MAX_BASE64_BYTES,
  MIMO_MAX_EMBEDDED_BYTES,
  BASE_URL_PRESETS,
  resolveConfig,
  assertAccountSelectable,
  resolveApiKey,
  resolveProvider,
  assertProviderAvailable,
  readEnvFile,
  readCompletion,
  readProviderError,
  isRiskRejection,
  toMediaUrl,
  estimateVideoTokens,
  estimateAudioTokens,
  mimoVideoDescription,
} = internals

/** Temporary directory holding fixture files. */
const scratch = await mkdtemp(join(tmpdir(), 'mimo-video-test-'))
after(() => rm(scratch, { recursive: true, force: true }))

/**
 * Write a fixture file of the given byte length.
 * @param name - file name inside the scratch directory.
 * @param bytes - file size.
 * @returns the absolute path.
 */
async function fixture(name, bytes) {
  const path = join(scratch, name)
  await writeFile(path, Buffer.alloc(bytes, 1))
  return path
}

describe('supported containers', () => {
  it('accepts exactly the four documented formats', () => {
    assert.deepEqual(Object.keys(VIDEO_MIME).sort(), ['.avi', '.m4v', '.mov', '.mp4', '.wmv'])
    // Audio formats are also supported
    const audioExts = Object.entries(MEDIA_MIME).filter(([,v]) => v.kind === 'audio').map(([k]) => k).sort()
    assert.deepEqual(audioExts, ['.flac', '.m4a', '.mp3', '.ogg', '.wav'])
  })

  it('rejects an unsupported container before any request', async () => {
    const path = await fixture('clip.mkv', 1024)
    await assert.rejects(toMediaUrl(path, scratch, 50_000_000), (error) => {
      assert.equal(error.code, 'MIMO_VIDEO_UNSUPPORTED_FORMAT')
      return true
    })
  })

  it('names the supported formats in the rejection message', async () => {
    const path = await fixture('clip.webm', 1024)
    await assert.rejects(toMediaUrl(path, scratch, 50_000_000), (error) => {
      assert.match(error.message, /\.mp4/)
      assert.match(error.message, /\.wmv/)
      return true
    })
  })
})

describe('audio support', () => {
  it('accepts mp3 as audio kind', async () => {
    const path = await fixture('clip.mp3', 1024)
    const result = await toMediaUrl(path, scratch, 50_000_000)
    assert.equal(result.kind, 'audio')
    assert.match(result.url, /^data:audio\/mpeg;base64,/)
  })

  it('accepts wav as audio kind', async () => {
    const path = await fixture('clip.wav', 1024)
    const result = await toMediaUrl(path, scratch, 50_000_000)
    assert.equal(result.kind, 'audio')
    assert.match(result.url, /^data:audio\/wav;base64,/)
  })

  it('detects video kind for mp4', async () => {
    const path = await fixture('clip.mp4', 1024)
    const result = await toMediaUrl(path, scratch, 50_000_000)
    assert.equal(result.kind, 'video')
  })
})

describe('image support', () => {
  it('accepts png as image kind', async () => {
    const path = await fixture('shot.png', 1024)
    const result = await toMediaUrl(path, scratch, 50_000_000)
    assert.equal(result.kind, 'image')
    assert.match(result.url, /^data:image\/png;base64,/)
  })

  it('accepts jpg as image kind', async () => {
    const path = await fixture('shot.jpg', 1024)
    const result = await toMediaUrl(path, scratch, 50_000_000)
    assert.equal(result.kind, 'image')
    assert.match(result.url, /^data:image\/jpeg;base64,/)
  })

  it('lists every documented image format', () => {
    const imageExts = Object.entries(MEDIA_MIME).filter(([, v]) => v.kind === 'image').map(([k]) => k).sort()
    assert.deepEqual(imageExts, ['.bmp', '.gif', '.jpeg', '.jpg', '.png', '.webp'])
  })
})

describe('content-moderation classification', () => {
  it('flags a high-risk rejection', () => {
    assert.equal(isRiskRejection('The input is considered high risk'), true)
  })

  it('flags Chinese moderation wording', () => {
    assert.equal(isRiskRejection('内容涉及敏感信息'), true)
  })

  it('does not flag an ordinary auth error', () => {
    assert.equal(isRiskRejection('Invalid API Key'), false)
  })

  it('tolerates null/undefined', () => {
    assert.equal(isRiskRejection(undefined), false)
    assert.equal(isRiskRejection(null), false)
  })
})

describe('tool wiring', () => {
  it('marks calls concurrency-safe so segments can run in parallel', () => {
    let captured
    bind({ defineTool: (options) => { captured = options; return { name: options.name } } })
    const ctx = {
      get: () => undefined,
      inject: () => {},
      tools: { register: () => () => {} },
      fiber: {},
    }
    apply(ctx, resolveConfig(plainConfig()))
    assert.equal(typeof captured.isConcurrencySafe, 'function')
    assert.equal(captured.isConcurrencySafe({}), true)
  })
})

describe('token estimation', () => {
  it('estimates a 60s 1080p video at default fps', () => {
    const est = estimateVideoTokens({ duration: 60, width: 1920, height: 1080 })
    assert.ok(est.total > 0)
    assert.ok(est.frames > 0)
    assert.ok(est.audio > 0)
    assert.equal(est.total, est.vision + est.audio + Math.round(est.frames / 2 * (2 > 2 ? 5 : 3)) + Math.round(est.frames / 2 * 2 + 2))
  })

  it('higher fps produces more tokens', () => {
    const low = estimateVideoTokens({ duration: 60, width: 1920, height: 1080, fps: 1 })
    const high = estimateVideoTokens({ duration: 60, width: 1920, height: 1080, fps: 5 })
    assert.ok(high.total > low.total)
  })

  it('max resolution produces more tokens than default', () => {
    const def = estimateVideoTokens({ duration: 60, width: 1920, height: 1080, mediaResolution: 'default' })
    const max = estimateVideoTokens({ duration: 60, width: 1920, height: 1080, mediaResolution: 'max' })
    assert.ok(max.total >= def.total)
  })

  it('mute removes audio tokens', () => {
    const withAudio = estimateVideoTokens({ duration: 60, width: 1920, height: 1080 })
    const muted = estimateVideoTokens({ duration: 60, width: 1920, height: 1080, mute: true })
    assert.equal(muted.audio, 0)
    assert.ok(muted.total < withAudio.total)
  })

  it('estimates audio-only tokens at ~6.25 per second', () => {
    const tokens = estimateAudioTokens(10)
    assert.equal(tokens, 63) // ceil(10 * 6.25) = 63
  })

  it('caps frames at 2048', () => {
    const est = estimateVideoTokens({ duration: 3600, width: 1920, height: 1080, fps: 10 })
    assert.ok(est.frames <= 2048)
  })
})

describe('base64 size ceiling', () => {
  it('derives the embedded ceiling from the encoded cap', () => {
    // 50 MB of base64 carries 3/4 of that in original bytes.
    assert.equal(MIMO_MAX_EMBEDDED_BYTES, 37_500_000)
    assert.equal(MIMO_MAX_BASE64_BYTES, 50_000_000)
  })

  it('proves the ceiling is exact: 37.5 MB fits, one byte more does not', () => {
    const encodes = (bytes) => Math.ceil(bytes / 3) * 4
    assert.ok(encodes(MIMO_MAX_EMBEDDED_BYTES) <= MIMO_MAX_BASE64_BYTES)
    assert.ok(encodes(MIMO_MAX_EMBEDDED_BYTES + 3) > MIMO_MAX_BASE64_BYTES)
  })

  it('rejects a local file above the configured cap', async () => {
    const path = await fixture('big.mp4', 2_000)
    await assert.rejects(toMediaUrl(path, scratch, 1_000), (error) => {
      assert.equal(error.code, 'MIMO_VIDEO_TOO_LARGE')
      return true
    })
  })

  it('states the absolute ceiling in the rejection message', async () => {
    const path = await fixture('big2.mp4', 2_000)
    await assert.rejects(toMediaUrl(path, scratch, 1_000), (error) => {
      assert.match(error.message, /37\.5 MB/)
      return true
    })
  })

  it('embeds a small local file as a data URL', async () => {
    const path = await fixture('small.mp4', 300)
    const result = await toMediaUrl(path, scratch, 50_000_000)
    assert.match(result.url, /^data:video\/mp4;base64,/)
    assert.equal(result.source, path)
  })
})

describe('URL input', () => {
  it('passes a public URL through untouched', async () => {
    const url = 'https://cdn.example.com/a.mp4'
    const result = await toMediaUrl(url, scratch, 50_000_000)
    assert.equal(result.url, url)
    assert.equal(result.source, url)
  })

  it('does not apply the local size cap to a URL', async () => {
    const url = 'https://cdn.example.com/huge.mp4'
    const result = await toMediaUrl(url, scratch, 1)
    assert.equal(result.url, url)
  })

  it('reports a missing local file', async () => {
    await assert.rejects(toMediaUrl(join(scratch, 'nope.mp4'), scratch, 50_000_000), (error) => {
      assert.equal(error.code, 'MIMO_VIDEO_NOT_FOUND')
      return true
    })
  })

  it('reports a directory as not a file', async () => {
    await assert.rejects(toMediaUrl(scratch, scratch, 50_000_000), (error) => {
      assert.equal(error.code, 'MIMO_VIDEO_NOT_FILE')
      return true
    })
  })
})

describe('endpoints', () => {
  it('offers every documented host', () => {
    assert.equal(BASE_URL_PRESETS['pay-as-you-go'], 'https://api.xiaomimimo.com/v1')
    for (const region of ['cn', 'sgp', 'ams']) {
      assert.match(BASE_URL_PRESETS[`token-plan-${region}`], /token-plan-.+\.xiaomimimo\.com\/v1/)
    }
  })

  it('defaults to the pay-as-you-go host so a new install is not region-locked', () => {
    const config = resolveConfig(plainConfig())
    assert.equal(config.baseURL, 'https://api.xiaomimimo.com/v1')
    assert.equal(config.apiKeyEnv, 'MIMO_API_KEY')
  })
})

describe('configuration', () => {
  it('applies documented defaults', () => {
    const config = resolveConfig(plainConfig())
    assert.equal(config.model, 'mimo-v2.6-flash')
    assert.equal(config.fps, 2)
    assert.equal(config.mediaResolution, 'default')
    assert.equal(config.maxLocalBytes, 35_000_000)
    assert.equal(config.timeoutMs, 600_000)
  })

  it('keeps the flat pair when no account is selected', () => {
    const config = resolveConfig(plainConfig())
    assert.equal(config.account, undefined)
    assert.deepEqual(config.accountNames, [])
    assert.equal(config.baseURL, 'https://api.xiaomimimo.com/v1')
    assert.doesNotThrow(() => assertAccountSelectable(config))
  })

  it('converts seconds and megabytes to the internal units', () => {
    const config = resolveConfig(plainConfig({ timeoutSeconds: 90, maxLocalMegabytes: 12 }))
    assert.equal(config.timeoutMs, 90_000)
    assert.equal(config.maxLocalBytes, 12_000_000)
  })
})

describe('.env parsing', () => {
  it('reads quoted, bare, and exported assignments', async () => {
    const path = join(scratch, '.env')
    await writeFile(path, [
      '# comment',
      'MIMO_API_KEY="quoted"',
      'BARE=value',
      "SINGLE='single'",
      'export EXPORTED=exp',
      'not a pair',
      '',
    ].join('\n'))
    const values = readEnvFile(path)
    assert.equal(values.MIMO_API_KEY, 'quoted')
    assert.equal(values.BARE, 'value')
    assert.equal(values.SINGLE, 'single')
    assert.equal(values.EXPORTED, 'exp')
    assert.equal(Object.keys(values).length, 4)
  })

  it('returns nothing for a missing file', () => {
    assert.deepEqual(readEnvFile(join(scratch, 'absent.env')), {})
  })
})

describe('Models providers', () => {
  /**
   * A stub context whose `llm` and `settings` expose one provider.
   * @param overrides - provider profile fields.
   * @returns a context-like object.
   */
  const ctxWith = (overrides = {}) => {
    const profile = { apiKeyEnv: 'XIAOMI_TOKEN_PLAN_CN_API_KEY', ...overrides }
    return {
      get: (name) => {
        if (name === 'llm') {
          return {
            listConfigurableProviders: () => [{
              provider: 'xiaomi-token-plan-cn',
              displayName: 'xiaomi-token-plan-cn',
              settingsNs: 'llm-pi-ai',
              settingsPath: ['providers', 'xiaomi-token-plan-cn'],
              defaultBaseURL: 'https://token-plan-cn.xiaomimimo.com/v1',
            }],
          }
        }
        if (name === 'settings') {
          return {
            describe: () => [{
              ns: 'llm-pi-ai',
              value: { providers: { 'xiaomi-token-plan-cn': profile } },
            }],
          }
        }
        return undefined
      },
    }
  }
  // resolveProvider reads the resolved form, not the schema references.
  const config = (provider) => resolveConfig(plainConfig({ provider }))

  it('reads the credential and endpoint the Models page holds', () => {
    const route = resolveProvider(ctxWith(), config('xiaomi-token-plan-cn'))
    assert.equal(route.apiKeyEnv, 'XIAOMI_TOKEN_PLAN_CN_API_KEY')
    assert.equal(route.baseURL, 'https://token-plan-cn.xiaomimimo.com/v1')
    assert.equal(route.provider, 'xiaomi-token-plan-cn')
  })

  it('prefers a baseURL the profile sets over the catalog default', () => {
    const route = resolveProvider(ctxWith({ baseURL: 'https://proxy.example/v1' }), config('xiaomi-token-plan-cn'))
    assert.equal(route.baseURL, 'https://proxy.example/v1')
  })

  it('falls back to the catalog endpoint when the profile sets none', () => {
    const route = resolveProvider(ctxWith({ baseURL: undefined }), config('xiaomi-token-plan-cn'))
    assert.equal(route.baseURL, 'https://token-plan-cn.xiaomimimo.com/v1')
  })

  it('resolves to nothing when no provider is selected', () => {
    assert.equal(resolveProvider(ctxWith(), config('')), undefined)
  })

  it('rejects a provider this deployment does not expose', () => {
    assert.throws(() => assertProviderAvailable(ctxWith(), config('nope')), (error) => {
      assert.equal(error.code, 'MIMO_VIDEO_UNKNOWN_PROVIDER')
      assert.match(error.message, /nope/)
      return true
    })
  })

  it('accepts a configured provider and an empty selection', () => {
    assert.doesNotThrow(() => assertProviderAvailable(ctxWith(), config('xiaomi-token-plan-cn')))
    assert.doesNotThrow(() => assertProviderAvailable(ctxWith(), config('')))
  })
})

describe('credential lookup', () => {
  /**
   * A stub context whose credential service serves a fixed store.
   * @param store - reference to value.
   * @returns a context-like object.
   */
  const ctxWith = (store) => ({
    get: (name) => (name === 'credentials' ? {
      readRecord: async () => undefined,
      resolve: async (ref) => (store[ref] === undefined ? undefined : { value: store[ref] }),
    } : undefined),
  })
  const store = { XIAOMI_TOKEN_PLAN_CN_API_KEY: 'tp-plan-key', MIMO_API_KEY: 'metered-key' }

  it('falls back to other references for a single-account setup', async () => {
    const hit = await resolveApiKey(ctxWith(store), 'NOT_CONFIGURED', undefined)
    assert.equal(hit.key, 'tp-plan-key')
    assert.equal(hit.ref, 'XIAOMI_TOKEN_PLAN_CN_API_KEY')
  })

  it('uses only the named reference for an exclusive account', async () => {
    const hit = await resolveApiKey(ctxWith(store), 'MIMO_API_KEY', undefined, { exclusive: true })
    assert.equal(hit.key, 'metered-key')
    assert.equal(hit.ref, 'MIMO_API_KEY')
  })

  it('refuses to borrow another account key when the named one is missing', async () => {
    const hit = await resolveApiKey(
      ctxWith({ XIAOMI_TOKEN_PLAN_CN_API_KEY: 'tp-plan-key' }),
      'MIMO_API_KEY',
      undefined,
      { exclusive: true },
    )
    assert.equal(hit, undefined)
  })
})

describe('response parsing', () => {
  it('reads a string answer with usage', () => {
    const result = readCompletion({
      choices: [{ message: { content: 'hello' }, finish_reason: 'stop' }],
      usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15, prompt_tokens_details: { video_tokens: 8 } },
    })
    assert.equal(result.answer, 'hello')
    assert.equal(result.finishReason, 'stop')
    assert.equal(result.usage.videoTokens, 8)
  })

  it('joins an array-shaped content', () => {
    const result = readCompletion({ choices: [{ message: { content: [{ text: 'a' }, { text: 'b' }] } }] })
    assert.equal(result.answer, 'a\nb')
  })

  it('treats an empty answer as no answer', () => {
    assert.equal(readCompletion({ choices: [{ message: { content: '   ' } }] }), undefined)
    assert.equal(readCompletion({ choices: [] }), undefined)
    assert.equal(readCompletion({}), undefined)
  })

  it('extracts a provider error message', () => {
    assert.equal(readProviderError('{"error":{"message":"Invalid API Key"}}'), 'Invalid API Key')
  })

  it('falls back to the body for a non-JSON failure', () => {
    assert.equal(readProviderError('  boom  '), 'boom')
    assert.equal(readProviderError(''), '(empty body)')
  })
})

describe('agent-facing description', () => {
  const description = mimoVideoDescription()

  it('warns that a player page is not a video', () => {
    assert.match(description, /BYTES/)
    assert.match(description, /watch page/)
  })

  it('names the supported containers', () => {
    assert.match(description, /MP4, MOV, AVI, WMV/)
  })

  it('states both size rules and the 4/3 relationship', () => {
    assert.match(description, /300 MB/)
    assert.match(description, /4\/3/)
    assert.match(description, /37\.5 MB/)
  })

  it('states that timestamps must be requested', () => {
    assert.match(description, /Timestamps are NOT included unless/)
  })

  it('mentions audio formats', () => {
    assert.match(description, /MP3, WAV, FLAC, M4A, OGG/)
  })

  it('warns about timestamp precision vs fps', () => {
    assert.match(description, /fps.*error|precision.*fps/i)
  })

  it('gives URL download guidance', () => {
    assert.match(description, /yt-dlp|download.*first/i)
  })

  it('mentions image formats', () => {
    assert.match(description, /JPEG, PNG, GIF, WebP, BMP/)
  })

  it('notes that independent calls may run in parallel', () => {
    assert.match(description, /concurrency-safe|in parallel/i)
  })
})

/**
 * Build a plain configuration object from schema references, mirroring what
 * the Loader hands to `apply`.
 * @param overrides - field values to replace.
 * @returns an object of `{ get() }` references plus the plain `apiKeyEnv`.
 */
function plainConfig(overrides = {}) {
  const values = {
    model: 'mimo-v2.6-flash',
    baseURL: BASE_URL_PRESETS['pay-as-you-go'],
    apiKeyEnv: 'MIMO_API_KEY',
    fps: 2,
    mediaResolution: 'default',
    maxLocalMegabytes: 35,
    timeoutSeconds: 600,
    activeAccount: '',
    accounts: {},
    provider: '',
    ...overrides,
  }
  const ref = (value) => ({ get: () => value })
  return {
    model: ref(values.model),
    baseURL: ref(values.baseURL),
    apiKeyEnv: ref(values.apiKeyEnv),
    fps: ref(values.fps),
    mediaResolution: ref(values.mediaResolution),
    maxLocalMegabytes: ref(values.maxLocalMegabytes),
    timeoutSeconds: ref(values.timeoutSeconds),
    activeAccount: ref(values.activeAccount),
    accounts: ref(values.accounts),
    provider: ref(values.provider),
  }
}