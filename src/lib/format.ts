export type ValueFormat = "number" | "currency" | "percent" | "text";

const number = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 2 });
const compact = new Intl.NumberFormat("pt-BR", { notation: "compact", maximumFractionDigits: 1 });
const currency = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const currencyCompact = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
  notation: "compact",
  maximumFractionDigits: 1,
});

export function formatValue(value: unknown, format: ValueFormat = "number", short = false): string {
  if (value === null || value === undefined || value === "") return "—";
  if (format === "text" || typeof value !== "number") return String(value);
  switch (format) {
    case "currency":
      return (short ? currencyCompact : currency).format(value);
    case "percent":
      return `${number.format(value)}%`;
    default:
      return (short && Math.abs(value) >= 10_000 ? compact : number).format(value);
  }
}
