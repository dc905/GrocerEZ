/**
 * Parse what someone types as a price: "4,99", "4.99", "$4.99", "4,99 $", "4".
 * Returns cents, or null if it isn't a sensible grocery price.
 */
export function parsePrice(input: string): number | null {
  const cleaned = input.replace(/[$\s]/g, '').replace(',', '.');
  if (!/^\d{1,4}(\.\d{1,2})?$/.test(cleaned)) return null;
  const cents = Math.round(parseFloat(cleaned) * 100);
  return cents > 0 && cents < 100_000 ? cents : null;
}
