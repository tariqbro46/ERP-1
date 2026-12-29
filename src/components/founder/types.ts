import { Company } from '../../types';
import { format } from 'date-fns';
import { ensureDate } from '../../lib/utils';

export type FounderMainView =
  | 'overview'
  | 'identity'
  | 'plans'
  | 'content'
  | 'users'
  | 'voucher'
  | 'system'
  | 'observability'
  | 'uxMatrix';

export type FounderContentSubTab = 'siteContent' | 'hero' | 'notifications' | 'inquiries';
export type FounderSystemSubTab = 'global' | 'menu' | 'features';
export type FounderObservabilitySubTab = 'activity' | 'telemetry' | 'errorLogs';

export interface CompanyStats extends Company {
  userCount?: number;
  lastActivity?: any;
  voucherCount?: number;
  ledgerCount?: number;
  itemCount?: number;
  statsLoaded?: boolean;
  creatorEmail?: string;
  quotaResetRequested?: boolean;
  quotaResetRequestedBy?: string;
}

export interface QuotaModalData {
  isOpen: boolean;
  requestId?: string;
  companyId: string;
  companyName: string;
  requestedBy?: string;
  requestedByEmail?: string;
  createdAtStr?: string;
  currentLimit: number;
  currentUsed: number;
  newLimit: number;
  resetUsage: boolean;
}

export interface ProposalFixModalState {
  isOpen: boolean;
  logId: string;
  logMessage: string;
  componentName?: string;
  path?: string;
  severity?: string;
  stack?: string;
  metadata?: any;
  assembledPrompt: string;
}

export function safeFormatDate(date: any, formatStr: string): string {
  try {
    if (!date) return 'N/A';
    const d = ensureDate(date);
    if (isNaN(d.getTime())) return 'N/A';
    return format(d, formatStr);
  } catch {
    return 'N/A';
  }
}
