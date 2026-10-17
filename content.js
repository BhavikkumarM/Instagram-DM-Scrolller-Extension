/**
 * IG DM Scroller - Content Script (v2.0)
 *
 * Core Strategy:
 * Instagram's DM thread is a virtualized list. Simply setting scrollTop = 0
 * is not enough — we must also dispatch synthetic scroll events so that
 * Instagram's React IntersectionObserver triggers and fetches older messages.
 *
 * Algorithm:
 * 1. Find the real scrollable message container (using role="grid" or the
 *    deepest overflow:auto div inside the known IG DM layout).
 * 2. In a loop: set scrollTop = 0, fire a "scroll" event, wait for new
 *    messages to be injected (DOM mutation), then check if the topmost
 *    message is truly the first (no more loading indicator above it).
 * 3. Stop when scrollTop stays at 0 AND no loading spinner is visible
 *    above the messages for a sustained period.
 */

(() => {
  // ─── State ────────────────────────────────────────────────────────────────
  let state = {
    running: false,
    paused: false,
    abortController: null,
  };

  // ─── Messaging ────────────────────────────────────────────────────────────
  function sendStatus(status, message, extra = {}) {
    chrome.runtime.sendMessage({ type: 'STATUS', status, message, ...extra }).catch(() => {});
  }

  // ─── Message listener (from popup via background) ─────────────────────────
  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg.action === 'START') {
      if (!state.running) {
        state.paused = false;
        runScroller();
      }
      sendResponse({ ok: true });
    } else if (msg.action === 'STOP') {
      stopScroller('Stopped by user.');
      sendResponse({ ok: true });
    } else if (msg.action === 'PAUSE') {
      if (state.running && !state.paused) {
        state.paused = true;
        sendStatus('PAUSED', 'Paused. Click Resume to continue.');
      }
      sendResponse({ ok: true });
    } else if (msg.action === 'RESUME') {
      if (state.running && state.paused) {
        state.paused = false;
        sendStatus('RUNNING', 'Resuming…');
      }
      sendResponse({ ok: true });
    } else if (msg.action === 'PING') {
      sendResponse({ ok: true, running: state.running, paused: state.paused });
    }
    return true; // keep channel open for sendResponse
  });

  // ─── Stop helper ──────────────────────────────────────────────────────────
  function stopScroller(reason = 'Stopped.') {
    state.running = false;
    state.paused = false;
    if (state.abortController) {
      state.abortController.abort();
      state.abortController = null;
    }
    sendStatus('STOPPED', reason);
  }

  // ─── Sleep with abort support ─────────────────────────────────────────────
  function sleep(ms, signal) {
    return new Promise((resolve, reject) => {
      if (signal?.aborted) return reject(new DOMException('Aborted', 'AbortError'));
      const id = setTimeout(resolve, ms);
      signal?.addEventListener('abort', () => { clearTimeout(id); reject(new DOMException('Aborted', 'AbortError')); }, { once: true });
    });
  }

  // ─── Wait for a DOM mutation on element ──────────────────────────────────
  function waitForMutation(element, timeoutMs = 4000, signal) {
    return new Promise((resolve) => {
      if (signal?.aborted) return resolve(false);

      let settled = false;
      const done = (mutated) => {
        if (settled) return;
        settled = true;
        observer.disconnect();
        clearTimeout(hard);
        resolve(mutated);
      };

      const observer = new MutationObserver(() => done(true));
      observer.observe(element, { childList: true, subtree: true });

      const hard = setTimeout(() => done(false), timeoutMs);

      signal?.addEventListener('abort', () => done(false), { once: true });
    });
  }

  // ─── Find the DM scroll container ─────────────────────────────────────────
  /**
   * Instagram renders DMs inside a `div[role="grid"]` or a `div` with
   * `overflow-y: hidden` wrapping a scrollable child. We try several
   * heuristics in priority order.
   */
  function findScrollContainer() {
    // Heuristic 1: Role="grid" used in newer IG DM layout
    const grid = document.querySelector('div[role="grid"]');
    if (grid) {
      // The grid itself may not scroll — look one level up or find scrollable ancestor
      const scrollable = findScrollableAncestorOrSelf(grid);
      if (scrollable) return scrollable;
    }

    // Heuristic 2: aria-label containing "conversation" or "messages"
    const ariaContainers = document.querySelectorAll('[aria-label]');
    for (const el of ariaContainers) {
      const label = el.getAttribute('aria-label')?.toLowerCase() || '';
      if ((label.includes('message') || label.includes('conversation') || label.includes('chat')) && el.scrollHeight > el.clientHeight) {
        const s = findScrollableAncestorOrSelf(el);
        if (s) return s;
      }
    }

    // Heuristic 3: Deepest overflow scrollable div with significant content
    return findLargestScrollable();
  }

  function findScrollableAncestorOrSelf(el) {
    let node = el;
    while (node && node !== document.body) {
      const style = window.getComputedStyle(node);
      const oy = style.overflowY;
      if ((oy === 'scroll' || oy === 'auto' || oy === 'overlay') && node.scrollHeight > node.clientHeight + 50) {
        return node;
      }
      node = node.parentElement;
    }
    return null;
  }

  function findLargestScrollable() {
    let best = null;
    let bestScore = 0;
    const divs = document.querySelectorAll('div');
    for (const div of divs) {
      const style = window.getComputedStyle(div);
      const oy = style.overflowY;
      const isScrollable = oy === 'scroll' || oy === 'auto' || oy === 'overlay';
      if (isScrollable && div.scrollHeight > div.clientHeight + 100) {
        // Score: prefer taller containers, but penalize full-page containers
        const score = div.scrollHeight - Math.abs(div.clientHeight - window.innerHeight);
        if (score > bestScore) {
          bestScore = score;
          best = div;
        }
      }
    }
    return best;
  }

  // ─── Check if a loading spinner exists at the top of the chat ─────────────
  /**
   * Instagram shows a circular progress spinner (role="progressbar" or a
   * specific SVG animation) while fetching older messages. If one exists
   * above the message list, we are NOT done yet.
   */
  function isLoadingMoreMessages(container) {
    // Check for role="progressbar" anywhere in the container
    if (container.querySelector('[role="progressbar"]')) return true;

    // Check for SVG animate elements (spinner)
    const svgs = container.querySelectorAll('svg animate, svg animateTransform');
    if (svgs.length > 0) return true;

    // Check for aria-busy
    if (container.getAttribute('aria-busy') === 'true') return true;

    // Check for common IG spinner class patterns
    const spinners = container.querySelectorAll('[class*="spin"], [class*="loading"], [class*="loader"]');
    if (spinners.length > 0) return true;

    return false;
  }

  // ─── Fire synthetic scroll to wake up IG's IntersectionObserver ──────────
  function fireScrollEvent(container) {
    container.dispatchEvent(new Event('scroll', { bubbles: true }));
    // Also dispatch on window — some IG builds listen here
    window.dispatchEvent(new Event('scroll', { bubbles: false }));
  }

  // ─── Highlight the first visible message ──────────────────────────────────
  function highlightFirstMessage(container) {
    container.scrollTop = 0;

    // Small timeout to let browser paint
    setTimeout(() => {
      // Try to find any message row/element at the very top
      const candidates = [
        container.querySelector('[role="row"]'),
        container.querySelector('[role="listitem"]'),
        container.querySelector('[data-scope="messages_table"] > div'),
        container.firstElementChild?.firstElementChild,
        container.firstElementChild,
      ];

      const firstEl = candidates.find(Boolean);
      if (!firstEl) return;

      firstEl.style.transition = 'box-shadow 0.5s ease, transform 0.3s ease';
      firstEl.style.boxShadow = '0 0 0 3px #E1306C, 0 0 24px rgba(225,48,108,0.5)';
      firstEl.style.borderRadius = '12px';
      firstEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });

      setTimeout(() => {
        firstEl.style.boxShadow = '';
        firstEl.style.borderRadius = '';
      }, 5000);
    }, 200);
  }

  // ─── Main Scroller ────────────────────────────────────────────────────────
  async function runScroller() {
    state.running = true;
    state.paused = false;
    state.abortController = new AbortController();
    const signal = state.abortController.signal;

    sendStatus('RUNNING', 'Finding message container…');

    // Small delay to let popup settle
    await sleep(400, signal).catch(() => {});
    if (!state.running) return;

    const container = findScrollContainer();
    if (!container) {
      sendStatus('ERROR', 'Could not find DM message container.\nMake sure you are inside a DM conversation, then try again.');
      state.running = false;
      return;
    }

    sendStatus('RUNNING', 'Starting scroll to top…', { progress: 0 });

    // Track the initial scrollHeight to estimate progress
    const initialScrollHeight = container.scrollHeight;
    let consecutiveNoChangeCount = 0;
    let consecutiveAtTopCount = 0;
    const MAX_NO_CHANGE = 8; // give up after ~8 sustained no-changes
    const MAX_AT_TOP = 5;    // confirmed done after 5 frames at scrollTop=0 + no spinner

    try {
      while (state.running) {
        // ── Pause gate ────────────────────────────────────────────────────
        while (state.paused && state.running) {
          await sleep(300, signal);
        }
        if (!state.running) break;

        const scrollTopBefore = container.scrollTop;

        // ── If already at top, check if loading spinner is gone ───────────
        if (scrollTopBefore <= 2) {
          if (!isLoadingMoreMessages(container)) {
            consecutiveAtTopCount++;
            if (consecutiveAtTopCount >= MAX_AT_TOP) {
              // Done!
              highlightFirstMessage(container);
              sendStatus('DONE', '🎉 Reached the very first message!', { progress: 100 });
              state.running = false;
              break;
            }
          } else {
            consecutiveAtTopCount = 0;
          }

          // We're at top but may still be loading — fire scroll events and wait
          sendStatus('RUNNING', 'Loading older messages… please wait.', { progress: estimateProgress(container, initialScrollHeight) });
          container.scrollTop = 0;
          fireScrollEvent(container);

          // Wait for mutation (new messages being injected)
          const mutated = await waitForMutation(container, 5000, signal);

          if (!mutated && !isLoadingMoreMessages(container)) {
            consecutiveNoChangeCount++;
            if (consecutiveNoChangeCount >= MAX_NO_CHANGE) {
              // Truly at the top with no spinner and no new messages — done
              highlightFirstMessage(container);
              sendStatus('DONE', '🎉 Reached the very first message!', { progress: 100 });
              state.running = false;
              break;
            }
          } else {
            consecutiveNoChangeCount = 0;
            consecutiveAtTopCount = 0;
          }
          // Small breathe before next iteration
          await sleep(300, signal);
          continue;
        }

        // ── Not yet at top — scroll up aggressively ───────────────────────
        consecutiveAtTopCount = 0;

        // Jump to top directly — Instagram's virtualizer should react
        container.scrollTop = 0;
        fireScrollEvent(container);

        const progress = estimateProgress(container, initialScrollHeight);
        sendStatus('RUNNING', `Scrolling… ${Math.round(progress)}% loaded`, { progress });

        // Wait for DOM to update (older messages injected)
        const mutated = await waitForMutation(container, 4000, signal);

        if (!mutated) {
          // No mutation — try a tiny nudge to re-trigger IntersectionObserver
          container.scrollTop = 1;
          await sleep(100, signal);
          container.scrollTop = 0;
          fireScrollEvent(container);
          await sleep(600, signal);
        } else {
          // Mutation happened — short breathe so React can commit
          await sleep(200, signal);
        }

        const scrollTopAfter = container.scrollTop;
        if (scrollTopAfter >= scrollTopBefore - 5) {
          // Scroll position didn't decrease — may be stuck
          consecutiveNoChangeCount++;
          if (consecutiveNoChangeCount >= MAX_NO_CHANGE) {
            if (!isLoadingMoreMessages(container)) {
              highlightFirstMessage(container);
              sendStatus('DONE', '🎉 Reached the very first message!', { progress: 100 });
              state.running = false;
              break;
            }
            // Still loading — reset counter and be patient
            consecutiveNoChangeCount = 0;
            await sleep(1500, signal);
          }
        } else {
          consecutiveNoChangeCount = 0;
        }
      }
    } catch (e) {
      if (e.name === 'AbortError') {
        // Stopped by user — already handled
        return;
      }
      sendStatus('ERROR', 'An unexpected error occurred. Please try again.');
      state.running = false;
    }
  }

  function estimateProgress(container, initialScrollHeight) {
    // As more messages load, scrollHeight grows.
    // We estimate how far through all messages we are by comparing
    // current scrollTop to current scrollHeight.
    const currentScrollHeight = container.scrollHeight;
    const growth = Math.max(0, currentScrollHeight - initialScrollHeight);
    // Progress goes from 0 → 100 as scrollHeight grows (older msgs loaded)
    // cap at 99 until truly done
    const est = Math.min(99, Math.round((growth / Math.max(1, currentScrollHeight)) * 100 + (initialScrollHeight > 0 ? 5 : 0)));
    return est;
  }
})();
