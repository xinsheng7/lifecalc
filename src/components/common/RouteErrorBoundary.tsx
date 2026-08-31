import { Component } from 'react';
import type { ReactNode } from 'react';

interface RouteErrorBoundaryProps {
  children: ReactNode;
}

interface RouteErrorBoundaryState {
  failed: boolean;
}

export class RouteErrorBoundary extends Component<RouteErrorBoundaryProps, RouteErrorBoundaryState> {
  state: RouteErrorBoundaryState = { failed: false };

  static getDerivedStateFromError(): RouteErrorBoundaryState {
    return { failed: true };
  }

  render() {
    if (this.state.failed) {
      return (
        <div className="not-found-card" role="alert">
          <p className="eyebrow">Workspace interrupted</p>
          <h1>This workspace could not load.</h1>
          <p>Your saved data is still safe. Reconnect if you are offline, then reload LifeCalc.</p>
          <a href={window.location.href}>Reload LifeCalc</a>
        </div>
      );
    }

    return this.props.children;
  }
}
