(() => {
  const API_BASE = window.PROFITPRO_API_BASE ||
    (window.location.port === "8000" ? "/api" : "http://127.0.0.1:8000/api");
  const STORAGE_KEY = "profitpro_inventory_dataset_v1";
  const DASHBOARD_STORAGE_KEY = "profitpro_dashboard_dataset_v1";

  const state = {
    items: [],
    stockFilter: "all",
  };

  const els = {
    body: document.body,
    sidebar: document.getElementById("sidebar"),
    backdrop: document.getElementById("sidebarBackdrop"),
    openSidebarBtn: document.getElementById("openSidebarBtn"),
    closeSidebarBtn: document.getElementById("closeSidebarBtn"),
    upgradePlanBtn: document.getElementById("upgradePlanBtn"),
    uploadBtn: document.getElementById("uploadInventoryBtn"),
    fileInput: document.getElementById("inventoryFileInput"),
    exportBtn: document.getElementById("exportReorderBtn"),
    searchInput: document.getElementById("inventorySearch"),
    filterChips: Array.from(document.querySelectorAll(".filter-toolbar .chip-btn")),
    statusText: document.getElementById("inventoryStatusText"),
    rowCount: document.getElementById("inventoryRowCount"),
    onHandVal: document.getElementById("invOnHandValue"),
    reorderCount: document.getElementById("invReorderCount"),
    valuationVal: document.getElementById("invValuationValue"),
    onHandHint: document.getElementById("invOnHandHint"),
    reorderHint: document.getElementById("invReorderHint"),
    valuationHint: document.getElementById("invValuationHint"),
    tbody: document.getElementById("inventoryLedgerBody"),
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

  function classifyHealth(onHand, reorderLevel, sold, target) {
    if (target > 0 && sold / target >= 1.25) {
      return { key: "oversold", label: "Over-Sold" };
    }
    if (onHand <= reorderLevel) {
      return { key: "low", label: "Low Stock" };
    }
    return { key: "healthy", label: "Healthy" };
  }

  function normalizeInventoryRows(rows) {
    return (rows || []).map((r, i) => {
      const sku = String(r.sku || `SKU-${i + 1}`);
      const item = String(r.item || r.product || r.product_name || r.name || `Item ${i + 1}`);
      const location = String(r.location || r.warehouse || r.category || "Main WH");
      const onHand = Number(r.on_hand ?? r.stock ?? r.current_stock ?? r.qty ?? 0) || 0;
      const reorderLevel = Number(r.reorder_level ?? r.low_stock_threshold ?? 60) || 60;
      const dailyVelocity = Number(r.daily_velocity ?? r.avg_daily_sales ?? 10) || 10;
      const sold = Number(r.quantity_sold ?? r.sold ?? 0) || 0;
      const target = Number(r.target ?? r.expected_sales ?? 0) || 0;
      const unitCost = Number(r.cost_price ?? r.unit_cost ?? r.cost ?? 0) || 0;
      const coverDays = dailyVelocity > 0 ? Math.max(0, Math.round(onHand / dailyVelocity)) : 0;
      const health = classifyHealth(onHand, reorderLevel, sold, target);

      return {
        sku,
        item,
        location,
        onHand,
        reorderLevel,
        dailyVelocity,
        sold,
        target,
        unitCost,
        coverDays,
        healthKey: health.key,
        healthLabel: health.label,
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
    return normalizeInventoryRows(rawRows);
  }

  function getFilteredItems() {
    const q = (els.searchInput?.value || "").trim().toLowerCase();
    return state.items.filter((it) => {
      const matchesFilter = state.stockFilter === "all" || it.healthKey === state.stockFilter;
      const matchesQuery =
        !q ||
        it.sku.toLowerCase().includes(q) ||
        it.item.toLowerCase().includes(q) ||
        it.location.toLowerCase().includes(q);
      return matchesFilter && matchesQuery;
    });
  }

  function syncBadges() {
    const alertCount = state.items.filter(
      (it) => it.healthKey === "low" || it.healthKey === "oversold"
    ).length;
    if (els.sidebarBadge) {
      els.sidebarBadge.textContent = String(alertCount);
      els.sidebarBadge.hidden = alertCount === 0;
    }
    if (els.topbarBadge) {
      els.topbarBadge.textContent = String(alertCount);
      els.topbarBadge.hidden = alertCount === 0;
    }
  }

  function renderSummary() {
    const totalOnHand = state.items.reduce((sum, it) => sum + it.onHand, 0);
    const reorderQueue = state.items.filter((it) => it.healthKey === "low").length;
    const valuation = state.items.reduce((sum, it) => sum + it.onHand * it.unitCost, 0);

    els.onHandVal.textContent = fmtNum(totalOnHand);
    els.reorderCount.textContent = fmtNum(reorderQueue);
    els.valuationVal.textContent = fmtINR(valuation);

    const active = state.items.length > 0;
    els.onHandHint.textContent = active ? `${state.items.length} SKUs tracked` : "Awaiting upload";
    els.reorderHint.textContent = active
      ? reorderQueue
        ? "Action required"
        : "No low stock"
      : "Awaiting upload";
    els.valuationHint.textContent = active
      ? valuation
        ? "Cost × On-Hand"
        : "Add cost_price for value"
      : "Awaiting upload";

    syncBadges();
  }

  function renderTable() {
    const rows = getFilteredItems();
    els.rowCount.textContent = `${fmtNum(rows.length)} SKUs`;

    if (!rows.length) {
      els.tbody.innerHTML = `<tr class="empty-row"><td colspan="8">${
        state.items.length
          ? "No SKUs match the active filter or search."
          : 'No stock records loaded. Click <strong>Upload Stock Sheet</strong> to calculate coverage.'
      }</td></tr>`;
      return;
    }

    els.tbody.innerHTML = rows
      .map(
        (it) => `
        <tr>
          <td class="tabular-num">${it.sku}</td>
          <td>${it.item}</td>
          <td>${it.location}</td>
          <td class="num-col tabular-num">${fmtNum(it.onHand)}</td>
          <td class="num-col tabular-num">${fmtNum(it.reorderLevel)}</td>
          <td class="num-col tabular-num">${fmtNum(it.coverDays)}</td>
          <td>${it.healthLabel}</td>
          <td>
            <button type="button" class="btn-outline" data-quick-restock="${it.sku}">Restock +50</button>
          </td>
        </tr>`
      )
      .join("");
  }

  function enableControls(enabled) {
    els.body.classList.toggle("is-empty-state", !enabled);
    if (els.searchInput) els.searchInput.disabled = !enabled;
    if (els.exportBtn) els.exportBtn.disabled = !enabled;
    els.filterChips.forEach((btn) => (btn.disabled = !enabled));
  }

  function exportReorderList() {
    const queue = state.items.filter((it) => it.healthKey === "low" || it.healthKey === "oversold");
    const source = queue.length ? queue : state.items;
    if (!source.length) return;

    const header = ["sku,item,location,on_hand,reorder_level,suggested_order_qty,health"];
    const lines = source.map((it) => {
      const suggested = Math.max(50, it.reorderLevel * 2 - it.onHand);
      return [
        `"${it.sku.replace(/"/g, '""')}"`,
        `"${it.item.replace(/"/g, '""')}"`,
        `"${it.location.replace(/"/g, '""')}"`,
        it.onHand,
        it.reorderLevel,
        suggested,
        `"${it.healthLabel}"`,
      ].join(",");
    });

    const blob = new Blob([header.concat(lines).join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "profitpro-reorder-list.csv";
    a.click();
    URL.revokeObjectURL(url);
    toast("Exported reorder CSV.", "success");
  }

  async function quickRestock(sku) {
    const target = state.items.find((it) => it.sku === sku);
    if (!target) return;

    const addQty = 50;
    target.onHand += addQty;
    target.coverDays =
      target.dailyVelocity > 0 ? Math.max(0, Math.round(target.onHand / target.dailyVelocity)) : 0;
    const nextHealth = classifyHealth(target.onHand, target.reorderLevel, target.sold, target.target);
    target.healthKey = nextHealth.key;
    target.healthLabel = nextHealth.label;

    try {
      await fetch(`${API_BASE}/inventory/${encodeURIComponent(sku)}/restock`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ quantity_added: addQty }),
      });
    } catch (_) {
      // Offline preview fallback
    }

    localStorage.setItem(STORAGE_KEY, JSON.stringify({ items: state.items }));
    renderSummary();
    renderTable();
    toast(`Restocked ${sku} by +${addQty} units.`, "success");
  }

  async function handleFileUpload() {
    const file = els.fileInput?.files?.[0];
    if (!file) return;
    toast("Uploading stock sheet...", "info");

    try {
      let items = [];
      try {
        const fd = new FormData();
        fd.append("file", file);
        const res = await fetch(`${API_BASE}/inventory/upload`, { method: "POST", body: fd });
        if (res.ok) {
          const data = await res.json();
          if (Array.isArray(data.items)) items = normalizeInventoryRows(data.items);
        }
      } catch (_) {
        // Offline/static fallback
      }

      if (!items.length) {
        const text = await file.text();
        if (file.name.toLowerCase().endsWith(".json")) {
          const parsed = JSON.parse(text);
          items = normalizeInventoryRows(Array.isArray(parsed) ? parsed : parsed.items || []);
        } else {
          items = parseCsv(text);
        }
      }

      if (!items.length) throw new Error("No valid inventory rows found in file.");

      state.items = items;
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ filename: file.name, items }));
      els.statusText.textContent = `Tracking ${fmtNum(items.length)} SKUs from ${file.name}.`;
      enableControls(true);
      renderSummary();
      renderTable();
      toast(`Loaded ${file.name}.`, "success");
    } catch (err) {
      toast(err.message || "Failed to upload stock sheet.", "error");
    } finally {
      els.fileInput.value = "";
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
    els.exportBtn?.addEventListener("click", exportReorderList);
    els.searchInput?.addEventListener("input", renderTable);

    els.filterChips.forEach((btn) => {
      btn.addEventListener("click", () => {
        state.stockFilter = btn.dataset.stock || "all";
        els.filterChips.forEach((b) => b.classList.toggle("is-active", b === btn));
        renderTable();
      });
    });

    els.tbody?.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-quick-restock]");
      if (btn) quickRestock(btn.getAttribute("data-quick-restock"));
    });
  }

  bindEvents();

  const cachedInv = localStorage.getItem(STORAGE_KEY);
  if (cachedInv) {
    try {
      const parsed = JSON.parse(cachedInv);
      if (Array.isArray(parsed?.items) && parsed.items.length) {
        state.items = normalizeInventoryRows(parsed.items);
        els.statusText.textContent = `Tracking ${fmtNum(state.items.length)} SKUs from ${parsed.filename || "saved stock sheet"}.`;
        enableControls(true);
        renderSummary();
        renderTable();
        return;
      }
    } catch (_) {
      localStorage.removeItem(STORAGE_KEY);
    }
  }

  const cachedDash = localStorage.getItem(DASHBOARD_STORAGE_KEY);
  if (cachedDash) {
    try {
      const parsed = JSON.parse(cachedDash);
      if (Array.isArray(parsed?.products) && parsed.products.length) {
        state.items = normalizeInventoryRows(
          parsed.products.map((p, i) => ({
            sku: p.sku || `SKU-${i + 1}`,
            item: p.name,
            location: p.category || "Main WH",
            stock: p.stock,
            quantity_sold: p.qty,
            target: p.target,
            cost_price: p.cost,
          }))
        );
        els.statusText.textContent = `Synced ${fmtNum(state.items.length)} SKUs from ${parsed.filename || "dashboard dataset"}.`;
        enableControls(true);
        renderSummary();
        renderTable();
      }
    } catch (_) {
      // Ignore malformed dashboard cache
    }
  }
})();
