import React, { useEffect, useState } from 'react'
import ReactDOM from 'react-dom/client'
import '@carbon/react/index.scss'
import { PreferencesProvider } from '../shared/PreferencesContext'
import { hasCompletedOnboarding, markOnboardingComplete } from '../shared/onboarding'
import Popup from './popup'
import Home from './Home'
import Onboarding from './Onboarding'
import Recommendation from './Recommendation'
import { type Recommendation as RecommendationType } from '../shared/watsonxRecommend'

type Screen = 'loading' | 'onboarding' | 'recommendation' | 'main' | 'settings'

function App() {
  const [screen, setScreen] = useState<Screen>('loading')
  const [recommendation, setRecommendation] = useState<RecommendationType | null>(null)

  useEffect(() => {
    hasCompletedOnboarding().then((done) => {
      setScreen(done ? 'main' : 'onboarding')
    })
  }, [])

  if (screen === 'loading') {
    return null
  }

  if (screen === 'onboarding') {
    return (
      <Onboarding
        onComplete={(rec) => {
          setRecommendation(rec)
          setScreen('recommendation')
        }}
        onSkip={() => { void markOnboardingComplete(); setScreen('main') }}
      />
    )
  }

  if (screen === 'recommendation' && recommendation) {
    return (
      <Recommendation
        recommendation={recommendation}
        onDone={() => setScreen('main')}
      />
    )
  }

  return (
    <PreferencesProvider>
      {screen === 'settings'
        ? <Popup onBack={() => setScreen('main')} />
        : <Home onMoreSettings={() => setScreen('settings')} />}
    </PreferencesProvider>
  )
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
)
