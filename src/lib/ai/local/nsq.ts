// Next suggested questions: Claude ends a chat reply with a line "<<nsq>> q1 | q2 | q3", which the
// chat shows as tappable chips instead of text.

export const NSQ_MARKER = '<<nsq>>'

/** Splits a reply (complete or still streaming) into the text to show and its suggested questions. */
export function splitNsq(raw: string): { text: string; suggestions: string[] } {
  const at = raw.indexOf(NSQ_MARKER)
  if (at >= 0) {
    const suggestions = raw.slice(at + NSQ_MARKER.length).split('|')
      .map(q => q.trim().replace(/^[-*\d.\s]+/, '').slice(0, 120))
      .filter(Boolean)
      .slice(0, 3)
    return { text: raw.slice(0, at).trimEnd(), suggestions }
  }
  // Mid-stream the marker can arrive in pieces; hide a partial one at the end
  for (let k = NSQ_MARKER.length - 1; k > 0; k--) {
    if (raw.endsWith(NSQ_MARKER.slice(0, k))) return { text: raw.slice(0, -k).trimEnd(), suggestions: [] }
  }
  return { text: raw, suggestions: [] }
}
