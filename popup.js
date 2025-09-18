// popup.js

function formatTime(ms) {
  const totalSeconds = Math.floor(ms / 1000);
  const h = Math.floor(totalSeconds / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);
  const s = totalSeconds % 60;
  return `${h}h ${m}m ${s}s`;
}

function renderTimeData(timeMap) {
  const list = document.getElementById('timeList');
  list.innerHTML = '';

  const entries = Object.entries(timeMap).sort((a, b) => b[1] - a[1]);
  if (entries.length === 0) {
    list.innerHTML = '<li>No data yet.</li>';
    return;
  }

  for (const [domain, ms] of entries) {
    const li = document.createElement('li');
    li.innerHTML = `<span class="domain">${domain}</span>: ${formatTime(ms)}`;
    list.appendChild(li);
  }
}

function loadAndRender() {
  chrome.storage.local.get(['timeData', 'tabTimers'], (res) => {
    const totals = { ...(res.timeData || {}) };
    const tabTimers = res.tabTimers || {};

    // Merge live running tabs into totals
    for (const tabId in tabTimers) {
      const t = tabTimers[tabId];
      let total = t.accumulated || 0;
      if (t.lastStart) {
        total += Date.now() - t.lastStart; // live running part
      }
      totals[t.domain] = (totals[t.domain] || 0) + total;
    }

    renderTimeData(totals);
  });
}

document.getElementById('resetBtn').addEventListener('click', () => {
  chrome.storage.local.set({ timeData: {}, tabTimers: {} }, loadAndRender);
});

// Auto-refresh every second to show live time
loadAndRender();
const refreshInterval = setInterval(loadAndRender, 1000);

// Stop refreshing when popup closes
window.addEventListener('unload', () => clearInterval(refreshInterval));
