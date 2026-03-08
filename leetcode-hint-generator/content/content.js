// ============================================================
// content.js — Content Script
// 1. Responds to GET_PROBLEM_TITLE from popup
// 2. Watches for successful LeetCode submissions and reports them
// ============================================================

// ── Problem Title ────────────────────────────────────────────

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.type === "GET_PROBLEM_TITLE") {
    const title = document.title
      .replace(" - LeetCode", "")
      .trim();
    sendResponse({ title });
  }
});

// ── Submission Detection ─────────────────────────────────────
// LeetCode renders the result ("Accepted", "Wrong Answer" etc.)
// dynamically into the DOM. We use a MutationObserver to watch
// for an element whose trimmed text is exactly "Accepted".
// A guard flag prevents duplicate messages on DOM re-renders.

let lastReportedSubmission = null;

function getProblemTitle() {
  return document.title.replace(" - LeetCode", "").trim();
}

function checkForAccepted(node) {
  if (node.textContent && node.textContent.trim() === "Accepted") {
    const problemTitle = getProblemTitle();

    // Don't fire twice for the same problem in the same page session
    if (lastReportedSubmission === problemTitle) return;
    lastReportedSubmission = problemTitle;

    chrome.runtime.sendMessage({
      type: "SUBMISSION_ACCEPTED",
      problemTitle
    });
  }
}

const observer = new MutationObserver((mutations) => {
  for (const mutation of mutations) {
    for (const node of mutation.addedNodes) {
      if (node.nodeType === Node.ELEMENT_NODE) {
        checkForAccepted(node);
        // Check children too — "Accepted" may be in a nested span
        node.querySelectorAll("*").forEach(child => checkForAccepted(child));
      }
    }
  }
});

observer.observe(document.body, { childList: true, subtree: true });
