import { isSheetError, parseIntStock, parseNumber } from "./csv.js";

const KNOWN_BRANDS = [
  "STAUB",
  "LE CREUSET",
  "JOSEPH JOSEPH",
  "SAMBONET",
  "CASO",
  "KILNER",
  "WMF",
  "SMEG",
  "ZWILLING",
  "FISSLER",
  "BOSCH",
  "PHILIPS",
  "KITCHENAID",
  "HUROM",
  "EKO",
  "HCK",
  "CUITISAN",
  "FINISH",
  "GEFU",
  "ARIETE",
  "SAMSONITE",
  "ZWIESEL",
  "WOLL"
];

function cleanText(val) {
  return String(val ?? "").replace(/\s+/g, " ").trim();
}

function inferBrandFromName(name, fallbackBrand = "KHÁC") {
  const upper = cleanText(name).toUpperCase();
  for (const brand of KNOWN_BRANDS) {
    if (upper.includes(brand)) return brand;
  }
  return fallbackBrand;
}

function normalizeBrand(rawBrand, name, fallbackBrand) {
  const cleaned = cleanText(rawBrand);
  if (!cleaned || /^stt$/i.test(cleaned)) {
    return inferBrandFromName(name, fallbackBrand || "KHÁC");
  }
  if (/^lô\s+/i.test(cleaned) || /^cập nhật/i.test(cleaned)) {
    return inferBrandFromName(name, fallbackBrand || "KHÁC");
  }
  return cleaned.toUpperCase();
}

function buildNormalizedItem({
  sheet,
  group,
  rowIndex,
  brand,
  sku,
  name,
  category = "",
  stockSG = 0,
  stockHN = 0,
  stockOther = 0,
  warehouseLabel = "SG / HN",
  costPrice = null,
  retailPrice = null,
  salePrice = null,
  listPrice = null,
  rawErrors = []
}) {
  const totalStock = stockSG + stockHN + stockOther;
  const effectiveSellPrice = salePrice && salePrice > 0 ? salePrice : retailPrice;
  const inventoryCostValue = costPrice && costPrice > 0 ? totalStock * costPrice : 0;
  const inventoryRetailValue =
    effectiveSellPrice && effectiveSellPrice > 0 ? totalStock * effectiveSellPrice : 0;

  let marginPercent = null;
  if (costPrice && costPrice > 0 && retailPrice && retailPrice > 0) {
    marginPercent = Number((((retailPrice - costPrice) / retailPrice) * 100).toFixed(1));
  }

  const issueReasons = [...rawErrors];
  if (totalStock > 0 && (!retailPrice || retailPrice <= 0) && (!salePrice || salePrice <= 0)) {
    issueReasons.push("Còn tồn nhưng thiếu giá bán");
  }
  if (totalStock > 0 && (!costPrice || costPrice <= 0) && sheet !== "KHO_BCA") {
    issueReasons.push("Còn tồn nhưng thiếu giá nhập");
  }
  if (salePrice && retailPrice && salePrice > retailPrice) {
    issueReasons.push("Giá sale cao hơn giá bán (nghi nhập nhầm)");
  }

  return {
    id: `${sheet}::${sku || rowIndex}::${rowIndex}`,
    sheet,
    group,
    rowIndex,
    brand: brand || "KHÁC",
    sku: cleanText(sku),
    name: cleanText(name),
    category: cleanText(category),
    stockSG,
    stockHN,
    stockOther,
    totalStock,
    warehouseLabel,
    costPrice,
    retailPrice,
    salePrice,
    listPrice,
    inventoryCostValue,
    inventoryRetailValue,
    marginPercent,
    hasDataIssue: issueReasons.length > 0,
    issueReason: issueReasons.join("; ")
  };
}

function collectRowErrors(cells) {
  const errs = [];
  for (const c of cells) {
    if (isSheetError(c)) {
      errs.push(`Lỗi công thức (${cleanText(c)})`);
      break;
    }
  }
  return errs;
}

function parseWunStandard(rows, meta) {
  if (rows.length < 2) return [];
  const header = rows[0].map((h) => cleanText(h).toLowerCase());
  const hasBrandCol = header[0].includes("hãng");
  const listPriceIdx = header.findIndex((h) => h.includes("niêm yết"));

  const items = [];
  for (let i = 1; i < rows.length; i += 1) {
    const r = rows[i];
    const sku = cleanText(r[1]);
    const name = cleanText(r[2]);
    if (!name && !sku) continue;
    if (!name) continue;

    const brand = hasBrandCol
      ? normalizeBrand(r[0], name, meta.defaultBrand)
      : normalizeBrand(meta.defaultBrand || r[0], name, meta.defaultBrand);

    const stockSG = parseIntStock(r[3]);
    const stockHN = parseIntStock(r[4]);
    const costPrice = parseNumber(r[5]);
    const retailPrice = parseNumber(r[6]);
    const salePrice = parseNumber(r[7]);
    const listPrice = listPriceIdx >= 0 ? parseNumber(r[listPriceIdx]) : null;
    const rawErrors = collectRowErrors([r[3], r[4], r[5], r[6], r[7]]);

    items.push(
      buildNormalizedItem({
        sheet: meta.title,
        group: meta.group,
        rowIndex: i + 1,
        brand,
        sku,
        name,
        stockSG,
        stockHN,
        costPrice,
        retailPrice,
        salePrice,
        listPrice,
        rawErrors
      })
    );
  }
  return items;
}

function parseWunHck(rows, meta) {
  if (rows.length < 2) return [];
  const items = [];
  for (let i = 1; i < rows.length; i += 1) {
    const r = rows[i];
    const sku = cleanText(r[0]);
    const name = cleanText(r[1]);
    if (!name) continue;

    const listPrice = parseNumber(r[2]);
    const costPrice = parseNumber(r[3]); // Giá Đại Lý
    const retailPrice = parseNumber(r[6]) ?? parseNumber(r[5]);
    const stockSG = parseIntStock(r[7]);
    const stockHN = parseIntStock(r[8]);
    const salePrice = parseNumber(r[9]);
    const rawErrors = collectRowErrors([r[3], r[6], r[7], r[8], r[9]]);

    items.push(
      buildNormalizedItem({
        sheet: meta.title,
        group: meta.group,
        rowIndex: i + 1,
        brand: meta.defaultBrand || "HCK",
        sku,
        name,
        stockSG,
        stockHN,
        costPrice,
        retailPrice,
        salePrice,
        listPrice,
        rawErrors
      })
    );
  }
  return items;
}

function parseWunEko(rows, meta) {
  const headerIdx = rows.findIndex((r) => r.some((c) => cleanText(c).toLowerCase() === "mã hàng"));
  if (headerIdx < 0) return [];
  const items = [];

  for (let i = headerIdx + 1; i < rows.length; i += 1) {
    const r = rows[i];
    const category = cleanText(r[1]);
    const sku = cleanText(r[2]);
    const name = cleanText(r[3]);
    if (!name) continue;

    const costPrice = parseNumber(r[5]);
    const retailPrice = parseNumber(r[6]);
    const salePrice = parseNumber(r[7]);
    const listPrice = parseNumber(r[8]);
    const stockSG = parseIntStock(r[9]);
    const stockHN = parseIntStock(r[10]);
    const rawErrors = collectRowErrors([r[5], r[6], r[7], r[9], r[10]]);

    items.push(
      buildNormalizedItem({
        sheet: meta.title,
        group: meta.group,
        rowIndex: i + 1,
        brand: meta.defaultBrand || "EKO",
        sku,
        name,
        category,
        stockSG,
        stockHN,
        costPrice,
        retailPrice,
        salePrice,
        listPrice,
        rawErrors
      })
    );
  }
  return items;
}

function parseWunAterie(rows, meta) {
  const headerIdx = rows.findIndex((r) => cleanText(r[0]).toLowerCase() === "mã");
  if (headerIdx < 0) return [];
  const items = [];

  for (let i = headerIdx + 1; i < rows.length; i += 1) {
    const r = rows[i];
    const sku = cleanText(r[0]);
    const name = cleanText(r[1]);
    if (!name) continue;

    const listPrice = parseNumber(r[3]);
    const costPrice = parseNumber(r[4]);
    const retailPrice = parseNumber(r[5]);
    const stockSG = parseIntStock(r[6]);
    const stockHN = parseIntStock(r[7]);
    const salePrice = parseNumber(r[8]);
    const rawErrors = collectRowErrors([r[4], r[5], r[6], r[7], r[8]]);

    items.push(
      buildNormalizedItem({
        sheet: meta.title,
        group: meta.group,
        rowIndex: i + 1,
        brand: meta.defaultBrand || "ARIETE",
        sku,
        name,
        stockSG,
        stockHN,
        costPrice,
        retailPrice,
        salePrice,
        listPrice,
        rawErrors
      })
    );
  }
  return items;
}

function parseKhoBca(rows, meta) {
  if (rows.length < 2) return [];
  const items = [];

  for (let i = 1; i < rows.length; i += 1) {
    const r = rows[i];
    const rawBrand = cleanText(r[0]);
    const sku = cleanText(r[1]);
    const name = cleanText(r[2]);
    const qty = parseNumber(r[3]);
    const warehouse = cleanText(r[4]) || "BCA";
    if (!name || qty === null) continue;

    const retailPrice = parseNumber(r[6]);
    const salePrice = parseNumber(r[7]);
    const brand = normalizeBrand(rawBrand, name, "KHO_BCA");

    const lowerWh = warehouse.toLowerCase();
    const isSG = lowerWh.includes("sg");
    const isHN = lowerWh.includes("hn");

    items.push(
      buildNormalizedItem({
        sheet: meta.title,
        group: meta.group,
        rowIndex: i + 1,
        brand,
        sku,
        name,
        stockSG: isSG ? Math.round(qty) : 0,
        stockHN: isHN ? Math.round(qty) : 0,
        stockOther: !isSG && !isHN ? Math.round(qty) : 0,
        warehouseLabel: warehouse,
        costPrice: null,
        retailPrice,
        salePrice,
        rawErrors: collectRowErrors([r[3], r[6], r[7]])
      })
    );
  }
  return items;
}

function parseSamsonite(rows, meta) {
  if (rows.length < 3) return [];
  const header = rows[0].map((c) => cleanText(c).toLowerCase());
  const blockStarts = [];
  header.forEach((h, idx) => {
    if (h.includes("tồn kho")) {
      // Name column is 2 columns before "Tồn kho"
      blockStarts.push({ nameCol: idx - 2, stockCol: idx });
    }
  });
  if (blockStarts.length === 0) return [];

  const items = [];
  for (const block of blockStarts) {
    let currentLine = "SAMSONITE";
    for (let i = 1; i < rows.length; i += 1) {
      const r = rows[i];
      const rawName = cleanText(r[block.nameCol]);
      if (!rawName) continue;

      const stockRaw = r[block.stockCol];
      const costFull = parseNumber(r[block.stockCol + 2]);
      const costShort = parseNumber(r[block.stockCol + 1]);
      const retailPrice = parseNumber(r[block.stockCol + 3]);
      const salePrice = parseNumber(r[block.stockCol + 4]);

      // Group header rows have no price data at all
      const hasAnyPrice =
        costFull !== null || costShort !== null || retailPrice !== null || salePrice !== null;
      if (!hasAnyPrice) {
        currentLine = rawName;
        continue;
      }

      const costPrice = costFull ?? (costShort && costShort < 100000 ? costShort * 1000 : costShort);
      const stockOther = parseIntStock(stockRaw);

      items.push(
        buildNormalizedItem({
          sheet: meta.title,
          group: meta.group,
          rowIndex: i + 1,
          brand: "SAMSONITE",
          sku: "",
          name: `${currentLine} - ${rawName}`,
          category: currentLine,
          stockOther,
          warehouseLabel: "Samsonite",
          costPrice,
          retailPrice,
          salePrice,
          rawErrors: collectRowErrors([
            stockRaw,
            r[block.stockCol + 2],
            r[block.stockCol + 3],
            r[block.stockCol + 4]
          ])
        })
      );
    }
  }
  return items;
}

const PARSERS = {
  wun_standard: parseWunStandard,
  wun_hck: parseWunHck,
  wun_eko: parseWunEko,
  wun_aterie: parseWunAterie,
  kho_bca: parseKhoBca,
  samsonite: parseSamsonite
};

export function parseSheetRows(rows, meta) {
  const parser = PARSERS[meta.profile] || parseWunStandard;
  return parser(rows, meta);
}

/**
 * Merge duplicate SKUs that appear in both master "WUN" and dedicated "WUN_*" sub-sheets.
 * Dedicated sub-sheets take precedence for pricing/label, while non-zero stock is preserved.
 */
function deduplicateWunItems(rawItems) {
  const bySku = new Map();
  const nonWunOrNoSku = [];

  for (const item of rawItems) {
    if (item.group !== "WUN" || !item.sku) {
      nonWunOrNoSku.push(item);
      continue;
    }

    const key = item.sku.toUpperCase();
    if (!bySku.has(key)) {
      bySku.set(key, item);
      continue;
    }

    const existing = bySku.get(key);
    const preferIncoming = existing.sheet === "WUN" && item.sheet !== "WUN";
    const primary = preferIncoming ? item : existing;
    const secondary = preferIncoming ? existing : item;

    const stockSG = primary.stockSG > 0 || primary.stockHN > 0 ? primary.stockSG : secondary.stockSG;
    const stockHN = primary.stockSG > 0 || primary.stockHN > 0 ? primary.stockHN : secondary.stockHN;
    const costPrice = primary.costPrice ?? secondary.costPrice;
    const retailPrice = primary.retailPrice ?? secondary.retailPrice;
    const salePrice = primary.salePrice ?? secondary.salePrice;
    const listPrice = primary.listPrice ?? secondary.listPrice;

    bySku.set(
      key,
      buildNormalizedItem({
        sheet: primary.sheet,
        group: primary.group,
        rowIndex: primary.rowIndex,
        brand: primary.brand !== "KHÁC" ? primary.brand : secondary.brand,
        sku: primary.sku,
        name: primary.name || secondary.name,
        category: primary.category || secondary.category,
        stockSG,
        stockHN,
        stockOther: primary.stockOther || secondary.stockOther,
        warehouseLabel: primary.warehouseLabel,
        costPrice,
        retailPrice,
        salePrice,
        listPrice,
        rawErrors: []
      })
    );
  }

  return [...bySku.values(), ...nonWunOrNoSku];
}

export function buildDashboardReport(rawItems, sheetStatuses = []) {
  const items = deduplicateWunItems(rawItems);
  const summary = {
    totalSkus: items.length,
    deduplicatedCount: Math.max(0, rawItems.length - items.length),
    inStockSkus: 0,
    outOfStockSkus: 0,
    lowStockSkus: 0,
    issueSkus: 0,
    totalStockSG: 0,
    totalStockHN: 0,
    totalStockOther: 0,
    totalStockAll: 0,
    totalCostValue: 0,
    totalRetailValue: 0,
    estimatedGrossProfit: 0,
    avgMarginPercent: 0
  };

  const brandMap = new Map();
  const sheetMap = new Map();
  const warehouseMap = new Map([
    ["Kho SG", { name: "Kho SG", units: 0, costValue: 0, retailValue: 0 }],
    ["Kho HN", { name: "Kho HN", units: 0, costValue: 0, retailValue: 0 }],
    ["BCA & Kho khác", { name: "BCA & Kho khác", units: 0, costValue: 0, retailValue: 0 }]
  ]);

  let marginSum = 0;
  let marginCount = 0;

  for (const item of items) {
    if (item.totalStock > 0) summary.inStockSkus += 1;
    else summary.outOfStockSkus += 1;
    if (item.totalStock > 0 && item.totalStock <= 2) summary.lowStockSkus += 1;
    if (item.hasDataIssue) summary.issueSkus += 1;

    summary.totalStockSG += item.stockSG;
    summary.totalStockHN += item.stockHN;
    summary.totalStockOther += item.stockOther;
    summary.totalStockAll += item.totalStock;
    summary.totalCostValue += item.inventoryCostValue;
    summary.totalRetailValue += item.inventoryRetailValue;

    if (item.marginPercent !== null && item.totalStock > 0) {
      marginSum += item.marginPercent;
      marginCount += 1;
    }

    const effectiveSell = item.salePrice && item.salePrice > 0 ? item.salePrice : item.retailPrice || 0;
    const unitCost = item.costPrice && item.costPrice > 0 ? item.costPrice : 0;

    const sgBucket = warehouseMap.get("Kho SG");
    sgBucket.units += item.stockSG;
    sgBucket.costValue += item.stockSG * unitCost;
    sgBucket.retailValue += item.stockSG * effectiveSell;

    const hnBucket = warehouseMap.get("Kho HN");
    hnBucket.units += item.stockHN;
    hnBucket.costValue += item.stockHN * unitCost;
    hnBucket.retailValue += item.stockHN * effectiveSell;

    const otherBucket = warehouseMap.get("BCA & Kho khác");
    otherBucket.units += item.stockOther;
    otherBucket.costValue += item.stockOther * unitCost;
    otherBucket.retailValue += item.stockOther * effectiveSell;

    if (!brandMap.has(item.brand)) {
      brandMap.set(item.brand, {
        brand: item.brand,
        skuCount: 0,
        stockSG: 0,
        stockHN: 0,
        stockOther: 0,
        totalStock: 0,
        costValue: 0,
        retailValue: 0
      });
    }
    const b = brandMap.get(item.brand);
    b.skuCount += 1;
    b.stockSG += item.stockSG;
    b.stockHN += item.stockHN;
    b.stockOther += item.stockOther;
    b.totalStock += item.totalStock;
    b.costValue += item.inventoryCostValue;
    b.retailValue += item.inventoryRetailValue;

    if (!sheetMap.has(item.sheet)) {
      sheetMap.set(item.sheet, {
        sheet: item.sheet,
        group: item.group,
        skuCount: 0,
        stockSG: 0,
        stockHN: 0,
        stockOther: 0,
        totalStock: 0,
        costValue: 0,
        retailValue: 0,
        issueCount: 0
      });
    }
    const s = sheetMap.get(item.sheet);
    s.skuCount += 1;
    s.stockSG += item.stockSG;
    s.stockHN += item.stockHN;
    s.stockOther += item.stockOther;
    s.totalStock += item.totalStock;
    s.costValue += item.inventoryCostValue;
    s.retailValue += item.inventoryRetailValue;
    if (item.hasDataIssue) s.issueCount += 1;
  }

  // Estimate gross profit only on items that have both cost and sell prices
  summary.estimatedGrossProfit = items.reduce((acc, item) => {
    const sell = item.salePrice && item.salePrice > 0 ? item.salePrice : item.retailPrice;
    if (item.totalStock > 0 && item.costPrice > 0 && sell > 0) {
      return acc + item.totalStock * (sell - item.costPrice);
    }
    return acc;
  }, 0);
  summary.avgMarginPercent = marginCount > 0 ? Number((marginSum / marginCount).toFixed(1)) : 0;

  const byBrand = Array.from(brandMap.values()).sort(
    (a, b) => b.retailValue - a.retailValue || b.totalStock - a.totalStock
  );
  const bySheet = Array.from(sheetMap.values()).sort(
    (a, b) => b.retailValue - a.retailValue || b.totalStock - a.totalStock
  );
  const byWarehouse = Array.from(warehouseMap.values());

  return {
    summary,
    byWarehouse,
    byBrand,
    bySheet,
    sheetStatuses,
    items
  };
}
