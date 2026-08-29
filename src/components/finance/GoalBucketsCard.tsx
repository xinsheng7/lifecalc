import type { GoalBucketSummary } from '@/src/types/finance';
import { formatCurrency } from '@/src/utils/formatters';

interface GoalBucketsCardProps {
  summary: GoalBucketSummary;
}

export function GoalBucketsCard({ summary }: GoalBucketsCardProps) {
  return (
    <section className="card goal-buckets-card" aria-labelledby="goal-buckets-title">
      <div className="card-header">
        <div>
          <p className="eyebrow">Goal allocation</p>
          <h2 id="goal-buckets-title">Cash earmarked by purpose</h2>
        </div>
        <div className="goal-header-total">
          <span>Total allocated cash</span>
          <strong>{formatCurrency(summary.totalBalance)}</strong>
        </div>
      </div>

      <div
        className="goal-progress-bar"
        role="img"
        aria-label={`Goal allocation: emergency ${summary.emergencyPercent.toFixed(1)}%, sinking fund ${summary.sinkingFundPercent.toFixed(1)}%, investments ${summary.investmentPercent.toFixed(1)}%, general cash ${summary.generalPercent.toFixed(1)}%`}
      >
        <div
          className="goal-seg seg-emergency"
          style={{ width: `${summary.emergencyPercent}%` }}
          title={`Emergency: ${summary.emergencyPercent.toFixed(1)}%`}
        />
        <div
          className="goal-seg seg-sinking"
          style={{ width: `${summary.sinkingFundPercent}%` }}
          title={`Sinking Fund: ${summary.sinkingFundPercent.toFixed(1)}%`}
        />
        <div
          className="goal-seg seg-investment"
          style={{ width: `${summary.investmentPercent}%` }}
          title={`Investments: ${summary.investmentPercent.toFixed(1)}%`}
        />
        <div
          className="goal-seg seg-general"
          style={{ width: `${summary.generalPercent}%` }}
          title={`General Cash: ${summary.generalPercent.toFixed(1)}%`}
        />
      </div>

      <div className="goal-buckets-grid">
        <div className="goal-bucket-box">
          <div className="bucket-header">
            <span className="bucket-dot seg-emergency" />
            <span>Emergency Cushion</span>
          </div>
          <strong>{formatCurrency(summary.emergencyBalance)}</strong>
          <small>{summary.emergencyPercent.toFixed(1)}% of total cash</small>
        </div>

        <div className="goal-bucket-box">
          <div className="bucket-header">
            <span className="bucket-dot seg-sinking" />
            <span>Sinking Funds / Goals</span>
          </div>
          <strong>{formatCurrency(summary.sinkingFundBalance)}</strong>
          <small>{summary.sinkingFundPercent.toFixed(1)}% of total cash</small>
        </div>

        <div className="goal-bucket-box">
          <div className="bucket-header">
            <span className="bucket-dot seg-investment" />
            <span>Investments / Growth</span>
          </div>
          <strong>{formatCurrency(summary.investmentBalance)}</strong>
          <small>{summary.investmentPercent.toFixed(1)}% of total cash</small>
        </div>

        <div className="goal-bucket-box">
          <div className="bucket-header">
            <span className="bucket-dot seg-general" />
            <span>General Flexible Cash</span>
          </div>
          <strong>{formatCurrency(summary.generalBalance)}</strong>
          <small>{summary.generalPercent.toFixed(1)}% of total cash</small>
        </div>
      </div>
    </section>
  );
}
