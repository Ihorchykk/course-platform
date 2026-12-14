// Форматування результатів для виводу в терміналі
const EMPTY = "–";
const MAX_WIDTH = 40;

const toCell = (value) => {
  if (value === null || value === undefined) return EMPTY;
  if (Array.isArray(value)) return value.join(", ");
  if (typeof value === "boolean") return value ? "так" : "ні";
  return String(value);
};

const fit = (text, width) =>
  text.length > width ? `${text.slice(0, width - 1)}…` : text.padEnd(width);

// Таблиця з вирівняними колонками; ширина колонки – за найдовшим значенням
export function formatTable(rows, columns) {
  if (rows.length === 0) return "(немає записів)";
  const cols = columns ?? Object.keys(rows[0]);
  const widths = cols.map((col) => {
    const longest = Math.max(col.length, ...rows.map((r) => toCell(r[col]).length));
    return Math.min(MAX_WIDTH, longest);
  });
  const line = (cells) => cells.map((c, i) => fit(c, widths[i])).join(" │ ");
  return [
    line(cols),
    widths.map((w) => "─".repeat(w)).join("─┼─"),
    ...rows.map((row) => line(cols.map((col) => toCell(row[col])))),
  ].join("\n");
}

export function formatStats(stats) {
  const counts = Object.entries(stats.counts)
    .map(([name, count]) => `  ${name.padEnd(12)} ${count}`);
  const u = stats.ungradedShare;
  return [
    "Кількість записів:",
    ...counts,
    `Середня кількість кредитів курсу: ${toCell(stats.avgCredits)}`,
    `Середня оцінка: ${toCell(stats.avgGrade)}`,
    `Частка записів без оцінки: ${u.pct} % (${u.ungraded} з ${u.total})`,
    "",
    "Курси за кількістю записів:",
    formatTable(stats.perCourse),
  ].join("\n");
}
