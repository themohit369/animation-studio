import React from 'react';

interface ErrorBoundaryState {
  error: Error | null;
  componentStack: string;
}

/**
 * Application-level error boundary. A render crash shows a recoverable
 * screen instead of a blank page, and the report contains only the error
 * and component stack — never project data.
 */
export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = { error: null, componentStack: '' };

  static getDerivedStateFromError(error: Error): Partial<ErrorBoundaryState> {
    return { error };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    this.setState({ componentStack: info.componentStack || '' });
    console.error('Animation Studio error:', error);
  }

  private reportText(): string {
    const { error, componentStack } = this.state;
    return [
      'Animation Studio error report',
      `Time: ${new Date().toISOString()}`,
      `Error: ${error?.name || 'Error'}: ${error?.message || 'Unknown error'}`,
      '',
      error?.stack || '',
      '',
      'Component stack:',
      componentStack,
    ].join('\n');
  }

  private downloadReport = (): void => {
    const blob = new Blob([this.reportText()], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'animation-studio-error-report.txt';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  render(): React.ReactNode {
    const { error } = this.state;
    if (!error) return this.props.children;
    return (
      <div className="min-h-screen flex items-center justify-center p-6 cs-panel">
        <div className="w-full max-w-md rounded-xl border cs-border cs-surface p-6 space-y-4">
          <h1 className="font-display text-base font-semibold">Something went wrong</h1>
          <p className="text-sm cs-text-muted leading-relaxed">
            Animation Studio hit an unexpected error. Your saved projects are stored locally and
            were not changed by this crash. Reloading usually recovers the session.
          </p>
          <p className="text-xs font-mono cs-text-muted break-words">
            {error.name}: {error.message}
          </p>
          <div className="flex gap-2">
            <button
              onClick={() => window.location.reload()}
              className="h-9 px-4 rounded-md cs-accent-bg text-white text-sm font-medium cursor-pointer"
            >
              Reload Animation Studio
            </button>
            <button
              onClick={this.downloadReport}
              className="h-9 px-4 rounded-md border cs-border cs-surface text-sm cursor-pointer"
            >
              Download error report
            </button>
          </div>
        </div>
      </div>
    );
  }
}
