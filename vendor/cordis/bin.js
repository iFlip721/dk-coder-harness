#!/usr/bin/env node

import { Context } from '@coder-harness/cordis'
import { pathToFileURL } from 'node:url'
import Loader from '@coder-harness/cordis-plugin-loader'

const ctx = new Context()
ctx.baseUrl = pathToFileURL(process.cwd()).href + '/'

await ctx.plugin(Loader)
await ctx.loader.create({
  name: '@coder-harness/cordis-plugin-include',
  config: {
    path: './cordis.yml',
  },
})
