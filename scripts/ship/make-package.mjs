// Prints the package.json that installs a cdh web ship bundle.
// Usage: node make-package.mjs <bundle dir holding npm/, npm-vendor/ and npm-native/> [output file]
//
// Pass the output file rather than redirecting into package.json: a shell redirect empties that
// file before node starts, and node refuses to start beside an empty package.json in its cwd.
//
// The bundle carries this file, so the installer always matches the tarballs beside it.
// A package that declares `os` or `cpu` (the native platform packages, dsh-cua-macos) goes in
// optionalDependencies: as a plain dependency npm treats it as mandatory and refuses the
// whole install with EBADPLATFORM on any other platform.
import { execFileSync } from 'node:child_process'
import { readdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'

const ship = resolve(process.argv[2] ?? '')
const dependencies = {}
const optionalDependencies = {}

for (const folder of ['npm', 'npm-vendor', 'npm-native']) {
  for (const file of readdirSync(`${ship}/${folder}`).filter(f => f.endsWith('.tgz') && !f.startsWith('.')).sort()) {
    const tarball = `${ship}/${folder}/${file}`
    const manifest = JSON.parse(execFileSync('tar', ['-xzOf', tarball, 'package/package.json'], { encoding: 'utf8' }))
    if (typeof manifest.name !== 'string') throw new Error(`make-package: ${file} has no package name`)
    const target = manifest.os || manifest.cpu ? optionalDependencies : dependencies
    target[manifest.name] = `file:${tarball}`
  }
}
if (!dependencies['@coder-harness/dsh']) throw new Error('make-package: no @coder-harness/dsh tarball in npm/')

const text = `${JSON.stringify({ name: 'cdh-web-install', version: '0.0.0', private: true, dependencies, optionalDependencies }, null, 2)}\n`
if (process.argv[3]) writeFileSync(process.argv[3], text)
else process.stdout.write(text)
