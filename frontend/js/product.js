(() => {
  const API_BASE = window.PROFITPRO_API_BASE ||
    (window.location.port === "8000" ? "/api" : "http://127.0.0.1:8000/api");
  const STORAGE_KEY = "profitpro_dashboard_dataset_v1";

  const state = {
    products: [],
    filter: "all",
    activeSku: null,
  };

  const els = {
    body: document.body,
    sidebar: document.getElementById("sidebar"),
    backdrop: document.getElementById("sidebarBackdrop"),
    openSidebarBtn: document.getElementById("openSidebarBtn"),
    closeSidebarBtn: document.getElementById("closeSidebarBtn"),
    upgradePlanBtn: document.getElementById("upgradePlanBtn"),
    importBtn: document.getElementById("importProductsBtn"),
    exportBtn: document.getElementById("exportProductsBtn"),
    fileInput: document.getElementById("productFileInput"),
    searchInput: document.getElementById("productSearch"),
    statusText: document.getElementById("productsStatusText"),
    filterChips: Array.from(document.querySelectorAll(".filter-toolbar .chip-btn")),
    sumSkus: document.getElementById("sumTotalSkus"),
    sumLow: document.getElementById("sumLowStock"),
    sumValue: document.getElementById("sumStockValue"),
    sumSkuHint: document.getElementById("sumSkuHint"),
    sumLowHint: document.getElementById("sumLowHint"),
    sumValueHint: document.getElementById("sumValueHint"),
    countLabel: document.getElementById("catalogCountLabel"),
    tbody: document.getElementById("productsCatalogBody"),
    sidebarBadge: document.getElementById("sidebarAlertCount"),
    topbarBadge: document.getElementById("topbarNotifBadge"),
    dialog: document.getElementById("restockDialog"),
    restockForm: document.getElementById("restockForm"),
    restockLabel: document.getElementById("restockProductLabel"),
    restockQtyInput: document.getElementById("restockQtyInput"),
    closeDialogBtn: document.getElementById("closeRestockDialog"),
    cancelRestockBtn: document.getElementById("cancelRestockBtn"),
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

  function parseCsv(text) {
    const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
    if (lines.length < 2) return [];
    const headers = lines[0]
      .split(",")
      .map((h) => h.trim().toLowerCase().replace(/[^a-z0-9_]/g, "_"));

    return lines.slice(1).map((line, i) => {
      const cols = line.split(",").map((c) => c.trim().replace(/^"|"$/g, ""));
      const row = {};
      headers.forEach((h, idx) => {
        row[h] = cols[idx] ?? "";
      });
      const name = row.product || row.product_name || row.item || `Item ${i + 1}`;
      const sku = row.sku || `SKU-${i + 1}`;
      const category = row.category || "General";
      const stock = Number(row.stock ?? row.current_stock ?? row.on_hand ?? 0) || 0;
      const sold = Number(row.quantity_sold ?? row.qty ?? row.sold ?? 0) || 0;
      const revenue = Number(row.revenue ?? row.total_revenue ?? 0) || 0;
      const profit = Number(row.profit ?? row.total_profit ?? revenue * 0.25) || 0;
      const cost = Number(row.cost_price ?? row.unit_cost ?? 0) || 0;
      const target = Number(row.target ?? row.expected_sales ?? Math.max(sold, 100)) || 100;

      let statusKey = "healthy";
      let statusLabel = "On Track";
      if (sold / target >= 1.25) {
        statusKey = "oversold";
        statusLabel = "Over-Sold";
      } else if (stock <= 60) {
        statusKey = "low";
        statusLabel = "Low Stock";
      }

      return { sku, name, category, stock, sold, revenue, profit, cost, statusKey, statusLabel };
    });
  }

  function updateBadges(products) {
    const alerts = products.filter((p) => p.statusKey === "low" || p.statusKey === "oversold").length;
    if (els.sidebarBadge) {
      els.sidebarBadge.textContent = String(alerts);
      els.sidebarBadge.hidden = alerts === 0;
    }
    if (els.topbarBadge) {
      els.topbarBadge.textContent = String(alerts);
      els.topbarBadge.hidden = alerts === 0;
    }
  }

  function renderSummary() {
    const totalSkus = state.products.length;
    const lowCount = state.products.filter((p) => p.statusKey === "low").length;
    const valuation = state.products.reduce((acc, p) => acc + p.stock * p.cost, 0);

    els.sumSkus.textContent = fmtNum(totalSkus);
    els.sumLow.textContent = fmtNum(lowCount);
    els.sumValue.textContent = fmtINR(valuation);

    els.sumSkuHint.textContent = totalSkus ? "Loaded from dataset" : "Awaiting dataset";
    els.sumLowHint.textContent = lowCount ? "Restock recommended" : "No low stock";
    els.sumValueHint.textContent = valuation ? "Cost × On-Hand" : "Add cost_price to value";

    updateBadges(state.products);
  }

  function renderTable() {
    const q = (els.searchInput?.value || "").trim().toLowerCase();
    const rows = state.products.filter((p) => {
      const matchesFilter = state.filter === "all" || p.statusKey === state.filter;
      const matchesQuery =
        !q ||
        p.sku.toLowerCase().includes(q) ||
        p.name.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q);
      return matchesFilter && matchesQuery;
    });

    els.countLabel.textContent = `${fmtNum(rows.length)} items`;

    if (!rows.length) {
      els.tbody.innerHTML = `<tr class="empty-row"><td colspan="9">No products match the current filter.</td></tr>`;
      return;
    }

    els.tbody.innerHTML = rows
      .map(
        (p) => `
        <tr>
          <td class="tabular-num">${p.sku}</td>
          <td>${p.name}</td>
          <td>${p.category}</td>
          <td class="num-col tabular-num">${fmtNum(p.stock)}</td>
          <td class="num-col tabular-num">${fmtNum(p.sold)}</td>
          <td class="num-col tabular-num">${fmtINR(p.revenue)}</td>
          <td class="num-col tabular-num">${fmtINR(p.profit)}</td>
          <td>${p.statusLabel}</td>
          <td>
            <button type="button" class="btn-outline" data-restock-sku="${p.sku}">Restock</button>
          </td>
        </tr>`
      )
      .join("");
  }

  function enableControls(enabled) {
    if (els.searchInput) els.searchInput.disabled = !enabled;
    if (els.exportBtn) els.exportBtn.disabled = !enabled;
    els.filterChips.forEach((btn) => (btn.disabled = !enabled));
    els.body.classList.toggle("is-empty-state", !enabled);
  }

  function exportCsv() {
    if (!state.products.length) return;
    const header = ["sku,product,category,stock,sold,revenue,profit,status"];
    const lines = state.products.map((p) =>
      [
        `"${p.sku}"`,
        `"${p.name.replace(/"/g, '""')}"`,
        `"${p.category.replace(/"/g, '""')}"`,
        p.stock,
        p.sold,
        p.revenue,
        p.profit,
        `"${p.statusLabel}"`,
      ].join(",")
    );
    const blob = new Blob([header.concat(lines).join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "profitpro-products.csv";
    a.click();
    URL.revokeObjectURL(url);
    toast("Exported products CSV.", "success");
  }

  function openRestockDialog(sku) {
    const prod = state.products.find((p) => p.sku === sku);
    if (!prod || !els.dialog) return;
    state.activeSku = sku;
    els.restockLabel.textContent = `${prod.name} (SKU: ${prod.sku}, Stock: ${fmtNum(prod.stock)})`;
    els.restockQtyInput.value = "50";
    if (typeof els.dialog.showModal === "function") {
      els.dialog.showModal();
    } else {
      els.dialog.setAttribute("open", "");
    }
  }

  function closeRestockDialog() {
    if (!els.dialog) return;
    if (typeof els.dialog.close === "function") els.dialog.close();
    else els.dialog.removeAttribute("open");
    state.activeSku = null;
  }

  async function saveRestock(e) {
    e.preventDefault();
    const addQty = Number(els.restockQtyInput?.value || 0);
    if (!state.activeSku || addQty <= 0) return;

    const prod = state.products.find((p) => p.sku === state.activeSku);
    if (!prod) return;

    prod.stock += addQty;
    if (prod.statusKey === "low" && prod.stock > 60) {
      prod.statusKey = "healthy";
      prod.statusLabel = "On Track";
    }

    try {
      await fetch(`${API_BASE}/products/${encodeURIComponent(prod.sku)}/restock`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ quantity_added: addQty }),
      });
    } catch (_) {
      // Local state still updates during offline demo
    }

    renderSummary();
    renderTable();
    toast(`Added ${fmtNum(addQty)} units to ${prod.sku}.`, "success");
    closeRestockDialog();
  }

  async function handleFileImport() {
    const file = els.fileInput?.files?.[0];
    if (!file) return;
    toast("Importing products...", "info");

    try {
      let products = [];
      try {
        const fd = new FormData();
        fd.append("file", file);
        const res = await fetch(`${API_BASE}/products/import`, { method: "POST", body: fd });
        if (res.ok) {
          const data = await res.json();
          products = Array.isArray(data.products) ? data.products : [];
        }
      } catch (_) {
        // Fallback to local parser
      }

      if (!products.length) {
        const text = await file.text();
        products = file.name.endsWith(".json")
          ? (JSON.parse(text) || []).map((r, i) => ({
              sku: r.sku || `SKU-${i + 1}`,
              name: r.product || r.name || `Item ${i + 1}`,
              category: r.category || "General",
              stock: Number(r.stock ?? r.current_stock ?? 0) || 0,
              sold: Number(r.sold ?? r.quantity_sold ?? 0) || 0,
              revenue: Number(r.revenue ?? 0) || 0,
              profit: Number(r.profit ?? 0) || 0,
              cost: Number(r.cost_price ?? r.cost ?? 0) || 0,
              statusKey: "healthy",
              statusLabel: "On Track",
            }))
          : parseCsv(text);
      }

      state.products = products;
      els.statusText.textContent = `Showing ${fmtNum(products.length)} items from ${file.name}.`;
      enableControls(products.length > 0);
      renderSummary();
      renderTable();
      toast(`Imported ${file.name}.`, "success");
    } catch (err) {
      toast(err.message || "Import failed.", "error");
    }
  }

  function bindEvents() {
    els.openSidebarBtn?.addEventListener("click", () => setSidebarOpen(true));
    els.closeSidebarBtn?.addEventListener("click", () => setSidebarOpen(false));
    els.backdrop?.addEventListener("click", () => setSidebarOpen(false));

    els.upgradePlanBtn?.addEventListener("click", () => {
      window.location.href = "settings.html#billing";
    });

    els.importBtn?.addEventListener("click", () => els.fileInput?.click());
    els.fileInput?.addEventListener("change", handleFileImport);
    els.exportBtn?.addEventListener("click", exportCsv);
    els.searchInput?.addEventListener("input", renderTable);

    els.filterChips.forEach((btn) => {
      btn.addEventListener("click", () => {
        state.filter = btn.dataset.filter || "all";
        els.filterChips.forEach((b) => b.classList.toggle("is-active", b === btn));
        renderTable();
      });
    });

    els.tbody?.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-restock-sku]");
      if (btn) openRestockDialog(btn.getAttribute("data-restock-sku"));
    });

    els.closeDialogBtn?.addEventListener("click", closeRestockDialog);
    els.cancelRestockBtn?.addEventListener("click", closeRestockDialog);
    els.restockForm?.addEventListener("submit", saveRestock);
  }

  bindEvents();

  const saved = localStorage.getItem(STORAGE_KEY);
  if (saved) {
    try {
      const parsed = JSON.parse(saved);
      if (Array.isArray(parsed?.products) && parsed.products.length) {
        state.products = parsed.products.map((p, i) => ({
          sku: p.sku || `SKU-${i + 1}`,
          name: p.name || `Item ${i + 1}`,
          category: p.category || "General",
          stock: Number(p.stock ?? 0) || 0,
          sold: Number(p.qty ?? p.sold ?? 0) || 0,
          revenue: Number(p.revenue ?? 0) || 0,
          profit: Number(p.profit ?? 0) || 0,
          cost: Number(p.cost ?? 0) || 0,
          statusKey:
            p.status === "Over-Sold" ? "oversold" : p.status === "Low Stock" ? "low" : "healthy",
          statusLabel: p.status || "On Track",
        }));
        els.statusText.textContent = `Loaded ${fmtNum(state.products.length)} items from ${parsed.filename || "saved dataset"}.`;
        enableControls(true);
        renderSummary();
        renderTable();
      }
    } catch (_) {
      // Ignore malformed cached payload
    }
  }
})();
