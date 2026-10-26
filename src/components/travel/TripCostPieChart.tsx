import { useRef } from 'react';
import type { TripBudgetCalculation } from '@/src/types/travel';
import { formatCurrency } from '@/src/utils/formatters';

import { getPlannedExpenseBreakdown } from '@/src/utils/travelBudgetBreakdown';
import type { PlannedExpenseCategory } from '@/src/utils/travelBudgetBreakdown';

export type TripCostCategory = PlannedExpenseCategory;

export function TripCostPieChart({ calculation, activeCategory = null, onHoverCategory, onSelectCategory }: {
  calculation: TripBudgetCalculation;
  activeCategory?: TripCostCategory | null;
  onHoverCategory?: (category: TripCostCategory | null) => void;
  onSelectCategory?: (category: TripCostCategory | null, touch?: boolean) => void;
}) {
  const pointerType = useRef('mouse');
  const categories = getPlannedExpenseBreakdown(calculation);
  const circumference = 2 * Math.PI * 78;
  const total = calculation.subtotalCostMyr;
  const largest = categories.reduce((max, category) => category.amount > max.amount ? category : max);
  const highlighted = categories.find(({ key, amount }) => key === activeCategory && amount > 0);
  const centre = highlighted ?? largest;
  // Resolve the real arc under the pointer: dashed SVG circles overlap geometrically.
  const categoryAt = (clientX: number, clientY: number, svg: SVGSVGElement): TripCostCategory | null => {
    if (total <= 0) return null;
    const box = svg.getBoundingClientRect();
    if (!box.width || !box.height) return null;
    const x = (clientX - box.left) / box.width * 224 - 112;
    const y = (clientY - box.top) / box.height * 224 - 112;
    const radius = Math.hypot(x, y);
    if (radius < 61 || radius > 95) return null;
    const angle = (Math.atan2(y, x) + Math.PI / 2 + Math.PI * 2) % (Math.PI * 2);
    const value = angle / (Math.PI * 2) * total;
    let cumulative = 0;
    for (const { key, amount } of categories) {
      cumulative += amount;
      if (amount > 0 && value < cumulative) return key;
    }
    return null;
  };
  const slices = categories.map(({ key, name, amount, percentage }, index) => {
    const offset = total > 0 ? categories.slice(0, index).reduce((sum, category) => sum + category.amount, 0) / total * circumference : 0;
    const length = total > 0 ? amount / total * circumference : 0;
    const slice = amount > 0 ? <circle key={key} cx="112" cy="112" r="78" fill="none" strokeWidth="30"
      className={`travel-pie-${key}`} data-category={key} data-emphasis={highlighted ? key === highlighted.key ? 'active' : 'dimmed' : undefined}
      strokeDasharray={`${length} ${circumference}`} strokeDashoffset={-offset} transform="rotate(-90 112 112)">
      <title>{name}: {formatCurrency(amount)} · {percentage.toFixed(1)}%</title>
    </circle> : null;
    return slice;
  });
  return (
    <svg className="travel-cost-pie" viewBox="0 0 224 224" role="img" data-highlighted={highlighted?.key}
      onPointerMove={event => { if (event.pointerType !== 'touch') onHoverCategory?.(categoryAt(event.clientX, event.clientY, event.currentTarget)); }}
      onPointerLeave={event => { if (event.pointerType !== 'touch') onHoverCategory?.(null); }}
      onPointerDown={event => { pointerType.current = event.pointerType; }}
      onClick={event => onSelectCategory?.(categoryAt(event.clientX, event.clientY, event.currentTarget), pointerType.current === 'touch')}
      aria-label={total > 0 ? `Trip expense pie chart (planned spending, excluding safety buffer): ${categories.map(({ name, amount, percentage }) => `${name} ${formatCurrency(amount)}, ${percentage.toFixed(1)}%`).join('; ')}` : 'Trip expense pie chart: no expenses yet'}>
      <circle cx="112" cy="112" r="78" fill="none" stroke="var(--line)" strokeWidth="30" />
      {slices}
      <text x="112" y="98" textAnchor="middle" className="travel-pie-caption">{total > 0 ? centre.name : 'No expenses yet'}</text>
      <text x="112" y="124" textAnchor="middle" className="travel-pie-heading">{total > 0 ? `${centre.percentage.toFixed(1)}%` : '0%'}</text>
    </svg>
  );
}
