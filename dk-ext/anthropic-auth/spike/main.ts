// Task 2 Feasibility Spike
// This file documents the questions to answer and expected outcomes.

// Q1: does the browser half load?
// Q2: how does the browser call the Host?
// Q3: which credential wins?
// Q4: where does the slot render?

export function runSpike() {
  console.log('Task 2 Feasibility Spike');
  console.log('========================\n');

  console.log('Q1: does the browser half load?');
  console.log('  Start: pnpm cdh web --patch apps/web/tests/pin-browse-picker.overlay.yml --patch dk-ext/.overlay.yml');
  console.log('  Check: whether a client half that registers settings.models.provider-card for key anthropic');
  console.log('         (rendering "dk spike") appears on the Anthropic card.');
  console.log('  If absolute-path row gets no half, try:');
  console.log('    (a) pnpm cdh plugin --profile web add <path-to-dk-ext/anthropic-auth>');
  console.log('    (b) a file: dependency in the profile');
  console.log('  Record: which form works and the exact overlay or profile step.');
  console.log('          Also check whether repeated --patch flags compose.\n');

  console.log('Q2: how does the browser call the Host?');
  console.log('  Try, in order:');
  console.log('    (a) plugin\'s own Remote namespace mounted from client half through ctx.remote.$mount()');
  console.log('        generated the way packages/api/remotes consumes <pkg>/remote');
  console.log('    (b) gateway route registered by Host half');
  console.log('  Pick: the first that works from outside the root workspace.');
  console.log('  Must: carry a server-to-browser event stream for sign-in notices and prompts.');
  console.log('  Record: the exact registration calls.\n');

  console.log('Q3: which credential wins?');
  console.log('  Measure the anthropic route\'s auth in three cases, with a stored sign-in present:');
  console.log('    1. No key anywhere');
  console.log('    2. ANTHROPIC_API_KEY stored in the credential file');
  console.log('    3. ANTHROPIC_API_KEY only in shell environment (no apiKeyEnv on the row)');
  console.log('  Use: pnpm cdh --profile headless with a one-line task.');
  console.log('  Inspect: outgoing auth header through dsh-llm-pi-ai request logging or the inspector.');
  console.log('  Do not: log secret values; record only which source was used.\n');

  console.log('Q4: where does the slot render?');
  console.log('  Screenshot: position on the saved Anthropic card and on the draft card.');
  console.log('  Expected: inside the card (not inline beside Provider <select>).\n');

  console.log('Stop rule: if Q1 or Q2 has no working answer without editing upstream files, stop.');
  console.log('           Report to the owner with the evidence; every remaining route needs an upstream change.');
}

runSpike();
