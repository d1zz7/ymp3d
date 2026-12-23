import { defineConfig } from 'tsdown'

export default defineConfig({
    entry: ['src/index.ts'],
    format: ['esm', 'cjs'],
    target: 'node22',
    dts: true,
    // Keeps `const Ymp3 = require('ymp3d')` from 1.x working next to the named exports.
    footer: ({ format }) =>
        format === 'cjs' ? { js: 'module.exports = Object.assign(module.exports.default, module.exports);' } : {},
})
