import { Tabs, Tab, TabList, TabPanels, TabPanel, Header, HeaderName, Button } from '@carbon/react'
import { Settings } from '@carbon/icons-react'
import ReadingTab from './tabs/ReadingTab'
import VoiceTab from './tabs/VoiceTab'
import HandsFreeTab from './tabs/HandsFreeTab'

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

export default function Popup() {
  return (
    <div style={{ width: '360px', minHeight: '500px', display: 'flex', flexDirection: 'column' }}>
      <Header aria-label="AccessiBob" style={{ position: 'relative' }}>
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
          <Tab>Hands-free</Tab>
          <Tab>Voice</Tab>
          <Tab>Reading</Tab>
          <Tab>Video</Tab>
        </TabList>
        <TabPanels>
          <TabPanel><HandsFreeTab /></TabPanel>
          <TabPanel><VoiceTab /></TabPanel>
          <TabPanel><ReadingTab /></TabPanel>
          <TabPanel><VideoTab /></TabPanel>
        </TabPanels>
      </Tabs>
    </div>
  )
}
