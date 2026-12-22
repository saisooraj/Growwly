// The small "PRO" tag beside the Growwly x Claude menu item (laptop only). Drawn in CSS so it
// follows the accent colour and dark mode, and needs no image or attribution.
export default function ProBadge({ style }: { style?: React.CSSProperties }) {
  return (
    <span
      aria-label="Pro"
      style={{
        display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
        fontSize: 9.5, fontWeight: 800, letterSpacing: '.08em', lineHeight: 1,
        padding: '3px 5px 2.5px', borderRadius: 5, flexShrink: 0,
        color: '#fff',
        background: 'linear-gradient(135deg, var(--brand-2), var(--brand))',
        boxShadow: '0 1px 4px -1px color-mix(in oklch, var(--brand) 60%, transparent)',
        ...style,
      }}
    >
      PRO
    </span>
  )
}
