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

AccessiBob's features:
- pointer.magnetEnabled: the cursor snaps to the nearest button/link (helps tremors, limited hand control, head pointers)
- pointer.dwellClickEnabled: resting on a button clicks it (for people who cannot click at all)
- camera.enabled: move the cursor by turning the head, click with a facial gesture
- voice.commandsEnabled / voice.dictationEnabled: control pages and type by speaking
- reading.*: read aloud, larger text, contrast, simplified page

Turn on only what helps this student. Return ONLY a valid JSON object (no explanation, no markdown) with this structure:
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
/** Pull the JSON object out of a model reply and merge it over the defaults. */
function parseRecommendation(raw: string): Recommendation {
  const jsonStart = raw.indexOf('{')
  const jsonEnd = raw.lastIndexOf('}')
  if (jsonStart === -1 || jsonEnd <= jsonStart) throw new Error('No JSON in AI response')
  const parsed = JSON.parse(raw.slice(jsonStart, jsonEnd + 1)) as Partial<Recommendation>
  return {
    pointer: { ...DEFAULT_PREFERENCES.pointer, ...(parsed.pointer ?? {}) },
    reading: { ...DEFAULT_PREFERENCES.reading, ...(parsed.reading ?? {}) },
    voice: { ...DEFAULT_PREFERENCES.voice, ...(parsed.voice ?? {}) },
    video: { ...DEFAULT_PREFERENCES.video, ...(parsed.video ?? {}) },
    camera: { ...DEFAULT_PREFERENCES.camera, ...(parsed.camera ?? {}) },
    summary: parsed.summary ?? 'Settings recommended based on your description.',
  }
}

// ─── Google Gemini ──────────────────────────────────────────────────────────

/**
 * Gemini models to try, in order. If Google retires one (or it isn't on your
 * free tier) the next one is tried automatically. Current names:
 * https://ai.google.dev/gemini-api/docs/models
 */
const GEMINI_MODELS = ['gemini-3.5-flash-lite', 'gemini-3.5-flash', 'gemini-2.5-flash']

async function geminiRecommendation(apiKey: string, input: string): Promise<Recommendation> {
  let lastError: unknown = null
  for (const model of GEMINI_MODELS) {
    try {
      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
          body: JSON.stringify({
            systemInstruction: {
              parts: [{ text: 'You configure accessibility settings. Reply with one JSON object only.' }],
            },
            contents: [{ role: 'user', parts: [{ text: WATSONX_PROMPT(input) }] }],
            generationConfig: { responseMimeType: 'application/json' },
          }),
        }
      )
      if (!response.ok) {
        const detail = await response.text()
        // Bad key: no point trying other models
        if (response.status === 400 && detail.includes('API_KEY_INVALID')) {
          throw new Error(`Gemini API key is invalid: ${detail}`)
        }
        lastError = new Error(`Gemini ${model} failed: ${response.status} ${detail}`)
        continue // model missing / not on free tier / rate-limited — try the next one
      }
      const data = (await response.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>
      }
      const raw = (data.candidates?.[0]?.content?.parts ?? []).map((p) => p.text ?? '').join('')
      const rec = parseRecommendation(raw)
      console.log(`AccessiBob: recommendation from Gemini (${model})`)
      return rec
    } catch (err) {
      if (err instanceof Error && err.message.startsWith('Gemini API key is invalid')) throw err
      lastError = err
    }
  }
  throw lastError ?? new Error('No Gemini model worked')
}

// ─── IBM watsonx (optional) ─────────────────────────────────────────────────

/** Change this if IBM retires the model: see "Supported foundation models" in the watsonx.ai docs. */
const WATSONX_MODEL_ID = 'ibm/granite-4-h-small'

export async function getRecommendation(input: string): Promise<Recommendation> {
  // Read the API key from local storage (never hardcoded)
  const { geminiApiKey, watsonxApiKey, watsonxProjectId } = await new Promise<{
    geminiApiKey?: string
    watsonxApiKey?: string
    watsonxProjectId?: string
  }>((resolve) => {
    chrome.storage.local.get(['geminiApiKey', 'watsonxApiKey', 'watsonxProjectId'], (items) => resolve(items))
  })

  // 1. Google Gemini
  if (geminiApiKey) {
    try {
      return await geminiRecommendation(geminiApiKey, input)
    } catch (err) {
      console.error('AccessiBob Gemini error — trying the next option:', err)
    }
  }

  // 2. IBM watsonx (optional) — 3. otherwise the checkbox rules
  if (!watsonxApiKey) {
    if (!geminiApiKey) console.info('AccessiBob: no AI key set — using checkbox rules')
    return checkboxFallback(input)
  }

  try {
    const token = await getIamToken(watsonxApiKey)

    // Chat API + a current Granite model. (The old text-generation API is
    // legacy and granite-13b-instruct-v2 has been withdrawn by IBM.)
    const response = await fetch(
      'https://us-south.ml.cloud.ibm.com/ml/v1/text/chat?version=2024-10-08',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          model_id: WATSONX_MODEL_ID,
          project_id: watsonxProjectId ?? '',
          messages: [
            {
              role: 'system',
              content: 'You configure accessibility settings. Reply with one JSON object only — no explanation, no markdown.',
            },
            { role: 'user', content: WATSONX_PROMPT(input) },
          ],
          max_tokens: 500,
          temperature: 0,
        }),
      }
    )

    if (!response.ok) {
      throw new Error(`watsonx call failed: ${response.status} ${await response.text()}`)
    }

    const data = await response.json() as {
      choices?: Array<{ message?: { content?: string } }>
    }
    const raw = data.choices?.[0]?.message?.content ?? ''
    return parseRecommendation(raw)
  } catch (err) {
    console.error('AccessiBob watsonx error — falling back to checkbox mapping:', err)
    return checkboxFallback(input)
  }
}
