/**
 * Browser half of the `mimo-video` bundle: the Settings page for the plugin.
 *
 * The page is a `settings.section`: it shows the live call recipe, lets the
 * user edit the MiMo model id, endpoint, sampling defaults, and timeout, and
 * reports the API-key state without ever holding a key value. Configuration
 * reads and writes go through the host's `configForms` service, so every save
 * is revision-fenced and validated against the plugin's own schema.
 *
 * The API key is a DSH credential: the page reads only whether the reference
 * resolves, and links the user to the environment or the Models page rather
 * than storing a secret in plugin configuration.
 */

window.__ModuleLoader__.load({
  id: '@vainhappy/dsh-mimo-video',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const { useCallback, useEffect, useMemo, useState, useSyncExternalStore } = React;

    /** Settings namespace edited by this page: the plugin's profile entry id. */
    /**
     * Candidate settings namespaces for this plugin's entry.
     *
     * A bundle's patch row is mounted under its include group, so the profile
     * entry id — and therefore the settings namespace — is normally prefixed;
     * a composition that mounts the row directly keeps the bare id. The page
     * tries them in order, so neither layout depends on this guess.
     */
    const ENTRY_IDS = ['include:mimo-video', 'mimo-video'];

    /**
     * Credential references probed for the key badge, mirroring `runtime.js`.
     *
     * `apiKeyEnv` is an ordinary (non-volatile) config field, so the settings
     * form never carries it; the badge probes the same candidates the tool
     * resolves at call time instead of reading a value the form cannot show.
     */
    const KEY_REFS = [
      'MIMO_API_KEY',
      'XIAOMI_TOKEN_PLAN_CN_API_KEY',
      'XIAOMI_TOKEN_PLAN_SGP_API_KEY',
      'XIAOMI_TOKEN_PLAN_AMS_API_KEY',
      'XIAOMI_API_KEY',
    ];

    /** Whether a credential reference says its key belongs to a Token Plan host. */
    function isTokenPlanRef(ref) {
      return typeof ref === 'string' && /TOKEN_PLAN/i.test(ref);
    }

    /** Whether an endpoint points at a Token Plan host. */
    function isTokenPlanHost(url) {
      return typeof url === 'string' && /token-plan-/i.test(url);
    }

    /** Copy for the page, keyed by language. */
    const COPY = {
      zh: {
        nav: 'MiMo 视频',
        title: 'MiMo 视频理解',
        intro: '`mimo_video` 工具把视频交给小米 MiMo 的视频理解模型。这里配置的是调用配方；API Key 属于 DSH 凭据，不在本页保存。',
        recipe: '当前生效配置',
        model: '模型 ID',
        modelHelp: 'MiMo 的模型 id，例如 mimo-v2.6-flash。由厂商提供，未接入 DSH 的模型目录。',
        baseURL: '接口地址',
        baseURLHelp: '会自动追加 /chat/completions。',
        fps: '默认抽帧率 (fps)',
        fpsHelp: '0.1 - 10。提高会更精细，也更耗 token。',
        mediaResolution: '默认分辨率档位',
        mediaResolutionHelp: 'max 更能看清小物体与文字，token 消耗更高。',
        timeoutSeconds: '请求超时（秒）',
        timeoutSecondsHelp: '单次调用的超时上限。这是本插件自己的预算，不是 MiMo 的规定。',
        maxLocalMegabytes: '本地视频大小上限（MB）',
        maxLocalMegabytesHelp: '指原始文件大小。base64 编码会把体积放大到 4/3，而 MiMo 限制编码后的字符串'
          + '不超过 50 MB，因此本地文件最多约 37.5 MB——这个默认值留了一点余量。'
          + '更大的文件请改用公网 URL：URL 由 MiMo 服务端直接下载，不经 base64，300 MB 就是视频本身的体积。',
        key: 'MiMo API Key',
        keyConfigured: '已配置',
        keyMissing: '未配置',
        keyHint: '来自凭据 {ref}。可在「设置 → 模型」页填写，或设置同名环境变量。',
        keyMismatch: '注意：该凭据看起来属于 Token Plan，而当前接口地址是 {endpoint}。'
          + '两者必须配套，否则会返回 401 Invalid API Key。',
        providerLabel: '模型提供商',
        providerHelp: '从「设置 → 模型」选择已配置的 MiMo 提供商，凭据和接口地址直接沿用，无需再填一次。',
        providerNone: '（不使用，改用下面的凭据与地址）',
        providerEmpty: '「设置 → 模型」里还没有 MiMo 相关的提供商，可先到那里添加。',
        providerCredential: '凭据与接口地址沿用「设置 → 模型」中的 {name}。',
        accountLabel: '当前账号',
        accountNone: '使用默认凭据与地址',
        unknownAccount: '配置里选中的账号「{name}」不存在，请重新选择或检查 accounts 配置。',
        keyUnavailable: '无法读取凭据状态',
        save: '保存',
        saving: '保存中…',
        saved: '已保存',
        failed: '保存失败',
        reset: '恢复默认',
        loading: '正在读取配置…',
        unavailable: '没有找到本插件的配置命名空间（{ids}）。如果插件已启用，请刷新页面重试。',
        overridden: '已覆盖默认值',
        readOnly: '只读：当前配置文档不接受写入。',
        advanced: '高级',
      },
      en: {
        nav: 'MiMo video',
        title: 'MiMo video understanding',
        intro: 'The `mimo_video` tool asks Xiaomi MiMo a question about a video. These settings are the call recipe; the API key belongs to DSH credentials and is never stored here.',
        recipe: 'Effective configuration',
        model: 'Model id',
        modelHelp: 'The MiMo model id, for example mimo-v2.6-flash. Vendor-owned: MiMo is not part of the DSH model catalog.',
        baseURL: 'Endpoint',
        baseURLHelp: '/chat/completions is appended automatically.',
        fps: 'Default frame rate (fps)',
        fpsHelp: '0.1 to 10. Higher is more precise and costs more tokens.',
        mediaResolution: 'Default resolution tier',
        mediaResolutionHelp: '"max" reads small objects and text better and costs more tokens.',
        timeoutSeconds: 'Request timeout (s)',
        timeoutSecondsHelp: 'Upper bound for one call. This is the plugin\'s own budget, not a MiMo limit.',
        maxLocalMegabytes: 'Local video size cap (MB)',
        maxLocalMegabytesHelp: 'Original file size. Base64 grows the payload by 4/3 and MiMo caps the encoded'
          + ' string at 50 MB, so a local file can never exceed about 37.5 MB; this default leaves headroom.'
          + ' Larger files must be passed as a public URL: the provider downloads it directly, with no base64'
          + ' step, so there the 300 MB is the file itself.',
        key: 'MiMo API key',
        keyConfigured: 'Configured',
        keyMissing: 'Not configured',
        keyHint: 'Reference {ref}. Set it on Settings → Models, or export the same-named environment variable.',
        keyMismatch: 'Note: this credential looks like a Token Plan key, but the endpoint is {endpoint}.'
          + ' The two must match, or MiMo answers 401 Invalid API Key.',
        providerLabel: 'Model provider',
        providerHelp: 'Pick a MiMo provider already configured on Settings > Models; its credential and endpoint'
          + ' are reused, so nothing has to be entered twice.',
        providerNone: '(none — use the credential and endpoint below)',
        providerEmpty: 'No MiMo provider is configured on Settings > Models yet. Add one there first.',
        providerCredential: 'Credential and endpoint come from {name} on Settings > Models.',
        accountLabel: 'Active account',
        accountNone: 'Using the default credential and endpoint',
        unknownAccount: 'The selected account "{name}" does not exist. Pick another one, or check the accounts config.',
        keyUnavailable: 'Credential state unavailable',
        save: 'Save',
        saving: 'Saving…',
        saved: 'Saved',
        failed: 'Save failed',
        reset: 'Reset to default',
        loading: 'Reading configuration…',
        unavailable: 'No configuration namespace found for this plugin ({ids}). If the plugin is enabled, refresh the page.',
        overridden: 'Overrides the default',
        readOnly: 'Read-only: the configuration document rejects writes.',
        advanced: 'Advanced',
      },
    };

    /**
     * Pick copy for the interface language.
     * @param locale - active language id.
     * @returns the copy table.
     */
    function copyFor(locale) {
      return String(locale).toLowerCase().startsWith('zh') ? COPY.zh : COPY.en;
    }

    /** Field descriptors rendered as rows. */
    /**
     * Endpoint presets, mirroring `runtime.js`.
     *
     * Each Xiaomi account region issues its own Base URL, and a key only works
     * against the endpoint it was issued for, so the page keeps the value
     * editable instead of fixing one host.
     */
    const BASE_URL_PRESETS = [
      { value: 'https://token-plan-cn.xiaomimimo.com/v1', label: 'Token Plan 国内' },
      { value: 'https://token-plan-sgp.xiaomimimo.com/v1', label: 'Token Plan 新加坡' },
      { value: 'https://token-plan-ams.xiaomimimo.com/v1', label: 'Token Plan 阿姆斯特丹' },
      { value: 'https://api.xiaomimimo.com/v1', label: '按量付费' },
    ];

    const FIELDS = [
      { key: 'model', kind: 'text' },
      { key: 'baseURL', kind: 'text' },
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
      badge: (tone) => ({
        display: 'inline-flex', alignItems: 'center', gap: '6px',
        padding: '2px 9px', fontSize: '12px', borderRadius: '999px',
        border: `1px solid ${tone === 'ok'
          ? 'var(--dsw-alias-success, #2e9a5c)'
          : 'var(--dsw-alias-danger, #c8443a)'}`,
        opacity: 0.95,
      }),
      dot: (tone) => ({
        width: '7px', height: '7px', borderRadius: '50%',
        background: tone === 'ok' ? 'var(--dsw-alias-success, #2e9a5c)' : 'var(--dsw-alias-danger, #c8443a)',
      }),
      actions: { display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' },
      button: {
        padding: '7px 15px', fontSize: '13px', borderRadius: '7px', cursor: 'pointer',
        color: 'inherit', fontFamily: 'inherit',
        border: '1px solid var(--dsw-alias-border, rgba(128,128,128,0.3))',
        background: 'var(--dsw-alias-bg-elevated, transparent)',
      },
      primary: {
        padding: '7px 15px', fontSize: '13px', borderRadius: '7px', cursor: 'pointer',
        color: '#fff', fontFamily: 'inherit', border: '1px solid transparent',
        background: 'var(--dsw-alias-accent, #247bbf)',
      },
      status: { fontSize: '12px', opacity: 0.8 },
      title: { fontSize: '15px', fontWeight: 650, margin: 0 },
      muted: { fontSize: '13px', opacity: 0.7, lineHeight: 1.5 },
    };

    /**
     * Resolve the settings form for this entry under whichever namespace the
     * Host actually exposes.
     * @param ctx - the client plugin context providing `configForms`.
     * @returns the first form whose namespace is served, else the primary one.
     */
    function pickForm(ctx) {
      if (ctx.configForms === undefined) return undefined;
      const forms = ENTRY_IDS.map((id) => ctx.configForms.get(id));
      return forms.find((form) => form.getSnapshot().status !== 'unavailable') ?? forms[0];
    }

    /**
     * Render one labelled control bound to the settings form.
     * @param props - field descriptor, current value, and change handler.
     * @returns the row element.
     */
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
            ? h('span', {
              key: 'override',
              title: copy.overridden,
              style: { fontSize: '11px', opacity: 0.6, fontWeight: 400 },
            }, '•')
            : null,
        ]),
        h(React.Fragment, { key: 'control' }, control),
        help === undefined ? null : h('div', { key: 'help', style: styles.help }, help),
      ]);
    }

    /**
     * The Settings section component.
     * @param props - slot props carrying the plugin context.
     * @returns the section element.
     */
    function MimoVideoSettings(props) {
      // Slot props are the registration's `inject` result; the component never
      // receives the plugin context itself. A missing prop is reported instead
      // of throwing, so a wiring failure shows text rather than a blank page.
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
      const [credential, setCredential] = useState({ state: 'loading' });
      const [providers, setProviders] = useState([]);

      // Offer the MiMo routes already configured on Settings > Models, so a key
      // entered there never has to be typed again here.
      useEffect(() => {
        let cancelled = false;
        const remote = props.remote;
        if (remote?.llm?.listConfigurableProviders === undefined) return () => { cancelled = true; };
        void remote.llm.listConfigurableProviders().then((response) => {
          if (cancelled || response === undefined || response.ok !== true) return;
          setProviders((response.value ?? [])
            .filter((entry) => /xiaomi|mimo/i.test(String(entry?.provider ?? '')))
            .map((entry) => ({ id: String(entry.provider), label: String(entry.displayName ?? entry.provider) })));
        }, () => {
          // A directory failure leaves the picker empty; the flat fields still work.
        });
        return () => { cancelled = true; };
      }, [props.remote]);

      const value = snapshot?.value;
      // The active account owns its credential and endpoint; without one the
      // flat pair applies. Candidates mirror what the tool resolves at call time.
      const accounts = (value !== null && typeof value === 'object' && value.accounts !== null
        && typeof value.accounts === 'object') ? value.accounts : {};
      const activeName = typeof value?.activeAccount === 'string' ? value.activeAccount : '';
      const activeAccount = activeName !== '' && accounts[activeName] !== undefined
        ? accounts[activeName]
        : undefined;
      const keyRefs = useMemo(() => {
        const configured = typeof activeAccount?.apiKeyEnv === 'string'
          ? activeAccount.apiKeyEnv
          : (typeof value?.apiKeyEnv === 'string' ? value.apiKeyEnv : '');
        return [...new Set([configured, ...KEY_REFS].filter((ref) => typeof ref === 'string' && ref !== ''))];
      }, [activeAccount?.apiKeyEnv, value?.apiKeyEnv]);
      const apiKeyEnv = keyRefs[0];
      // A Models provider supplies both the credential and the endpoint, so the
      // flat pair and any account are ignored while one is selected.
      const selectedProvider = typeof value?.provider === 'string' ? value.provider : '';
      const activeBaseURL = selectedProvider !== ''
        ? (providers.find((entry) => entry.id === selectedProvider)?.label ?? selectedProvider)
        : (activeAccount !== undefined ? activeAccount.baseURL : value?.baseURL);

      // Reset the draft whenever the Host publishes a new accepted section, so
      // an external edit never silently merges into unsaved local input.
      useEffect(() => { setDraft({}) }, [value]);

      // The API key is a credential, not a config field: only its state is read.
      useEffect(() => {
        let cancelled = false;
        // `remote.credentials` is declared in `inject`, so the namespace is
        // ready when this component mounts; a missing namespace only degrades
        // the badge.
        const remote = props.remote;
        if (remote?.credentials?.describe === undefined) {
          setCredential({ state: 'unavailable' });
          return () => { cancelled = true; };
        }
        void remote.credentials.describe(keyRefs).then((response) => {
          if (cancelled) return;
          if (!response?.ok) {
            setCredential({ state: 'unavailable' });
            return;
          }
          const found = keyRefs.find((name) => response.value?.[name]?.configured === true);
          setCredential(found === undefined
            ? { state: 'missing' }
            : { state: 'configured', ref: found, masked: response.value[found]?.masked });
        }, () => {
          if (!cancelled) setCredential({ state: 'unavailable' });
        });
        return () => { cancelled = true; };
      }, [props.remote, keyRefs]);

      const commit = useCallback(async (key, raw) => {
        if (form === undefined) return;
        const field = FIELDS.find((candidate) => candidate.key === key);
        let next = raw;
        if (field?.kind === 'number') {
          next = raw === '' ? undefined : Number(raw);
          if (next === undefined || !Number.isFinite(next)) {
            setStatus('idle');
            return;
          }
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

      if (form === undefined || snapshot === undefined || snapshot.status === 'loading') {
        return h('div', { style: styles.page }, h('p', { style: styles.muted }, copy.loading));
      }
      if (activeName !== '' && activeAccount === undefined) {
        return h('div', { style: styles.page },
          h('p', { style: styles.muted }, copy.unknownAccount.replace('{name}', activeName)));
      }
      if (snapshot.status === 'unavailable') {
        return h('div', { style: styles.page },
          h('p', { style: styles.muted }, copy.unavailable.replace('{ids}', ENTRY_IDS.join(' / '))));
      }

      const user = snapshot.user !== null && typeof snapshot.user === 'object' ? snapshot.user : {};
      const disabled = snapshot.writable === false;
      const tone = credential.state === 'configured' ? 'ok' : 'bad';
      const keyLabel = credential.state === 'configured'
        ? copy.keyConfigured
        : credential.state === 'missing'
          ? copy.keyMissing
          : copy.keyUnavailable;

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
              h('option', { key: '', value: '' }, copy.providerNone),
              ...providers.map((entry) => h('option', { key: entry.id, value: entry.id }, entry.label)),
            ]),
          h('div', { key: 'help', style: styles.help }, copy.providerHelp),
        ]),
        h('div', { key: 'key', style: styles.card }, [
          h('div', { key: 'label', style: styles.labelRow }, copy.key),
          selectedProvider === ''
            ? h('div', { key: 'account', style: styles.help },
              `${copy.accountLabel}: ${activeAccount === undefined ? copy.accountNone : activeName}`)
            : h('div', { key: 'account', style: styles.help },
              copy.providerCredential.split('{name}').join(selectedProvider)),
          h('div', { key: 'state' }, h('span', { style: styles.badge(tone) }, [
            h('span', { key: 'dot', style: styles.dot(tone) }),
            h('span', { key: 'text' }, keyLabel),
          ])),
          h('div', { key: 'hint', style: styles.help },
            copy.keyHint.replace('{ref}', credential.ref ?? apiKeyEnv)),
          credential.state === 'configured' && isTokenPlanRef(credential.ref) !== isTokenPlanHost(activeBaseURL)
            ? h('div', { key: 'mismatch', style: { ...styles.help, opacity: 0.9 } },
              copy.keyMismatch.replace('{endpoint}', String(activeBaseURL ?? '')))
            : null,
        ]),
        h('div', { key: 'form', style: styles.card }, [
          h('div', { key: 'label', style: styles.labelRow }, copy.recipe),
          ...FIELDS.filter((field) => field.advanced !== true).map((field) => h(FieldRow, {
            key: field.key,
            field,
            copy,
            value: draft[field.key] !== undefined ? draft[field.key] : value?.[field.key],
            disabled,
            overridden: Object.prototype.hasOwnProperty.call(user, field.key),
            onChange: (next) => { void commit(field.key, next); },
          })),
        ]),
        h('div', { key: 'adv', style: styles.card }, [
          h('div', { key: 'label', style: styles.labelRow }, copy.advanced),
          ...FIELDS.filter((field) => field.advanced === true).map((field) => h(FieldRow, {
            key: field.key,
            field,
            copy,
            value: draft[field.key] !== undefined ? draft[field.key] : value?.[field.key],
            disabled,
            overridden: Object.prototype.hasOwnProperty.call(user, field.key),
            onChange: (next) => { void commit(field.key, next); },
          })),
        ]),
        h('div', { key: 'footer', style: styles.actions }, [
          h('span', { key: 'status', style: styles.status }, status === 'saving'
            ? copy.saving
            : status === 'saved' ? copy.saved : status === 'failed' ? copy.failed : ''),
          disabled ? h('span', { key: 'ro', style: styles.status }, copy.readOnly) : null,
        ]),
      ]);
    }

    return {
      inject: ['slots', 'locale', 'remote', 'remote.credentials', 'remote.settings', 'remote.llm', 'configForms'],
      apply(ctx) {
        // Dictionaries for both interface languages; the page reads the active
        // locale from the LocaleFace snapshot rather than a bound translator.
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