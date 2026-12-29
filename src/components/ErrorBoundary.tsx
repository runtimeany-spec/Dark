import { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = {
    hasError: false,
    message: '',
  };

  static getDerivedStateFromError(error: Error): State {
    let readable = 'An unexpected error occurred while rendering this view.';
    try {
      const parsed = JSON.parse(error.message) as { error?: string };
      if (parsed && typeof parsed.error === 'string') {
        readable = parsed.error.includes('permission')
          ? 'Access was denied by security policy for this resource.'
          : parsed.error;
      }
    } catch {
      if (error.message && error.message.length < 220) {
        readable = error.message;
      }
    }
    return { hasError: true, message: readable };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('DARK UI boundary caught error:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-black text-[#F5F3EE] flex items-center justify-center px-6">
          <div className="max-w-lg w-full border gold-hairline bg-[#080808] p-10 text-center">
            <p className="font-display text-xl tracking-[0.22em] text-[#D4AF37] mb-4">DARK</p>
            <h1 className="font-display text-2xl text-[#F5F3EE] mb-4">Unable to display view</h1>
            <p className="text-sm text-[#B8AF9E] leading-relaxed mb-8">{this.state.message}</p>
            <button
              type="button"
              onClick={() => this.setState({ hasError: false, message: '' })}
              className="px-6 py-3 bg-[#D4AF37] text-black text-xs font-semibold tracking-[0.14em] uppercase hover:bg-[#E9CB63] transition-colors whitespace-nowrap"
            >
              Return to Gallery
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
