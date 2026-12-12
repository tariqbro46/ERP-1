import React, { Component, ErrorInfo, ReactNode } from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';
import { errorService } from '../services/errorService';
import { useOptionalLanguage } from '../contexts/LanguageContext';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
}

const FALLBACK_EN = {
  title: 'Something went wrong',
  desc: 'An unexpected error occurred while rendering this view. Please refresh the page to continue.',
  details: 'Technical Details',
  refresh: 'Refresh Page',
};

const FALLBACK_BN = {
  title: 'কিছু একটা সমস্যা হয়েছে',
  desc: 'এই স্ক্রিনটি লোড করার সময় একটি অপ্রত্যাশিত ত্রুটি ঘটেছে। চালিয়ে যেতে অনুগ্রহ করে পেজটি রিফ্রেশ করুন।',
  details: 'প্রযুক্তিগত বিবরণ',
  refresh: 'পেজ রিফ্রেশ করুন',
};

function ErrorBoundaryFallback({ error }: { error: Error | null }) {
  const langCtx = useOptionalLanguage();
  const isBnFallback =
    typeof window !== 'undefined' && localStorage.getItem('app_language') === 'bn';

  const resolveText = (key: string, en: string, bn: string) => {
    if (langCtx) return langCtx.t(key);
    return isBnFallback ? bn : en;
  };

  return (
    <div className="min-h-screen bg-background text-foreground flex items-center justify-center p-4">
      <div className="bg-card border border-border p-7 sm:p-8 rounded-xl shadow-sm max-w-md w-full text-center space-y-5">
        <div className="w-14 h-14 bg-rose-500/10 border border-rose-500/20 text-rose-600 dark:text-rose-400 rounded-xl flex items-center justify-center mx-auto">
          <AlertTriangle className="h-7 w-7" />
        </div>

        <div className="space-y-1.5">
          <h1 className="text-lg sm:text-xl font-bold text-foreground tracking-tight">
            {resolveText('errorBoundary.title', FALLBACK_EN.title, FALLBACK_BN.title)}
          </h1>
          <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
            {resolveText('errorBoundary.desc', FALLBACK_EN.desc, FALLBACK_BN.desc)}
          </p>
        </div>

        {error && (
          <div className="p-3.5 bg-muted/50 border border-border rounded-lg text-left overflow-auto max-h-40 space-y-1">
            <span className="text-[10px] font-mono font-semibold uppercase tracking-wider text-muted-foreground block">
              {resolveText('errorBoundary.details', FALLBACK_EN.details, FALLBACK_BN.details)}
            </span>
            <p className="text-[11px] font-mono text-rose-600 dark:text-rose-400 break-all">
              {error.toString()}
            </p>
          </div>
        )}

        <button
          type="button"
          onClick={() => window.location.reload()}
          className="w-full py-2.5 px-4 bg-primary text-primary-foreground rounded-lg text-xs font-semibold hover:bg-primary/90 transition-colors inline-flex items-center justify-center gap-2 cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>
            {resolveText('errorBoundary.refreshBtn', FALLBACK_EN.refresh, FALLBACK_BN.refresh)}
          </span>
        </button>
      </div>
    </div>
  );
}

export class ErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('ErrorBoundary caught an error', error, errorInfo);

    errorService.logError({
      message: error.message || 'Unknown Rendering Error',
      stack: error.stack,
      componentName: 'ErrorBoundary',
      severity: 'critical',
      metadata: {
        componentStack: errorInfo.componentStack,
      },
    });
  }

  render() {
    if (this.state.hasError) {
      return <ErrorBoundaryFallback error={this.state.error} />;
    }

    return this.props.children;
  }
}
