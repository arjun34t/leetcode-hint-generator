// ============================================================
// background.js — Service Worker
// Handles two message types:
//   GENERATE_HINT       — calls OpenRouter API
//   SUBMISSION_ACCEPTED — updates submission counter in storage,
//                         upgrades user level if threshold reached
// ============================================================

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {

  // ── Hint Generation ────────────────────────────────────────
  if (request.type === "GENERATE_HINT") {
    (async () => {
      try {
        const { openrouterKey } = await chrome.storage.local.get("openrouterKey");

        if (!openrouterKey) {
          sendResponse({ error: "API key not found." });
          return;
        }

        const response = await fetch(
          "https://openrouter.ai/api/v1/chat/completions",
          {
            method: "POST",
            headers: {
              "Authorization": `Bearer ${openrouterKey}`,
              "Content-Type": "application/json",
              "HTTP-Referer": "chrome-extension://eihmbofmalonkjbigiggbaohhfgbnbfa",
              "X-Title": "LeetCode Hint Generator"
            },
            body: JSON.stringify({
              model: "google/gemma-3-4b-it:free",
              messages: [{ role: "user", content: request.prompt }]
            })
          }
        );

        const data = await response.json();

        if (data?.error) {
          sendResponse({ error: `OpenRouter: ${data.error.message || "Unknown error"}` });
          return;
        }

        if (!data?.choices?.[0]?.message?.content) {
          sendResponse({ error: "Unexpected response from OpenRouter." });
          return;
        }

        sendResponse({ hint: data.choices[0].message.content });

      } catch (err) {
        console.error("Background fetch error:", err);
        sendResponse({ error: err.message || "Network error" });
      }
    })();

    return true; // keep message channel open for async response
  }

  // ── Submission Accepted ────────────────────────────────────
  // Called by content.js when LeetCode shows "Accepted".
  // Increments pendingSubmissions. When it hits 2, upgrades
  // the stored userLevel and resets the counter.
  if (request.type === "SUBMISSION_ACCEPTED") {
    (async () => {
      try {
        const data = await chrome.storage.local.get([
          "userLevel",
          "pendingSubmissions"
        ]);

        const currentLevel       = data.userLevel         || "beginner";
        const pendingSubmissions = (data.pendingSubmissions || 0) + 1;

        console.log(
          `Submission accepted: "${request.problemTitle}" | ` +
          `pending: ${pendingSubmissions} | level: ${currentLevel}`
        );

        if (pendingSubmissions >= 2) {
          // Upgrade the level
          const newLevel = upgradeLevel(currentLevel);
          await chrome.storage.local.set({
            userLevel: newLevel,
            pendingSubmissions: 0  // reset counter after upgrade
          });
          console.log(`Level upgraded: ${currentLevel} → ${newLevel}`);
        } else {
          await chrome.storage.local.set({ pendingSubmissions });
        }
      } catch (err) {
        console.error("SUBMISSION_ACCEPTED handler error:", err);
      }
    })();

    return false; // no sendResponse needed
  }
});

// ── Level Helpers (mirrored in popup.js) ──────────────────────

function upgradeLevel(level) {
  if (level === "beginner")     return "intermediate";
  if (level === "intermediate") return "advanced";
  return "advanced"; // already at max
}