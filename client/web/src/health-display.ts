const previewNumber = new Intl.NumberFormat("zh-CN", { maximumFractionDigits: 2, useGrouping: false });

export function formatHealthReading(value: unknown, metric?: unknown): string {
  const raw = typeof value === "string" || typeof value === "number" ? String(value) : "";
  const decimal = /^([+-]?\d+)(?:\.(\d+))?$/u.exec(raw.trim());
  if (!decimal) return raw;
  const number = Number(raw);
  if (number === 0) return "0";
  if (
    metric !== "lab_value" &&
    metric !== "fitness_value" &&
    Math.abs(number) >= 0.005 &&
    Number.isFinite(number)
  ) {
    return previewNumber.format(number);
  }
  const fraction = decimal[2]?.replace(/0+$/u, "");
  return fraction ? `${decimal[1]}.${fraction}` : decimal[1]!;
}
