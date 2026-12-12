import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, message: error.message };
  }

  render() {
    if (this.state.hasError) {
      return (
        <main className="h-dvh w-full flex items-center justify-center bg-[#26231e] text-[#f0e6d2] p-6">
          <div className="max-w-md rounded-2xl border border-white/10 bg-[#2e2a24] p-6 text-center space-y-3 shadow-xl">
            <h1 className="text-base font-semibold">حدث خطأ غير متوقع / Unexpected Error</h1>
            <p className="text-xs font-typewriter-mono text-[#cbbda4] break-words">
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="min-h-[44px] px-5 rounded-xl bg-[#d7b679] text-[#1d1b18] text-xs font-semibold"
            >
              إعادة تحميل / Reload
            </button>
          </div>
        </main>
      );
    }
    return this.props.children;
  }
}
