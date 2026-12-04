import '@carbon/react/index.scss'
import { Tabs, Tab, TabList, TabPanels, TabPanel, Header, HeaderName, Button } from '@carbon/react'
import { Settings } from '@carbon/icons-react'

function ReadingTab() {
  return (
    <section>
      <h2 className="cds--productive-heading-02">Reading &amp; Display</h2>
      <p className="cds--body-short-01" style={{ marginTop: '8px', color: '#57606a' }}>
        TTS, font, contrast, and summarisation controls coming soon.
      </p>
    </section>
  )
}

function VoiceTab() {
  return (
    <section>
      <h2 className="cds--productive-heading-02">Voice Navigation</h2>
      <p className="cds--body-short-01" style={{ marginTop: '8px', color: '#57606a' }}>
        Voice commands and dictation controls coming soon.
      </p>
    </section>
  )
}

function VideoTab() {
  return (
    <section>
      <h2 className="cds--productive-heading-02">Video Accessibility</h2>
      <p className="cds--body-short-01" style={{ marginTop: '8px', color: '#57606a' }}>
        Captions, transcripts, and ASL controls coming soon.
      </p>
    </section>
  )
}

function CameraTab() {
  return (
    <section>
      <h2 className="cds--productive-heading-02">Hands-Free Camera</h2>
      <p className="cds--body-short-01" style={{ marginTop: '8px', color: '#57606a' }}>
        Head pointer, blink-to-click, and on-screen keyboard coming soon.
      </p>
    </section>
  )
}

export default function Popup() {
  return (
    <div style={{ width: '360px', minHeight: '500px', display: 'flex', flexDirection: 'column' }}>
      <Header aria-label="AccessiBob">
        <HeaderName prefix="">AccessiBob</HeaderName>
        <Button
          hasIconOnly
          renderIcon={Settings}
          iconDescription="Settings"
          kind="ghost"
          size="sm"
          style={{ marginLeft: 'auto', color: '#fff' }}
          onClick={() => chrome.runtime.openOptionsPage()}
        />
      </Header>

      <Tabs>
        <TabList aria-label="Feature areas" contained>
          <Tab>Reading</Tab>
          <Tab>Voice</Tab>
          <Tab>Video</Tab>
          <Tab>Camera</Tab>
        </TabList>
        <TabPanels>
          <TabPanel><ReadingTab /></TabPanel>
          <TabPanel><VoiceTab /></TabPanel>
          <TabPanel><VideoTab /></TabPanel>
          <TabPanel><CameraTab /></TabPanel>
        </TabPanels>
      </Tabs>
    </div>
  )
}
