import { WorkflowButton } from '@/src/components/finance/FinanceWorkflowContext';
import type { FdLadderItem } from '@/src/types/finance';
import { formatCurrency } from '@/src/utils/formatters';

interface FdLadderCardProps {
  ladderItems: FdLadderItem[];
  onNavigateToHoldings?: () => void;
}

export function FdLadderCard({ ladderItems, onNavigateToHoldings }: FdLadderCardProps) {
  const totalFdBalance = ladderItems.reduce((sum, item) => sum + item.principal, 0);
  const totalInterestExpected = ladderItems.reduce((sum, item) => sum + item.estimatedInterestPayout, 0);

  return (
    <section className="card fd-ladder-card" aria-labelledby="fd-ladder-title">
      <div className="card-header">
        <div>
          <p className="eyebrow">Fixed deposit timeline</p>
          <h2 id="fd-ladder-title">12-Month FD maturity ladder</h2>
        </div>
        <div className="fd-summary-stats">
          <span>{ladderItems.length} active {ladderItems.length === 1 ? 'placement' : 'placements'}</span>
          <strong>{formatCurrency(totalFdBalance)}</strong>
          <small>+{formatCurrency(totalInterestExpected)} total maturity interest</small>
        </div>
      </div>

      {ladderItems.length > 0 ? (
        <div className="fd-ladder-timeline">
          {ladderItems.map((item) => {
            const isUrgent = item.daysUntilMaturity <= 14 && item.daysUntilMaturity >= 0;
            return (
              <article
                key={item.holdingId}
                className={`fd-ladder-node ${item.isMatured ? 'is-matured' : isUrgent ? 'is-maturing-soon' : ''}`}
              >
                <div className="fd-node-marker">
                  <span className="node-dot" />
                  <span className="node-line" />
                </div>

                <div className="fd-node-content">
                  <div className="fd-node-header">
                    <div>
<h3>{item.name}</h3><WorkflowButton request={{kind:'fd_mature',sourceId:item.holdingId}} disabled={item.principal<=0}>Receive maturity</WorkflowButton>
                      <p className="fd-node-meta">
                        {item.tenureMonths}-month tenure @ {item.annualRatePercent.toFixed(2)}% p.a. · Placed: {item.placementDate}
                      </p>
                    </div>
                    <span className={`fd-maturity-badge ${item.isMatured ? 'badge-matured' : isUrgent ? 'badge-urgent' : 'badge-upcoming'}`}>
                      {item.isMatured
                        ? 'Matured'
                        : item.daysUntilMaturity === 0
                          ? 'Matures today!'
                          : `Matures in ${item.daysUntilMaturity} days (${item.maturityDate})`}
                    </span>
                  </div>

                  <div className="fd-payout-grid">
                    <div className="payout-cell">
                      <span>Principal</span>
                      <strong>{formatCurrency(item.principal)}</strong>
                    </div>
                    <div className="payout-cell">
                      <span>Interest Payout</span>
                      <strong className="positive-value">+{formatCurrency(item.estimatedInterestPayout)}</strong>
                    </div>
                    <div className="payout-cell">
                      <span>Total Payout</span>
                      <strong>{formatCurrency(item.totalMaturityValue)}</strong>
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <div className="fd-ladder-empty">
          <div className="empty-icon" aria-hidden="true">🏦</div>
          <p>
            No Fixed Deposits tracked yet. Set any cash holding as a <strong>Fixed Deposit</strong> with its whole-month tenure in Cash Holdings to see its maturity timeline here.
          </p>
          {onNavigateToHoldings ? (
            <button type="button" className="btn-add-secondary" onClick={onNavigateToHoldings}>
              Go to Cash Holdings & Add Fixed Deposit
            </button>
          ) : null}
        </div>
      )}
    </section>
  );
}
