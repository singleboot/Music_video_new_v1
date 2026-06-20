import { Component, type ErrorInfo, type ReactNode } from 'react';

interface ErrorBoundaryProps {
  children: ReactNode;
  fallback?: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
}

export default class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('[ErrorBoundary] Caught an error:', error);
    console.error('[ErrorBoundary] Component stack:', info.componentStack);
  }

  handleReset = (): void => {
    this.setState({ hasError: false, error: null });
  };

  render(): ReactNode {
    if (this.state.hasError) {
      if (this.props.fallback) {
        return this.props.fallback;
      }

      return (
        <div className="w-screen h-screen flex items-center justify-center bg-[#0D0D0D] text-white">
          <div className="max-w-md text-center px-6">
            <div className="text-5xl mb-4">⚠️</div>
            <h1 className="text-lg font-bold text-red-400 mb-2 font-mono">
              Something went wrong
            </h1>
            <p className="text-sm text-white/50 mb-4 font-mono leading-relaxed">
              The application encountered an unexpected error. You can try reloading
              to recover.
            </p>
            <div className="bg-surface/60 border border-surface-border rounded-lg p-3 mb-4 text-left overflow-auto max-h-32">
              <code className="text-[11px] text-red-300/70 font-mono">
                {this.state.error?.message ?? 'Unknown error'}
              </code>
            </div>
            <div className="flex gap-3 justify-center">
              <button
                onClick={() => window.location.reload()}
                className="px-4 py-2 rounded-lg bg-accent-cyan/15 border border-accent-cyan/30
                           text-accent-cyan text-sm font-semibold
                           hover:bg-accent-cyan/25 transition-all duration-200"
              >
                Reload App
              </button>
              <button
                onClick={this.handleReset}
                className="px-4 py-2 rounded-lg bg-surface/60 border border-surface-border
                           text-white/60 text-sm font-medium
                           hover:bg-surface/80 transition-all duration-200"
              >
                Try Again
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
