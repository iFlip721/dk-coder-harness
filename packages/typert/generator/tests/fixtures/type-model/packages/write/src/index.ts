import { Service } from '@coder-harness/cordis'

/** Service whose public annotations are intentionally absent. */
export class WritableService extends Service {
  value = 1

  echo(input = 'value') {
    return input
  }
}

declare module '@coder-harness/cordis' {
  interface Context {
    writable: WritableService
  }
}

export default WritableService
