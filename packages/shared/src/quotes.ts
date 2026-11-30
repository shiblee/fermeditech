// Quotation arithmetic, shared by the API (stored totals, PDF) and the admin editor (live totals).
// Integer cents; discount and VAT rounded per line (half up).

export interface QuoteLine { quantity: number; unitPriceCents: number; vatRateBp: number; discountBp: number }

export function lineNet(l: Pick<QuoteLine, "quantity" | "unitPriceCents" | "discountBp">) {
  const gross = l.quantity * l.unitPriceCents;
  const discount = Math.round((gross * l.discountBp) / 10_000);
  return { gross, discount, net: gross - discount };
}

export function computeTotals(lines: QuoteLine[]) {
  let subtotal = 0, discount = 0, vat = 0;
  const byRate = new Map<number, { base: number; vat: number }>();
  for (const l of lines) {
    const n = lineNet(l);
    const v = Math.round((n.net * l.vatRateBp) / 10_000);
    subtotal += n.net;
    discount += n.discount;
    vat += v;
    const r = byRate.get(l.vatRateBp) ?? { base: 0, vat: 0 };
    byRate.set(l.vatRateBp, { base: r.base + n.net, vat: r.vat + v });
  }
  return {
    subtotalCents: subtotal, discountCents: discount, vatCents: vat, totalCents: subtotal + vat,
    vatByRate: [...byRate.entries()].sort((a, b) => b[0] - a[0]).map(([bp, x]) => ({ bp, ...x })),
  };
}
