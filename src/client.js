/**
 * Browser half of the `mimo-video` bundle: the Settings page.
 *
 * The page lets the user pick a MiMo provider already configured on
 * Settings > Models, and adjust call parameters (model, fps, resolution,
 * timeout, size cap). Credentials and endpoints come from the selected
 * provider; nothing secret is stored or displayed here.
 */

window.__ModuleLoader__.load({
  id: '@vainhappy/dsh-mimo-video',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const { useCallback, useEffect, useMemo, useState, useSyncExternalStore } = React;

    const ENTRY_IDS = ['include:mimo-video', 'mimo-video'];

    const COPY = {
      zh: {
        nav: 'MiMo 视频',
        title: 'MiMo 视频理解',
        intro: '`mimo_video` 工具把视频、音频或图片交给小米 MiMo 的多模态理解模型。支持 MP4/MOV/AVI/WMV 视频、MP3/WAV/FLAC/M4A/OGG 音频、JPEG/PNG/GIF/WebP/BMP 图片。凭据和接口地址沿用「设置 → 模型」中的配置，本页只调整调用参数。',
        providerLabel: '模型提供商',
        providerHelp: '从「设置 → 模型」选择已配置的 MiMo 提供商。选中后，凭据和接口地址自动沿用，无需再填。',
        noKey: '未配置密钥',
        providerEmpty: '「设置 → 模型」里还没有 MiMo 相关的提供商。请先到那里添加并配置 API Key。',
        recipe: '调用参数',
        model: '模型 ID',
        modelHelp: 'MiMo 的模型 id，例如 mimo-v2.6-flash。',
        fps: '默认抽帧率 (fps)',
        fpsHelp: '0.1–10，仅对视频生效。提高会更精细，也更耗 token。音频和图片忽略此参数。',
        mediaResolution: '默认分辨率档位',
        mediaResolutionHelp: '仅对视频生效。max 更能看清小物体与文字，token 消耗更高。音频和图片忽略此参数。',
        advanced: '高级',
        timeoutSeconds: '请求超时（秒）',
        timeoutSecondsHelp: '单次调用的超时上限。这是本插件自己的预算，不是 MiMo 的规定。',
        maxLocalMegabytes: '本地视频大小上限（MB）',
        maxLocalMegabytesHelp: 'base64 编码会放大体积到 4/3，MiMo 限制编码后不超过 50 MB，因此原文件最多约 37.5 MB。更大的文件请用公网 URL。',
        save: '保存',
        saving: '保存中…',
        saved: '已保存',
        failed: '保存失败',
        loading: '正在读取配置…',
        unavailable: '当前环境没有可编辑的配置。',
        readOnly: '只读：当前配置文档不接受写入。',
        overridden: '已覆盖默认值',
      },
      en: {
        nav: 'MiMo video',
        title: 'MiMo video understanding',
        intro: 'The `mimo_video` tool sends video, audio, or images to Xiaomi MiMo. Supports MP4/MOV/AVI/WMV video, MP3/WAV/FLAC/M4A/OGG audio, and JPEG/PNG/GIF/WebP/BMP images. Credentials and endpoint come from Settings > Models; this page only adjusts call parameters.',
        providerLabel: 'Model provider',
        providerHelp: 'Pick a MiMo provider already configured on Settings > Models. Its credential and endpoint are reused automatically.',
        noKey: '未配置密钥',
        noKey: 'no API key',
        providerEmpty: 'No MiMo provider is configured on Settings > Models yet. Add one there first.',
        recipe: 'Call parameters',
        model: 'Model id',
        modelHelp: 'The MiMo model id, e.g. mimo-v2.6-flash.',
        fps: 'Default frame rate (fps)',
        fpsHelp: '0.1–10, video only. Higher is more precise and costs more tokens. Ignored for audio and images.',
        mediaResolution: 'Default resolution tier',
        mediaResolutionHelp: 'Video only. "max" reads small objects and text better and costs more tokens. Ignored for audio and images.',
        advanced: 'Advanced',
        timeoutSeconds: 'Request timeout (s)',
        timeoutSecondsHelp: 'Upper bound for one call. This is the plugin\'s own budget, not a MiMo limit.',
        maxLocalMegabytes: 'Local video size cap (MB)',
        maxLocalMegabytesHelp: 'Base64 grows the payload by 4/3; MiMo caps the encoded string at 50 MB, so the original file can be at most ~37.5 MB. Use a public URL for larger files.',
        save: 'Save',
        saving: 'Saving…',
        saved: 'Saved',
        failed: 'Save failed',
        loading: 'Reading configuration…',
        unavailable: 'This deployment has no editable configuration.',
        readOnly: 'Read-only: the configuration document rejects writes.',
        overridden: 'Overrides the default',
      },
    };

    function copyFor(locale) {
      return String(locale).toLowerCase().startsWith('zh') ? COPY.zh : COPY.en;
    }

    const FIELDS = [
      { key: 'model', kind: 'text' },
      { key: 'fps', kind: 'number', min: 0.1, max: 10, step: 0.1 },
      { key: 'mediaResolution', kind: 'select', options: ['default', 'max'] },
      { key: 'timeoutSeconds', kind: 'number', min: 1, max: 3600, step: 10, advanced: true },
      { key: 'maxLocalMegabytes', kind: 'number', min: 1, max: 37, step: 1, advanced: true },
    ];

    const styles = {
      page: { display: 'flex', flexDirection: 'column', gap: '18px', padding: '4px 0', maxWidth: '760px' },
      card: {
        display: 'flex', flexDirection: 'column', gap: '14px',
        padding: '16px 18px', borderRadius: '10px',
        border: '1px solid var(--dsw-alias-border, rgba(128,128,128,0.22))',
        background: 'var(--dsw-alias-bg-elevated, transparent)',
      },
      row: { display: 'flex', flexDirection: 'column', gap: '5px' },
      labelRow: { display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13px', fontWeight: 600 },
      input: {
        width: '100%', boxSizing: 'border-box', padding: '7px 10px', fontSize: '13px',
        borderRadius: '7px', color: 'inherit', fontFamily: 'inherit',
        border: '1px solid var(--dsw-alias-border, rgba(128,128,128,0.3))',
        background: 'var(--dsw-alias-bg-base, transparent)',
      },
      help: { fontSize: '12px', opacity: 0.66, lineHeight: 1.45 },
      actions: { display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' },
      status: { fontSize: '12px', opacity: 0.8 },
      title: { fontSize: '15px', fontWeight: 650, margin: 0 },
      muted: { fontSize: '13px', opacity: 0.7, lineHeight: 1.5 },
    };

    function pickForm(ctx) {
      if (ctx.configForms === undefined) return undefined;
      const forms = ENTRY_IDS.map((id) => ctx.configForms.get(id));
      return forms.find((form) => form.getSnapshot().status !== 'unavailable') ?? forms[0];
    }

    function FieldRow({ field, copy, value, disabled, overridden, onChange }) {
      const label = copy[field.key];
      const help = copy[`${field.key}Help`];
      const control = field.kind === 'select'
        ? h('select', {
          style: styles.input, value: value ?? 'default', disabled,
          onChange: (event) => onChange(event.target.value),
        }, field.options.map((option) => h('option', { key: option, value: option }, option)))
        : h('input', {
          style: styles.input,
          type: field.kind === 'number' ? 'number' : 'text',
          value: value === undefined || value === null ? '' : String(value),
          min: field.min, max: field.max, step: field.step,
          disabled,
          onChange: (event) => onChange(event.target.value),
        });
      return h('div', { style: styles.row }, [
        h('div', { key: 'label', style: styles.labelRow }, [
          h('span', { key: 'text' }, label),
          overridden
            ? h('span', { key: 'override', title: copy.overridden, style: { fontSize: '11px', opacity: 0.6, fontWeight: 400 } }, '•')
            : null,
        ]),
        h(React.Fragment, { key: 'control' }, control),
        help === undefined ? null : h('div', { key: 'help', style: styles.help }, help),
      ]);
    }

    function MimoVideoSettings(props) {
      if (props === null || typeof props !== 'object') {
        return h('div', { style: { padding: '16px', fontSize: '13px' } },
          'MiMo video: the settings section received no props.');
      }
      const form = props.form;
      const copy = props.copy ?? COPY.en;

      const snapshot = useSyncExternalStore(
        useCallback((listener) => (form === undefined ? () => {} : form.subscribe(listener)), [form]),
        useCallback(() => (form === undefined ? undefined : form.getSnapshot()), [form]),
      );

      const [draft, setDraft] = useState({});
      const [status, setStatus] = useState('idle');
      const [providers, setProviders] = useState([]);

      useEffect(() => {
        let cancelled = false;
        const remote = props.remote;
        if (remote?.llm?.listConfigurableProviders === undefined) return () => { cancelled = true; };

        // Read both the provider directory and the actual settings to distinguish
        // "configured" from "only in catalog". Only configured providers appear.
        Promise.all([
          remote.llm.listConfigurableProviders(),
          remote.settings?.describe?.() ?? Promise.resolve({ ok: false }),
        ]).then(([dirResp, settingsResp]) => {
          if (cancelled) return;
          if (dirResp === undefined || dirResp.ok !== true) return;

          // Build a set of provider ids that actually exist in the pi-ai settings
          const configuredIds = new Set();
          const providerProfiles = {};
          if (settingsResp?.ok === true) {
            for (const ns of (settingsResp.value?.namespaces ?? [])) {
              if (ns.ns === 'llm-pi-ai') {
                const provs = ns.value?.providers ?? {};
                for (const [id, profile] of Object.entries(provs)) {
                  configuredIds.add(id);
                  providerProfiles[id] = profile;
                }
              }
            }
          }

          setProviders((dirResp.value ?? [])
            .filter((entry) => {
              const id = String(entry?.provider ?? '');
              // Must be MiMo-related AND actually configured in settings
              return /xiaomi|mimo/i.test(id) && configuredIds.has(id);
            })
            .map((entry) => {
              const id = String(entry.provider);
              const profile = providerProfiles[id] ?? {};
              const hasKey = typeof profile.apiKeyEnv === 'string' && profile.apiKeyEnv !== '';
              return {
                id,
                label: String(entry.displayName ?? entry.provider),
                hasKey,
              };
            }));
        }, () => {});
        return () => { cancelled = true; };
      }, [props.remote]);

      const value = snapshot?.value;
      const selectedProvider = typeof value?.provider === 'string' ? value.provider : '';

      useEffect(() => { setDraft({}) }, [value]);

      const commit = useCallback(async (key, raw) => {
        if (form === undefined) return;
        const field = FIELDS.find((candidate) => candidate.key === key);
        let next = raw;
        if (field?.kind === 'number') {
          next = raw === '' ? undefined : Number(raw);
          if (next === undefined || !Number.isFinite(next)) { setStatus('idle'); return; }
        }
        setDraft((current) => ({ ...current, [key]: raw }));
        setStatus('saving');
        try {
          const accepted = next === '' || next === undefined
            ? await form.unset(key)
            : await form.set(key, next);
          setStatus(accepted ? 'saved' : 'failed');
        } catch {
          setStatus('failed');
        }
      }, [form]);

      if (snapshot === undefined || snapshot.status === 'loading') {
        return h('div', { style: styles.page }, h('p', { style: styles.muted }, copy.loading));
      }
      if (snapshot.status === 'unavailable') {
        return h('div', { style: styles.page }, h('p', { style: styles.muted }, copy.unavailable));
      }

      const user = snapshot.user !== null && typeof snapshot.user === 'object' ? snapshot.user : {};
      const disabled = snapshot.writable === false;

      return h('div', { style: styles.page }, [
        h('div', { key: 'head' }, [
          h('h2', { key: 'title', style: styles.title }, copy.title),
          h('p', { key: 'intro', style: styles.muted }, copy.intro),
        ]),
        h('div', { key: 'provider', style: styles.card }, [
          h('div', { key: 'label', style: styles.labelRow }, copy.providerLabel),
          providers.length === 0
            ? h('div', { key: 'none', style: styles.help }, copy.providerEmpty)
            : h('select', {
              key: 'select',
              style: styles.input,
              value: selectedProvider,
              disabled,
              onChange: (event) => { void commit('provider', event.target.value); },
            }, [
              ...providers.map((entry) => h('option', {
                key: entry.id,
                value: entry.id,
              }, entry.hasKey ? entry.label : `${entry.label} (${copy.noKey})`)),
            ]),
          h('div', { key: 'help', style: styles.help }, copy.providerHelp),
        ]),
        h('div', { key: 'form', style: styles.card }, [
          h('div', { key: 'label', style: styles.labelRow }, copy.recipe),
          ...FIELDS.filter((field) => field.advanced !== true).map((field) => h(FieldRow, {
            key: field.key, field, copy,
            value: draft[field.key] !== undefined ? draft[field.key] : value?.[field.key],
            disabled,
            overridden: Object.prototype.hasOwnProperty.call(user, field.key),
            onChange: (next) => { void commit(field.key, next); },
          })),
        ]),
        h('div', { key: 'adv', style: styles.card }, [
          h('div', { key: 'label', style: styles.labelRow }, copy.advanced),
          ...FIELDS.filter((field) => field.advanced === true).map((field) => h(FieldRow, {
            key: field.key, field, copy,
            value: draft[field.key] !== undefined ? draft[field.key] : value?.[field.key],
            disabled,
            overridden: Object.prototype.hasOwnProperty.call(user, field.key),
            onChange: (next) => { void commit(field.key, next); },
          })),
        ]),
        h('div', { key: 'footer', style: styles.actions }, [
          h('span', { key: 'status', style: styles.status }, status === 'saving'
            ? copy.saving : status === 'saved' ? copy.saved : status === 'failed' ? copy.failed : ''),
          disabled ? h('span', { key: 'ro', style: styles.status }, copy.readOnly) : null,
        ]),
      ]);
    }

    return {
      inject: ['slots', 'locale', 'remote', 'remote.credentials', 'remote.settings', 'remote.llm', 'configForms'],
      apply(ctx) {
        ctx.effect(
          () => ctx.locale.register('@vainhappy/dsh-mimo-video', { zh: COPY.zh, en: COPY.en }),
          'mimo-video: settings copy',
        );
        ctx.slots.inject('settings.section', () => ctx.slots.register({
          name: 'settings.section',
          id: 'mimo-video',
          order: 60,
          label: () => copyFor(ctx.locale.getSnapshot().active).nav,
          inject: () => ({
            form: pickForm(ctx),
            remote: ctx.remote,
            copy: copyFor(ctx.locale.getSnapshot().active),
          }),
        }, MimoVideoSettings));
      },
    };
  },
});