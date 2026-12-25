(() => {
  const API_BASE = window.PROFITPRO_API_BASE ||
    (window.location.port === "8000" ? "/api" : "http://127.0.0.1:8000/api");
  const STORAGE_KEY = "profitpro_dashboard_dataset_v1";

  const state = {
    alerts: [],
    severity: "all",
  };

  const els = {
    body: document.body,
    sidebar: document.getElementById("sidebar"),
    backdrop: document.getElementById("sidebarBackdrop"),
    openSidebarBtn: document.getElementById("openSidebarBtn"),
    closeSidebarBtn: document.getElementById("closeSidebarBtn"),
    upgradePlanBtn: document.getElementById("upgradePlanBtn"),
    filterChips: Array.from(document.querySelectorAll(".filter-toolbar .chip-btn")),
    markAllReadBtn: document.getElementById("markAllReadBtn"),
    statusText: document.getElementById("alertsStatusText"),
    countLabel: document.getElementById("alertsCountLabel"),
    feed: document.getElementById("alertsFeed"),
    sidebarBadge: document.getElementById("sidebarAlertCount"),
    toastRegion: document.getElementById("toastRegion"),
  };

  const fmtNum = (n) => new Intl.NumberFormat("en-IN").format(Number(n) || 0);

  function toast(message, tone = "info") {
    if (!els.toastRegion) return;
    const item = document.createElement("div");
    item.className = `toast toast-${tone}`;
    item.textContent = message;
    els.toastRegion.appendChild(item);
    setTimeout(() => item.remove(), 3500);
  }

  function setSidebarOpen(open) {
    if (!els.sidebar || !els.backdrop) return;
    els.sidebar.classList.toggle("is-open", open);
    els.backdrop.hidden = !open;
  }

  function deriveAlertsFromDataset(data) {
    const products = Array.isArray(data?.products) ? data.products : [];
    const alerts = [];

    products.forEach((p, idx) => {
      const sku = p.sku || `SKU-${idx + 1}`;
      const name = p.name || `Item ${idx + 1}`;
      const stock = Number(p.stock ?? 0) || 0;
      const qty = Number(p.qty ?? p.sold ?? 0) || 0;
      const target = Number(p.target ?? 0) || 0;

      if (p.status === "Over-Sold") {
        alerts.push({
          id: `oversell-${sku}`,
          severity: "oversell",
          badge: "Over-Sell",
          title: `${name} (${sku})`,
          message: target > 0
            ? `Sold ${fmtNum(qty)} units vs target ${fmtNum(target)}.`
            : `High velocity detected (${fmtNum(qty)} units sold).`,
          read: false,
        });
      } else if (p.status === "Low Stock") {
        alerts.push({
          id: `low-${sku}`,
          severity: "low",
          badge: "Low Stock",
          title: `${name} (${sku})`,
          message: `Only ${fmtNum(stock)} units remaining. Restock recommended.`,
          read: false,
        });
      } else {
        alerts.push({
          id: `healthy-${sku}`,
          severity: "healthy",
          badge: "Healthy",
          title: `${name} (${sku})`,
          message: `Stock healthy at ${fmtNum(stock)} units.`,
          read: true,
        });
      }
    });

    return alerts;
  }

  function updateBadge() {
    const unread = state.alerts.filter((a) => !a.read).length;
    if (els.sidebarBadge) {
      els.sidebarBadge.textContent = String(unread);
      els.sidebarBadge.hidden = unread === 0;
    }
  }

  function enableControls(enabled) {
    els.body.classList.toggle("is-empty-state", !enabled);
    els.filterChips.forEach((b) => (b.disabled = !enabled));
    if (els.markAllReadBtn) els.markAllReadBtn.disabled = !enabled;
  }

  function renderFeed() {
    const items = state.alerts.filter((a) => state.severity === "all" || a.severity === state.severity);
    els.countLabel.textContent = `${fmtNum(items.length)} alerts`;
    updateBadge();

    if (!items.length) {
      els.feed.innerHTML = `
        <div class="empty-state-box">
          <span class="material-symbols-rounded" aria-hidden="true">inbox</span>
          <p>No alerts match the selected filter.</p>
        </div>`;
      return;
    }

    els.feed.innerHTML = items
      .map(
        (a) => `
        <article class="alert-item is-${a.severity}${a.read ? " is-read" : ""}" data-alert-id="${a.id}">
          <div>
            <strong>${a.badge} · ${a.title}</strong>
            <p>${a.message}</p>
          </div>
          <div class="alert-actions">
            ${!a.read ? `<button type="button" class="btn-outline" data-mark-read="${a.id}">Mark Read</button>` : ""}
            <a href="products.html" class="btn-secondary-sm">Manage Stock</a>
          </div>
        </article>`
      )
      .join("");
  }

  async function markAllRead() {
    state.alerts.forEach((a) => (a.read = true));
    try {
      await fetch(`${API_BASE}/alerts/read-all`, { method: "POST" });
    } catch (_) {
      // Offline preview fallback
    }
    renderFeed();
    toast("All alerts marked as read.", "success");
  }

  function bindEvents() {
    els.openSidebarBtn?.addEventListener("click", () => setSidebarOpen(true));
    els.closeSidebarBtn?.addEventListener("click", () => setSidebarOpen(false));
    els.backdrop?.addEventListener("click", () => setSidebarOpen(false));
    els.upgradePlanBtn?.addEventListener("click", () => {
      window.location.href = "settings.html#billing";
    });

    els.filterChips.forEach((btn) => {
      btn.addEventListener("click", () => {
        state.severity = btn.dataset.severity || "all";
        els.filterChips.forEach((b) => b.classList.toggle("is-active", b === btn));
        renderFeed();
      });
    });

    els.markAllReadBtn?.addEventListener("click", markAllRead);

    els.feed?.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-mark-read]");
      if (!btn) return;
      const id = btn.getAttribute("data-mark-read");
      const target = state.alerts.find((a) => a.id === id);
      if (target) {
        target.read = true;
        renderFeed();
        toast("Alert marked as read.", "info");
      }
    });
  }

  bindEvents();

  const saved = localStorage.getItem(STORAGE_KEY);
  if (saved) {
    try {
      const parsed = JSON.parse(saved);
      state.alerts = deriveAlertsFromDataset(parsed);
      if (state.alerts.length) {
        els.statusText.textContent = `Alerts computed from ${parsed.filename || "uploaded dataset"}.`;
        enableControls(true);
        renderFeed();
      }
    } catch (_) {
      localStorage.removeItem(STORAGE_KEY);
    }
  }
})();
