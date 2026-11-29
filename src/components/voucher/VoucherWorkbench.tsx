import React, { useRef } from 'react';
import { AlertTriangle } from 'lucide-react';
import { cn } from '../../lib/utils';
import { VoucherWorkbenchHeader } from './VoucherWorkbenchHeader';
import { VoucherWorkbenchGrid } from './VoucherWorkbenchGrid';
import { VoucherWorkbenchFooter } from './VoucherWorkbenchFooter';
import { VoucherWorkbenchProps, containVoucherTab } from './types';

export const VoucherWorkbench: React.FC<VoucherWorkbenchProps> = (props) => {
  const { quotaLocked, isLayout2, language } = props;
  const workbenchRef = useRef<HTMLDivElement>(null);

  return (
    <div
      ref={workbenchRef}
      onKeyDown={(e) => containVoucherTab(e, workbenchRef.current)}
      className={cn(
        'bg-background flex flex-col transition-colors',
        isLayout2
          ? 'min-h-full md:h-[calc(100vh-6.5rem)] lg:h-[calc(100vh-4.5rem)] md:overflow-hidden'
          : 'min-h-full'
      )}
    >
      <div className="bg-card border-b border-border flex flex-col flex-1 min-h-0">
        {quotaLocked && (
          <div className="mx-3 mt-3 sm:mx-5 bg-rose-500/10 border border-rose-500/35 px-3.5 py-2.5 rounded-lg flex items-center justify-between gap-3 text-rose-600 dark:text-rose-300 text-xs font-semibold shrink-0">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 text-rose-500" />
              <span>
                {language === 'bn'
                  ? 'কোটা লিমিট শেষ হয়ে গেছে! কোনো ভাওচার এন্ট্রি বা সংরক্ষণ করা সম্ভব নয়।'
                  : 'Database quota limit exceeded! Voucher creation and editing are disabled.'}
              </span>
            </div>
            <button
              type="button"
              tabIndex={-1}
              onClick={() =>
                window.dispatchEvent(
                  new CustomEvent('erp_quota_exceeded_attempt', {
                    detail: { path: 'vouchers' },
                  })
                )
              }
              className="text-xs font-semibold px-3 py-1 rounded-md bg-rose-600 hover:bg-rose-500 text-white transition-colors cursor-pointer shrink-0"
            >
              {language === 'bn' ? 'বিস্তারিত' : 'Details'}
            </button>
          </div>
        )}

        <VoucherWorkbenchHeader {...props} />
        <VoucherWorkbenchGrid {...props} />
        <VoucherWorkbenchFooter {...props} />
      </div>
    </div>
  );
};
