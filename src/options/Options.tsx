import React, { useState } from 'react'
import ReactDOM from 'react-dom/client'
import '@carbon/react/index.scss'
import { Button, TextInput, InlineNotification } from '@carbon/react'

function Options() {
  const [apiKey, setApiKey] = useState('')
  const [projectId, setProjectId] = useState('')
  const [saved, setSaved] = useState(false)
  const [redone, setRedone] = useState(false)

  // Load stored values on mount
  React.useEffect(() => {
    chrome.storage.local.get(['watsonxApiKey', 'watsonxProjectId'], (items) => {
      if (items['watsonxApiKey']) setApiKey(items['watsonxApiKey'] as string)
      if (items['watsonxProjectId']) setProjectId(items['watsonxProjectId'] as string)
    })
  }, [])

  function handleSaveKeys() {
    chrome.storage.local.set(
      { watsonxApiKey: apiKey, watsonxProjectId: projectId },
      () => setSaved(true)
    )
  }

  function handleRedoSetup() {
    chrome.storage.local.remove('onboardingComplete', () => {
      setRedone(true)
    })
  }

  return (
    <div style={{ maxWidth: '640px', margin: '2rem auto', padding: '0 1rem', fontFamily: '-apple-system, "Segoe UI", system-ui, sans-serif' }}>
      <h1 style={{ color: '#003B71', marginBottom: '8px' }}>AccessiBob Settings</h1>

      <section style={{ marginTop: '2rem' }}>
        <h2 style={{ marginBottom: '8px', fontSize: '1.1rem', color: '#1f2328' }}>IBM watsonx API</h2>
        <p style={{ color: '#57606a', marginBottom: '16px', fontSize: '14px' }}>
          Your API key is stored only on this device — never uploaded or synced.
        </p>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', maxWidth: '480px' }}>
          <TextInput
            id="watsonx-api-key"
            type="password"
            labelText="watsonx API key"
            helperText="Stored only on this device — never uploaded"
            value={apiKey}
            onChange={(e: React.ChangeEvent<HTMLInputElement>) => { setSaved(false); setApiKey(e.target.value) }}
          />
          <TextInput
            id="watsonx-project-id"
            type="text"
            labelText="watsonx Project ID"
            helperText="Found in your IBM Cloud watsonx.ai project settings"
            value={projectId}
            onChange={(e: React.ChangeEvent<HTMLInputElement>) => { setSaved(false); setProjectId(e.target.value) }}
          />
          <Button onClick={handleSaveKeys} kind="primary" size="md">
            Save API credentials
          </Button>
          {saved && (
            <InlineNotification
              kind="success"
              title="Saved"
              subtitle="API credentials stored on this device."
              lowContrast
            />
          )}
        </div>
      </section>

      <section style={{ marginTop: '2rem', borderTop: '1px solid #e5e7eb', paddingTop: '1.5rem' }}>
        <h2 style={{ marginBottom: '8px', fontSize: '1.1rem', color: '#1f2328' }}>Onboarding</h2>
        <p style={{ color: '#57606a', marginBottom: '16px', fontSize: '14px' }}>
          Re-run the accessibility setup wizard to update your recommended settings.
        </p>
        <Button kind="secondary" size="md" onClick={handleRedoSetup}>
          Redo setup
        </Button>
        {redone && (
          <p style={{ marginTop: '8px', color: '#198038', fontSize: '14px' }}>
            Done — open the extension popup to run setup again.
          </p>
        )}
      </section>
    </div>
  )
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <Options />
  </React.StrictMode>
)
