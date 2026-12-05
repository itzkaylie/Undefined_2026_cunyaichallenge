// First-time setup: Bob asks what's hard, and Gemini (or a simple fallback)
// recommends which tools to turn on. Styled to match the team's art (bobTheme).

import { useState } from 'react'
import { getRecommendation, type Recommendation } from '../shared/watsonxRecommend'
import { BOB_CSS } from './bobTheme'

interface OnboardingProps {
  onComplete: (rec: Recommendation) => void
  onSkip: () => void
}

// Motor first: that's who AccessiBob is built for. `need` is what's sent to the AI.
const CHOICES = [
  { key: 'motor', text: 'Using a mouse or keyboard is hard', need: 'limited mobility' },
  { key: 'vision', text: 'Seeing the screen is hard', need: 'vision difficulties' },
  { key: 'cognitive', text: 'Reading or focusing is hard', need: 'cognitive/reading difficulties' },
  { key: 'hearing', text: 'Hearing is hard', need: 'hearing difficulties' },
] as const

export default function Onboarding({ onComplete, onSkip }: OnboardingProps) {
  const [picked, setPicked] = useState<Record<string, boolean>>({})
  const [freeText, setFreeText] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function handleSubmit() {
    if (loading) return
    setError(null)
    setLoading(true)
    const categories = CHOICES.filter((c) => picked[c.key]).map((c) => c.need)
    const input = [categories.join(', '), freeText.trim()].filter(Boolean).join('. ')
    try {
      onComplete(await getRecommendation(input || 'general accessibility needs'))
    } catch {
      setError('Something went wrong. Try again, or skip setup.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="bob-screen">
      <style>{BOB_CSS}</style>
      <div className="bob-card">
        <img className="bob-head" src="/ui/bob-large.png" alt="" />
        <h1 className="bob-title">Hi! I'm Bob.</h1>
        <p className="bob-sub">Tell me what's hard for you, and I'll set myself up to help.</p>

        <div className="bob-choices" role="group" aria-label="What's hard for you? Pick all that apply">
          {CHOICES.map((c) => (
            <button
              key={c.key}
              type="button"
              className="bob-choice"
              aria-pressed={!!picked[c.key]}
              onClick={() => setPicked((p) => ({ ...p, [c.key]: !p[c.key] }))}
            >
              <span className="bob-box" aria-hidden="true">{picked[c.key] ? '✓' : ''}</span>
              {c.text}
            </button>
          ))}
        </div>

        <label className="bob-label" htmlFor="bob-more">Anything else? (optional)</label>
        <textarea
          id="bob-more"
          className="bob-text"
          placeholder="e.g. my hands shake, I get tired using a mouse…"
          value={freeText}
          onChange={(e) => setFreeText(e.target.value)}
        />

        {error && <p className="bob-error" role="alert">{error}</p>}

        {loading ? (
          <p className="bob-thinking" role="status"><img src="/ui/bob.png" alt="" /> Bob is thinking…</p>
        ) : (
          <button type="button" className="bob-go" onClick={handleSubmit}>
            <span aria-hidden="true">▶</span> Set me up
          </button>
        )}
        <button type="button" className="bob-skip" onClick={onSkip}>Skip for now</button>
      </div>
    </div>
  )
}
