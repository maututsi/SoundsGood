// Configura y compila el motor con MSVC sin tener que recordar los comandos de CMake.
//
//   node scripts/cmake.mjs build <target...>   configura (si hace falta) y compila
//   node scripts/cmake.mjs ctest               corre las pruebas de C++
//   node scripts/cmake.mjs copy-addon <dir>    copia soundsgood-addon.node a <dir>
//
// Variables de entorno:
//   SOUNDSGOOD_ENGINE_BUILD_DIR  carpeta de compilación (por defecto audio-engine/build)
//   SOUNDSGOOD_CMAKE             ruta de cmake.exe, si no se quiere usar la de Visual Studio

import { execFileSync, spawnSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const engine_dir = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const repo_dir = resolve(engine_dir, '..')
const build_dir = resolve(process.env.SOUNDSGOOD_ENGINE_BUILD_DIR ?? join(engine_dir, 'build'))
const config = 'Release'

function fail(message) {
    console.error(`\n✖ ${message}\n`)
    process.exit(1)
}

// Visual Studio trae su propio CMake, más nuevo que el de MinGW que suele estar en el PATH.
function find_visual_studio() {
    const vswhere = join(
        process.env['ProgramFiles(x86)'] ?? 'C:\\Program Files (x86)',
        'Microsoft Visual Studio', 'Installer', 'vswhere.exe'
    )
    if (!existsSync(vswhere))
        fail('No se encontró Visual Studio. Instálalo con la carga de trabajo "Desarrollo para el escritorio con C++".')

    const output = execFileSync(vswhere, [
        '-latest', '-format', 'json', '-utf8',
        '-requires', 'Microsoft.VisualStudio.Component.VC.Tools.x86.x64'
    ], { encoding: 'utf8' })

    const [install] = JSON.parse(output)
    if (!install)
        fail('Visual Studio no tiene las herramientas de C++. Agrega la carga de trabajo "Desarrollo para el escritorio con C++".')

    const generators = { 18: 'Visual Studio 18 2026', 17: 'Visual Studio 17 2022' }
    const major = Number(install.installationVersion.split('.')[0])
    const generator = generators[major]
    if (!generator)
        fail(`Versión de Visual Studio no soportada: ${install.installationVersion}. Usa Visual Studio 2022 o 2026.`)

    const cmake = process.env.SOUNDSGOOD_CMAKE ?? join(
        install.installationPath, 'Common7', 'IDE', 'CommonExtensions', 'Microsoft', 'CMake', 'CMake', 'bin', 'cmake.exe'
    )
    if (!existsSync(cmake))
        fail(`No se encontró CMake en ${cmake}. Instala el componente "Herramientas de CMake de C++" o define SOUNDSGOOD_CMAKE.`)

    return { cmake, generator }
}

function run(command, args) {
    const result = spawnSync(command, args, { stdio: 'inherit' })
    if (result.status !== 0)
        process.exit(result.status ?? 1)
}

function check_prerequisites() {
    if (!existsSync(join(engine_dir, 'external', 'JUCE', 'CMakeLists.txt')) ||
        !existsSync(join(engine_dir, 'external', 'Catch2', 'CMakeLists.txt')) ||
        !existsSync(join(engine_dir, 'external', 'SoundTouch', 'CMakeLists.txt')))
        fail('Faltan submódulos. Corre desde la raíz del repo: git submodule update --init --recursive')

    if (!existsSync(join(repo_dir, 'node_modules', 'node-addon-api')))
        fail('Falta node-addon-api. Corre npm install en la raíz del repo.')
}

function configure_if_needed({ cmake, generator }) {
    const cache = join(build_dir, 'CMakeCache.txt')

    if (existsSync(cache)) {
        const cached = readFileSync(cache, 'utf8').match(/^CMAKE_GENERATOR:INTERNAL=(.*)$/m)?.[1]?.trim()
        if (cached === generator)
            return
        fail(
            `La carpeta ${build_dir} se generó con "${cached}" y no se puede cambiar de compilador.\n` +
            '  Bórrala (es solo de compilación) y vuelve a correr este comando.'
        )
    }

    run(cmake, ['-S', engine_dir, '-B', build_dir, '-G', generator, '-A', 'x64'])
}

function build(targets) {
    if (targets.length === 0)
        fail('Indica qué compilar, p. ej.: node scripts/cmake.mjs build soundsgood-addon')

    check_prerequisites()
    const vs = find_visual_studio()
    configure_if_needed(vs)
    run(vs.cmake, ['--build', build_dir, '--config', config, '--parallel', '--target', ...targets])
}

function ctest() {
    const { cmake } = find_visual_studio()
    const ctest_exe = join(dirname(cmake), 'ctest.exe')
    run(ctest_exe, ['--test-dir', build_dir, '-C', config, '--output-on-failure'])
}

function copy_addon(destination) {
    if (!destination)
        fail('Indica la carpeta destino, p. ej.: node scripts/cmake.mjs copy-addon resources/engine')

    const source = join(build_dir, config, 'soundsgood-addon.node')
    if (!existsSync(source))
        fail(`No existe ${source}. Compila primero el target soundsgood-addon.`)

    const target_dir = resolve(process.cwd(), destination)
    mkdirSync(target_dir, { recursive: true })
    copyFileSync(source, join(target_dir, 'soundsgood-addon.node'))
    copyFileSync(join(build_dir, config, 'SoundTouchDLL.dll'), join(target_dir, 'SoundTouchDLL.dll'))
    copyFileSync(join(engine_dir, 'external', 'SoundTouch', 'COPYING.TXT'), join(target_dir, 'SoundTouch-LICENSE.txt'))
    console.log(`Addon copiado a ${join(target_dir, 'soundsgood-addon.node')}`)
}

const [command, ...args] = process.argv.slice(2)

switch (command) {
    case 'build': build(args); break
    case 'ctest': ctest(); break
    case 'copy-addon': copy_addon(args[0]); break
    default: fail('Uso: node scripts/cmake.mjs <build <target...> | ctest | copy-addon <dir>>')
}
