import { Tabs, Tab, TabList, TabPanels, TabPanel, Header, HeaderName, Button } from '@carbon/react'
import { Settings } from '@carbon/icons-react'
import ReadingTab from './tabs/ReadingTab'
import VoiceTab from './tabs/VoiceTab'
import HandsFreeTab from './tabs/HandsFreeTab'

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
          <Tab>Hands-free</Tab>
          <Tab>Voice</Tab>
          <Tab>Reading</Tab>
        </TabList>
        <TabPanels>
          <TabPanel><HandsFreeTab /></TabPanel>
          <TabPanel><VoiceTab /></TabPanel>
          <TabPanel><ReadingTab /></TabPanel>
        </TabPanels>
      </Tabs>
    </div>
  )
}
