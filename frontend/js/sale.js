(() => {
  const API_BASE = window.PROFITPRO_API_BASE ||
    (window.location.port === "8000" ? "/api" : "http://127.0.0.1:8000/api");
  const STORAGE_KEY = "profitpro_sales_dataset_v1";
  const DASHBOARD_STORAGE_KEY = "profitpro_dashboard_dataset_v1";

  const state = {
    records: [],
    window: "all",
    chart: null,
  };

  const els = {
    body: document.body,
    sidebar: document.getElementById("sidebar"),
    backdrop: document.getElementById("sidebarBackdrop"),
    openSidebarBtn: document.getElementById("openSidebarBtn"),
    closeSidebarBtn: document.getElementById("closeSidebarBtn"),
    upgradePlanBtn: document.getElementById("upgradePlanBtn"),
    uploadBtn: document.getElementById("uploadSalesBtn"),
    fileInput: document.getElementById("salesFileInput"),
    exportBtn: document.getElementById("exportSalesCsvBtn"),
    searchInput: document.getElementById("salesSearch"),
    filterChips: Array.from(document.querySelectorAll(".filter-toolbar .chip-btn")),
    statusText: document.getElementById("salesStatusText"),
    rangeCaption: document.getElementById("salesRangeCaption"),
    rowCount: document.getElementById("salesRowCount"),
    ordersVal: document.getElementById("salesOrdersValue"),
    revenueVal: document.getElementById("salesRevenueValue"),
    aovVal: document.getElementById("salesAovValue"),
    unitsVal: document.getElementById("salesUnitsValue"),
    ordersHint: document.getElementById("salesOrdersHint"),
    revenueHint: document.getElementById("salesRevenueHint"),
    aovHint: document.getElementById("salesAovHint"),
    unitsHint: document.getElementById("salesUnitsHint"),
    chartEmpty: document.getElementById("salesTrendEmpty"),
    tbody: document.getElementById("salesLedgerBody"),
    sidebarBadge: document.getElementById("sidebarAlertCount"),
    topbarBadge: document.getElementById("topbarNotifBadge"),
    toastRegion: document.getElementById("toastRegion"),
  };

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
    setTimeout(() => item.remove(), 3500);
  }

  function setSidebarOpen(open) {
    if (!els.sidebar || !els.backdrop) return;
    els.sidebar.classList.toggle("is-open", open);
    els.backdrop.hidden = !open;
  }

  function splitCsvLine(line) {
    const out = [];
    let cur = "";
    let quoted = false;
    for (let i = 0; i < line.length; i += 1) {
      const ch = line[i];
      if (ch === '"') {
        if (quoted && line[i + 1] === '"') {
          cur += '"';
          i += 1;
        } else {
          quoted = !quoted;
        }
      } else if (ch === "," && !quoted) {
        out.push(cur.trim());
        cur = "";
      } else {
        cur += ch;
      }
    }
    out.push(cur.trim());
    return out;
  }

  function normalizeSalesRows(rows) {
    return (rows || []).map((r, i) => {
      const rawDate = r.date || r.order_date || r.sale_date || "";
      const parsedDate = rawDate ? new Date(rawDate) : null;
      const dateIso =
        parsedDate && !Number.isNaN(parsedDate.getTime())
          ? parsedDate.toISOString().slice(0, 10)
          : rawDate || "—";
      const timestamp =
        parsedDate && !Number.isNaN(parsedDate.getTime()) ? parsedDate.getTime() : 0;

      const qty = Number(r.quantity_sold ?? r.qty ?? r.quantity ?? r.units ?? 0) || 0;
      const revenue = Number(r.revenue ?? r.total_revenue ?? r.amount ?? 0) || 0;
      const profit = Number(r.profit ?? r.total_profit ?? revenue * 0.25) || 0;

      return {
        date: dateIso,
        timestamp,
        orderId: String(r.orderId || r.order_id || r.order || r.id || `ORD-${i + 1}`),
        product: String(r.product || r.product_name || r.item || `Item ${i + 1}`),
        channel: String(r.channel || r.source || r.category || "Direct"),
        qty,
        revenue,
        profit,
      };
    });
  }

  function parseCsv(text) {
    const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
    if (lines.length < 2) return [];
    const headers = splitCsvLine(lines[0]).map((h) =>
      h.toLowerCase().replace(/[^a-z0-9_]/g, "_")
    );
    const rawRows = lines.slice(1).map((line) => {
      const cols = splitCsvLine(line);
      const row = {};
      headers.forEach((h, idx) => {
        row[h] = cols[idx] ?? "";
      });
      return row;
    });
    return normalizeSalesRows(rawRows);
  }

  function getWindowedRecords() {
    const withTs = state.records.filter((r) => r.timestamp > 0);
    let base = state.records;

    if (state.window !== "all" && withTs.length > 0) {
      const days = state.window === "7d" ? 7 : state.window === "30d" ? 30 : 90;
      const maxTs = Math.max(...withTs.map((r) => r.timestamp));
      const cutoff = maxTs - days * 24 * 60 * 60 * 1000;
      base = state.records.filter((r) => r.timestamp >= cutoff);
    }

    const q = (els.searchInput?.value || "").trim().toLowerCase();
    if (!q) return base;
    return base.filter(
      (r) =>
        r.orderId.toLowerCase().includes(q) ||
        r.product.toLowerCase().includes(q) ||
        r.channel.toLowerCase().includes(q)
    );
  }

  function drawFallbackChart(canvas, labels, revenues, orders) {
    const bounds = canvas.getBoundingClientRect();
    const ratio = window.devicePixelRatio || 1;
    const width = Math.max(320, Math.floor(bounds.width));
    const height = Math.max(240, Math.floor(bounds.height || 260));
    canvas.width = width * ratio;
    canvas.height = height * ratio;
    const ctx = canvas.getContext("2d");
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, width, height);

    const padding = { top: 26, right: 50, bottom: 42, left: 62 };
    const plotWidth = width - padding.left - padding.right;
    const plotHeight = height - padding.top - padding.bottom;
    const maxRevenue = Math.max(...revenues, 1);
    const maxOrders = Math.max(...orders, 1);
    const colors = ["#2563eb", "#0ea5e9", "#14b8a6", "#8b5cf6", "#f59e0b", "#ec4899"];

    ctx.font = "12px Inter, sans-serif";
    ctx.fillStyle = "#64748b";
    ctx.strokeStyle = "#e2e8f0";
    for (let tick = 0; tick <= 4; tick += 1) {
      const y = padding.top + (plotHeight / 4) * tick;
      ctx.beginPath();
      ctx.moveTo(padding.left, y);
      ctx.lineTo(width - padding.right, y);
      ctx.stroke();
      const value = Math.round(maxRevenue * (1 - tick / 4));
      ctx.fillText(`₹${new Intl.NumberFormat("en-IN", { notation: "compact", maximumFractionDigits: 1 }).format(value)}`, 4, y + 4);
    }

    const visible = Math.min(labels.length, 30);
    const start = Math.max(0, labels.length - visible);
    const barWidth = Math.max(3, (plotWidth / visible) * 0.64);
    const points = [];
    for (let index = start; index < labels.length; index += 1) {
      const position = index - start;
      const x = padding.left + (position + 0.5) * (plotWidth / visible);
      const barHeight = (revenues[index] / maxRevenue) * plotHeight;
      ctx.fillStyle = colors[position % colors.length];
      ctx.fillRect(x - barWidth / 2, padding.top + plotHeight - barHeight, barWidth, barHeight);
      points.push([x, padding.top + plotHeight - (orders[index] / maxOrders) * plotHeight]);
    }

    ctx.strokeStyle = "#f97316";
    ctx.lineWidth = 3;
    ctx.beginPath();
    points.forEach(([x, y], index) => (index ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.stroke();
    ctx.fillStyle = "#0f172a";
    ctx.fillText("Revenue", padding.left, 16);
    ctx.fillStyle = "#f97316";
    ctx.fillText("— Orders", padding.left + 62, 16);
    ctx.fillStyle = "#64748b";
    ctx.fillText(`${visible} most recent days`, width - padding.right - 110, height - 12);
  }

  function renderChart(records) {
    const canvas = document.getElementById("salesTrendChart");
    if (!canvas) return;
    if (els.chartEmpty) els.chartEmpty.hidden = records.length > 0;

    state.chart?.destroy();
    if (!records.length) return;

    const byDate = new Map();
    records.forEach((r) => {
      const cur = byDate.get(r.date) || { revenue: 0, orders: 0 };
      cur.revenue += r.revenue;
      cur.orders += 1;
      byDate.set(r.date, cur);
    });

    const labels = Array.from(byDate.keys()).sort();
    const revenues = labels.map((k) => byDate.get(k).revenue);
    const orders = labels.map((k) => byDate.get(k).orders);

    if (typeof Chart === "undefined") {
      drawFallbackChart(canvas, labels, revenues, orders);
      return;
    }

    const barColors = ["#2563eb", "#0ea5e9", "#14b8a6", "#8b5cf6", "#f59e0b", "#ec4899"];
    state.chart = new Chart(canvas.getContext("2d"), {
      type: "bar",
      data: {
        labels,
        datasets: [
          {
            label: "Revenue (₹)",
            data: revenues,
            backgroundColor: revenues.map((_, index) => barColors[index % barColors.length]),
            borderRadius: 6,
            maxBarThickness: 28,
            yAxisID: "y",
          },
          {
            type: "line",
            label: "Orders",
            data: orders,
            borderColor: "#f97316",
            backgroundColor: "#f97316",
            pointBackgroundColor: "#ffffff",
            pointBorderColor: "#f97316",
            pointRadius: 3,
            borderWidth: 3,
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

  function renderSales() {
    const rows = getWindowedRecords();
    const orderIds = new Set(rows.map((r) => r.orderId));
    const ordersCount = orderIds.size || rows.length;
    const totalRevenue = rows.reduce((sum, r) => sum + r.revenue, 0);
    const totalUnits = rows.reduce((sum, r) => sum + r.qty, 0);
    const aov = ordersCount > 0 ? totalRevenue / ordersCount : 0;

    els.ordersVal.textContent = fmtNum(ordersCount);
    els.revenueVal.textContent = fmtINR(totalRevenue);
    els.aovVal.textContent = fmtINR(aov);
    els.unitsVal.textContent = fmtNum(totalUnits);

    const active = state.records.length > 0;
    els.ordersHint.textContent = active ? `Window: ${state.window.toUpperCase()}` : "Awaiting upload";
    els.revenueHint.textContent = active ? "Gross recorded" : "Awaiting upload";
    els.aovHint.textContent = active ? "Revenue ÷ Orders" : "Awaiting upload";
    els.unitsHint.textContent = active ? "Total line qty" : "Awaiting upload";

    els.rangeCaption.textContent = active
      ? `${rows.length} ledger rows (${state.window.toUpperCase()})`
      : "No period loaded";
    els.rowCount.textContent = `${fmtNum(rows.length)} records`;

    if (!rows.length) {
      els.tbody.innerHTML = `<tr class="empty-row"><td colspan="7">${
        active
          ? "No sales records match the current search or timeframe."
          : 'No sales records loaded. Click <strong>Upload Sales Data</strong> to begin.'
      }</td></tr>`;
      renderChart([]);
      return;
    }

    els.tbody.innerHTML = rows
      .slice(0, 200)
      .map(
        (r) => `
        <tr>
          <td class="tabular-num">${r.date}</td>
          <td class="tabular-num">${r.orderId}</td>
          <td>${r.product}</td>
          <td>${r.channel}</td>
          <td class="num-col tabular-num">${fmtNum(r.qty)}</td>
          <td class="num-col tabular-num">${fmtINR(r.revenue)}</td>
          <td class="num-col tabular-num">${fmtINR(r.profit)}</td>
        </tr>`
      )
      .join("");

    renderChart(rows);
  }

  function enableControls(enabled) {
    els.body.classList.toggle("is-empty-state", !enabled);
    if (els.searchInput) els.searchInput.disabled = !enabled;
    if (els.exportBtn) els.exportBtn.disabled = !enabled;
    els.filterChips.forEach((btn) => (btn.disabled = !enabled));
  }

  function exportCsv() {
    const rows = getWindowedRecords();
    if (!rows.length) return;
    const header = ["date,order_id,product,channel,qty,revenue,profit"];
    const lines = rows.map((r) =>
      [
        `"${r.date}"`,
        `"${r.orderId.replace(/"/g, '""')}"`,
        `"${r.product.replace(/"/g, '""')}"`,
        `"${r.channel.replace(/"/g, '""')}"`,
        r.qty,
        r.revenue,
        r.profit,
      ].join(",")
    );
    const blob = new Blob([header.concat(lines).join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "profitpro-sales-ledger.csv";
    a.click();
    URL.revokeObjectURL(url);
    toast("Exported sales CSV.", "success");
  }

  async function handleFileUpload() {
    const file = els.fileInput?.files?.[0];
    if (!file) return;
    toast("Uploading sales dataset...", "info");

    try {
      let records = [];
      try {
        const fd = new FormData();
        fd.append("file", file);
        const res = await fetch(`${API_BASE}/sales/upload`, { method: "POST", body: fd });
        if (res.ok) {
          const data = await res.json();
          if (Array.isArray(data.records)) records = normalizeSalesRows(data.records);
        }
      } catch (_) {
        // Offline/static fallback
      }

      if (!records.length) {
        const text = await file.text();
        if (file.name.toLowerCase().endsWith(".json")) {
          const parsed = JSON.parse(text);
          records = normalizeSalesRows(Array.isArray(parsed) ? parsed : parsed.records || []);
        } else {
          records = parseCsv(text);
        }
      }

      if (!records.length) throw new Error("No valid sales rows found in file.");

      state.records = records;
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ filename: file.name, records }));
      els.statusText.textContent = `Showing ${fmtNum(records.length)} sales rows from ${file.name}.`;
      enableControls(true);
      renderSales();
      toast(`Loaded ${file.name}.`, "success");
    } catch (err) {
      toast(err.message || "Failed to upload sales data.", "error");
    } finally {
      els.fileInput.value = "";
    }
  }

  function syncAlertBadges() {
    const saved = localStorage.getItem(DASHBOARD_STORAGE_KEY);
    if (!saved) return;
    try {
      const data = JSON.parse(saved);
      const count = Number(data?.alerts?.count ?? 0) || 0;
      if (els.sidebarBadge) {
        els.sidebarBadge.textContent = String(count);
        els.sidebarBadge.hidden = count === 0;
      }
      if (els.topbarBadge) {
        els.topbarBadge.textContent = String(count);
        els.topbarBadge.hidden = count === 0;
      }
    } catch (_) {
      // Ignore malformed cache
    }
  }

  function bindEvents() {
    els.openSidebarBtn?.addEventListener("click", () => setSidebarOpen(true));
    els.closeSidebarBtn?.addEventListener("click", () => setSidebarOpen(false));
    els.backdrop?.addEventListener("click", () => setSidebarOpen(false));
    els.upgradePlanBtn?.addEventListener("click", () => {
      window.location.href = "setting.html#billing";
    });

    els.uploadBtn?.addEventListener("click", () => els.fileInput?.click());
    els.fileInput?.addEventListener("change", handleFileUpload);
    els.exportBtn?.addEventListener("click", exportCsv);
    els.searchInput?.addEventListener("input", renderSales);

    els.filterChips.forEach((btn) => {
      btn.addEventListener("click", () => {
        state.window = btn.dataset.window || "all";
        els.filterChips.forEach((b) => b.classList.toggle("is-active", b === btn));
        renderSales();
      });
    });
  }

  bindEvents();
  syncAlertBadges();

  const cachedSales = localStorage.getItem(STORAGE_KEY);
  if (cachedSales) {
    try {
      const parsed = JSON.parse(cachedSales);
      if (Array.isArray(parsed?.records) && parsed.records.length) {
        state.records = normalizeSalesRows(parsed.records);
        els.statusText.textContent = `Showing ${fmtNum(state.records.length)} sales rows from ${parsed.filename || "saved dataset"}.`;
        enableControls(true);
        renderSales();
      }
    } catch (_) {
      localStorage.removeItem(STORAGE_KEY);
    }
  }

  // The dashboard upload persists a common sales ledger in the API. Load it
  // automatically so Sales is populated without asking the user to upload it twice.
  (async () => {
    try {
      const res = await fetch(`${API_BASE}/sales?limit=5000`);
      if (!res.ok) return;
      const data = await res.json();
      if (!Array.isArray(data.records) || !data.records.length) return;
      state.records = normalizeSalesRows(data.records);
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ filename: "shared dataset", records: state.records }));
      els.statusText.textContent = `Showing ${fmtNum(state.records.length)} sales rows from the active dataset.`;
      enableControls(true);
      renderSales();
    } catch (_) {
      // Retain cached data when the API is unavailable.
    }
  })();
})();
