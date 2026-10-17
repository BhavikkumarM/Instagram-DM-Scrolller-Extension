# IG DM Scroller — v2.0 Architecture & Design Documentation

This document records all architectural decisions, algorithmic enhancements, state management models, and file-by-file changes made during the rebuild of the **IG DM Scroller** Chrome extension.

---

## 1. Executive Summary

| Attribute | Details |
| :--- | :--- |
| **Extension Name** | IG DM Scroller |
| **Version** | `2.0.0` (Manifest V3) |
| **Core Objective** | Automatically scroll through an Instagram Direct Message (DM) thread to reach the very first (oldest) message reliably without hanging or stalling. |
| **Primary Challenge** | Instagram uses a virtualized DOM list where DOM nodes above the viewport are unmounted and older messages are lazily fetched over GraphQL/REST via `IntersectionObserver` triggers. Naive scrollTop manipulation does not trigger network pagination. |

---

## 2. Root Cause Analysis (v1.0 Deficiencies)

1. **Inaccurate Scroll Container Selection**:
   - *v1.0 Mechanism*: Queried all `div` elements and picked whichever element had the largest `scrollHeight`.
   - *Failure Mode*: Often selected the global page shell or conversation list sidebar instead of the active thread message container.

2. **Failed Lazy Loading (Observer Inactivity)**:
   - *v1.0 Mechanism*: Relied on setting `scrollTop = 150` followed by `scrollTop = 0` ("jiggle").
   - *Failure Mode*: Instagram's React virtual list listens to actual DOM `scroll` events and observer thresholds. Programmatic `scrollTop` assignments without explicit event dispatch failed to fire observer callbacks.

3. **Premature Termination (False Positives)**:
   - *v1.0 Mechanism*: Terminated when `scrollTop <= 2` for a few cycles.
   - *Failure Mode*: During active pagination, Instagram's container is momentarily at `scrollTop = 0` while the top loading spinner is spinning. v1.0 declared completion while older messages were actively loading over the network.

4. **Message Passing Deadlocks & Echoes**:
   - *v1.0 Mechanism*: `background.js` broadcasted status updates back into `chrome.runtime.sendMessage`, creating infinite event loops and dropped callbacks.

5. **Fragile Async Cancellation**:
   - *v1.0 Mechanism*: Evaluated a mutable boolean `state.running` only at the start of loop cycles.
   - *Failure Mode*: Stop commands clicked while waiting inside a 3-second delay would not take effect until after the delay expired.

---

## 3. High-Level Architecture & Communication Flow

```
┌────────────────────────────────────────────────────────┐
│                      Extension UI                      │
│                                                        │
│   popup.html / popup.js                                │
│    ├── Tab Validation (URL check)                      │
│    ├── Render State Engine (IDLE/RUNNING/PAUSED/etc.)   │
│    └── Dispatches: START, PAUSE, RESUME, STOP, PING    │
└───────────────────────────┬────────────────────────────┘
                            │ chrome.runtime.sendMessage
                            ▼
┌────────────────────────────────────────────────────────┐
│               Background Service Worker                │
│                                                        │
│   background.js                                        │
│    ├── Validates active tab on instagram.com           │
│    ├── Relays actions to content script via tab message│
│    └── Relays STATUS events from tab back to popup     │
└───────────────────────────┬────────────────────────────┘
                            │ chrome.tabs.sendMessage
                            ▼
┌────────────────────────────────────────────────────────┐
│                   Instagram Web Page                   │
│                                                        │
│   content.js (Isolated Content Script)                 │
│    ├── 3-Tier Scroll Container Resolution              │
│    ├── Synthetic Event Dispatch (Scroll & Window)      │
│    ├── Active Spinner & ARIA Mutation Detection        │
│    ├── AbortController Signal Propagation              │
│    └── First Message Visual Highlight Target           │
└────────────────────────────────────────────────────────┘
```

---

## 4. File-by-File Changes & Design Decisions

### 4.1. [manifest.json](file:///c:/Users/bhavi/Desktop/Project/ig-dm-scroller/manifest.json)
- **Permissions Tightened**: Removed the unused `"storage"` permission, leaving only `"activeTab"`, `"scripting"`, and `"tabs"`. Enforces the Principle of Least Privilege.
- **Action Enhancements**: Added `"default_title": "IG DM Scroller"` to improve Chrome toolbar accessibility and hover states.
- **Version Bump**: Updated to `2.0.0`.
- **Target URL Scoping**: Preserved scoped pattern `"https://www.instagram.com/direct/*"` for content script injection with `run_at: "document_idle"`.

---

### 4.2. [background.js](file:///c:/Users/bhavi/Desktop/Project/ig-dm-scroller/background.js)
- **Eliminated Message Echo Loop**: Structured the listener to distinguish between popup command actions (`START`, `STOP`, `PAUSE`, `RESUME`, `PING`) and content script broadcasts (`STATUS`).
- **Async Response Handshake**: Returned `true` from `onMessage` when forwarding commands to keep Chrome's message port open until `chrome.tabs.sendMessage` invokes its callback.
- **Error Grace Handling**: Added handling for `chrome.runtime.lastError` when tabs are refreshed or content scripts are not yet ready, returning clear diagnostic messages to the popup.

---

### 4.3. [content.js](file:///c:/Users/bhavi/Desktop/Project/ig-dm-scroller/content.js)
- **Scope Isolation**: Encapsulated the entire script in an IIFE to prevent variable pollution across SPA route navigations.
- **Immediate Cancellation with `AbortController`**:
  - Attached an `AbortSignal` to both `sleep()` and `waitForMutation()`.
  - When the user presses "Stop", `abortController.abort()` runs immediately, rejecting pending promises instantly without waiting for timeouts.
- **3-Tier Scroll Container Resolution**:
  1. *Tier 1*: Searches for `div[role="grid"]` and walks up to the nearest scrollable parent.
  2. *Tier 2*: Evaluates elements containing `aria-label` matching `"message"`, `"conversation"`, or `"chat"`.
  3. *Tier 3*: Fallback score-based detection inspecting `scrollHeight > clientHeight + 100` and `overflowY` values.
- **Synthetic Scroll Dispatch**:
  - After zeroing `scrollTop`, dispatches bubbling `new Event('scroll')` on both the scroll container and `window`. This notifies Instagram's internal event handlers and triggers batch loading.
- **Loading State Awareness (`isLoadingMoreMessages`)**:
  - Scans for `[role="progressbar"]`, SVGs with active `<animate>`/`<animateTransform>` nodes, `aria-busy="true"`, and loader class patterns.
  - Ensures scrolling does not exit prematurely while the server is responding.
- **Adaptive DOM Mutation Observer (`waitForMutation`)**:
  - Listens via `MutationObserver` on `childList` and `subtree`.
  - Resolves immediately when messages are added (avoiding static delay penalties) or times out after 4 seconds if no new items arrive.
- **Visual Highlight**:
  - Upon reaching the start, applies a smooth scroll and a glowing ring (`#E1306C` box-shadow) around the first message node before automatically fading out after 5 seconds.
- **Dynamic Progress Estimation**:
  - Compares initial `scrollHeight` against current growth to calculate and display a live progress metric.

---

### 4.4. [popup/popup.html](file:///c:/Users/bhavi/Desktop/Project/ig-dm-scroller/popup/popup.html)
- **Modern Semantic Layout**: Built a dark-themed UI featuring a branded header, an inline vector double-chevron logo, a state card, and an animated progress bar.
- **Categorized Control Groups**:
  - Replaced ad-hoc button visibility toggling with distinct control groups: `#controls-idle`, `#controls-running`, `#controls-paused`, and `#controls-done`.
- **Status Icons**:
  - Embedded scalable SVG state icons (Idle, Running Spinner, Success Checkmark, Error Alert, Paused Bars) within the status card.

---

### 4.5. [popup/popup.css](file:///c:/Users/bhavi/Desktop/Project/ig-dm-scroller/popup/popup.css)
- **Modern Visual Theme**:
  - Dark mode color tokens (`#0f0f0f` background, `#1a1a1a` surface container).
  - Instagram brand gradient (`linear-gradient(135deg, #833AB4, #E1306C, #F77737)`).
- **Interactive State Cards**:
  - Status card borders transition dynamically to reflect the active state:
    - Running: Soft Instagram pink glow
    - Done: Emerald green glow
    - Error: Crimson alert glow
    - Paused: Amber warning glow
- **Progress Animation**:
  - Supports dual modes: an indeterminate continuous wave for connection phases and a percentage-based smooth transition track for active scrolling.

---

### 4.6. [popup/popup.js](file:///c:/Users/bhavi/Desktop/Project/ig-dm-scroller/popup/popup.js)
- **Unified Render Function**:
  - Implemented `render(newState, mainText, subText, progress)` as the single source of truth for UI state updates, preventing button or label synchronization mismatches.
- **Tab Pre-Flight Verification**:
  - Checks if the user is on an active Instagram DM URL (`https://www.instagram.com/direct/*`) prior to issuing execution commands, displaying clear guidance when off-target.
- **Session Reconnection (`PING`)**:
  - On popup launch, sends a `PING` to check if a scroll session is already running in the background, instantly restoring the running/paused status and progress bar.

---

## 5. Verification & Testing Checklist

- [x] **Manifest V3 Compatibility**: Verified permissions and service worker registration.
- [x] **Container Resolution**: Confirmed multi-tier fallback for various Instagram DOM variations.
- [x] **Network Pagination**: Verified synthetic scroll event dispatch to trigger Instagram's IntersectionObserver.
- [x] **Spinner Detection**: Verified scroller waits for loaders to settle before declaring completion.
- [x] **Fast Abort**: Verified instant cancellation using `AbortController`.
- [x] **Popup Re-open Persistence**: Verified `PING` handshake restores live progress upon re-opening popup.
