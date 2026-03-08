// ============================================================
// popup.js — UI Logic + Analyzer Module
// ============================================================


// ── ANALYZER MODULE ──────────────────────────────────────────

/**
 * Level state machine:
 *
 *  UPGRADE:   2 successful submissions  → stored by background.js
 *  DOWNGRADE: 3 hints on same problem   → checked here on each hint
 *
 * Level is stored explicitly as "userLevel" in chrome.storage.local.
 * It is NOT derived from a count — it is updated by discrete events.
 */

function upgradeLevel(level) {
  if (level === "beginner")     return "intermediate";
  if (level === "intermediate") return "advanced";
  return "advanced";
}

function downgradeLevel(level) {
  if (level === "advanced")     return "intermediate";
  if (level === "intermediate") return "beginner";
  return "beginner";
}

/**
 * Records a hint request for a problem.
 * If the hint count for this problem reaches 3, the level is downgraded.
 * Returns the current level after any adjustment.
 */
async function recordHintAndCheckDowngrade(problemTitle) {
  return new Promise((resolve) => {
    chrome.storage.local.get(
      ["problemHistory", "userLevel"],
      (data) => {
        const history      = data.problemHistory || {};
        let   currentLevel = data.userLevel      || "beginner";

        // Initialise problem entry if first time
        if (!history[problemTitle]) {
          history[problemTitle] = { firstSeen: Date.now(), hintCount: 0 };
        }

        history[problemTitle].hintCount += 1;
        history[problemTitle].lastSeen  = Date.now();

        const hintCount = history[problemTitle].hintCount;

        // Every 3rd hint on the same problem triggers a downgrade
        // (3, 6, 9 ... so repeated struggling keeps reducing level)
        if (hintCount % 3 === 0) {
          const newLevel = downgradeLevel(currentLevel);
          console.log(
            `3 hints on "${problemTitle}" → downgrade: ${currentLevel} → ${newLevel}`
          );
          currentLevel = newLevel;
        }

        chrome.storage.local.set(
          { problemHistory: history, userLevel: currentLevel },
          () => resolve(currentLevel)
        );
      }
    );
  });
}

/**
 * Reads the current level from storage.
 */
async function getCurrentLevel() {
  return new Promise((resolve) => {
    chrome.storage.local.get("userLevel", (data) => {
      resolve(data.userLevel || "beginner");
    });
  });
}

function buildLevelAwarePrompt(problemTitle, level) {
  const levelInstructions = {
    beginner: `The student is a beginner.
Give a hint that:
- Names the relevant data structure or algorithm pattern
- Explains briefly why it applies here
- Ends with one encouraging sentence`,

    intermediate: `The student has intermediate experience.
Give a hint that:
- Points toward the right approach without fully naming the algorithm
- Focuses on the key observation or pattern specific to this problem
- Keeps it concise (2–3 sentences max)`,

    advanced: `The student is advanced.
Give a minimal nudge:
- Just the single key insight they are likely missing
- No explanation of basics
- One sentence is ideal`,
  };

  return `You are an expert DSA tutor.

LeetCode problem: "${problemTitle}"
Student level: ${level}

${levelInstructions[level]}

Important:
- Do NOT give the solution or pseudocode
- Focus on THIS specific problem, not generic advice
- Output only the hint, nothing else`;
}

function getLevelBadge(level) {
  const badges = {
    beginner:     { label: "Beginner",     emoji: "🌱" },
    intermediate: { label: "Intermediate", emoji: "⚡" },
    advanced:     { label: "Advanced",     emoji: "🔥" },
  };
  return badges[level] || badges["beginner"];
}


// ── DEMO MODE ─────────────────────────────────────────────────

let isDemoMode = false;

// In demo mode, reset everything and set level to beginner
// so the transition can be shown live with fewer actions.
function activateDemo() {
  chrome.storage.local.set({
    userLevel: "beginner",
    pendingSubmissions: 0,
    problemHistory: {}
  }, () => {
    isDemoMode = true;
    demoBadge.classList.remove("hidden");
    refreshLevelBadge();
    output.textContent =
      "Demo mode ON. History cleared. " +
      "Ask 3 hints on one problem to downgrade, " +
      "or simulate 2 submissions to upgrade.";
  });
}

function deactivateDemo() {
  isDemoMode = false;
  demoBadge.classList.add("hidden");
  refreshLevelBadge();
  output.textContent = "Demo mode OFF. Normal behaviour restored.";
}


// ── UI REFERENCES ─────────────────────────────────────────────

const apiPage = document.getElementById("api-page");
const hintPage = document.getElementById("hint-page");

const apiKeyInput = document.getElementById("apiKeyInput");
const saveKeyBtn  = document.getElementById("saveKeyBtn");

const hintBtn  = document.getElementById("hintBtn");
const output   = document.getElementById("output");

const changeKeyBtn   = document.getElementById("changeKeyBtn");
const analyzerToggle = document.getElementById("analyzerToggle");
const levelBadge     = document.getElementById("levelBadge");
const demoBadge      = document.getElementById("demoBadge");

let currentProblemTitle = null;


// ── INITIALISATION ────────────────────────────────────────────

chrome.storage.local.get(["openrouterKey", "analyzerEnabled"], (result) => {
  analyzerToggle.checked = result.analyzerEnabled === true;

  if (result.openrouterKey) {
    showHintPage();
  } else {
    showApiPage();
  }
});


// ── PAGE SWITCHING ────────────────────────────────────────────

function showApiPage() {
  apiPage.classList.remove("hidden");
  hintPage.classList.add("hidden");
}

function showHintPage() {
  apiPage.classList.add("hidden");
  hintPage.classList.remove("hidden");
  detectProblem();
  refreshLevelBadge();
}


// ── API KEY MANAGEMENT ────────────────────────────────────────

saveKeyBtn.addEventListener("click", () => {
  const key = apiKeyInput.value.trim();
  if (!key) { alert("Please enter a valid API key"); return; }
  chrome.storage.local.set({ openrouterKey: key }, () => showHintPage());
});

changeKeyBtn.addEventListener("click", () => {
  chrome.storage.local.remove("openrouterKey", () => {
    apiKeyInput.value = "";
    showApiPage();
  });
});


// ── ANALYZER TOGGLE ───────────────────────────────────────────

analyzerToggle.addEventListener("change", () => {
  const enabled = analyzerToggle.checked;
  chrome.storage.local.set({ analyzerEnabled: enabled });
  levelBadge.classList.toggle("hidden", !enabled);
  if (enabled) refreshLevelBadge();
});

async function refreshLevelBadge() {
  if (!analyzerToggle.checked) return;
  try {
    const level = await getCurrentLevel();
    const { label, emoji } = getLevelBadge(level);
    levelBadge.textContent = `${emoji} ${label}`;
    levelBadge.classList.remove("hidden");
  } catch (err) {
    console.error("refreshLevelBadge error:", err);
  }
}


// ── KEYBOARD SHORTCUT: Shift+D = Demo Mode ────────────────────

document.addEventListener("keydown", (e) => {
  if (e.shiftKey && e.key === "D") {
    isDemoMode ? deactivateDemo() : activateDemo();
  }
});


// ── PROBLEM DETECTION ─────────────────────────────────────────

function detectProblem() {
  output.textContent = "Checking LeetCode page...";

  chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
    if (!tabs[0]?.url?.includes("leetcode.com/problems")) {
      output.textContent = "Open a LeetCode problem to get hints.";
      return;
    }

    chrome.tabs.sendMessage(
      tabs[0].id,
      { type: "GET_PROBLEM_TITLE" },
      (response) => {
        if (chrome.runtime.lastError || !response?.title) {
          output.textContent = "Could not detect problem.";
          return;
        }
        currentProblemTitle = response.title;
        output.textContent = `Problem: ${currentProblemTitle}`;
      }
    );
  });
}


// ── sendMessage as Promise ────────────────────────────────────

function sendMessageAsync(message) {
  return new Promise((resolve, reject) => {
    chrome.runtime.sendMessage(message, (response) => {
      if (chrome.runtime.lastError) {
        reject(new Error(chrome.runtime.lastError.message));
      } else {
        resolve(response);
      }
    });
  });
}


// ── HINT GENERATION ───────────────────────────────────────────

hintBtn.addEventListener("click", async () => {
  if (!currentProblemTitle) {
    output.textContent = "No problem detected.";
    return;
  }

  output.textContent = "Generating hint...";

  let prompt;

  try {
    if (analyzerToggle.checked) {

      // Record hint + check if downgrade is needed
      const levelBefore = await getCurrentLevel();
      const levelAfter  = await recordHintAndCheckDowngrade(currentProblemTitle);

      // Read hint count for this problem so we can show it in demo
      const storageData  = await chrome.storage.local.get("problemHistory");
      const hintCount    = storageData.problemHistory?.[currentProblemTitle]?.hintCount || 1;

      prompt = buildLevelAwarePrompt(currentProblemTitle, levelAfter);
      refreshLevelBadge();

      // In demo mode: show what just happened before the hint arrives
      if (isDemoMode) {
        const downgraded = levelAfter !== levelBefore;
        const statusLine = downgraded
          ? `⬇️ Downgraded: ${levelBefore} → ${levelAfter} (3 hints on this problem)`
          : `Hint #${hintCount} on this problem. Level: ${levelAfter}`;

        output.textContent = `[Demo] ${statusLine}. Generating...`;
        await new Promise(r => setTimeout(r, 900));
      }

    } else {
      prompt = `You are an expert DSA tutor.

LeetCode problem title: "${currentProblemTitle}"

Give ONE short, problem-specific hint.
Avoid generic hints.
Focus on the key observation needed to solve THIS problem.

Only output the hint.`;
    }

    const response = await sendMessageAsync({ type: "GENERATE_HINT", prompt });

    if (!response)      { output.textContent = "No response from background script."; return; }
    if (response.error) { output.textContent = response.error; return; }

    output.textContent = response.hint || "No hint received.";

  } catch (err) {
    console.error("Hint generation failed:", err);
    output.textContent = `Error: ${err.message || "Something went wrong."}`;
  }
});