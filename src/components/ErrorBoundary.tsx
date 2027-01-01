import React from 'react';
import { AlertTriangle, RotateCcw, X } from 'lucide-react';

interface ErrorBoundaryProps {
  children: React.ReactNode;
  fallbackTitle?: string;
  onReset?: () => void;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  public state: ErrorBoundaryState = {
    hasError: false,
    message: '',
  };

  public static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'An unexpected rendering error occurred.',
    };
  }

  public componentDidCatch(_error: Error): void {
    // Error captured cleanly so the studio root never unmounts
  }

  private handleReset = () => {
    this.setState({ hasError: false, message: '' });
    this.props.onReset?.();
  };

  public render() {
    if (this.state.hasError) {
      return (
        <div
          role="alertdialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
        >
          <div className="w-full max-w-md rounded-xl border border-rose-500/40 bg-[#141519] p-5 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <AlertTriangle className="h-5 w-5 shrink-0 text-rose-400" strokeWidth={1.5} />
                <h3 className="font-display text-sm font-bold text-[#f4f4f5]">
                  {this.props.fallbackTitle || 'Something went wrong'}
                </h3>
              </div>
              <button
                type="button"
                onClick={this.handleReset}
                aria-label="Close error dialog"
                className="flex h-7 w-7 items-center justify-center rounded-md border border-[#26272c] bg-[#1b1c21] text-[#a1a1aa] hover:text-white"
              >
                <X className="h-4 w-4" strokeWidth={1.5} />
              </button>
            </div>
            <p className="mt-2.5 rounded-lg border border-[#26272c] bg-[#0d0e11] px-3 py-2 font-mono text-[11px] text-rose-200">
              {this.state.message}
            </p>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={this.handleReset}
                className="studio-btn flex items-center gap-1.5 rounded-lg bg-[#f4f4f5] px-3.5 py-2 text-xs font-semibold text-[#0d0e11] hover:bg-white"
              >
                <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.5} />
                Recover &amp; Close
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
