import { z } from "zod";

export const maxTrendDays = 1096;
export const trendDays = z.number().int().min(1).max(maxTrendDays);
export function supportsTrendWindow(input: { to: string; days: number }, periods = 1) {
  return Date.parse(input.to) - (input.days * periods - 1) * 86_400_000 >= Date.parse("0001-01-01");
}
