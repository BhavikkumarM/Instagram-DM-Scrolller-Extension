let uiState = 'IDLE';

document.addEventListener('DOMContentLoaded', () => {
    const actionBtn = document.getElementById('action-btn');
    const pauseBtn = document.getElementById('pause-btn');
    const stopBtn = document.getElementById('stop-btn');
    const statusText = document.getElementById('status-text');
    const loadingDots = document.getElementById('loading-dots');

    function updateUI(state, message = '') {
        uiState = state;
        statusText.className = ''; // Reset classes

        if (state === 'IDLE') {
            actionBtn.style.display = 'block';
            actionBtn.textContent = 'Start Scrolling';
            pauseBtn.style.display = 'none';
            stopBtn.style.display = 'none';
            statusText.textContent = 'Ready';
            loadingDots.style.display = 'none';
        } 
        else if (state === 'RUNNING') {
            actionBtn.style.display = 'none';
            pauseBtn.style.display = 'block';
            pauseBtn.textContent = 'Pause';
            stopBtn.style.display = 'block';
            statusText.textContent = message || 'Scrolling...';
            loadingDots.style.display = 'flex';
        } 
        else if (state === 'PAUSED') {
            actionBtn.style.display = 'none';
            pauseBtn.style.display = 'block';
            pauseBtn.textContent = 'Resume';
            stopBtn.style.display = 'block';
            statusText.textContent = message || 'Paused.';
            statusText.classList.add('status-muted');
            loadingDots.style.display = 'none';
        }
        else if (state === 'DONE') {
            actionBtn.style.display = 'block';
            actionBtn.textContent = 'Start Scrolling';
            pauseBtn.style.display = 'none';
            stopBtn.style.display = 'none';
            statusText.textContent = '✓ ' + (message || 'First message reached!');
            statusText.classList.add('status-success');
            loadingDots.style.display = 'none';
        } 
        else if (state === 'ERROR') {
            actionBtn.style.display = 'block';
            actionBtn.textContent = 'Start Scrolling';
            pauseBtn.style.display = 'none';
            stopBtn.style.display = 'none';
            statusText.textContent = message || 'An error occurred';
            statusText.classList.add('status-error');
            loadingDots.style.display = 'none';
        } 
        else if (state === 'STOPPED') {
            actionBtn.style.display = 'block';
            actionBtn.textContent = 'Start Scrolling';
            pauseBtn.style.display = 'none';
            stopBtn.style.display = 'none';
            statusText.textContent = message || 'Stopped.';
            statusText.classList.add('status-muted');
            loadingDots.style.display = 'none';
        }
    }

    // Initialize UI
    updateUI('IDLE');

    actionBtn.addEventListener('click', () => {
        if (uiState === 'IDLE' || uiState === 'DONE' || uiState === 'ERROR' || uiState === 'STOPPED') {
            // Start action
            chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
                const currentTab = tabs[0];
                if (!currentTab || !currentTab.url.includes('instagram.com/direct/')) {
                    updateUI('ERROR', 'Please open an Instagram DM first.');
                    return;
                }
                
                // Send start message
                chrome.runtime.sendMessage({ action: 'start' }).catch(() => {});
                updateUI('RUNNING', 'Starting...');
            });
        }
    });

    pauseBtn.addEventListener('click', () => {
        if (uiState === 'RUNNING') {
            chrome.runtime.sendMessage({ action: 'pause' }).catch(() => {});
            updateUI('PAUSED', 'Pausing...');
        } else if (uiState === 'PAUSED') {
            chrome.runtime.sendMessage({ action: 'resume' }).catch(() => {});
            updateUI('RUNNING', 'Resuming...');
        }
    });

    stopBtn.addEventListener('click', () => {
        if (uiState === 'RUNNING' || uiState === 'PAUSED') {
            chrome.runtime.sendMessage({ action: 'stop' }).catch(() => {});
            updateUI('STOPPED', 'Stopping...');
        }
    });

    // Listen for status updates from background -> content script
    chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
        if (message.type === 'status') {
            if (message.status === 'progress') {
                updateUI('RUNNING', message.message);
            } else if (message.status === 'paused') {
                updateUI('PAUSED', message.message);
            } else if (message.status === 'done') {
                updateUI('DONE', message.message);
            } else if (message.status === 'error') {
                updateUI('ERROR', message.message);
            } else if (message.status === 'stopped') {
                updateUI('STOPPED', message.message);
            }
        }
    });
});
