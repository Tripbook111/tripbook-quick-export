import type { QuoteItem } from "../types";

const MARGIN_EXCLUDED_CATEGORIES = new Set<QuoteItem["category"]>(["酒店", "机票", "高铁"]);

export function isMarginEligibleCategory(category: QuoteItem["category"]): boolean {
  return !MARGIN_EXCLUDED_CATEGORIES.has(category);
}

export function calculateMarginSummary(items: QuoteItem[]) {
  const eligibleItems = items.filter((item) => isMarginEligibleCategory(item.category));
  const costBasis = eligibleItems.reduce((total, item) => total + item.costPrice * item.quantity, 0);
  const quoteBasis = eligibleItems.reduce((total, item) => total + item.quotePrice * item.quantity, 0);
  const profit = quoteBasis - costBasis;
  return {
    costBasis,
    quoteBasis,
    profit,
    margin: quoteBasis === 0 ? 0 : profit / quoteBasis,
  };
}
