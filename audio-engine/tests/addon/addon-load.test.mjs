// Verifica que el addon cargue tanto en Node como dentro del ejecutable de Electron.
//
// Uso (desde audio-engine/):  npm test
// Busca <carpeta de compilación>/Release/soundsgood-addon.node, igual que
// scripts/cmake.mjs (SOUNDSGOOD_ENGINE_BUILD_DIR o audio-engine/build).
// SOUNDSGOOD_ADDON permite indicar directamente otro archivo.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const engine_dir = resolve(here, '..', '..')
const editor_dir = resolve(engine_dir, '..', 'editor')

const build_dir = process.env.SOUNDSGOOD_ENGINE_BUILD_DIR ?? resolve(engine_dir, 'build')
const addon_path = resolve(
    process.env.SOUNDSGOOD_ADDON ?? resolve(build_dir, 'Release', 'soundsgood-addon.node')
)

// La versión del motor sale de project(... VERSION x.y.z) en CMakeLists.txt.
const expected_engine_version = readFileSync(resolve(engine_dir, 'CMakeLists.txt'), 'utf8')
    .match(/project\(\s*\S+\s+VERSION\s+([\d.]+)/)[1]

const load_script = `
    const addon = require(${JSON.stringify(addon_path)});
    process.stdout.write(JSON.stringify(addon.getVersion()));
`

function check_version(version) {
    assert.equal(version.engine, expected_engine_version)
    assert.match(version.juce, /^JUCE v\d+\.\d+\.\d+$/)
}

test('el addon compilado existe', () => {
    assert.ok(existsSync(addon_path), `No se encontró el addon en ${addon_path}. Compílalo primero.`)
})

test('el addon carga en Node y regresa la versión del motor', () => {
    const require = createRequire(import.meta.url)
    check_version(require(addon_path).getVersion())
})

test('el addon carga dentro de electron.exe y regresa la versión del motor', () => {
    // Al requerir el paquete "electron" desde Node se obtiene la ruta del ejecutable.
    const electron_path = createRequire(resolve(editor_dir, 'package.json'))('electron')
    assert.ok(existsSync(electron_path), `No se encontró Electron en ${electron_path}. Corre npm install en editor/.`)

    // ELECTRON_RUN_AS_NODE hace que Electron ejecute el script como Node, pero el
    // proceso sigue siendo electron.exe: si el addon dependiera de "node.exe",
    // aquí fallaría con "The specified module could not be found".
    const output = execFileSync(electron_path, ['-e', load_script], {
        env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
        encoding: 'utf8'
    })

    check_version(JSON.parse(output))
})
