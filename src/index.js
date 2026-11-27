/**
 * Entry point for the `mimo-video` DSH plugin: the Xiaomi MiMo video tool.
 *
 * The Loader resolves this module through the profile's package scope
 * (`@vainhappy/dsh-mimo-video` → `exports["."]`), which here is a link to this
 * workspace directory. That scope can reach the profile's own packages but not
 * the Host's shared `@deepseek-ai/dsh-tools`, so the tool kit is resolved from
 * the DSH installation instead — the same anchor the CLI itself boots from.
 *
 * Discovery order, most authoritative first:
 *
 * 1. `DSH_INSTALL_DIR`, exported by the CLI to every shell and plugin;
 * 2. the installation that owns this process, read from the running `dsh`
 *    executable's own module graph;
 * 3. the global-node_modules layout of the `dsh` binary on `PATH`.
 * @module @vainhappy/dsh-mimo-video
 */

/** Locates the Host's shared packages; see that module for the anchors. */
import { loadShared } from './shared.js'
/** Shared implementation: the tool, its schema, and the runtime binding. */
import { bind, apply, Config } from './runtime.js'

const toolKit = await loadShared('@deepseek-ai/dsh-tools')

/**
 * `runtime.js` must stay a STATIC import.
 *
 * HMR builds its reload graph from Node's static link table (`job.linked`), so
 * a dynamic `import()` of this file would hide the edge from HMR: editing
 * runtime.js would then never stop and restart this plugin, leaving `execute`
 * bound to the previous module. The schema is finished during runtime.js's own
 * evaluation, so it is ready for the Loader to capture right here.
 */
bind(toolKit)

export { apply, Config }
export const name = 'mimo-video'
/** The tool registry this plugin needs; credential and workspace services are optional. */
export const inject = ['tools']