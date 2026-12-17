/**
 * Parse RFC-4180 CSV text into a 2D array of strings.
 * Handles quoted cells with commas and embedded newlines.
 */
export function parseCsv(text) {
  const rows = [];
  let row = [];
  let cell = "";
  let inQuotes = false;
  const input = String(text || "").replace(/^\uFEFF/, "");

  for (let i = 0; i < input.length; i += 1) {
    const ch = input[i];
    const next = input[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(cell);
      cell = "";
    } else if (ch === "\r" && next === "\n") {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
      i += 1;
    } else if (ch === "\n" || ch === "\r") {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else {
      cell += ch;
    }
  }

  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }

  return rows;
}

const ERROR_CELL_RE = /^#(N\/A|REF!|VALUE!|DIV\/0!|NAME\?|ERROR!)/i;

export function isSheetError(raw) {
  return ERROR_CELL_RE.test(String(raw ?? "").trim());
}

/**
 * Parse formatted numbers / Vietnamese currency strings like "7,700,000", "2.", " 1500000 ".
 * Returns null when empty or non-numeric / formula error.
 */
export function parseNumber(raw) {
  const str = String(raw ?? "").trim();
  if (!str || ERROR_CELL_RE.test(str) || str === "-") return null;

  // Handle trailing dot like "2." or "1." in stock columns
  const cleaned = str.replace(/\.+$/, "").replace(/[\s,₫đVNĐ]/gi, "");
  if (!/^-?\d+(\.\d+)?$/.test(cleaned)) return null;

  const num = Number(cleaned);
  return Number.isFinite(num) ? num : null;
}

export function parseIntStock(raw) {
  const num = parseNumber(raw);
  if (num === null || num < 0) return 0;
  return Math.round(num);
}
