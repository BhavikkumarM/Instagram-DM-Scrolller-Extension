# IG DM Scroller 🚀

A modern, high-performance Chrome Extension (Manifest V3) that automatically scrolls an Instagram Direct Message (DM) conversation up to the very first message.

Built with an adaptive DOM observation and synthetic event-dispatching engine that reliably triggers Instagram's internal React `IntersectionObserver` to paginate and load past messages without stalling.

---

## ✨ Features

- **Automated Upward Scrolling**: Effortlessly navigates long conversation histories to reach the very first message.
- **Smart Intersection Triggering**: Uses synthetic scroll events to trigger Instagram's lazy-loading pagination mechanism.
- **Adaptive DOM Mutation Observer**: Adjusts speed to match network load times; avoids static wait penalties.
- **Loading State & Spinner Detection**: Detects active progress bars and SVG spinners to avoid premature termination while messages are still loading.
- **Instant Abort Control**: Built with `AbortController` signals to pause or stop scrolling instantly without trailing delays.
- **Target Message Visual Highlight**: Applies a glowing animated ring around the first message once reached.
- **Modern Dark UI**: Features a clean, state-reactive popup interface with progress tracking.

---

## 🛠️ Installation & Setup Guide

Since this is an unpacked developer extension, you can install it in Google Chrome or any Chromium-based browser (Brave, Edge, Opera, Vivaldi) in under a minute:

### Step 1: Clone or Download the Repository
Clone this repository to your local machine:
```bash
git clone <YOUR-REPOSITORY-URL>
cd ig-dm-scroller
```
*(Or download the repository ZIP file and extract it to a convenient folder).*

### Step 2: Open Extensions in Chrome
1. Open Google Chrome.
2. In the URL address bar, enter:
   ```text
   chrome://extensions/
   ```
   *(or click the three vertical dots menu at the top right > **Extensions** > **Manage Extensions**).*

### Step 3: Enable Developer Mode
- In the top right corner of the Extensions page, toggle the **Developer mode** switch to **ON**.

### Step 4: Load the Unpacked Extension
1. Click the **Load unpacked** button in the top left corner.
2. In the folder picker dialog, select the `ig-dm-scroller` project directory (the folder containing `manifest.json`).
3. Click **Select Folder**.
4. You will now see **IG DM Scroller** in your extensions list.

*(Optional Tip: Click the puzzle piece icon on your Chrome toolbar and pin **IG DM Scroller** for quick access).*

---

## 📖 How to Use

1. **Log in to Instagram**:
   - Go to [https://www.instagram.com](https://www.instagram.com) and log into your account.
2. **Open a Direct Message (DM)**:
   - Navigate to your Messages (`https://www.instagram.com/direct/t/...`) and click on the specific conversation you want to scroll through.
3. **Launch the Extension**:
   - Click the **IG DM Scroller** icon in your Chrome toolbar.
4. **Start Auto-Scrolling**:
   - Click the **Start Scrolling** button.
   - The status card will show active scrolling and display estimated progress.
5. **Pause or Stop at Any Time**:
   - Click **Pause** to hold your place, and **Resume** to continue.
   - Click **Stop** to immediately end the scrolling session.
6. **Reaching the Top**:
   - Once the very first message is reached and verified, the extension will celebrate with a completion notification and highlight the oldest message with a glowing border.

---

## 🏗️ Architecture & Technical Overview

- **Manifest Version**: 3
- **Background**: [background.js](file:///c:/Users/bhavi/Desktop/Project/ig-dm-scroller/background.js) service worker managing bi-directional communication between the popup and tab content scripts.
- **Content Script**: [content.js](file:///c:/Users/bhavi/Desktop/Project/ig-dm-scroller/content.js) handles:
  - 3-tier container detection (`role="grid"` -> semantic `aria-label` -> scrollable fallback score).
  - Synthetic event dispatching on both `element` and `window`.
  - DOM mutation tracking (`MutationObserver`).
  - Active loader/spinner detection.
- **Popup UI**: [popup/popup.html](file:///c:/Users/bhavi/Desktop/Project/ig-dm-scroller/popup/popup.html), [popup/popup.css](file:///c:/Users/bhavi/Desktop/Project/ig-dm-scroller/popup/popup.css), and [popup/popup.js](file:///c:/Users/bhavi/Desktop/Project/ig-dm-scroller/popup/popup.js) providing a unified state engine and connection verification.

For a detailed technical dive into the algorithms and root causes of previous pagination bugs, see [DOCUMENTATION.md](file:///c:/Users/bhavi/Desktop/Project/ig-dm-scroller/DOCUMENTATION.md).

---

## 📄 License

MIT License. Free for personal and educational use.
