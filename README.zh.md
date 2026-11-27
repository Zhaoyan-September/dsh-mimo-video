# dsh-mimo-video

为 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) 提供小米 [MiMo](https://mimo.mi.com) 视频理解能力的插件。

agent 传入一个视频加一个问题，MiMo 抽帧理解后返回文字回答。另有 **设置 → MiMo 视频** 页面用于调整调用参数。

## 功能

| | |
|---|---|
| **工具** | `mimo_video` —— 一个视频 + 一个问题 → 一段文字回答 |
| **设置页** | 模型 id、接口地址、抽帧率、分辨率档位、超时、大小上限 |
| **凭据** | 从 DSH 凭据解析，其次环境变量；配置文件中**从不保存密钥** |

## 安装

```bash
dsh plugin --profile web add @vainhappy/dsh-mimo-video
```

或在 GUI 中：**插件 → 添加插件**，粘贴包名。

装好后打开 **设置 → MiMo 视频**，确认 API Key 徽标是绿色的。如果不是，参见下方[凭据](#凭据)。

## 使用

直接在对话里说：

```
总结一下这个视频 https://cdn.example.com/demo.mp4
描述一下 /path/to/clip.mp4 里发生了什么
```

agent 也可以直接调用工具：

```json
{
  "video": "https://cdn.example.com/demo.mp4",
  "question": "总结一下，给出大致时间点",
  "fps": 3,
  "media_resolution": "max"
}
```

### 视频要求

**必须是媒体直链。** URL 要能直接返回视频字节，而不是一个能播放它的网页。
视频网站的观看页（B 站、YouTube 等）、网盘预览页、SPA 播放器返回的都是 HTML，
服务端拿不到任何画面。需要先解析出真实的媒体地址。

**支持格式：** MP4、MOV、AVI、WMV。

**大小 —— 两种方式规则不同：**

| | 本地文件 | 公网 URL |
|---|---|---|
| 如何传输 | base64 放进请求体 | 服务端直接下载 |
| 体积膨胀 | **4/3（×1.33）** | 无 |
| 上限 | **37.5 MB**（原文件） | **300 MB**（原文件） |
| 谁检查 | 本插件，发送前 | MiMo 服务端 |

base64 把每 3 个字节编码成 4 个字符，字符串正好是原文件的 4/3；MiMo 限制该字符串
不超过 50 MB，因此本地文件的硬上限是 37.5 MB。插件默认值取 35 MB，留了一点余量。

### 怎么问得更好

只返回文字，且**默认不带时间戳**：

- 需要时间点就明确要求（「给出大致时间点」）
- 说清你要的结构（列表、N 条要点、逐场景）
- 不主动要求就不会转写音频
- 调用是同步的，可能要几十秒

### 两个关键参数

| 参数 | 范围 | 默认 | 什么时候调高 |
|---|---|---|---|
| `fps` | 0.1 – 10 | `2` | 快速动作、先后顺序、时序细节 |
| `media_resolution` | `default` / `max` | `default` | 小字、小物体、细节纹理 |

两者都会增加 token 消耗。

## 凭据

MiMo 按账号地区发放**不同的 Base URL 和 Key，两者互不通用**：

| 套餐 | Key 格式 | 接口地址 |
|---|---|---|
| Token Plan | `tp-xxxxx` / `ttp-xxxxx` | `https://token-plan-{cn,sgp,ams}.xiaomimimo.com/v1` |
| 按量付费 | `sk-…` | `https://api.xiaomimimo.com/v1` |

用 Token Plan 的 Key 打按量付费地址会返回 `401 Invalid API Key`。

插件按以下顺序查找 Key，取第一个已配置的：

1. `XIAOMI_TOKEN_PLAN_CN_API_KEY` —— 「模型」页为 `xiaomi-token-plan-cn` provider 派生的引用
2. `MIMO_API_KEY`

每个引用依次通过 DSH 凭据、进程环境变量、`.env` 解析。所以如果你已经在
**设置 → 模型** 里配好了 xiaomi，无需再配。

### 直接使用「模型」页里的 provider

如果你的 MiMo 已经在 **设置 → 模型** 配好（比如 `xiaomi` 和 `xiaomi-token-plan-cn` 并存），
不需要在插件里再填一次密钥：**设置 → MiMo 视频 →「模型提供商」** 下拉里会列出所有 MIiMo 相关的
provider，选中哪一个就用哪一个的凭据和地址。

切换 provider 后，插件会在下一次调用时使用它的密钥和端点；如果该 provider 在「模型」页还没有密钥，
错误信息会直接指名是哪一个。

不选 provider 时，使用下面的「凭据与地址」字段，行为与之前一致。

### 多账号 / 多订阅

如果你有多个小米账号或不同套餐（例如 Token Plan 包月 + 按量付费兜底），可以配置多个**账号预设**：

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

每个预设**同时绑定凭据和地址**，所以两者的配对不会出错。设置页顶部会显示当前使用的账号。

**选中的账号是独占的**：插件只查找它指定的那一个凭据引用，不会回退到其他账号的密钥。这样你不会在不知情的情况下用掉另一个账号的配额。如果该凭据未配置，错误信息会指名是哪个账号。

**配额用尽时不会自动切换**：返回 429 时会提示还有哪些账号可选，由你决定换哪一个——自动切换会在你不知情的情况下消耗另一个订阅。

不配置 `accounts` 时，仍使用单一的 `apiKeyEnv` / `baseURL`，行为与之前一致。

MiMo 还提供 Anthropic 协议接口和 Batch 接口，**均不支持视频**，本插件只用 OpenAI 兼容协议。

## 配置项

全部字段都是实时生效，改完下一次调用即可用，无需重启。

| 字段 | 默认 | 说明 |
|---|---|---|
| `model` | `mimo-v2.6-flash` | MiMo 模型 id（`mimo-v2.6-flash`、`mimo-v2.6-pro`、`mimo-v2.6-pro-ultraspeed`） |
| `baseURL` | Token Plan 国内地址 | 接口地址，会自动追加 `/chat/completions` |
| `apiKeyEnv` | `XIAOMI_TOKEN_PLAN_CN_API_KEY` | 凭据引用名 |
| `fps` | `2` | 默认抽帧率，0.1–10 |
| `mediaResolution` | `default` | `default` 或 `max` |
| `timeoutSeconds` | `600` | 本插件自己的超时预算，非 MiMo 规定（1–3600） |
| `maxLocalMegabytes` | `35` | 本地文件前置检查上限（最大 37） |

## 错误码

| 错误码 | 含义 |
|---|---|
| `MIMO_VIDEO_NOT_FOUND` / `MIMO_VIDEO_NOT_FILE` | 本地路径不存在，或不是文件 |
| `MIMO_VIDEO_UNSUPPORTED_FORMAT` | 容器不在 MP4/MOV/AVI/WMV 内 |
| `MIMO_VIDEO_TOO_LARGE` | 超过大小限制，压缩或改用 URL |
| `MIMO_VIDEO_MISSING_CREDENTIAL` | 找不到 API Key |
| `MIMO_VIDEO_PROVIDER_ERROR` | MiMo 返回非 2xx；401/403 通常是 Key 与地址不配套 |
| `MIMO_VIDEO_EMPTY_RESPONSE` | 没有文字回答，换个问法重试 |
| `MIMO_VIDEO_INVALID_ARGS` | `fps` 或 `media_resolution` 不合法 |

## 隐私

视频和问题会发送到小米服务器进行分析。停用插件后工具消失，不再有任何视频离开本机。

## 开发

纯 ESM，无构建步骤：

```
src/index.js     入口：解析宿主共享包，导出 apply 与 Config
src/runtime.js   工具实现与 Config schema
src/client.js    设置页（浏览器模块）
cordis.patch.yml bundle 补丁
```

`runtime.js` 必须是 `index.js` 的**静态**导入：HMR 依据 Node 的静态链接表构建重载图，
用动态 `import()` 会让这条依赖边对 HMR 不可见，改动永远不会触发热重载。

用 `node --check src/*.js` 检查语法。目前没有测试。

## 许可

MIT