import { AlertTriangle, RotateCcw } from 'lucide-react';
import { Component } from 'react';
import type { ReactNode } from 'react';

interface RouteErrorBoundaryProps {
  children: ReactNode;
  resetKey?: string;
}

interface RouteErrorBoundaryState {
  failed: boolean;
}

export class RouteErrorBoundary extends Component<RouteErrorBoundaryProps, RouteErrorBoundaryState> {
  state: RouteErrorBoundaryState = { failed: false };

  static getDerivedStateFromError(): RouteErrorBoundaryState {
    return { failed: true };
  }

  componentDidUpdate(prevProps: RouteErrorBoundaryProps) {
    if (this.state.failed && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ failed: false });
    }
  }

  render() {
    if (this.state.failed) {
      return (
        <div className="not-found-card status-recovery-card" role="alert">
          <div className="status-recovery-header">
            <span className="status-recovery-badge" aria-hidden="true">
              <AlertTriangle size={20} strokeWidth={2} />
            </span>
            <div>
              <p className="eyebrow">
                <span className="eyebrow-dot" aria-hidden="true" />
                Workspace interrupted
              </p>
              <h1>This workspace could not load.</h1>
            </div>
          </div>
          <p className="status-recovery-copy">
            Your saved data is still safe. Reconnect if you are offline, try loading this view again, or reload LifeCalc.
          </p>
          <div className="status-recovery-actions">
            <a className="status-recovery-primary" href={window.location.href}>
              Reload LifeCalc
            </a>
            <button
              type="button"
              className="status-recovery-retry"
              onClick={() => this.setState({ failed: false })}
            >
              <RotateCcw size={15} strokeWidth={2} aria-hidden="true" />
              Try again
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
