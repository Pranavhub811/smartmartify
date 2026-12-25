(() => {
  const API_BASE = window.PROFITPRO_API_BASE ||
    (window.location.port === "8000" ? "/api" : "http://127.0.0.1:8000/api");
  const STORAGE_KEY = "profitpro_dashboard_dataset_v1";

  const state = {
    dataset: null,
    categories: [],
    chart: null,
  };

  const els = {
    body: document.body,
    sidebar: document.getElementById("sidebar"),
    backdrop: document.getElementById("sidebarBackdrop"),
    openSidebarBtn: document.getElementById("openSidebarBtn"),
    closeSidebarBtn: document.getElementById("closeSidebarBtn"),
    upgradePlanBtn: document.getElementById("upgradePlanBtn"),
    periodSelect: document.getElementById("reportPeriodSelect"),
    exportCsvBtn: document.getElementById("exportCsvBtn"),
    printReportBtn: document.getElementById("printReportBtn"),
    statusText: document.getElementById("reportStatusText"),
    netProfit: document.getElementById("reportNetProfit"),
    profitDelta: document.getElementById("reportProfitDelta"),
    marginPct: document.getElementById("reportMarginPct"),
    marginHint: document.getElementById("reportMarginHint"),
    topContributor: document.getElementById("reportTopContributor"),
    topShare: document.getElementById("reportTopShare"),
    chartEmpty: document.getElementById("categoryChartEmpty"),
    insightsList: document.getElementById("reportInsightsList"),
    ledgerBody: document.getElementById("categoryLedgerBody"),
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

  function buildCategories(products) {
    const map = new Map();
    (products || []).forEach((p) => {
      const cat = p.category || "General";
      const cur = map.get(cat) || { category: cat, units: 0, revenue: 0, profit: 0 };
      cur.units += Number(p.qty ?? p.sold ?? 0) || 0;
      cur.revenue += Number(p.revenue ?? 0) || 0;
      cur.profit += Number(p.profit ?? 0) || 0;
      map.set(cat, cur);
    });

    return Array.from(map.values())
      .map((c) => ({
        ...c,
        marginPct: c.revenue > 0 ? Math.round((c.profit / c.revenue) * 1000) / 10 : 0,
      }))
      .sort((a, b) => b.profit - a.profit);
  }

  function renderChart(categories) {
    const canvas = document.getElementById("categoryProfitChart");
    if (!canvas || typeof Chart === "undefined") return;
    if (els.chartEmpty) els.chartEmpty.hidden = categories.length > 0;

    state.chart?.destroy();
    if (!categories.length) return;

    const categoryColors = ["#2563eb", "#14b8a6", "#8b5cf6", "#f59e0b", "#ec4899", "#22c55e", "#f97316"];
    state.chart = new Chart(canvas.getContext("2d"), {
      type: "bar",
      data: {
        labels: categories.map((c) => c.category),
        datasets: [
          {
            label: "Profit (₹)",
            data: categories.map((c) => c.profit),
            backgroundColor: categories.map((_, index) => categoryColors[index % categoryColors.length]),
            borderRadius: 8,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { display: false },
          tooltip: { callbacks: { label: (context) => ` ${fmtINR(context.parsed.y)}` } },
        },
        scales: { y: { beginAtZero: true } },
      },
    });
  }

  function renderReports(data) {
    state.dataset = data;
    const products = Array.isArray(data?.products) ? data.products : [];
    const suppliedCategories = Array.isArray(data?.categories) ? data.categories : [];
    const categories = suppliedCategories.length ? suppliedCategories : buildCategories(products);
    state.categories = categories;

    const hasData = products.length > 0 || categories.length > 0;
    els.body.classList.toggle("is-empty-state", !hasData);
    if (els.periodSelect) {
      els.periodSelect.disabled = !hasData;
      if (hasData) {
        const periods = data.periods?.length ? data.periods : ["Uploaded Dataset"];
        els.periodSelect.innerHTML = periods.map((p) => `<option value="${p}">${p}</option>`).join("");
      }
    }
    if (els.exportCsvBtn) els.exportCsvBtn.disabled = !hasData;
    if (els.printReportBtn) els.printReportBtn.disabled = !hasData;

    if (!hasData) return;

    const totalRevenue = Number(data.kpis?.revenue ?? data.revenue ?? 0) || 0;
    const totalProfit = Number(data.kpis?.profit ?? data.profit ?? 0) || 0;
    const margin = Number.isFinite(Number(data.marginPct))
      ? Number(data.marginPct).toFixed(1)
      : totalRevenue > 0
        ? ((totalProfit / totalRevenue) * 100).toFixed(1)
        : "0.0";
    const topCat = categories[0];
    const topSharePct =
      topCat && totalProfit > 0 ? Math.round((topCat.profit / totalProfit) * 100) : 0;

    els.statusText.textContent = `Report generated from ${data.filename || "uploaded dataset"}.`;
    els.netProfit.textContent = fmtINR(totalProfit);
    els.profitDelta.textContent = `Revenue: ${fmtINR(totalRevenue)}`;
    els.marginPct.textContent = `${margin}%`;
    els.marginHint.textContent = "Profit ÷ Revenue";
    els.topContributor.textContent = topCat ? topCat.category : "—";
    els.topShare.textContent = topCat ? `${topSharePct}% of net profit` : "No breakdown";

    const alertCount = Number(data.alerts?.count ?? 0) || 0;
    if (els.sidebarBadge) {
      els.sidebarBadge.textContent = String(alertCount);
      els.sidebarBadge.hidden = alertCount === 0;
    }
    if (els.topbarBadge) {
      els.topbarBadge.textContent = String(alertCount);
      els.topbarBadge.hidden = alertCount === 0;
    }

    els.ledgerBody.innerHTML = categories
      .map(
        (c) => `
        <tr>
          <td>${c.category}</td>
          <td class="num-col tabular-num">${fmtNum(c.units)}</td>
          <td class="num-col tabular-num">${fmtINR(c.revenue)}</td>
          <td class="num-col tabular-num">${fmtINR(c.profit)}</td>
          <td class="num-col tabular-num">${c.marginPct}%</td>
        </tr>`
      )
      .join("");

    const takeaways = [
      `Net profit stands at ${fmtINR(totalProfit)} with a ${margin}% gross margin.`,
      topCat ? `${topCat.category} is the leading profit category (${topSharePct}%).` : "No category leader yet.",
      ...(Array.isArray(data.insights) ? data.insights.slice(0, 2) : []),
    ];

    els.insightsList.innerHTML = takeaways
      .map(
        (t) => `
        <li>
          <span class="insight-icon" aria-hidden="true">↗</span>
          <p>${t}</p>
        </li>`
      )
      .join("");

    renderChart(categories);
  }

  function exportCsv() {
    if (!state.categories.length) return;
    const header = ["category,units_sold,revenue,profit,margin_pct"];
    const rows = state.categories.map((c) =>
      [`"${c.category.replace(/"/g, '""')}"`, c.units, c.revenue, c.profit, c.marginPct].join(",")
    );
    const blob = new Blob([header.concat(rows).join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "profitpro-category-report.csv";
    a.click();
    URL.revokeObjectURL(url);
    toast("Exported category report CSV.", "success");
  }

  function bindEvents() {
    els.openSidebarBtn?.addEventListener("click", () => setSidebarOpen(true));
    els.closeSidebarBtn?.addEventListener("click", () => setSidebarOpen(false));
    els.backdrop?.addEventListener("click", () => setSidebarOpen(false));
    els.upgradePlanBtn?.addEventListener("click", () => {
      window.location.href = "setting.html#billing";
    });
    els.exportCsvBtn?.addEventListener("click", exportCsv);
    els.printReportBtn?.addEventListener("click", () => window.print());
  }

  bindEvents();

  const saved = localStorage.getItem(STORAGE_KEY);
  if (saved) {
    try {
      renderReports(JSON.parse(saved));
    } catch (_) {
      localStorage.removeItem(STORAGE_KEY);
    }
  }

  // Prefer the complete server-side aggregation over an older browser cache.
  (async () => {
    try {
      const res = await fetch(`${API_BASE}/reports/profit`);
      if (!res.ok) return;
      const data = await res.json();
      if (Array.isArray(data.categories) && data.categories.length) renderReports(data);
    } catch (_) {
      // Keep the cached report available during an offline preview.
    }
  })();
})();
