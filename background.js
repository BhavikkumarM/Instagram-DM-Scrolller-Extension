/**
 * Background Service Worker (v2.0)
 *
 * Responsibilities:
 * 1. Forward popup → content script messages via chrome.tabs.sendMessage
 * 2. Forward content script → popup status messages via chrome.runtime.sendMessage
 *
 * We use sendMessage with a callback so the popup gets a direct reply
 * when checking tab status (PING).
 */

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  // ── Content script → popup (status updates) ───────────────────────────────
  if (message.type === 'STATUS') {
    // Re-broadcast to all extension views (popup)
    chrome.runtime.sendMessage(message).catch(() => {});
    return false;
  }

  // ── Popup → content script (control commands) ─────────────────────────────
  const CONTROL_ACTIONS = ['START', 'STOP', 'PAUSE', 'RESUME', 'PING'];
  if (CONTROL_ACTIONS.includes(message.action)) {
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      if (!tabs || tabs.length === 0) {
        sendResponse({ ok: false, error: 'No active tab found.' });
        return;
      }

      const tab = tabs[0];
      if (!tab.url?.includes('instagram.com')) {
        sendResponse({ ok: false, error: 'Not on Instagram.' });
        return;
      }

      chrome.tabs.sendMessage(tab.id, message, (response) => {
        if (chrome.runtime.lastError) {
          // Content script likely not injected yet
          sendResponse({
            ok: false,
            error: 'Content script not ready. Please refresh your Instagram tab and try again.',
          });
        } else {
          sendResponse(response || { ok: true });
        }
      });
    });
    return true; // Keep the channel open for async sendResponse
  }
});
