import React from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';

interface ErrorBoundaryProps {
  children: React.ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  declare props: ErrorBoundaryProps;
  state: ErrorBoundaryState = { hasError: false, message: '' };

  constructor(props: ErrorBoundaryProps) {
    super(props);
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    let friendly = error?.message || 'An unexpected application error occurred.';
    try {
      const parsed = JSON.parse(friendly);
      if (parsed && typeof parsed.error === 'string') {
        friendly = parsed.error.includes('Missing or insufficient permissions')
          ? 'Cloud sync access was denied for this account. Please sign in again with a verified Google account.'
          : parsed.error;
      }
    } catch {
      // plain error message
    }
    return { hasError: true, message: friendly };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('[ErrorBoundary] Uncaught UI error:', error, info.componentStack);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center p-6 bg-[var(--surface-page)] text-[var(--ink-primary)]">
          <div className="max-w-md w-full bg-[var(--surface-sheet)] border border-[var(--border-subtle)] rounded-2xl p-7 text-center shadow-lg space-y-4">
            <span className="w-12 h-12 rounded-full bg-[var(--status-err-bg)] text-[var(--status-err-ink)] inline-flex items-center justify-center">
              <AlertTriangle className="w-6 h-6" />
            </span>
            <h1 className="font-display-tight text-xl font-bold text-[var(--ink-primary)]">
              Something interrupted the workspace
            </h1>
            <p className="type-sm text-[var(--ink-secondary)] break-words">
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[var(--accent-primary)] hover:bg-[var(--accent-hover)] text-white type-sm font-semibold transition-colors cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" />
              <span>Reload studio</span>
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
