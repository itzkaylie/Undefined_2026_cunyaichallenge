import React, { useState } from 'react'
import {
  Checkbox,
  TextArea,
  Button,
  InlineLoading,
  InlineNotification,
} from '@carbon/react'
import { getRecommendation, type Recommendation } from '../shared/watsonxRecommend'

interface OnboardingProps {
  onComplete: (rec: Recommendation) => void
  onSkip: () => void
}

export default function Onboarding({ onComplete, onSkip }: OnboardingProps) {
  const [vision, setVision] = useState(false)
  const [hearing, setHearing] = useState(false)
  const [motor, setMotor] = useState(false)
  const [cognitive, setCognitive] = useState(false)
  const [freeText, setFreeText] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function handleSubmit() {
    setError(null)
    setLoading(true)

    const categories: string[] = []
    if (vision) categories.push('vision difficulties')
    if (hearing) categories.push('hearing difficulties')
    if (motor) categories.push('limited mobility')
    if (cognitive) categories.push('cognitive/reading difficulties')

    const input = [categories.join(', '), freeText.trim()].filter(Boolean).join('. ')
    const finalInput = input || 'general accessibility needs'

    try {
      const rec = await getRecommendation(finalInput)
      onComplete(rec)
    } catch {
      setError('Something went wrong. Please try again or skip setup.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div style={{ padding: '24px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
      <div>
        <h1 className="cds--productive-heading-03" style={{ color: '#003B71' }}>
          Welcome to AccessiBob
        </h1>
        <p className="cds--body-short-01" style={{ marginTop: '8px', color: '#57606a' }}>
          Tell us about your accessibility needs and we'll recommend settings for you.
        </p>
      </div>

      <fieldset style={{ border: 'none', padding: 0, margin: 0 }}>
        <legend className="cds--label" style={{ marginBottom: '8px', fontWeight: 600 }}>
          Which of these apply to you? (check all that apply)
        </legend>
        <Checkbox
          id="cb-vision"
          labelText="I have vision difficulties"
          checked={vision}
          onChange={(_e: React.ChangeEvent<HTMLInputElement>, { checked }: { checked: boolean }) => setVision(checked)}
        />
        <Checkbox
          id="cb-hearing"
          labelText="I have hearing difficulties"
          checked={hearing}
          onChange={(_e: React.ChangeEvent<HTMLInputElement>, { checked }: { checked: boolean }) => setHearing(checked)}
        />
        <Checkbox
          id="cb-motor"
          labelText="I have limited mobility"
          checked={motor}
          onChange={(_e: React.ChangeEvent<HTMLInputElement>, { checked }: { checked: boolean }) => setMotor(checked)}
        />
        <Checkbox
          id="cb-cognitive"
          labelText="I have cognitive/reading difficulties"
          checked={cognitive}
          onChange={(_e: React.ChangeEvent<HTMLInputElement>, { checked }: { checked: boolean }) => setCognitive(checked)}
        />
      </fieldset>

      <TextArea
        id="onboarding-freetext"
        labelText="Anything else you'd like to tell us? (optional)"
        placeholder="e.g. I use a screen reader, I find small text hard to read…"
        rows={3}
        value={freeText}
        onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => setFreeText(e.target.value)}
      />

      {error && (
        <InlineNotification
          kind="error"
          title="Error"
          subtitle={error}
          lowContrast
        />
      )}

      {loading ? (
        <InlineLoading description="Getting your recommendations…" />
      ) : (
        <Button onClick={handleSubmit} style={{ width: '100%' }}>
          Get my recommendations
        </Button>
      )}

      <button
        type="button"
        onClick={onSkip}
        style={{
          background: 'none',
          border: 'none',
          color: '#0f62fe',
          cursor: 'pointer',
          fontSize: '14px',
          padding: 0,
          textAlign: 'center',
        }}
      >
        Skip and configure manually
      </button>
    </div>
  )
}
