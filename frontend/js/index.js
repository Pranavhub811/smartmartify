(() => {
  const API_BASE = window.PROFITPRO_API_BASE ||
    (window.location.port === "8000" ? "/api" : "http://127.0.0.1:8000/api");
  const STORAGE_KEY = "profitpro_dashboard_dataset_v1";

  const state = {
    dataset: null,
    range: "30D",
    charts: { sales: null, donut: null },
  };

  const els = {
    body: document.body,
    sidebar: document.getElementById("sidebar"),
    backdrop: document.getElementById("sidebarBackdrop"),
    openSidebarBtn: document.getElementById("openSidebarBtn"),
    closeSidebarBtn: document.getElementById("closeSidebarBtn"),
    uploadForm: document.getElementById("datasetUploadForm"),
    fileInput: document.getElementById("datasetFileInput"),
    chooseFileBtn: document.getElementById("chooseFileBtn"),
    submitDatasetBtn: document.getElementById("submitDatasetBtn"),
    uploadTopBtn: document.getElementById("uploadDatasetTopBtn"),
    selectedFileName: document.getElementById("selectedFileName"),
    globalSearch: document.getElementById("globalSearch"),
    dateSelect: document.getElementById("dateRangeSelect"),
    statusText: document.getElementById("datasetStatusText"),
    statusPill: document.getElementById("systemStatusPill"),
    statusLabel: document.getElementById("systemStatusLabel"),
    kpiQty: document.getElementById("kpiQtySold"),
    kpiProfit: document.getElementById("kpiProfit"),
    kpiRevenue: document.getElementById("kpiRevenue"),
    kpiOrders: document.getElementById("kpiOrders"),
    kpiQtyDelta: document.getElementById("kpiQtyDelta"),
    kpiProfitDelta: document.getElementById("kpiProfitDelta"),
    kpiRevenueDelta: document.getElementById("kpiRevenueDelta"),
    kpiOrdersDelta: document.getElementById("kpiOrdersDelta"),
    salesEmpty: document.getElementById("salesChartEmpty"),
    salesCallout: document.getElementById("salesChartCallout"),
    overSellCard: document.getElementById("overSellCard"),
    overSellText: document.getElementById("overSellText"),
    lowStockCard: document.getElementById("lowStockCard"),
    lowStockText: document.getElementById("lowStockText"),
    healthyStockCard: document.getElementById("healthyStockCard"),
    healthyStockText: document.getElementById("healthyStockText"),
    topProductsBody: document.getElementById("topProductsBody"),
    donutPrimaryPct: document.getElementById("donutPrimaryPct"),
    donutPrimaryLabel: document.getElementById("donutPrimaryLabel"),
    legInStock: document.getElementById("legInStock"),
    legLowStock: document.getElementById("legLowStock"),
    legOverSold: document.getElementById("legOverSold"),
    totalStockValue: document.getElementById("totalStockValue"),
    insightsList: document.getElementById("profitInsightsList"),
    sidebarBadge: document.getElementById("sidebarAlertCount"),
    topbarBadge: document.getElementById("topbarNotifBadge"),
    profileBtn: document.getElementById("profileMenuBtn"),
    profileDropdown: document.getElementById("profileDropdown"),
    avatar: document.getElementById("userAvatarInitial"),
    dropdownUserName: document.getElementById("dropdownUserName"),
    dropdownUserMeta: document.getElementById("dropdownUserMeta"),
    authActionBtn: document.getElementById("authActionBtn"),
    authModal: document.getElementById("authModal"),
    authCloseBtn: document.getElementById("authCloseBtn"),
    authForm: document.getElementById("authForm"),
    authNameLabel: document.getElementById("authNameLabel"),
    authName: document.getElementById("authName"),
    authEmail: document.getElementById("authEmail"),
    authPassword: document.getElementById("authPassword"),
    authError: document.getElementById("authError"),
    authSubmitBtn: document.getElementById("authSubmitBtn"),
    authSwitchBtn: document.getElementById("authSwitchBtn"),
    toastRegion: document.getElementById("toastRegion"),
  };

  const auth = { user: null, mode: "login" };

  const fmtINR = (n) =>
    new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency: "INR",
      maximumFractionDigits: 0,
    }).format(Number(n) || 0);

  const fmtNum = (n) => new Intl.NumberFormat("en-IN").format(Number(n) || 0);

  function toast(message, tone = "info") {
    if (!els.toastRegion) return;
    const item = document.createElement("div");
    item.className = `toast toast-${tone}`;
    item.textContent = message;
    els.toastRegion.appendChild(item);
    setTimeout(() => item.remove(), 3600);
  }

  function setSidebarOpen(open) {
    if (!els.sidebar || !els.backdrop) return;
    els.sidebar.classList.toggle("is-open", open);
    els.backdrop.hidden = !open;
  }

  function renderUser() {
    const user = auth.user;
    if (els.avatar) els.avatar.textContent = user ? user.name.charAt(0).toUpperCase() : "?";
    if (els.dropdownUserName) els.dropdownUserName.textContent = user?.name || "Not Signed In";
    if (els.dropdownUserMeta) els.dropdownUserMeta.textContent = user?.email || "Sign in to secure your workspace";
    if (els.authActionBtn) els.authActionBtn.textContent = user ? "Sign Out" : "Sign In";
  }

  function openAuthModal(mode = "login") {
    auth.mode = mode;
    const register = mode === "register";
    els.authModal.hidden = false;
    els.authNameLabel.hidden = !register;
    els.authName.required = register;
    els.authModal.querySelector("h2").textContent = register ? "Create your account" : "Sign in to ProfitPro";
    document.getElementById("authModalHint").textContent = register ? "Passwords must be at least 12 characters." : "Your session is secured by an HTTP-only cookie.";
    els.authSubmitBtn.textContent = register ? "Create Account" : "Sign In";
    els.authSwitchBtn.textContent = register ? "Already have an account? Sign in" : "Need an account? Create one";
    els.authPassword.autocomplete = register ? "new-password" : "current-password";
    els.authError.hidden = true;
    els.authEmail.focus();
  }

  function closeAuthModal() {
    els.authModal.hidden = true;
    els.authForm.reset();
  }

  async function requestAuth(path, payload) {
    const response = await fetch(`${API_BASE}/auth/${path}`, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (!response.ok) {
      const body = await response.json().catch(() => ({}));
      throw new Error(body.detail || "Could not complete sign-in request.");
    }
    return response.status === 204 ? null : response.json();
  }

  async function loadCurrentUser() {
    try {
      const response = await fetch(`${API_BASE}/auth/me`, { credentials: "include" });
      auth.user = response.ok ? (await response.json()).user : null;
    } catch (_) {
      auth.user = null;
    }
    renderUser();
  }

  function parseCsv(text) {
    const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
    if (lines.length < 2) return [];
    const headers = lines[0].split(",").map((h) => h.trim().toLowerCase().replace(/[^a-z0-9_]/g, "_"));
    return lines.slice(1).map((line) => {
      const cols = line.split(",").map((c) => c.trim().replace(/^"|"$/g, ""));
      const row = {};
      headers.forEach((h, i) => {
        row[h] = cols[i] ?? "";
      });
      return row;
    });
  }

  function computeSummaryFromRows(rows, filename) {
    const productsMap = new Map();
    let totalQty = 0;
    let totalRevenue = 0;
    let totalProfit = 0;
    let totalStockValue = 0;
    const ordersSet = new Set();

    rows.forEach((r, idx) => {
      const name = r.product || r.product_name || r.item || `Item ${idx + 1}`;
      const sku = r.sku || `SKU-${idx + 1}`;
      const qty = Number(r.quantity_sold ?? r.qty ?? r.quantity ?? 0) || 0;
      const revenue = Number(r.revenue ?? r.total_revenue ?? 0) || 0;
      const profit = Number(r.profit ?? r.total_profit ?? revenue * 0.25) || 0;
      const stock = Number(r.stock ?? r.current_stock ?? r.on_hand ?? 0) || 0;
      const target = Number(r.target ?? r.expected_sales ?? Math.max(qty, 100)) || 100;
      const unitCost = Number(r.cost_price ?? r.unit_cost ?? 0) || 0;
      const orderId = r.order_id || r.order || `ORD-${idx + 1}`;

      ordersSet.add(orderId);
      totalQty += qty;
      totalRevenue += revenue;
      totalProfit += profit;
      totalStockValue += stock * unitCost;

      const cur = productsMap.get(name) || {
        sku,
        name,
        qty: 0,
        revenue: 0,
        profit: 0,
        stock: 0,
        target: 0,
      };
      cur.qty += qty;
      cur.revenue += revenue;
      cur.profit += profit;
      cur.stock += stock;
      cur.target += target;
      productsMap.set(name, cur);
    });

    const products = Array.from(productsMap.values()).map((p) => {
      const ratio = p.target > 0 ? p.qty / p.target : 0;
      let status = "On Track";
      if (ratio >= 1.25) status = "Over-Sold";
      else if (p.stock > 0 && p.stock <= 60) status = "Low Stock";
      return { ...p, status };
    });

    products.sort((a, b) => b.revenue - a.revenue);

    const overSold = products.filter((p) => p.status === "Over-Sold");
    const lowStock = products.filter((p) => p.status === "Low Stock");
    const healthy = products.filter((p) => p.status === "On Track");

    const totalCount = Math.max(products.length, 1);
    const pctHealthy = Math.round((healthy.length / totalCount) * 100);
    const pctLow = Math.round((lowStock.length / totalCount) * 100);
    const pctOver = Math.max(0, 100 - pctHealthy - pctLow);

    const seriesLabels = products.slice(0, 6).map((p) => p.name.slice(0, 12));
    const seriesQty = products.slice(0, 6).map((p) => p.qty);
    const seriesProfit = products.slice(0, 6).map((p) => p.profit);

    const topProduct = products[0];
    const topShare =
      topProduct && totalProfit > 0 ? Math.round((topProduct.profit / totalProfit) * 100) : 0;

    return {
      filename,
      periods: ["Uploaded Dataset"],
      kpis: {
        qtySold: totalQty,
        profit: totalProfit,
        revenue: totalRevenue,
        orders: ordersSet.size || rows.length,
        stockValue: totalStockValue,
      },
      series: { labels: seriesLabels, qty: seriesQty, profit: seriesProfit },
      inventory: { pctHealthy, pctLow, pctOver },
      alerts: {
        count: overSold.length + lowStock.length,
        overSell: overSold[0] || null,
        lowStock: lowStock[0] || null,
        healthy: healthy[0] || null,
      },
      products,
      insights: [
        `Processed ${fmtNum(rows.length)} rows across ${fmtNum(products.length)} products.`,
        topProduct
          ? `${topProduct.name} leads profit contribution at ${topShare}%.`
          : "No top product identified yet.",
        lowStock.length
          ? `${lowStock.length} product(s) are low on stock and need restock planning.`
          : "No low-stock items detected in this upload.",
      ],
    };
  }

  function renderDashboard(data) {
    if (!data) return;
    els.body.classList.remove("is-empty-state");
    els.statusPill?.classList.remove("is-idle");
    if (els.statusLabel) els.statusLabel.textContent = "Dataset Active";
    if (els.statusText) els.statusText.textContent = `Showing metrics from ${data.filename}.`;

    if (els.globalSearch) els.globalSearch.disabled = false;
    if (els.dateSelect) {
      els.dateSelect.disabled = false;
      els.dateSelect.innerHTML = data.periods
        .map((p) => `<option value="${p}">${p}</option>`)
        .join("");
    }
    document.querySelectorAll(".seg-btn").forEach((b) => (b.disabled = false));

    els.kpiQty.textContent = fmtNum(data.kpis.qtySold);
    els.kpiProfit.textContent = fmtINR(data.kpis.profit);
    els.kpiRevenue.textContent = fmtINR(data.kpis.revenue);
    els.kpiOrders.textContent = fmtNum(data.kpis.orders);
    els.totalStockValue.textContent = fmtINR(data.kpis.stockValue);

    els.kpiQtyDelta.textContent = "From upload";
    els.kpiProfitDelta.textContent = "From upload";
    els.kpiRevenueDelta.textContent = "From upload";
    els.kpiOrdersDelta.textContent = "From upload";

    const alertCount = data.alerts.count || 0;
    if (els.sidebarBadge) {
      els.sidebarBadge.textContent = String(alertCount);
      els.sidebarBadge.hidden = alertCount === 0;
    }
    if (els.topbarBadge) {
      els.topbarBadge.textContent = String(alertCount);
      els.topbarBadge.hidden = alertCount === 0;
    }

    // Alerts
    els.overSellCard.classList.toggle("is-empty", !data.alerts.overSell);
    els.overSellText.textContent = data.alerts.overSell
      ? `${data.alerts.overSell.name} sold ${fmtNum(data.alerts.overSell.qty)} units vs target ${fmtNum(data.alerts.overSell.target)}.`
      : "No over-sell alerts in this dataset.";

    els.lowStockCard.classList.toggle("is-empty", !data.alerts.lowStock);
    els.lowStockText.textContent = data.alerts.lowStock
      ? `${data.alerts.lowStock.name} (${fmtNum(data.alerts.lowStock.stock)} left)`
      : "No low-stock items detected.";

    els.healthyStockCard.classList.toggle("is-empty", !data.alerts.healthy);
    els.healthyStockText.textContent = data.alerts.healthy
      ? `${data.alerts.healthy.name} (${fmtNum(data.alerts.healthy.stock)} units)`
      : "No healthy stock summary.";

    renderTable(data.products);
    renderInsights(data.insights);
    renderCharts(data);
  }

  function renderTable(products) {
    const query = (els.globalSearch?.value || "").trim().toLowerCase();
    const filtered = query
      ? products.filter((p) => p.name.toLowerCase().includes(query) || p.sku.toLowerCase().includes(query))
      : products;

    if (!filtered.length) {
      els.topProductsBody.innerHTML = `<tr class="empty-row"><td colspan="6">No matching products found.</td></tr>`;
      return;
    }

    els.topProductsBody.innerHTML = filtered
      .slice(0, 10)
      .map(
        (p, i) => `
        <tr>
          <td class="tabular-num">${i + 1}</td>
          <td>${p.name}</td>
          <td class="num-col tabular-num">${fmtNum(p.qty)}</td>
          <td class="num-col tabular-num">${fmtINR(p.revenue)}</td>
          <td class="num-col tabular-num">${fmtINR(p.profit)}</td>
          <td>${p.status}</td>
        </tr>`
      )
      .join("");
  }

  function renderInsights(insights) {
    els.insightsList.innerHTML = (insights || [])
      .map(
        (text) => `
        <li>
          <span class="insight-icon" aria-hidden="true">↗</span>
          <p>${text}</p>
        </li>`
      )
      .join("");
  }

  function renderCharts(data) {
    if (typeof Chart === "undefined") return;
    if (els.salesEmpty) els.salesEmpty.hidden = true;

    const salesCtx = document.getElementById("salesProfitChart")?.getContext("2d");
    if (salesCtx) {
      state.charts.sales?.destroy();
      state.charts.sales = new Chart(salesCtx, {
        type: "line",
        data: {
          labels: data.series.labels,
          datasets: [
            {
              label: "Sales Quantity",
              data: data.series.qty,
              borderColor: "#6d28d9",
              tension: 0.35,
              yAxisID: "y",
            },
            {
              label: "Profit (₹)",
              data: data.series.profit,
              borderColor: "#059669",
              tension: 0.35,
              yAxisID: "y1",
            },
          ],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          scales: {
            y: { beginAtZero: true, position: "left" },
            y1: { beginAtZero: true, position: "right", grid: { drawOnChartArea: false } },
          },
        },
      });
    }

    const donutCtx = document.getElementById("inventoryDonutChart")?.getContext("2d");
    if (donutCtx) {
      const { pctHealthy, pctLow, pctOver } = data.inventory;
      els.donutPrimaryPct.textContent = `${pctHealthy}%`;
      els.donutPrimaryLabel.textContent = "In Stock";
      els.legInStock.textContent = `(${pctHealthy}%)`;
      els.legLowStock.textContent = `(${pctLow}%)`;
      els.legOverSold.textContent = `(${pctOver}%)`;

      state.charts.donut?.destroy();
      state.charts.donut = new Chart(donutCtx, {
        type: "doughnut",
        data: {
          labels: ["In Stock", "Low Stock", "Over-Sold"],
          datasets: [
            {
              data: [pctHealthy, pctLow, pctOver],
              backgroundColor: ["#059669", "#d97706", "#dc2626"],
              borderWidth: 0,
            },
          ],
        },
        options: { cutout: "72%", plugins: { legend: { display: false } } },
      });
    }
  }

  async function handleUploadSubmit(e) {
    e.preventDefault();
    const file = els.fileInput?.files?.[0];
    if (!file) return;

    els.submitDatasetBtn.disabled = true;
    toast("Processing dataset...", "info");

    try {
      let payload = null;

      // Try Python/MongoDB backend first; fall back to local CSV/JSON parsing
      try {
        const fd = new FormData();
        fd.append("file", file);
        const res = await fetch(`${API_BASE}/datasets/upload`, { method: "POST", body: fd });
        if (res.ok) payload = await res.json();
      } catch (_) {
        // Backend offline during static preview
      }

      if (!payload) {
        const text = await file.text();
        const rows = file.name.endsWith(".json") ? JSON.parse(text) : parseCsv(text);
        if (!Array.isArray(rows) || !rows.length) {
          throw new Error("Could not read rows from file.");
        }
        payload = computeSummaryFromRows(rows, file.name);
      }

      state.dataset = payload;
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
      renderDashboard(payload);
      toast(`Loaded ${file.name}`, "success");
    } catch (err) {
      toast(err.message || "Failed to process dataset.", "error");
    } finally {
      els.submitDatasetBtn.disabled = false;
    }
  }

  function bindEvents() {
    els.openSidebarBtn?.addEventListener("click", () => setSidebarOpen(true));
    els.closeSidebarBtn?.addEventListener("click", () => setSidebarOpen(false));
    els.backdrop?.addEventListener("click", () => setSidebarOpen(false));

    const openPicker = () => els.fileInput?.click();
    els.chooseFileBtn?.addEventListener("click", openPicker);
    els.uploadTopBtn?.addEventListener("click", openPicker);

    els.fileInput?.addEventListener("change", () => {
      const f = els.fileInput.files?.[0];
      els.selectedFileName.textContent = f ? f.name : "No file selected";
      els.submitDatasetBtn.disabled = !f;
    });

    els.uploadForm?.addEventListener("submit", handleUploadSubmit);
    els.globalSearch?.addEventListener("input", () => {
      if (state.dataset) renderTable(state.dataset.products);
    });

    els.profileBtn?.addEventListener("click", () => {
      const expanded = els.profileBtn.getAttribute("aria-expanded") === "true";
      els.profileBtn.setAttribute("aria-expanded", String(!expanded));
      if (els.profileDropdown) els.profileDropdown.hidden = expanded;
    });

    els.authActionBtn?.addEventListener("click", async () => {
      if (!auth.user) return openAuthModal();
      try {
        await requestAuth("logout", {});
        auth.user = null;
        renderUser();
        toast("Signed out successfully.", "success");
      } catch (error) {
        toast(error.message || "Could not sign out.", "error");
      }
    });

    els.authCloseBtn?.addEventListener("click", closeAuthModal);
    els.authModal?.addEventListener("click", (event) => {
      if (event.target === els.authModal) closeAuthModal();
    });
    els.authSwitchBtn?.addEventListener("click", () => openAuthModal(auth.mode === "login" ? "register" : "login"));
    els.authForm?.addEventListener("submit", async (event) => {
      event.preventDefault();
      if (!els.authForm.reportValidity()) return;
      els.authSubmitBtn.disabled = true;
      els.authError.hidden = true;
      try {
        const payload = { email: els.authEmail.value.trim(), password: els.authPassword.value };
        if (auth.mode === "register") payload.name = els.authName.value.trim();
        const result = await requestAuth(auth.mode === "register" ? "register" : "login", payload);
        auth.user = result.user;
        renderUser();
        closeAuthModal();
        toast(`Welcome${auth.user.name ? `, ${auth.user.name}` : ""}!`, "success");
      } catch (error) {
        els.authError.textContent = error.message || "Could not sign in.";
        els.authError.hidden = false;
      } finally {
        els.authSubmitBtn.disabled = false;
      }
    });
  }

  bindEvents();
  loadCurrentUser();
  const saved = localStorage.getItem(STORAGE_KEY);
  if (saved) {
    try {
      state.dataset = JSON.parse(saved);
      renderDashboard(state.dataset);
    } catch (_) {
      localStorage.removeItem(STORAGE_KEY);
    }
  }

  // Keep all pages aligned with the most recently processed backend dataset,
  // rather than leaving an outdated browser cache visible after a re-upload.
  (async () => {
    try {
      const res = await fetch(`${API_BASE}/datasets/latest`);
      if (!res.ok) return;
      const data = await res.json();
      if (!data.loaded || !Array.isArray(data.products) || !data.products.length) return;
      state.dataset = data;
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
      renderDashboard(data);
    } catch (_) {
      // Cached data remains available if the API cannot be reached.
    }
  })();
})();
