import { useState } from 'react'

type Tab = 'reading' | 'voice' | 'video' | 'camera'

const TABS: { id: Tab; label: string }[] = [
  { id: 'reading', label: 'Reading' },
  { id: 'voice', label: 'Voice' },
  { id: 'video', label: 'Video' },
  { id: 'camera', label: 'Camera' },
]

function ReadingTab() {
  return (
    <section aria-labelledby="tab-reading">
      <h2 id="tab-reading">Reading &amp; Display</h2>
      <p>TTS, font, contrast, and summarisation controls coming soon.</p>
    </section>
  )
}

function VoiceTab() {
  return (
    <section aria-labelledby="tab-voice">
      <h2 id="tab-voice">Voice Navigation</h2>
      <p>Voice commands and dictation controls coming soon.</p>
    </section>
  )
}

function VideoTab() {
  return (
    <section aria-labelledby="tab-video">
      <h2 id="tab-video">Video Accessibility</h2>
      <p>Captions, transcripts, and ASL controls coming soon.</p>
    </section>
  )
}

function CameraTab() {
  return (
    <section aria-labelledby="tab-camera">
      <h2 id="tab-camera">Hands-Free Camera</h2>
      <p>Head pointer, blink-to-click, and on-screen keyboard coming soon.</p>
    </section>
  )
}

const TAB_PANELS: Record<Tab, JSX.Element> = {
  reading: <ReadingTab />,
  voice: <VoiceTab />,
  video: <VideoTab />,
  camera: <CameraTab />,
}

export default function Popup() {
  const [activeTab, setActiveTab] = useState<Tab>('reading')

  return (
    <div style={styles.container}>
      {/* Header */}
      <header style={styles.header}>
        <span style={styles.logo}>AccessCUNY</span>
      </header>

      {/* Tab bar */}
      <nav role="tablist" aria-label="Feature areas" style={styles.tabList}>
        {TABS.map(({ id, label }) => (
          <button
            key={id}
            role="tab"
            id={`tab-btn-${id}`}
            aria-selected={activeTab === id}
            aria-controls={`tabpanel-${id}`}
            onClick={() => setActiveTab(id)}
            style={{
              ...styles.tab,
              ...(activeTab === id ? styles.tabActive : {}),
            }}
          >
            {label}
          </button>
        ))}
      </nav>

      {/* Tab panel */}
      <main
        id={`tabpanel-${activeTab}`}
        role="tabpanel"
        aria-labelledby={`tab-btn-${activeTab}`}
        style={styles.panel}
      >
        {TAB_PANELS[activeTab]}
      </main>

      {/* Footer */}
      <footer style={styles.footer}>
        <button
          style={styles.optionsBtn}
          onClick={() => chrome.runtime.openOptionsPage()}
        >
          Settings
        </button>
      </footer>
    </div>
  )
}

const styles: Record<string, React.CSSProperties> = {
  container: {
    display: 'flex',
    flexDirection: 'column',
    width: '360px',
    minHeight: '500px',
    fontFamily: '-apple-system, "Segoe UI", system-ui, sans-serif',
    fontSize: '14px',
    color: '#1f2328',
  },
  header: {
    backgroundColor: '#003B71',
    color: '#ffffff',
    padding: '12px 16px',
  },
  logo: {
    fontWeight: 700,
    fontSize: '16px',
    letterSpacing: '0.5px',
  },
  tabList: {
    display: 'flex',
    borderBottom: '2px solid #e5e7eb',
    backgroundColor: '#f7f8fa',
  },
  tab: {
    flex: 1,
    padding: '10px 4px',
    border: 'none',
    backgroundColor: 'transparent',
    cursor: 'pointer',
    fontSize: '13px',
    fontWeight: 500,
    color: '#57606a',
    borderBottom: '2px solid transparent',
    marginBottom: '-2px',
    outline: 'none',
  },
  tabActive: {
    color: '#003B71',
    borderBottomColor: '#003B71',
    backgroundColor: '#ffffff',
  },
  panel: {
    flex: 1,
    padding: '16px',
  },
  footer: {
    padding: '8px 16px',
    borderTop: '1px solid #e5e7eb',
    display: 'flex',
    justifyContent: 'flex-end',
  },
  optionsBtn: {
    background: 'none',
    border: '1px solid #003B71',
    color: '#003B71',
    padding: '4px 12px',
    borderRadius: '4px',
    cursor: 'pointer',
    fontSize: '12px',
  },
}
