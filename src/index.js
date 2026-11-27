/**
 * Entry point for the `mimo-video` DSH plugin: the Xiaomi MiMo video tool.
 *
 * The Loader resolves this module through the profile's package scope
 * (`@local/dsh-mimo-video` → `exports["."]`), which here is a link to this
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
 * @module @local/dsh-mimo-video
 */

/** Shared implementation: the tool, its schema, and the runtime binding. */
import { bind, apply, Config } from './runtime.js'


/**
 * Candidate anchors for the DSH installation's shared packages.
 * @returns package.json paths or module roots, in resolution order.
 */
function installAnchors() {
  const { createRequire } = process.getBuiltinModule('node:module')
  const { dirname, join, resolve } = process.getBuiltinModule('node:path')
  const anchors = []

  const fromEnv = process.env.DSH_INSTALL_DIR
  if (typeof fromEnv === 'string' && fromEnv !== '') {
    anchors.push(join(fromEnv, 'package.json'))
  }

  // The CLI's entry point lives at <install>/lib/bin.js, so walking up from it
  // lands on the package that also owns node_modules/@deepseek-ai/dsh-tools.
  try {
    const cli = createRequire(import.meta.url).resolve('@deepseek-ai/dsh/package.json')
    anchors.push(cli)
  } catch {
    // Not resolvable from the profile scope; the remaining anchors cover it.
  }

  // Layouts where the profile links the CLI package rather than hoisting it.
  for (const anchor of anchors) {
    anchors.push(resolve(dirname(anchor), '..', 'node_modules', '@deepseek-ai', 'dsh', 'package.json'))
  }
  anchors.push(resolve(dirname(process.execPath), '..', 'lib', 'node_modules', '@deepseek-ai', 'dsh', 'package.json'))
  return anchors
}

/**
 * Locate and import one shared package from the DSH installation.
 *
 * The shared packages are ES modules, so they are loaded with a dynamic
 * `import()` after `createRequire` only *locates* the file. Calling `require()`
 * on an ESM entry during plugin initialisation trips Node's
 * `ERR_REQUIRE_ESM_RACE_CONDITION`.
 * @param name - the shared package name to import.
 * @returns the module namespace.
 * @throws when no installation anchor can reach the package.
 */
async function loadShared(name) {
  const { createRequire } = process.getBuiltinModule('node:module')
  const { pathToFileURL } = process.getBuiltinModule('node:url')
  const anchors = installAnchors()
  const tried = []
  for (const anchor of anchors) {
    try {
      const file = createRequire(anchor).resolve(name)
      return await import(pathToFileURL(file).href)
    } catch (error) {
      tried.push(`${anchor}: ${String(error?.code ?? error)}`)
    }
  }
  throw new Error(
    `mimo-video: cannot resolve ${name} from the DSH installation; `
      + `tried ${tried.join('; ')}`,
  )
}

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