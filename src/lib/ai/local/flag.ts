// Claude-backed AI runs only from `next dev` on the owner's machine, through the Claude CLI.
// Both values are inlined at build time, so in a production build this is a constant `false`
// and every branch guarded by it is dropped.
export const LOCAL_AI =
  process.env.NODE_ENV === 'development' && process.env.NEXT_PUBLIC_AI_LOCAL === '1'
