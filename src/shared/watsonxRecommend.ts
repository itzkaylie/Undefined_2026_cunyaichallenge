import { DEFAULT_PREFERENCES, type UserPreferences } from './preferences'

export type Recommendation = UserPreferences & { summary: string }

/**
 * Checkbox-based fallback: map disability categories to relevant settings.
 * Used when the API key is absent or the watsonx call fails.
 */
function checkboxFallback(input: string): Recommendation {
  const lower = input.toLowerCase()
  const hasVision = lower.includes('vision') || lower.includes('visual') || lower.includes('sight')
  const hasHearing = lower.includes('hear') || lower.includes('deaf') || lower.includes('audio')
  const hasMotor = lower.includes('motor') || lower.includes('mobil') || lower.includes('hand') || lower.includes('movement')
  const hasCognitive = lower.includes('cognitive') || lower.includes('reading') || lower.includes('dyslexia') || lower.includes('focus') || lower.includes('attention')

  return {
    pointer: {
      ...DEFAULT_PREFERENCES.pointer,
      magnetEnabled: hasMotor,
    },
    reading: {
      ...DEFAULT_PREFERENCES.reading,
      ttsEnabled: hasVision || hasCognitive,
      contrast: hasVision ? 'high' : 'normal',
      fontSize: hasVision || hasCognitive ? 20 : 16,
      simplifyEnabled: hasCognitive,
    },
    voice: {
      commandsEnabled: hasMotor,
      dictationEnabled: hasMotor,
    },
    video: {
      captionsEnabled: hasHearing,
      transcriptEnabled: hasHearing,
      captionLanguage: 'en',
    },
    camera: {
      ...DEFAULT_PREFERENCES.camera,
      enabled: hasMotor,
    },
    summary: 'Settings selected based on your accessibility needs.',
  }
}

/**
 * Exchange a watsonx API key for an IAM bearer token.
 */
async function getIamToken(apiKey: string): Promise<string> {
  const response = await fetch('https://iam.cloud.ibm.com/identity/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ibm:params:oauth:grant-type:apikey',
      apikey: apiKey,
    }),
  })
  if (!response.ok) throw new Error(`IAM token exchange failed: ${response.status}`)
  const data = await response.json() as { access_token: string }
  return data.access_token
}

const WATSONX_PROMPT = (userInput: string) => `You are an accessibility assistant helping a CUNY student set up a browser extension called AccessiBob.
The student has described their accessibility needs as follows:
"${userInput}"

Based on this, return ONLY a valid JSON object (no explanation, no markdown) with the following structure:
{
  "pointer": { "magnetEnabled": boolean, "dwellClickEnabled": boolean },
  "reading": { "ttsEnabled": boolean, "fontSize": number (14-28), "contrast": "normal"|"high"|"dark", "simplifyEnabled": boolean },
  "voice": { "commandsEnabled": boolean, "dictationEnabled": boolean },
  "video": { "captionsEnabled": boolean, "transcriptEnabled": boolean },
  "camera": { "enabled": boolean },
  "summary": "One sentence explaining what you turned on and why."
}`

/**
 * Call watsonx.ai to generate a UserPreferences recommendation from the user's
 * free-text / checkbox description. Falls back to checkbox mapping on any error.
 */
export async function getRecommendation(input: string): Promise<Recommendation> {
  // Read the API key from local storage (never hardcoded)
  const { watsonxApiKey, watsonxProjectId } = await new Promise<{
    watsonxApiKey?: string
    watsonxProjectId?: string
  }>((resolve) => {
    chrome.storage.local.get(['watsonxApiKey', 'watsonxProjectId'], (items) => resolve(items))
  })

  if (!watsonxApiKey) {
    console.warn('AccessiBob: watsonxApiKey not set — using checkbox fallback')
    return checkboxFallback(input)
  }

  try {
    const token = await getIamToken(watsonxApiKey)

    const response = await fetch(
      'https://us-south.ml.cloud.ibm.com/ml/v1/text/generation?version=2023-05-29',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model_id: 'ibm/granite-13b-instruct-v2',
          project_id: watsonxProjectId ?? '',
          input: WATSONX_PROMPT(input),
          parameters: {
            decoding_method: 'greedy',
            max_new_tokens: 400,
            stop_sequences: ['}'],
          },
        }),
      }
    )

    if (!response.ok) throw new Error(`watsonx call failed: ${response.status}`)

    const data = await response.json() as {
      results?: Array<{ generated_text: string }>
    }
    const raw = (data.results?.[0]?.generated_text ?? '') + '}'
    // Strip any leading text before the first '{'
    const jsonStart = raw.indexOf('{')
    if (jsonStart === -1) throw new Error('No JSON in watsonx response')
    const parsed = JSON.parse(raw.slice(jsonStart)) as Partial<Recommendation>

    return {
      pointer: { ...DEFAULT_PREFERENCES.pointer, ...(parsed.pointer ?? {}) },
      reading: { ...DEFAULT_PREFERENCES.reading, ...(parsed.reading ?? {}) },
      voice: { ...DEFAULT_PREFERENCES.voice, ...(parsed.voice ?? {}) },
      video: { ...DEFAULT_PREFERENCES.video, ...(parsed.video ?? {}) },
      camera: { ...DEFAULT_PREFERENCES.camera, ...(parsed.camera ?? {}) },
      summary: parsed.summary ?? 'Settings recommended based on your description.',
    }
  } catch (err) {
    console.error('AccessiBob watsonx error — falling back to checkbox mapping:', err)
    return checkboxFallback(input)
  }
}
