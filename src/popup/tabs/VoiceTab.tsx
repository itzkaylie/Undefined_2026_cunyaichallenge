// VoiceTab — popup controls for voice commands and dictation.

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

        <CheatSheet title="What you can say" rows={COMMANDS} />
        {v.dictationEnabled && <CheatSheet title="While dictating" rows={DICTATION_TIPS} />}
      </Stack>
    </section>
  )
}
