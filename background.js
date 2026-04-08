chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (['start', 'stop', 'pause', 'resume'].includes(message.action)) {
    // Forward to content script in active tab
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      if (tabs.length > 0 && tabs[0].id) {
        chrome.tabs.sendMessage(tabs[0].id, message).catch((err) => {
            // Usually happens if the content script is missing
            chrome.runtime.sendMessage({ type: 'status', status: 'error', message: 'Extension connecting... Please refresh your Instagram page and try again.' }).catch(() => {});
        });
      }
    });
  }
  if (message.type === 'status') {
    // Broadcast to all extension views (popup)
    chrome.runtime.sendMessage(message).catch(() => {});
  }
});
