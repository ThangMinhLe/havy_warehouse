const state = {
  payload: null,
  activeTab: "dashboard",
  search: "",
  sheet: "",
  brand: "",
  stockMode: "all",
  sortBy: "retailValueDesc",
  brandMetric: "retailValue",
  alertType: "price_anomaly",
  page: 1,
  pageSize: 40
};

const els = {
  themeToggleBtn: document.getElementById("themeToggleBtn"),
  sheetLink: document.getElementById("sheetLink"),
  lastSyncText: document.getElementById("lastSyncText"),
  syncBadge: document.getElementById("syncBadge"),
  syncBadgeLabel: document.getElementById("syncBadgeLabel"),
  pollIntervalSelect: document.getElementById("pollIntervalSelect"),
  syncNowBtn: document.getElementById("syncNowBtn"),
  openConfigBtn: document.getElementById("openConfigBtn"),
  shareNotice: document.getElementById("shareNotice"),
  shareNoticeText: document.getElementById("shareNoticeText"),

  tabButtons: document.querySelectorAll(".tab-btn"),
  tabPanels: document.querySelectorAll(".tab-panel"),
  tabCountProducts: document.getElementById("tabCountProducts"),
  tabCountSheets: document.getElementById("tabCountSheets"),
  tabCountAlerts: document.getElementById("tabCountAlerts"),

  kpiTotalStock: document.getElementById("kpiTotalStock"),
  kpiStockBreakdown: document.getElementById("kpiStockBreakdown"),
  kpiCostValue: document.getElementById("kpiCostValue"),
  kpiCostSub: document.getElementById("kpiCostSub"),
  kpiRetailValue: document.getElementById("kpiRetailValue"),
  kpiProfitSub: document.getElementById("kpiProfitSub"),
  kpiSkus: document.getElementById("kpiSkus"),
  kpiAlertSub: document.getElementById("kpiAlertSub"),

  warehouseChart: document.getElementById("warehouseChart"),
  brandChart: document.getElementById("brandChart"),
  brandMetricSelect: document.getElementById("brandMetricSelect"),
  topValuePreview: document.getElementById("topValuePreview"),
  goToProductsBtn: document.getElementById("goToProductsBtn"),

  tableCountText: document.getElementById("tableCountText"),
  toggleFiltersBtn: document.getElementById("toggleFiltersBtn"),
  filtersDrawer: document.getElementById("filtersDrawer"),
  resetFiltersBtn: document.getElementById("resetFiltersBtn"),
  searchInput: document.getElementById("searchInput"),
  sheetFilter: document.getElementById("sheetFilter"),
  brandFilter: document.getElementById("brandFilter"),
  stockFilter: document.getElementById("stockFilter"),
  sortSelect: document.getElementById("sortSelect"),
  exportCsvBtn: document.getElementById("exportCsvBtn"),
  itemsTableBody: document.getElementById("itemsTableBody"),
  itemsMobileList: document.getElementById("itemsMobileList"),
  prevPageBtn: document.getElementById("prevPageBtn"),
  nextPageBtn: document.getElementById("nextPageBtn"),
  pageInfo: document.getElementById("pageInfo"),

  sheetSummaryBody: document.getElementById("sheetSummaryBody"),
  sheetMobileCards: document.getElementById("sheetMobileCards"),

  changeFeed: document.getElementById("changeFeed"),
  alertTypeFilter: document.getElementById("alertTypeFilter"),
  alertsList: document.getElementById("alertsList"),

  configModal: document.getElementById("configModal"),
  configForm: document.getElementById("configForm"),
  spreadsheetUrlInput: document.getElementById("spreadsheetUrlInput"),
  cancelConfigBtn: document.getElementById("cancelConfigBtn")
};

function fmtNum(n) {
  if (n === null || n === undefined || Number.isNaN(n)) return "—";
  return Number(n).toLocaleString("vi-VN");
}

function fmtMoney(n) {
  if (n === null || n === undefined || Number.isNaN(n)) return "—";
  return `${Math.round(n).toLocaleString("vi-VN")} ₫`;
}

function fmtCompactMoney(n) {
  if (!n) return "0 ₫";
  if (n >= 1e9) return `${(n / 1e9).toFixed(2)} tỷ`;
  if (n >= 1e6) return `${(n / 1e6).toFixed(1)} tr`;
  return fmtMoney(n);
}

function fmtTime(iso) {
  if (!iso) return "Chưa có";
  return new Date(iso).toLocaleString("vi-VN");
}

function escapeHtml(str) {
  return String(str ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function normalizeSearchText(str) {
  return String(str ?? "")
    .toLowerCase()
    .replace(/đ/g, "d")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function switchTab(tabName) {
  state.activeTab = tabName;
  els.tabButtons.forEach((btn) => {
    btn.classList.toggle("active", btn.getAttribute("data-tab") === tabName);
  });
  els.tabPanels.forEach((panel) => {
    panel.classList.toggle("active", panel.id === `tab-${tabName}`);
  });
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function renderHeaderAndAlerts(data) {
  els.sheetLink.href = data.spreadsheetUrl;
  els.pollIntervalSelect.value = String(data.pollIntervalMs ?? 15000);
  els.spreadsheetUrlInput.value = data.spreadsheetUrl;

  els.syncBadge.className = "status-pill";
  if (data.syncMode === "live") {
    els.syncBadge.classList.add("status-live");
    els.syncBadgeLabel.textContent = data.isSyncing ? "ĐANG SYNC..." : "LIVE REAL-TIME";
  } else if (data.syncMode === "cached") {
    els.syncBadge.classList.add("status-cached");
    els.syncBadgeLabel.textContent = data.isSyncing ? "ĐANG KẾT NỐI..." : "SNAPSHOT";
  } else {
    els.syncBadge.classList.add("status-error");
    els.syncBadgeLabel.textContent = "LỖI KẾT NỐI";
  }

  els.lastSyncText.textContent = data.lastSuccessAt
    ? `Cập nhật: ${fmtTime(data.lastSuccessAt)}`
    : data.lastAttemptAt
      ? `Thử sync: ${fmtTime(data.lastAttemptAt)}`
      : "Đang chờ...";

  els.syncNowBtn.disabled = Boolean(data.isSyncing);

  if (data.requiresPublicShare || data.lastError) {
    els.shareNotice.classList.remove("hidden");
    if (data.lastError && !data.requiresPublicShare) {
      els.shareNoticeText.textContent = data.lastError;
    }
  } else {
    els.shareNotice.classList.add("hidden");
  }
}

function renderTabCounts(data) {
  const s = data.report.summary;
  els.tabCountProducts.textContent = fmtNum(s.totalSkus);
  els.tabCountSheets.textContent = fmtNum(data.report.bySheet.length);
  els.tabCountAlerts.textContent = fmtNum(s.issueSkus + (data.recentChanges?.length || 0));
}

function renderKpis(report) {
  const s = report.summary;
  els.kpiTotalStock.textContent = `${fmtNum(s.totalStockAll)} sp`;
  els.kpiStockBreakdown.textContent = `SG: ${fmtNum(s.totalStockSG)} | HN: ${fmtNum(s.totalStockHN)} | BCA: ${fmtNum(s.totalStockOther)}`;

  els.kpiCostValue.textContent = fmtCompactMoney(s.totalCostValue);
  els.kpiCostSub.textContent = fmtMoney(s.totalCostValue);

  els.kpiRetailValue.textContent = fmtCompactMoney(s.totalRetailValue);
  els.kpiProfitSub.textContent = `LN gộp: ${fmtCompactMoney(s.estimatedGrossProfit)} (TB ${s.avgMarginPercent}%)`;

  els.kpiSkus.textContent = `${fmtNum(s.inStockSkus)} / ${fmtNum(s.totalSkus)} SKU`;
  els.kpiAlertSub.textContent = `Hết: ${fmtNum(s.outOfStockSkus)} | Thấp: ${fmtNum(s.lowStockSkus)} | Cảnh báo: ${fmtNum(s.issueSkus)}`;
}

function renderWarehouseChart(report) {
  const colors = {
    "Kho SG": "#3b82f6",
    "Kho HN": "#10b981",
    "BCA & Kho khác": "#f59e0b"
  };
  const filterKey = {
    "Kho SG": "sg",
    "Kho HN": "hn",
    "BCA & Kho khác": "other"
  };

  const totalUnits = report.byWarehouse.reduce((acc, w) => acc + w.units, 0) || 1;
  const barHtml = report.byWarehouse
    .map((w) => {
      const pct = ((w.units / totalUnits) * 100).toFixed(1);
      return `<div class="stacked-segment" data-wh="${filterKey[w.name]}" style="width:${pct}%;background:${colors[w.name]}" title="${w.name}: ${fmtNum(w.units)} sp (${pct}%)"></div>`;
    })
    .join("");

  const cardsHtml = report.byWarehouse
    .map((w) => {
      const key = filterKey[w.name];
      const pct = ((w.units / totalUnits) * 100).toFixed(1);
      return `
        <div class="wh-card" data-wh="${key}">
          <div class="wh-title">
            <span class="wh-dot" style="background:${colors[w.name]}"></span>
            <span>${escapeHtml(w.name)} (${pct}%)</span>
          </div>
          <div class="wh-units">${fmtNum(w.units)}</div>
          <div class="wh-meta">GT bán: ${fmtCompactMoney(w.retailValue)}</div>
          <div class="wh-meta">GT nhập: ${fmtCompactMoney(w.costValue)}</div>
        </div>
      `;
    })
    .join("");

  els.warehouseChart.innerHTML = `
    <div class="stacked-bar">${barHtml}</div>
    <div class="warehouse-cards">${cardsHtml}</div>
  `;

  els.warehouseChart.querySelectorAll("[data-wh]").forEach((el) => {
    el.addEventListener("click", () => {
      state.stockMode = el.getAttribute("data-wh");
      els.stockFilter.value = state.stockMode;
      state.page = 1;
      renderProductsTab();
      switchTab("products");
    });
  });
}

function renderBrandChart(report) {
  const metric = state.brandMetric;
  const sorted = [...report.byBrand].sort((a, b) => b[metric] - a[metric]).slice(0, 12);
  const maxVal = sorted[0]?.[metric] || 1;

  els.brandChart.innerHTML = sorted
    .map((b) => {
      const val = b[metric] || 0;
      const pct = Math.max(3, (val / maxVal) * 100);
      const displayVal = metric === "totalStock" ? `${fmtNum(val)} sp` : fmtCompactMoney(val);
      return `
        <div class="bar-row" data-brand="${escapeHtml(b.brand)}">
          <div class="bar-label" title="${escapeHtml(b.brand)}">${escapeHtml(b.brand)}</div>
          <div class="bar-track"><div class="bar-fill" style="width:${pct}%"></div></div>
          <div class="bar-val">${displayVal}</div>
        </div>
      `;
    })
    .join("");

  els.brandChart.querySelectorAll(".bar-row").forEach((row) => {
    row.addEventListener("click", () => {
      state.brand = row.getAttribute("data-brand");
      els.brandFilter.value = state.brand;
      state.page = 1;
      renderProductsTab();
      switchTab("products");
    });
  });
}

function renderTopValuePreview(report) {
  const top5 = [...report.items]
    .sort((a, b) => b.inventoryRetailValue - a.inventoryRetailValue)
    .slice(0, 5);

  els.topValuePreview.innerHTML = top5
    .map(
      (item) => `
      <div class="preview-item">
        <div class="preview-left">
          <div class="preview-title">${escapeHtml(item.name)}</div>
          <div class="preview-sub">${escapeHtml(item.sheet)} • ${escapeHtml(item.brand)} • Tồn: ${fmtNum(item.totalStock)} (SG ${item.stockSG} / HN ${item.stockHN})</div>
        </div>
        <div class="preview-right">
          <div class="accent-emerald"><strong>${fmtCompactMoney(item.inventoryRetailValue)}</strong></div>
          <div class="preview-sub">${item.sku || "—"}</div>
        </div>
      </div>
    `
    )
    .join("");
}

function populateFilterOptions(report) {
  const currentSheet = state.sheet;
  const currentBrand = state.brand;

  const sheets = report.bySheet.map((s) => s.sheet);
  els.sheetFilter.innerHTML =
    `<option value="">Tất cả Sheet (${sheets.length})</option>` +
    sheets.map((s) => `<option value="${escapeHtml(s)}">${escapeHtml(s)}</option>`).join("");
  els.sheetFilter.value = currentSheet;

  const brands = report.byBrand.map((b) => b.brand);
  els.brandFilter.innerHTML =
    `<option value="">Tất cả Brand (${brands.length})</option>` +
    brands.map((b) => `<option value="${escapeHtml(b)}">${escapeHtml(b)}</option>`).join("");
  els.brandFilter.value = currentBrand;
}

function getFilteredItems() {
  const items = state.payload?.report?.items || [];
  const tokens = normalizeSearchText(state.search).split(" ").filter(Boolean);

  const filtered = items.filter((item) => {
    if (state.sheet && item.sheet !== state.sheet) return false;
    if (state.brand && item.brand !== state.brand) return false;

    if (state.stockMode === "in_stock" && item.totalStock <= 0) return false;
    if (state.stockMode === "sg" && item.stockSG <= 0) return false;
    if (state.stockMode === "hn" && item.stockHN <= 0) return false;
    if (state.stockMode === "other" && item.stockOther <= 0) return false;
    if (state.stockMode === "low" && !(item.totalStock > 0 && item.totalStock <= 2)) return false;
    if (state.stockMode === "out" && item.totalStock !== 0) return false;
    if (state.stockMode === "issue" && !item.hasDataIssue) return false;

    if (tokens.length > 0) {
      const hay =
        item._searchHay ??
        normalizeSearchText(`${item.name} ${item.sku} ${item.brand} ${item.sheet}`);
      if (!tokens.every((token) => hay.includes(token))) return false;
    }
    return true;
  });

  const sorters = {
    retailValueDesc: (a, b) => b.inventoryRetailValue - a.inventoryRetailValue,
    costValueDesc: (a, b) => b.inventoryCostValue - a.inventoryCostValue,
    stockDesc: (a, b) => b.totalStock - a.totalStock,
    marginDesc: (a, b) => (b.marginPercent ?? -999) - (a.marginPercent ?? -999),
    retailPriceDesc: (a, b) => (b.retailPrice ?? 0) - (a.retailPrice ?? 0)
  };
  filtered.sort(sorters[state.sortBy] || sorters.retailValueDesc);
  return filtered;
}

function renderProductsTab() {
  if (!state.payload) return;
  const hasFilter = Boolean(
    state.search || state.sheet || state.brand || state.stockMode !== "all"
  );
  els.resetFiltersBtn.classList.toggle("hidden", !hasFilter);

  const filtered = getFilteredItems();
  const totalPages = Math.max(1, Math.ceil(filtered.length / state.pageSize));
  if (state.page > totalPages) state.page = totalPages;

  const start = (state.page - 1) * state.pageSize;
  const pageItems = filtered.slice(start, start + state.pageSize);

  const totalFilteredStock = filtered.reduce((acc, i) => acc + i.totalStock, 0);
  const totalFilteredValue = filtered.reduce((acc, i) => acc + i.inventoryRetailValue, 0);
  els.tableCountText.textContent = `${fmtNum(filtered.length)} SKU • Tồn: ${fmtNum(totalFilteredStock)} sp • GT bán: ${fmtCompactMoney(totalFilteredValue)}`;

  // Desktop Table
  els.itemsTableBody.innerHTML = pageItems
    .map((item) => {
      const stockClass =
        item.totalStock === 0 ? "stock-zero" : item.totalStock <= 2 ? "stock-low" : "";
      const issueTag = item.hasDataIssue
        ? `<div class="badge badge-warn">${escapeHtml(item.issueReason)}</div>`
        : "";
      return `
        <tr>
          <td>
            <div class="badge">${escapeHtml(item.sheet)}</div>
            <div class="panel-sub">${escapeHtml(item.brand)}</div>
          </td>
          <td>${escapeHtml(item.sku) || "—"}</td>
          <td>
            <div>${escapeHtml(item.name)}</div>
            ${issueTag}
          </td>
          <td class="num">${fmtNum(item.stockSG)}</td>
          <td class="num">${fmtNum(item.stockHN)}</td>
          <td class="num">${fmtNum(item.stockOther)}</td>
          <td class="num ${stockClass}">${fmtNum(item.totalStock)}</td>
          <td class="num">${fmtMoney(item.costPrice)}</td>
          <td class="num">${fmtMoney(item.retailPrice)}</td>
          <td class="num">${fmtMoney(item.salePrice)}</td>
          <td class="num">${item.marginPercent !== null ? `${item.marginPercent}%` : "—"}</td>
          <td class="num">${fmtMoney(item.inventoryRetailValue)}</td>
        </tr>
      `;
    })
    .join("");

  // Mobile Card List
  els.itemsMobileList.innerHTML = pageItems
    .map((item) => {
      const stockClass =
        item.totalStock === 0 ? "stock-zero" : item.totalStock <= 2 ? "stock-low" : "";
      const issueTag = item.hasDataIssue
        ? `<span class="badge badge-warn">${escapeHtml(item.issueReason)}</span>`
        : "";
      return `
        <article class="m-card">
          <div class="m-card-top">
            <div class="m-card-badges">
              <span class="badge">${escapeHtml(item.sheet)}</span>
              <span class="badge">${escapeHtml(item.brand)}</span>
              ${issueTag}
            </div>
            <span class="${stockClass}" style="font-size:13px">Tồn: ${fmtNum(item.totalStock)}</span>
          </div>
          <div class="m-card-title">${escapeHtml(item.name)}</div>
          <div class="m-card-sku">SKU: ${escapeHtml(item.sku) || "—"}</div>
          <div class="m-card-metrics">
            <div>
              <div class="m-metric-label">Kho SG</div>
              <div class="m-metric-val">${fmtNum(item.stockSG)}</div>
            </div>
            <div>
              <div class="m-metric-label">Kho HN</div>
              <div class="m-metric-val">${fmtNum(item.stockHN)}</div>
            </div>
            <div>
              <div class="m-metric-label">GT tồn (Bán)</div>
              <div class="m-metric-val accent-emerald">${fmtCompactMoney(item.inventoryRetailValue)}</div>
            </div>
          </div>
          <div class="m-card-prices">
            <span>Nhập: <strong>${fmtMoney(item.costPrice)}</strong></span>
            <span>Bán: <strong>${fmtMoney(item.retailPrice)}</strong></span>
            <span>Sale: <strong>${fmtMoney(item.salePrice)}</strong></span>
            <span>LN: <strong>${item.marginPercent !== null ? `${item.marginPercent}%` : "—"}</strong></span>
          </div>
        </article>
      `;
    })
    .join("");

  els.pageInfo.textContent = `Trang ${state.page} / ${totalPages}`;
  els.prevPageBtn.disabled = state.page <= 1;
  els.nextPageBtn.disabled = state.page >= totalPages;
}

function renderSheetsTab(report) {
  const statusMap = new Map((report.sheetStatuses || []).map((s) => [s.title, s]));

  els.sheetSummaryBody.innerHTML = report.bySheet
    .map((s) => {
      const st = statusMap.get(s.sheet);
      const okBadge =
        !st || st.ok
          ? `<span class="badge badge-ok">OK</span>`
          : `<span class="badge badge-warn">Lỗi</span>`;
      return `
        <tr class="clickable" data-sheet="${escapeHtml(s.sheet)}">
          <td>${okBadge} <strong>${escapeHtml(s.sheet)}</strong></td>
          <td class="num">${fmtNum(s.skuCount)}</td>
          <td class="num">${fmtNum(s.stockSG)}</td>
          <td class="num">${fmtNum(s.stockHN)}</td>
          <td class="num">${fmtNum(s.stockOther)}</td>
          <td class="num"><strong>${fmtNum(s.totalStock)}</strong></td>
          <td class="num">${fmtCompactMoney(s.costValue)}</td>
          <td class="num">${fmtCompactMoney(s.retailValue)}</td>
          <td class="num">${s.issueCount ? `<span class="badge badge-warn">${s.issueCount}</span>` : "0"}</td>
        </tr>
      `;
    })
    .join("");

  els.sheetMobileCards.innerHTML = report.bySheet
    .map((s) => {
      const st = statusMap.get(s.sheet);
      const okBadge =
        !st || st.ok
          ? `<span class="badge badge-ok">OK</span>`
          : `<span class="badge badge-warn">Lỗi</span>`;
      return `
        <article class="m-card clickable" data-sheet="${escapeHtml(s.sheet)}">
          <div class="m-card-top">
            <div class="m-card-badges">
              ${okBadge}
              <strong>${escapeHtml(s.sheet)}</strong>
            </div>
            <span class="m-card-sku">${fmtNum(s.skuCount)} SKU</span>
          </div>
          <div class="m-card-metrics">
            <div>
              <div class="m-metric-label">Kho SG</div>
              <div class="m-metric-val">${fmtNum(s.stockSG)}</div>
            </div>
            <div>
              <div class="m-metric-label">Kho HN</div>
              <div class="m-metric-val">${fmtNum(s.stockHN)}</div>
            </div>
            <div>
              <div class="m-metric-label">BCA / Khác</div>
              <div class="m-metric-val">${fmtNum(s.stockOther)}</div>
            </div>
          </div>
          <div class="m-card-prices">
            <span>GT Nhập: <strong>${fmtCompactMoney(s.costValue)}</strong></span>
            <span>GT Bán: <strong class="accent-emerald">${fmtCompactMoney(s.retailValue)}</strong></span>
            <span>Cảnh báo: <strong>${s.issueCount}</strong></span>
          </div>
        </article>
      `;
    })
    .join("");

  document.querySelectorAll("#tab-sheets [data-sheet]").forEach((el) => {
    el.addEventListener("click", () => {
      state.sheet = el.getAttribute("data-sheet");
      els.sheetFilter.value = state.sheet;
      state.page = 1;
      renderProductsTab();
      switchTab("products");
    });
  });
}

function renderAlertsTab(data) {
  const changes = data.recentChanges || [];
  if (!changes.length) {
    els.changeFeed.innerHTML = `<li class="empty-feed">Chưa có biến động mới. Khi file Google Sheets đổi tồn kho hoặc giá, biến động sẽ tự động hiện ở đây.</li>`;
  } else {
    els.changeFeed.innerHTML = changes
      .map(
        (c) => `
        <li>
          <div><strong>[${escapeHtml(c.sheet)}]</strong> ${escapeHtml(c.name)} ${c.sku ? `(${escapeHtml(c.sku)})` : ""}</div>
          <div class="panel-sub">${escapeHtml(c.detail)} • ${fmtTime(c.timestamp)}</div>
        </li>
      `
      )
      .join("");
  }

  const items = data.report.items || [];
  let matched = [];
  if (state.alertType === "price_anomaly") {
    matched = items.filter((i) => i.salePrice && i.retailPrice && i.salePrice > i.retailPrice);
  } else if (state.alertType === "missing_price") {
    matched = items.filter((i) => i.issueReason.includes("thiếu giá"));
  } else if (state.alertType === "formula_error") {
    matched = items.filter((i) => i.issueReason.includes("Lỗi công thức"));
  } else if (state.alertType === "low_stock") {
    matched = items.filter((i) => i.totalStock > 0 && i.totalStock <= 2);
  } else if (state.alertType === "out_of_stock") {
    matched = items.filter((i) => i.totalStock === 0);
  }

  if (!matched.length) {
    els.alertsList.innerHTML = `<div class="empty-feed">Không có mục nào thuộc nhóm cảnh báo này.</div>`;
    return;
  }

  els.alertsList.innerHTML = matched
    .slice(0, 30)
    .map(
      (i) => `
      <div class="preview-item">
        <div class="preview-left">
          <div class="preview-title">${escapeHtml(i.name)}</div>
          <div class="preview-sub">${escapeHtml(i.sheet)} • SKU: ${escapeHtml(i.sku || "—")} • Tồn: ${fmtNum(i.totalStock)}</div>
          ${i.issueReason ? `<div class="badge badge-warn" style="margin-top:4px">${escapeHtml(i.issueReason)}</div>` : ""}
        </div>
        <div class="preview-right">
          <div>Bán: ${fmtMoney(i.retailPrice)}</div>
          <div class="preview-sub">Sale: ${fmtMoney(i.salePrice)}</div>
        </div>
      </div>
    `
    )
    .join("");
}

function applyPayload(payload) {
  for (const item of payload?.report?.items || []) {
    item._searchHay = normalizeSearchText(
      `${item.name} ${item.sku} ${item.brand} ${item.sheet}`
    );
  }
  state.payload = payload;
  renderHeaderAndAlerts(payload);
  renderTabCounts(payload);
  renderKpis(payload.report);
  renderWarehouseChart(payload.report);
  renderBrandChart(payload.report);
  renderTopValuePreview(payload.report);
  populateFilterOptions(payload.report);
  renderProductsTab();
  renderSheetsTab(payload.report);
  renderAlertsTab(payload);
}

function exportFilteredCsv() {
  const rows = getFilteredItems();
  const headers = [
    "Sheet",
    "Brand",
    "SKU",
    "Ten san pham",
    "Kho SG",
    "Kho HN",
    "Kho Khac",
    "Tong ton",
    "Gia nhap",
    "Gia ban",
    "Gia sale",
    "Bien LN (%)",
    "GT ton (Ban)"
  ];

  const csvCell = (val) => `"${String(val ?? "").replaceAll('"', '""')}"`;
  const lines = [
    headers.map(csvCell).join(","),
    ...rows.map((r) =>
      [
        r.sheet,
        r.brand,
        r.sku,
        r.name,
        r.stockSG,
        r.stockHN,
        r.stockOther,
        r.totalStock,
        r.costPrice ?? "",
        r.retailPrice ?? "",
        r.salePrice ?? "",
        r.marginPercent ?? "",
        r.inventoryRetailValue
      ]
        .map(csvCell)
        .join(",")
    )
  ];

  const blob = new Blob(["\uFEFF" + lines.join("\n")], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `havy-inventory-report-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

function getCurrentTheme() {
  return document.documentElement.getAttribute("data-theme") === "light" ? "light" : "dark";
}

function applyTheme(theme) {
  const next = theme === "light" ? "light" : "dark";
  document.documentElement.setAttribute("data-theme", next);
  localStorage.setItem("havy_theme", next);
  if (els.themeToggleBtn) {
    els.themeToggleBtn.textContent = next === "light" ? "🌙 Tối" : "☀️ Sáng";
    els.themeToggleBtn.setAttribute(
      "title",
      next === "light" ? "Chuyển sang giao diện Tối" : "Chuyển sang giao diện Sáng"
    );
  }
}

applyTheme(getCurrentTheme());

// Event listeners
els.themeToggleBtn?.addEventListener("click", () => {
  applyTheme(getCurrentTheme() === "light" ? "dark" : "light");
});

els.tabButtons.forEach((btn) => {
  btn.addEventListener("click", () => switchTab(btn.getAttribute("data-tab")));
});

els.goToProductsBtn.addEventListener("click", () => switchTab("products"));

els.toggleFiltersBtn.addEventListener("click", () => {
  els.filtersDrawer.classList.toggle("open");
});

els.resetFiltersBtn.addEventListener("click", () => {
  state.search = "";
  state.sheet = "";
  state.brand = "";
  state.stockMode = "all";
  state.page = 1;
  els.searchInput.value = "";
  els.sheetFilter.value = "";
  els.brandFilter.value = "";
  els.stockFilter.value = "all";
  renderProductsTab();
});

els.syncNowBtn.addEventListener("click", async () => {
  els.syncNowBtn.disabled = true;
  await fetch("/api/sync", { method: "POST" });
});

els.pollIntervalSelect.addEventListener("change", async () => {
  await fetch("/api/config", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ pollIntervalMs: Number(els.pollIntervalSelect.value) })
  });
});

els.openConfigBtn.addEventListener("click", () => els.configModal.showModal());
els.cancelConfigBtn.addEventListener("click", () => els.configModal.close());
els.configForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const res = await fetch("/api/config", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ spreadsheetUrlOrId: els.spreadsheetUrlInput.value })
  });
  if (res.ok) {
    els.configModal.close();
  } else {
    const err = await res.json();
    alert(err.error || "Không thể cập nhật cấu hình");
  }
});

els.brandMetricSelect.addEventListener("change", () => {
  state.brandMetric = els.brandMetricSelect.value;
  renderBrandChart(state.payload.report);
});

els.alertTypeFilter.addEventListener("change", () => {
  state.alertType = els.alertTypeFilter.value;
  renderAlertsTab(state.payload);
});

els.searchInput.addEventListener("input", () => {
  state.search = els.searchInput.value;
  state.page = 1;
  renderProductsTab();
});

els.sheetFilter.addEventListener("change", () => {
  state.sheet = els.sheetFilter.value;
  state.page = 1;
  renderProductsTab();
});

els.brandFilter.addEventListener("change", () => {
  state.brand = els.brandFilter.value;
  state.page = 1;
  renderProductsTab();
});

els.stockFilter.addEventListener("change", () => {
  state.stockMode = els.stockFilter.value;
  state.page = 1;
  renderProductsTab();
});

els.sortSelect.addEventListener("change", () => {
  state.sortBy = els.sortSelect.value;
  state.page = 1;
  renderProductsTab();
});

els.prevPageBtn.addEventListener("click", () => {
  if (state.page > 1) {
    state.page -= 1;
    renderProductsTab();
  }
});

els.nextPageBtn.addEventListener("click", () => {
  state.page += 1;
  renderProductsTab();
});

els.exportCsvBtn.addEventListener("click", exportFilteredCsv);

fetch("/api/report")
  .then((r) => r.json())
  .then(applyPayload);

const events = new EventSource("/api/events");
events.addEventListener("report", (ev) => {
  applyPayload(JSON.parse(ev.data));
});
events.addEventListener("status", (ev) => {
  const st = JSON.parse(ev.data);
  if (state.payload) {
    state.payload.isSyncing = st.isSyncing;
    state.payload.lastAttemptAt = st.lastAttemptAt;
    renderHeaderAndAlerts(state.payload);
  }
});
