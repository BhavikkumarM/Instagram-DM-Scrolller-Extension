/**
 * Popup Controller (v2.0)
 *
 * Simplified state machine: IDLE → RUNNING → DONE / STOPPED / ERROR
 *                                        ↕
 *                                      PAUSED
 *
 * Communication: popup sends directly to background which relays to
 * content script. Status replies flow back via onMessage.
 */

(() => {
  // ── DOM refs ──────────────────────────────────────────────────────────────
  const card       = document.getElementById('status-card');
  const statusText = document.getElementById('status-text');
  const statusSub  = document.getElementById('status-sub');
  const progressBar = document.getElementById('progress-bar');
  const progressTrack = document.getElementById('progress-track');
  const tipEl      = document.getElementById('tip');

  // Icon refs
  const iconIdle    = document.getElementById('icon-idle');
  const iconRunning = document.getElementById('icon-running');
  const iconDone    = document.getElementById('icon-done');
  const iconError   = document.getElementById('icon-error');
  const iconPaused  = document.getElementById('icon-paused');

  // Control groups
  const groupIdle    = document.getElementById('controls-idle');
  const groupRunning = document.getElementById('controls-running');
  const groupPaused  = document.getElementById('controls-paused');
  const groupDone    = document.getElementById('controls-done');

  // Buttons
  const btnStart       = document.getElementById('btn-start');
  const btnPause       = document.getElementById('btn-pause');
  const btnStop        = document.getElementById('btn-stop');
  const btnResume      = document.getElementById('btn-resume');
  const btnStopPaused  = document.getElementById('btn-stop-paused');
  const btnRestart     = document.getElementById('btn-restart');

  // ── State ─────────────────────────────────────────────────────────────────
  let appState = 'IDLE'; // IDLE | RUNNING | PAUSED | DONE | STOPPED | ERROR

  // ── UI Renderer ───────────────────────────────────────────────────────────
  const STATE_CLASSES = ['state-idle','state-running','state-done','state-error','state-paused','state-stopped'];

  function setIcon(name) {
    // name: 'idle' | 'running' | 'done' | 'error' | 'paused'
    [iconIdle, iconRunning, iconDone, iconError, iconPaused].forEach(el => el.classList.add('hidden'));
    const map = { idle: iconIdle, running: iconRunning, done: iconDone, error: iconError, paused: iconPaused };
    const target = map[name];
    if (target) target.classList.remove('hidden');
  }

  function setProgress(pct) {
    // pct: number 0–100, or null for indeterminate
    if (pct === null) {
      progressBar.classList.add('indeterminate');
      progressBar.style.width = '';
    } else {
      progressBar.classList.remove('indeterminate');
      progressBar.style.width = `${Math.min(100, Math.max(0, pct))}%`;
    }
  }

  function showGroup(name) {
    // name: 'idle' | 'running' | 'paused' | 'done'
    [groupIdle, groupRunning, groupPaused, groupDone].forEach(g => g.classList.add('hidden'));
    const map = { idle: groupIdle, running: groupRunning, paused: groupPaused, done: groupDone };
    const g = map[name];
    if (g) g.classList.remove('hidden');
  }

  function render(newState, mainText, subText, progress) {
    appState = newState;

    // Card class
    card.classList.remove(...STATE_CLASSES);
    card.classList.add(`state-${newState.toLowerCase()}`);

    // Text
    statusText.textContent = mainText;
    statusSub.textContent  = subText || '';

    // Progress
    setProgress(progress !== undefined ? progress : null);

    // Controls
    const groupMap = {
      IDLE:    'idle',
      RUNNING: 'running',
      PAUSED:  'paused',
      DONE:    'done',
      ERROR:   'done',
      STOPPED: 'done',
    };
    showGroup(groupMap[newState] || 'idle');

    // Icon
    const iconMap = {
      IDLE:    'idle',
      RUNNING: 'running',
      PAUSED:  'paused',
      DONE:    'done',
      ERROR:   'error',
      STOPPED: 'idle',
    };
    setIcon(iconMap[newState] || 'idle');

    // Tip
    const tipMap = {
      IDLE:    'Navigate to a DM conversation on Instagram, then click Start.',
      RUNNING: 'Extension is scrolling up to load older messages…',
      PAUSED:  'Scrolling is paused. Click Resume to continue.',
      DONE:    '🎉 All done! The first message is now highlighted.',
      ERROR:   'Refresh your Instagram tab and try again.',
      STOPPED: 'Scroll stopped. Click Scroll Again to restart.',
    };
    tipEl.textContent = tipMap[newState] || '';
  }

  // ── Send command to background → content script ───────────────────────────
  function sendCommand(action) {
    return new Promise((resolve) => {
      chrome.runtime.sendMessage({ action }, (response) => {
        if (chrome.runtime.lastError) {
          resolve({ ok: false, error: chrome.runtime.lastError.message });
        } else {
          resolve(response || { ok: true });
        }
      });
    });
  }

  // ── Verify we're on an Instagram DM tab ───────────────────────────────────
  async function checkInstagramDMTab() {
    return new Promise((resolve) => {
      chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
        if (!tabs || tabs.length === 0) {
          resolve({ ok: false, error: 'No active tab found.' });
        } else if (!tabs[0].url?.includes('instagram.com/direct/')) {
          resolve({ ok: false, error: 'Open an Instagram DM conversation first.' });
        } else {
          resolve({ ok: true });
        }
      });
    });
  }

  // ── Button handlers ───────────────────────────────────────────────────────
  async function handleStart() {
    const tabCheck = await checkInstagramDMTab();
    if (!tabCheck.ok) {
      render('ERROR', 'Wrong tab', tabCheck.error);
      return;
    }

    render('RUNNING', 'Starting…', 'Connecting to Instagram…', null);

    const resp = await sendCommand('START');
    if (!resp.ok) {
      render('ERROR', 'Connection failed', resp.error || 'Refresh Instagram and try again.');
    }
  }

  async function handlePause() {
    render('PAUSED', 'Paused', 'Click Resume to continue.', undefined);
    await sendCommand('PAUSE');
  }

  async function handleResume() {
    render('RUNNING', 'Resuming…', 'Loading older messages…', null);
    await sendCommand('RESUME');
  }

  async function handleStop() {
    render('STOPPED', 'Stopped', 'Click Scroll Again to restart.', 0);
    await sendCommand('STOP');
  }

  btnStart.addEventListener('click', handleStart);
  btnRestart.addEventListener('click', handleStart);
  btnPause.addEventListener('click', handlePause);
  btnResume.addEventListener('click', handleResume);
  btnStop.addEventListener('click', handleStop);
  btnStopPaused.addEventListener('click', handleStop);

  // ── Listen for status from content script (via background) ────────────────
  chrome.runtime.onMessage.addListener((msg) => {
    if (msg.type !== 'STATUS') return;

    const { status, message: text, progress } = msg;

    switch (status) {
      case 'RUNNING':
        render('RUNNING', 'Scrolling up…', text || '', progress ?? null);
        break;
      case 'PAUSED':
        render('PAUSED', 'Paused', text || '', undefined);
        break;
      case 'DONE':
        render('DONE', '✓ First message reached!', text || '', 100);
        break;
      case 'ERROR':
        render('ERROR', 'Something went wrong', text || '', 0);
        break;
      case 'STOPPED':
        render('STOPPED', 'Stopped', text || '', 0);
        break;
    }
  });

  // ── Init: ping content script to restore state if popup was closed ────────
  async function init() {
    render('IDLE', 'Ready to scroll', 'Open a DM conversation first', 0);

    const tabCheck = await checkInstagramDMTab();
    if (!tabCheck.ok) {
      // Not on DM page — show gentle hint
      render('IDLE', 'Ready to scroll', tabCheck.error, 0);
      return;
    }

    // Ping to check if already running
    const resp = await sendCommand('PING');
    if (resp?.ok && resp?.running) {
      if (resp.paused) {
        render('PAUSED', 'Paused', 'Extension is paused.', undefined);
      } else {
        render('RUNNING', 'Scrolling up…', 'Extension is running…', null);
      }
    }
  }

  document.addEventListener('DOMContentLoaded', init);
  // Also run immediately if DOM is already ready
  if (document.readyState !== 'loading') init();
})();
