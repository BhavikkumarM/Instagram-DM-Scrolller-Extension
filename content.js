// Global scrolling state
let state = { running: false, stopped: false, paused: false };

// Send status back to popup using chrome.runtime.sendMessage
function sendStatus(type, message) {
  chrome.runtime.sendMessage({ type: 'status', status: type, message }).catch(() => {});
}

// Listen for messages from popup via background
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.action === 'start') {
    if (!state.running) {
      state.paused = false;
      scrollToFirstMessage();
    }
  } else if (message.action === 'stop') {
    state.running = false;
    state.stopped = true;
    state.paused = false;
  } else if (message.action === 'pause') {
    if (state.running) {
      state.paused = true;
      sendStatus('paused', 'Paused.');
    }
  } else if (message.action === 'resume') {
    if (state.running && state.paused) {
      state.paused = false;
      sendStatus('progress', 'Resuming...');
    }
  }
});

function findScrollContainer() {
  const allDivs = document.querySelectorAll('div');
  let bestCandidate = null;
  let maxScrollHeight = 0;

  for (const div of allDivs) {
    const style = window.getComputedStyle(div);
    const overflowY = style.overflowY;
    const isScrollable = overflowY === 'scroll' || overflowY === 'auto' || overflowY === 'overlay';
    
    if (isScrollable && div.scrollHeight > div.clientHeight) {
      if (div.scrollHeight > maxScrollHeight) {
        maxScrollHeight = div.scrollHeight;
        bestCandidate = div;
      }
    }
  }
  
  if (bestCandidate) return bestCandidate;
  
  // Fallback if computed style fails
  for (const div of allDivs) {
    if (div.scrollHeight > window.innerHeight && div.children.length > 3 && typeof div.scrollTop !== 'undefined') {
      return div;
    }
  }
  return null;
}

function waitForDOMSettle(container) {
  return new Promise((resolve) => {
    let settleTimer = null;
    const MAX_WAIT = 3000;

    const observer = new MutationObserver(() => {
      clearTimeout(settleTimer);
      settleTimer = setTimeout(() => {
        observer.disconnect();
        resolve();
      }, 400);
    });

    observer.observe(container, {
      childList: true,
      subtree: true,
    });

    // Also set a hard maximum wait
    setTimeout(() => {
      observer.disconnect();
      resolve();
    }, MAX_WAIT);

    // If DOM doesn't mutate at all within 400ms, resolve immediately
    settleTimer = setTimeout(() => {
      observer.disconnect();
      resolve();
    }, 400);
  });
}

function highlightFirstMessage(container) {
  // Scroll to absolute top
  container.scrollTop = 0;

  // Find the first visible child element (oldest message)
  const firstChild = container.querySelector('div[role="row"]:first-child') 
    || container.firstElementChild;

  if (firstChild) {
    firstChild.style.transition = 'box-shadow 0.4s ease';
    firstChild.style.boxShadow = '0 0 0 3px #E1306C, 0 0 20px rgba(225,48,108,0.4)';
    firstChild.style.borderRadius = '12px';
    firstChild.scrollIntoView({ behavior: 'smooth', block: 'center' });

    // Remove highlight after 4 seconds
    setTimeout(() => {
      firstChild.style.boxShadow = '';
      firstChild.style.borderRadius = '';
    }, 4000);
  }
}

async function scrollToFirstMessage() {
  state.running = true;
  state.stopped = false;

  const initialContainer = findScrollContainer();
  if (!initialContainer) {
    sendStatus('error', 'Could not find DM message container. Make sure you are inside a DM conversation.');
    state.running = false;
    return;
  }
  
  // Fast check: are we already at the absolute top?
  if (initialContainer.scrollTop === 0) {
    highlightFirstMessage(initialContainer);
    sendStatus('done', 'Reached the first message!');
    state.running = false;
    return;
  }

  const SCROLL_STEP = 600;
  let previousScrollTop = null;
  let noChangeCount = 0;
  let retryCount = 0;

  while (state.running) {
    if (state.paused) {
      await new Promise(r => setTimeout(r, 500));
      continue;
    }

    try {
      // Re-query container each tick in case React re-rendered it
      const currentContainer = findScrollContainer();
      if (!currentContainer) {
          retryCount++;
          if (retryCount > 3) {
            sendStatus('error', 'Message container lost during scroll (DOM updated). Please restart.');
            state.running = false;
            break;
          }
          await new Promise(r => setTimeout(r, 500));
          continue;
      }
      retryCount = 0;

      const scrollTopBefore = currentContainer.scrollTop;

      // Scroll up
      currentContainer.scrollTop -= SCROLL_STEP;

      // Wait for DOM to settle (new messages injected by Instagram)
      await waitForDOMSettle(currentContainer);

      const scrollTopAfter = currentContainer.scrollTop;

      // Update progress in popup
      sendStatus('progress', `Scrolled... current position: ${Math.round(scrollTopAfter)}px`);

      // Check if we've reached the very top (no more scrolling possible)
      // Use <= 2 to account for fractional pixel scrolling issues
      if (scrollTopAfter <= 2 || scrollTopAfter === scrollTopBefore) {
        noChangeCount++;
        
        if (noChangeCount >= 6) {
          // Confirmed: we are at the absolute top after ~10 seconds of patience
          highlightFirstMessage(currentContainer);
          sendStatus('done', 'Reached the first message!');
          state.running = false;
          break;
        } else {
          sendStatus('progress', `Waiting for older messages... (Attempt ${noChangeCount}/6)`);
          
          // Jiggle the scrollbar down and up to force React IntersectionObservers to trigger
          currentContainer.scrollTop = 150;
          await new Promise(r => setTimeout(r, 150));
          currentContainer.scrollTop = 0;
          
          // Give the network 1.5 seconds to fetch data before the next loop tick
          await new Promise(r => setTimeout(r, 1500));
        }
      } else {
        noChangeCount = 0;
      }

      previousScrollTop = scrollTopAfter;
    } catch (e) {
      sendStatus('error', 'An error occurred while scrolling.');
      state.running = false;
      break;
    }
  }

  if (state.stopped) {
    sendStatus('stopped', 'Scrolling stopped by user.');
  }
}
