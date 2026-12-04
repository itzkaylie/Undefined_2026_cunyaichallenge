// AccessCUNY background service worker (Manifest V3)

chrome.runtime.onInstalled.addListener((details) => {
  console.log('AccessCUNY installed:', details.reason)
})

export {}
