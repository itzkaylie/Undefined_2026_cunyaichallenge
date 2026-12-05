// VoiceTab — popup controls for voice commands and dictation.

import { useEffect, useState } from 'react'
import { Toggle, Stack } from '@carbon/react'
import { usePreferences } from '../../shared/usePreferences'

const COMMANDS: [string, string][] = [
  ['"scroll down" / "scroll up"', 'Move the page'],
  ['"go to top" / "go to bottom"', 'Jump to the top or end'],
  ['"go back" / "go forward"', 'Browser history'],
  ['"click [name]"', 'Click a link or button by its name'],
  ['"go to cuny.edu"', 'Open a website'],
  ['"read page" / "stop reading"', 'Read aloud'],
  ['"help"', 'Show these commands on the page'],
]

const ASK_EXAMPLES: [string, string][] = [
  ['"Hey Bob, when is this due?"', 'Answers from the page'],
  ['"Hello, where are my grades?"', 'Finds it and offers to open it'],
  ['"what is this?"', 'About what your cursor or head is pointing at'],
  ['"yes" / "no"', 'Answer an offer (or use your click gesture)'],
  ['"repeat that"', 'Hear the last reply again'],
]

const DICTATION_TIPS: [string, string][] = [
  ['"period", "comma", "question mark"', 'Punctuation'],
  ['"new line"', 'Start a new line'],
  ['"stop dictation"', 'Leave the text box'],
]

function CheatSheet({ title, rows }: { title: string; rows: [string, string][] }) {
  return (
    <div>
      <h3 className="cds--label" style={{ marginBottom: '4px' }}>{title}</h3>
      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px' }}>
        <tbody>
          {rows.map(([say, does]) => (
            <tr key={say} style={{ borderTop: '1px solid #e0e0e0' }}>
              <td style={{ padding: '4px 8px 4px 0', fontWeight: 600, color: '#161616' }}>{say}</td>
              <td style={{ padding: '4px 0', color: '#525252' }}>{does}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export default function VoiceTab() {
  const [prefs, updatePrefs] = usePreferences()
  const v = prefs.voice
  const [hasKey, setHasKey] = useState(true)

  useEffect(() => {
    chrome.storage.local.get('geminiApiKey', ({ geminiApiKey }) => setHasKey(!!geminiApiKey))
  }, [])

  function setVoice(patch: Partial<typeof v>) {
    updatePrefs({ voice: { ...v, ...patch } })
  }

  return (
    <section style={{ padding: '16px' }}>
      <h2 className="cds--productive-heading-02" style={{ marginBottom: '8px' }}>
        Voice Navigation
      </h2>
      <p className="cds--body-short-01" style={{ marginBottom: '16px', color: '#525252' }}>
        The first time, Chrome will ask to use your microphone. Click <strong>Allow</strong>.
      </p>

      <Stack gap={5}>
        <Toggle
          id="voice-commands-toggle"
          labelText="Voice commands"
          toggled={v.commandsEnabled}
          onToggle={checked => setVoice({ commandsEnabled: checked })}
          size="sm"
        />
        <Toggle
          id="dictation-toggle"
          labelText="Dictation (speak to type in text boxes)"
          toggled={v.dictationEnabled}
          onToggle={checked => setVoice({ dictationEnabled: checked })}
          size="sm"
        />

        {v.commandsEnabled && (
          <>
            <Toggle
              id="talkback-toggle"
              labelText="Spoken replies (AccessiBob talks back)"
              toggled={v.talkBack !== false}
              onToggle={checked => setVoice({ talkBack: checked })}
              size="sm"
            />
            <Toggle
              id="ask-ai-toggle"
              labelText='Ask AccessiBob ("Hey Bob, …")'
              toggled={v.askAi !== false}
              onToggle={checked => setVoice({ askAi: checked })}
              size="sm"
            />
            {v.askAi !== false && !hasKey && (
              <p className="cds--body-short-01" style={{ color: '#a2191f', fontSize: '12px' }}>
                Questions need a Gemini key.{' '}
                <a href="#" onClick={e => { e.preventDefault(); chrome.runtime.openOptionsPage() }}>
                  Add it in Settings
                </a>
                .
              </p>
            )}
          </>
        )}

        <CheatSheet title="What you can say" rows={COMMANDS} />
        {v.commandsEnabled && v.askAi !== false && <CheatSheet title="Ask AccessiBob" rows={ASK_EXAMPLES} />}
        {v.dictationEnabled && <CheatSheet title="While dictating" rows={DICTATION_TIPS} />}
      </Stack>
    </section>
  )
}
