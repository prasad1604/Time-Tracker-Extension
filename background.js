// background.js
// Tracks time per tab until it's closed. Pauses on tab/window switch, resumes on focus.
// Persists everything in chrome.storage.local to survive service worker suspend.

function safeGetDomain(url) {
  try {
    const u = new URL(url);
    if (u.protocol === 'http:' || u.protocol === 'https:') return u.hostname;
    return null;
  } catch {
    return null;
  }
}

async function getTabTimers() {
  const res = await chrome.storage.local.get('tabTimers');
  return res.tabTimers || {};
}
async function setTabTimers(tabTimers) {
  await chrome.storage.local.set({ tabTimers });
}

async function addToTotals(domain, ms) {
  const res = await chrome.storage.local.get('timeData');
  const td = res.timeData || {};
  td[domain] = (td[domain] || 0) + ms;
  await chrome.storage.local.set({ timeData: td });
}

// Start or resume tracking a tab
async function startTracking(tabId, url) {
  const domain = safeGetDomain(url);
  if (!domain) return;

  const tabTimers = await getTabTimers();
  if (!tabTimers[tabId]) {
    tabTimers[tabId] = { domain, accumulated: 0, lastStart: Date.now() };
  } else {
    tabTimers[tabId].lastStart = Date.now(); // resume
  }
  await setTabTimers(tabTimers);
}

// Pause tracking (when tab/window loses focus)
async function pauseTracking(tabId) {
  const tabTimers = await getTabTimers();
  const t = tabTimers[tabId];
  if (t && t.lastStart) {
    t.accumulated += Date.now() - t.lastStart;
    t.lastStart = null;
    await setTabTimers(tabTimers);
  }
}

// Finalize and remove tracking (when tab closes)
async function closeTracking(tabId) {
  const tabTimers = await getTabTimers();
  const t = tabTimers[tabId];
  if (t) {
    if (t.lastStart) {
      t.accumulated += Date.now() - t.lastStart;
      t.lastStart = null;
    }
    await addToTotals(t.domain, t.accumulated);
    delete tabTimers[tabId];
    await setTabTimers(tabTimers);
  }
}

// === EVENT LISTENERS ===

// Switch active tab
chrome.tabs.onActivated.addListener(({ tabId }) => {
  getTabTimers().then(async (tabTimers) => {
    for (const id in tabTimers) {
      await pauseTracking(parseInt(id));
    }
    chrome.tabs.get(tabId, (tab) => {
      if (chrome.runtime.lastError || !tab || !tab.url) return;
      startTracking(tabId, tab.url);
    });
  });
});

// Window focus changed
chrome.windows.onFocusChanged.addListener((windowId) => {
  if (windowId === chrome.windows.WINDOW_ID_NONE) {
    getTabTimers().then(tabTimers => {
      for (const id in tabTimers) pauseTracking(parseInt(id));
    });
  } else {
    chrome.tabs.query({ active: true, windowId }, (tabs) => {
      getTabTimers().then(async (tabTimers) => {
        for (const id in tabTimers) await pauseTracking(parseInt(id));
        if (tabs.length > 0) {
          const t = tabs[0];
          if (t && t.id && t.url) startTracking(t.id, t.url);
        }
      });
    });
  }
});

// Tab URL updates
chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (changeInfo.status === 'complete' && tab.active && tab.url) {
    startTracking(tabId, tab.url);
  }
});

// Tab closed
chrome.tabs.onRemoved.addListener((tabId) => {
  closeTracking(tabId);
});

// Initialize storage on install
chrome.runtime.onInstalled.addListener(() => {
  chrome.storage.local.set({ timeData: {}, tabTimers: {} });
});
