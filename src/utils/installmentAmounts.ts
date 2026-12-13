/** Allocate currency in cents; the final payment absorbs the remainder. */
export function installmentAmountAt(total: number, count: number, index: number) {
  if (!Number.isInteger(count) || count < 1 || index < 0 || index >= count) return 0;
  const cents = Math.round(total * 100), regular = Math.floor(cents / count);
  return (index === count - 1 ? cents - regular * (count - 1) : regular) / 100;
}
export function monthDistance(from: string, to: string) {
  const [fy,fm]=from.split('-').map(Number), [ty,tm]=to.split('-').map(Number);
  return (ty-fy)*12+tm-fm;
}
