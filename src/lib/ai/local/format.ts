const tokens = (n: number) => (n >= 1000 ? `${(n / 1000).toFixed(n >= 10_000 ? 0 : 1)}k` : String(Math.max(0, Math.round(n))))

/** "in 3.2k · out 210 · ≈$0.012" — tokens and the API-price estimate (a Claude plan isn't billed per token) */
export function formatUsage(u: { inputTokens: number; outputTokens: number; costUsd: number }): string {
  return `in ${tokens(u.inputTokens)} · out ${tokens(u.outputTokens)} · ≈$${u.costUsd.toFixed(u.costUsd < 0.01 ? 4 : 3)}`
}
