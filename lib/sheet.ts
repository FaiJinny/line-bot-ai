import { FaqRow } from "@/types/faq";

const CACHE_TTL_MS = 60_000;

let cache: { rows: FaqRow[]; timestamp: number } | null = null;

function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const char = text[i];

    if (inQuotes) {
      if (char === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += char;
      }
      continue;
    }

    if (char === '"') {
      inQuotes = true;
    } else if (char === ",") {
      row.push(field);
      field = "";
    } else if (char === "\n") {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else if (char === "\r") {
      // skip, \n handles the row break
    } else {
      field += char;
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  return rows.filter((r) => r.some((cell) => cell.trim() !== ""));
}

function rowsToFaq(rows: string[][]): FaqRow[] {
  if (rows.length === 0) return [];

  const header = rows[0].map((h) => h.trim().toLowerCase());
  const idx = {
    question: header.indexOf("question"),
    answer: header.indexOf("answer"),
    category: header.indexOf("category"),
    active: header.indexOf("active"),
  };

  return rows
    .slice(1)
    .map((cells): FaqRow => ({
      question: idx.question >= 0 ? (cells[idx.question] ?? "").trim() : "",
      answer: idx.answer >= 0 ? (cells[idx.answer] ?? "").trim() : "",
      category: idx.category >= 0 ? (cells[idx.category] ?? "").trim() : "",
      active:
        idx.active >= 0
          ? (cells[idx.active] ?? "").trim().toUpperCase() === "TRUE"
          : false,
    }))
    .filter((r) => r.active && r.answer !== "");
}

export async function getFaqRows(): Promise<FaqRow[]> {
  const now = Date.now();

  if (cache && now - cache.timestamp < CACHE_TTL_MS) {
    return cache.rows;
  }

  const csvUrl = process.env.FAQ_SHEET_CSV_URL;
  if (!csvUrl) {
    if (cache) return cache.rows;
    throw new Error("FAQ_SHEET_CSV_URL is not set");
  }

  try {
    const res = await fetch(csvUrl, { cache: "no-store" });
    if (!res.ok) {
      throw new Error(`Sheet fetch failed with status ${res.status}`);
    }
    const text = await res.text();
    const rows = rowsToFaq(parseCsv(text));

    cache = { rows, timestamp: now };
    return rows;
  } catch (err) {
    console.error("[sheet] fetch failed, falling back to cache if available", err);
    if (cache) {
      return cache.rows;
    }
    throw err;
  }
}
