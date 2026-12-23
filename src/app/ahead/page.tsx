import { redirect } from 'next/navigation'

// Ahead became Planning → Plans: old links (with ?view= / ?plan=) land on the same screen there
export default async function AheadPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const q = new URLSearchParams()
  for (const [k, v] of Object.entries(await searchParams)) if (typeof v === 'string') q.set(k, v)
  const s = q.toString()
  redirect(s ? `/planning/plans?${s}` : '/planning/plans')
}
