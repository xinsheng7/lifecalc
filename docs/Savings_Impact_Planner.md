# Savings impact planner

Location: Finance → Planning → Savings impact. It is the default Planning workspace; all existing tools remain available underneath.

- Existing list commitments, Goals installments, and the tracked Finance installment feed the same projection.
- Add an existing commitment using its monthly payment, first remaining payment month, and remaining payment count. Common names and duration buttons reduce typing. Linked payment schedules remain managed by the existing payment workflow.
- Existing unpurchased shopping items appear automatically. Select an item to include it; choose full payment or installments, a start month, and preset/custom duration. New shopping items are selected initially. Legacy shopping items start unselected.
- Shopping scenarios are optional `purchasePlan` metadata on the existing `lifecalc.lists` items. No new storage key or balance mutation is introduced. Reload/export/import retain metadata through the existing list model. Purchased/closed/unpriced items are excluded from hypothetical shopping costs.
- The shared `projectTimeline` calculation is reused without modifying its arithmetic. All three comparisons include the same income, base expenses, included subscription averages, liquid yield, and Balance Timeline purchases. Only commitments and selected shopping differ.
- Forecasting starts this month and applies a **full month** of income and budget to today's saved liquid cash. It is explicitly not a remaining-month calculation. FD, equities and EPF are excluded. Negative cash earns no interest and borrowing costs are not modeled.
- Shopping installments assume zero interest, no deposit, and fees included in the total price. Whole cents are allocated with the remainder in the last payment. The advanced Purchase calculator remains available for interest-bearing plans.
- Forecast changes do not create transactions, mark items bought, or deduct balances. Actual payments still require confirmation through existing workflows.

Regression coverage: `savingsImpact.test.ts` checks projected totals, installment cents, schedule completion, partially paid installments, model compatibility and immutability. `savings-impact.spec.ts` verifies save/reload, per-item payment choices, unchanged actual cash, overflow and measured vertical alignment at 360, 390, 768, 1024 and 1440px, with desktop/mobile screenshots.
