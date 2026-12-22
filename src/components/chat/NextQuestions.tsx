// Next suggested questions under the latest Claude reply, as chips to tap (see lib/ai/local/nsq).
export default function NextQuestions({ questions, onPick }: { questions: string[]; onPick: (text: string) => void }) {
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, paddingLeft: 4, marginTop: -4 }}>
      {questions.map(q => (
        <button
          key={q}
          onClick={() => onPick(q)}
          style={{
            padding: '7px 12px', borderRadius: 999, fontFamily: 'inherit',
            fontSize: 12.5, fontWeight: 500, color: 'var(--text-2)', textAlign: 'left',
            background: 'var(--surface)', border: '1px solid var(--border)',
            cursor: 'pointer', transition: 'background .12s, border-color .12s',
          }}
          onMouseEnter={e => { e.currentTarget.style.background = 'var(--surface-2)'; e.currentTarget.style.borderColor = 'var(--brand)' }}
          onMouseLeave={e => { e.currentTarget.style.background = 'var(--surface)'; e.currentTarget.style.borderColor = 'var(--border)' }}
        >
          {q}
        </button>
      ))}
    </div>
  )
}
