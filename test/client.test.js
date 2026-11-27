/**
 * Static checks on the browser module.
 *
 * The Settings page cannot be rendered without a browser, so this locks the
 * properties that broke it twice: an identifier used but never bound (a blank
 * page), and a module id that does not match the package (HMR cannot address
 * it).
 */

import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, it } from 'node:test'

const clientPath = fileURLToPath(new URL('../src/client.js', import.meta.url))
const manifestPath = fileURLToPath(new URL('../package.json', import.meta.url))
const client = readFileSync(clientPath, 'utf8')
const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))

describe('browser module', () => {
  it('registers under the package name, so HMR can address it', () => {
    assert.match(client, new RegExp(`id:\\s*'${manifest.name.replace(/[/\\^$*+?.()|[\]{}]/g, '\\$&')}'`))
  })

  it('loads through the module loader contract', () => {
    assert.match(client, /window\.__ModuleLoader__\.load\(/)
    assert.match(client, /factory\(require\)/)
  })

  it('binds every identifier its component reads', () => {
    const start = client.indexOf('function MimoVideoSettings')
    assert.ok(start > 0, 'the section component must exist')
    const end = client.indexOf('return {', start)
    const body = client.slice(start, end)

    const bound = new Set()
    // Array and object destructuring, plain declarations, and arrow parameters.
    for (const match of body.matchAll(/\b(?:const|let|var)\s+\[([^\]]+)\]/g)) {
      for (const name of match[1].split(',')) bound.add(name.trim())
    }
    for (const match of body.matchAll(/\b(?:const|let|var)\s+\{([^}]+)\}/g)) {
      for (const name of match[1].split(',')) bound.add(name.split(':').pop().trim())
    }
    for (const match of body.matchAll(/\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=/g)) bound.add(match[1])
    for (const match of body.matchAll(/\(([^)]*)\)\s*=>/g)) {
      for (const name of match[1].split(',')) bound.add(name.trim().split(':').pop().trim())
    }

    // Identifiers the component uses as values; anything here that is not bound
    // throws at render time and blanks the section.
    for (const name of ['providers', 'setProviders', 'draft', 'credential', 'keyRefs', 'selectedProvider',
      'activeBaseURL', 'accounts', 'activeName', 'activeAccount']) {
      if (!new RegExp(`\\b${name}\\b`).test(body)) continue
      assert.ok(bound.has(name), `${name} is used but never bound in the component`)
    }
  })

  it('asks the Host for the Models providers it offers', () => {
    assert.match(client, /listConfigurableProviders/)
  })

  it('reads the settings form through the declared service', () => {
    assert.match(client, /configForms/)
    assert.match(client, /inject: \[[^\]]*'configForms'/)
  })
})
