import React, { useState, useEffect } from 'react';
import { 
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  AreaChart, Area, LineChart, Line, PieChart, Pie, Cell, Legend
} from 'recharts';
import { motion } from 'motion/react';
import { ArrowUpRight, ArrowDownRight, Activity, Users, Package, CreditCard, Loader2, Plus, Calendar, ShieldCheck, AlertTriangle, AlertCircle, Clock, Hammer, CheckCircle2, ListTodo, TrendingUp, RefreshCw, ChevronRight, Calculator, Bookmark, Pin, Layers, FileText, BookOpen, BarChart3, LayoutDashboard, Cpu, Coins, Trash2, BellRing, Wallet, Landmark, PieChart as PieChartIcon } from 'lucide-react';
import { erpService } from '../services/erpService';
import { useNavigate } from 'react-router-dom';
import { useTheme } from '../contexts/ThemeContext';
import { useSettings } from '../contexts/SettingsContext';
import { useAuth } from '../contexts/AuthContext';
import { useLanguage } from '../contexts/LanguageContext';
import { useNotification } from '../contexts/NotificationContext';
import { cn, formatNumber, ensureDate } from '../lib/utils';
import { SkeletonLoader } from './SkeletonLoader';
import { format, differenceInDays } from 'date-fns';
import { EditableHeader } from './EditableHeader';
import { EmptyState } from './EmptyState';
import { DashboardWorkbench } from './dashboard/DashboardWorkbench';
import { DateInput } from './DateInput';

const StatCard = ({ title, value, change, icon: Icon, trend, loading, color, uiStyle, index = 0 }: any) => (
  <motion.div 
    initial={{ opacity: 0, y: 12 }}
    animate={{ opacity: 1, y: 0 }}
    transition={{ duration: 0.3, delay: index * 0.04, ease: [0.25, 0.1, 0.25, 1.0] }}
    className={cn(
      "bg-card border border-border rounded-xl p-4 flex flex-col gap-2 transition-colors shadow-[var(--shadow-surface)]",
      uiStyle === 'UI/UX 2' && color ? `${color} border-transparent shadow-md hover:brightness-95` : ""
    )}
  >
    <div className="flex justify-between items-center gap-2">
      <span className={cn(
        "text-[11px] uppercase tracking-wider font-medium truncate",
        uiStyle === 'UI/UX 2' ? "text-white/80" : "text-muted-foreground"
      )}>{title}</span>
      <Icon className={cn("w-4 h-4 shrink-0", uiStyle === 'UI/UX 2' ? "text-white/80" : "text-muted-foreground")} />
    </div>
    <div className="flex items-baseline justify-between gap-2 flex-wrap mt-auto">
      {loading ? (
        <div className="h-8 w-24 bg-foreground/10 erp-skeleton-item rounded" />
      ) : (
        <>
          <span className={cn(
            "text-xl sm:text-2xl font-mono font-semibold tabular-nums tracking-tight",
            uiStyle === 'UI/UX 2' ? "text-white" : "text-foreground"
          )}>{value}</span>
          {change && (
            <span className={cn(
              "text-[10px] font-mono tabular-nums flex items-center whitespace-nowrap",
              uiStyle === 'UI/UX 2' ? "text-white/90" : trend === 'up' ? 'text-emerald-500' : 'text-rose-500'
            )}>
              {trend === 'up' ? <ArrowUpRight className="w-3 h-3" /> : <ArrowDownRight className="w-3 h-3" />}
              {change}
            </span>
          )}
        </>
      )}
    </div>
  </motion.div>
);

export function Dashboard() {
  const navigate = useNavigate();
  const { theme } = useTheme();
  const { t, language } = useLanguage();
  const { showNotification } = useNotification();
  const { 
    companyName, 
    slogan,
    financialYearStart, 
    financialYearEnd, 
    dashboardDesign: localDesign, 
    globalDashboardDesign,
    uiStyle, 
    showQuickActions, 
    dashboardQuickActions = ['voucher', 'item', 'ledger', 'godown', 'users'], 
    dashboardCards = ['revenue', 'profit', 'ledgers', 'stock'],
    showQuickCalculator = true,
    showPinnedBookmarks = true,
    customControlCenterTheme = 'emerald',
    customWelcomeMessage = 'Executive Command Center',
    splashSubDesign = 'grid',
    showDashboardLowStockAlert = true,
    showDashboardDueAlert = true,
    showDashboardCashBank = false,
    showDashboardTopExpenses = false
  } = useSettings();
  
  const dashboardDesign = globalDashboardDesign || localDesign;
  const { isAdmin, user } = useAuth();
  const [loading, setLoading] = useState(() => {
    return !user?.companyId || !erpService.hasCache('dashboard_stats', user?.companyId);
  });
  
  const cardConfigs: Record<string, any> = {
    sales: { title: t('dash.sales') || 'Sales', key: 'sales', icon: Activity, color: 'bg-blue-600' },
    purchase: { title: t('dash.purchase') || 'Purchase', key: 'purchase', icon: Package, color: 'bg-amber-600' },
    payment: { title: t('dash.payment') || 'Payment', key: 'payment', icon: CreditCard, color: 'bg-rose-600' },
    receipt: { title: t('dash.receipt') || 'Receipt', key: 'receipt', icon: CreditCard, color: 'bg-emerald-600' },
    revenue: { title: t('dash.revenue') || 'Total Revenue', key: 'revenue', icon: Activity, color: 'bg-blue-600' },
    profit: { title: t('dash.profit') || 'Net Profit', key: 'profit', icon: TrendingUp, color: 'bg-emerald-600' },
    ledgers: { title: t('dash.activeLedgers') || 'Active Ledgers', key: 'activeLedgers', icon: Users, color: 'bg-indigo-600' },
    stock: { title: t('dash.stockValue') || 'Stock Value', key: 'stockValue', icon: Package, color: 'bg-orange-600' },
  };

  const selectedCards = (dashboardCards.length > 0 ? dashboardCards : ['sales', 'purchase', 'payment', 'receipt', 'profit']).slice(0, 5).map(id => cardConfigs[id]).filter(Boolean);
  
  // Default to current month
  const getDefaultPeriod = () => {
    const now = new Date();
    const end = new Date(now.getFullYear(), now.getMonth() + 1, 0); // End of current month
    const start = new Date(now.getFullYear(), now.getMonth() - 5, 1); // Start of 5 months ago
    
    const toLocalISO = (d: Date) => {
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, '0');
      const day = String(d.getDate()).padStart(2, '0');
      return `${y}-${m}-${day}`;
    };

    return {
      start: toLocalISO(start),
      end: toLocalISO(end)
    };
  };

  const defaultPeriod = getDefaultPeriod();
  const { company } = useAuth();
  const [stats, setStats] = useState({
    revenue: 0,
    profit: 0,
    sales: 0,
    purchase: 0,
    payment: 0,
    receipt: 0,
    activeLedgers: 0,
    stockValue: 0,
    chartData: [] as any[]
  });
  const [recentVouchers, setRecentVouchers] = useState<any[]>([]);
  const [periodStart, setPeriodStart] = useState(defaultPeriod.start);
  const [periodEnd, setPeriodEnd] = useState(defaultPeriod.end);

  const safeFormat = (date: any, formatStr: string) => {
    try {
      if (!date) return 'N/A';
      const d = ensureDate(date);
      if (isNaN(d.getTime())) return 'N/A';
      return format(d, formatStr);
    } catch (e) {
      return 'N/A';
    }
  };

  const [refreshKey, setRefreshKey] = useState(0);
  const [lowStockCount, setLowStockCount] = useState(0);
  const [dueSummary, setDueSummary] = useState<{ totalDue: number; customerCount: number }>({ totalDue: 0, customerCount: 0 });
  const [cashBankData, setCashBankData] = useState<{ name: string; value: number; color: string }[]>([]);
  const [topExpensesData, setTopExpensesData] = useState<{ name: string; amount: number }[]>([]);
  const isInitialMount = React.useRef(true);
  const loadedScopeRef = React.useRef<{
    baseKey: string;
    stats: boolean;
    lowStock: boolean;
    ledgers: boolean;
    expenses50: boolean;
  }>({ baseKey: '', stats: false, lowStock: false, ledgers: false, expenses50: false });
  const ledgersMemRef = React.useRef<any[] | null>(null);
  const vouchers50MemRef = React.useRef<any[] | null>(null);
  const dashboardReqIdRef = React.useRef(0);
  const languageRef = React.useRef(language);
  languageRef.current = language;

  const needLowStock =
    showDashboardLowStockAlert !== false &&
    (dashboardDesign === 'workbench' || dashboardDesign === 'Design 5' || dashboardDesign === 'Design 6');
  const needDueAlerts =
    showDashboardDueAlert !== false &&
    (dashboardDesign === 'workbench' ||
      dashboardDesign === 'Design 3' ||
      dashboardDesign === 'Design 4' ||
      dashboardDesign === 'Design 5' ||
      dashboardDesign === 'Design 6');
  const needCashBank = Boolean(showDashboardCashBank);
  const needTopExpenses = Boolean(showDashboardTopExpenses);
  const needLedgersSlice = needDueAlerts || needCashBank || needTopExpenses;

  useEffect(() => {
    const onRefreshReq = (e: Event) => {
      const detail = (e as CustomEvent)?.detail;
      if (!detail?.companyId || detail.companyId === user?.companyId) {
        setRefreshKey((prev) => prev + 1);
      }
    };
    window.addEventListener('erp_report_refresh_requested', onRefreshReq);
    return () => window.removeEventListener('erp_report_refresh_requested', onRefreshReq);
  }, [user?.companyId]);

  useEffect(() => {
    let cancelled = false;
    const reqId = ++dashboardReqIdRef.current;
    const isStaleReq = () => cancelled || reqId !== dashboardReqIdRef.current;

    async function fetchData() {
      if (!user?.companyId) return;
      const companyId = user.companyId;
      const statsCacheKey = `dashboard_stats_${periodStart}_${periodEnd}`;
      const recentCacheKey = `dashboard_recent_vouchers_${periodStart}_${periodEnd}`;
      const baseKey = `${companyId}|${periodStart}|${periodEnd}|${refreshKey}`;
      const isNewBaseScope = loadedScopeRef.current.baseKey !== baseKey;
      let cachedStats: any = null;
      let cachedVouchers: any = null;

      if (isNewBaseScope) {
        loadedScopeRef.current = {
          baseKey,
          stats: false,
          lowStock: false,
          ledgers: false,
          expenses50: false,
        };
        ledgersMemRef.current = null;
        vouchers50MemRef.current = null;

        // Check period-scoped cache to immediately display matching period data without a loading flash
        cachedStats = erpService.getCachedData(statsCacheKey, companyId);
        cachedVouchers = erpService.getCachedData(recentCacheKey, companyId);
        if (cachedStats) {
          setStats(cachedStats);
          setRecentVouchers(cachedVouchers || []);
          setLoading(false);
        } else {
          setLoading(true);
        }
      }

      try {
        // 1. Core stats + recent vouchers (fetched once per baseKey; fetch 50 only if cash/bank or top expenses enabled)
        const need50Vouchers = needTopExpenses || needCashBank;
        if (!loadedScopeRef.current.stats || (need50Vouchers && !loadedScopeRef.current.expenses50)) {
          const isForced = isNewBaseScope && !isInitialMount.current && refreshKey > 0;
          if (isNewBaseScope) {
            isInitialMount.current = false;
          }

          const voucherFetchLimit = need50Vouchers ? 50 : 5;
          const [s, v] = await Promise.all([
            loadedScopeRef.current.stats
              ? Promise.resolve(null)
              : erpService.getDashboardStats(companyId, periodStart, periodEnd, isForced),
            erpService.getRecentVouchers(companyId, voucherFetchLimit),
          ]);

          if (isStaleReq()) return;

          if (s) {
            const isErrFallback = Boolean((s as any)._isErrorFallback);
            const isCachedFallback = Boolean((s as any)._isCachedFallback);
            if (!isErrFallback && !isCachedFallback) {
              erpService.setCachedData(statsCacheKey, companyId, s);
            }
            const effectiveCachedStats =
              cachedStats ?? (isErrFallback ? erpService.getCachedData(statsCacheKey, companyId) : null);
            if (!isErrFallback || !effectiveCachedStats) {
              setStats(s);
            }
            loadedScopeRef.current.stats = true;
          }

          if (need50Vouchers) {
            if (Array.isArray(v) && (v.length > 0 || !erpService.isCacheFallbackActive())) {
              vouchers50MemRef.current = v;
              loadedScopeRef.current.expenses50 = true;
            }
          }

          if (isNewBaseScope) {
            const top5 = (v || []).slice(0, 5);
            const processed = top5
              .filter((vch) => {
                if (!periodStart || !periodEnd) return true;
                return vch.v_date >= periodStart && vch.v_date <= periodEnd;
              })
              .map((vch) => ({
                ...vch,
                particulars:
                  vch.party_ledger_name ||
                  vch.ledger_name ||
                  vch.ledgers ||
                  vch.particulars ||
                  vch.v_type ||
                  'Voucher',
              }));

            const shouldSkipOverwrite =
              processed.length === 0 &&
              (erpService.isCacheFallbackActive() || Boolean((s as any)?._isErrorFallback)) &&
              Array.isArray(cachedVouchers) &&
              cachedVouchers.length > 0;

            if (!shouldSkipOverwrite) {
              if (!erpService.isCacheFallbackActive()) {
                erpService.setCachedData(recentCacheKey, companyId, processed);
              }
              setRecentVouchers(processed);
            }
          }
        }

        // 2. Low stock count using cached items (only when Low Stock Alert is enabled)
        if (needLowStock && !loadedScopeRef.current.lowStock) {
          try {
            const items = await erpService.getItems(companyId);
            if (isStaleReq()) return;
            if (items && Array.isArray(items)) {
              const count = items.filter((item: any) => {
                const thresh = Number(item.low_stock_threshold ?? item.reorder_level ?? 0);
                const stock = Number(item.current_stock || 0);
                return thresh > 0 ? stock <= thresh : stock <= 0;
              }).length;
              setLowStockCount(count);
              loadedScopeRef.current.lowStock = true;
            }
          } catch {
            // Silent fallback
          }
        }

        // 3. Due payments, Cash vs Bank, and Top 5 Expenses (only when corresponding System Guide toggles are active)
        if (needLedgersSlice) {
          try {
            if (!loadedScopeRef.current.ledgers) {
              const ledgers = await erpService.getLedgers(companyId);
              if (isStaleReq()) return;
              ledgersMemRef.current = Array.isArray(ledgers) ? ledgers : [];
              loadedScopeRef.current.ledgers = true;
            }

            const ledgers = ledgersMemRef.current;
            const vouchers = vouchers50MemRef.current || [];

            if (ledgers && Array.isArray(ledgers)) {
              let dueSum = 0;
              let dueCusts = 0;
              let totalCash = 0;
              let totalBank = 0;
              const cashLedgerIds = new Set<string>();
              const bankLedgerIds = new Set<string>();
              const expenseMap: Record<string, number> = {};

              let hasExpenseLedgerBalances = false;

              ledgers.forEach((l: any) => {
                const bal = Number(
                  l.current_balance !== undefined && l.current_balance !== null
                    ? l.current_balance
                    : l.opening_balance || 0
                );
                const gName = (l.group_name || l.ledger_groups?.name || '').toLowerCase();
                const lName = (l.name || '').toLowerCase();
                const nat = (l.nature || l.ledger_groups?.nature || '').trim().toLowerCase();

                if (needDueAlerts) {
                  const isExcludedFromDebtor =
                    nat === 'expense' ||
                    nat === 'income' ||
                    nat === 'liability' ||
                    gName.includes('cash') ||
                    gName.includes('bank') ||
                    gName.includes('fixed') ||
                    gName.includes('investment') ||
                    gName.includes('stock') ||
                    gName.includes('deposit') ||
                    gName.includes('loan') ||
                    gName.includes('tax') ||
                    gName.includes('duty') ||
                    gName.includes('duties') ||
                    gName.includes('expense') ||
                    gName.includes('income');
                  const isDebtor =
                    !isExcludedFromDebtor &&
                    (l.group_id === 'g_debtors' ||
                      gName.includes('debtor') ||
                      gName.includes('customer') ||
                      gName.includes('receivable') ||
                      gName.includes('client') ||
                      gName.includes('দেনাদার') ||
                      gName.includes('গ্রাহক'));
                  if (isDebtor && bal > 0) {
                    dueSum += bal;
                    dueCusts += 1;
                  }
                }

                if (needCashBank || needTopExpenses) {
                  const isNonLiquid =
                    nat === 'expense' ||
                    nat === 'income' ||
                    nat === 'liability' ||
                    gName.includes('expense') ||
                    gName.includes('expence') ||
                    gName.includes('income') ||
                    gName.includes('loan') ||
                    gName.includes('bank od') ||
                    gName.includes('bank occ') ||
                    gName.includes('overdraft') ||
                    lName.includes('charge') ||
                    lName.includes('fee') ||
                    lName.includes('interest') ||
                    lName.includes('expense') ||
                    lName.includes('expence');
                  const isAssetOrLiquidGroup =
                    nat === 'asset' ||
                    (nat === '' &&
                      (gName.includes('cash-in-hand') ||
                        gName.includes('cash in hand') ||
                        gName.includes('bank accounts') ||
                        gName.includes('bank account')));
                  const isCashMatch =
                    gName.includes('cash-in-hand') ||
                    gName.includes('cash in hand') ||
                    gName.includes('cash') ||
                    gName.includes('নগদ') ||
                    gName.includes('ক্যাশ') ||
                    lName.includes('cash') ||
                    lName.includes('নগদ') ||
                    lName.includes('ক্যাশ') ||
                    lName.includes('petty');
                  const isBankMatch =
                    gName.includes('bank') ||
                    lName.includes('bank') ||
                    lName.includes('islami') ||
                    lName.includes('bkash') ||
                    lName.includes('nagad') ||
                    lName.includes('rocket') ||
                    lName.includes('upay') ||
                    lName.includes('ব্যাংক') ||
                    lName.includes('বিকাশ') ||
                    lName.includes('dbbl') ||
                    lName.includes('brac') ||
                    lName.includes('city') ||
                    lName.includes('ebl') ||
                    lName.includes('sonali') ||
                    lName.includes('janata') ||
                    lName.includes('agrani') ||
                    lName.includes('pubali');

                  const isCash = !isNonLiquid && isAssetOrLiquidGroup && isCashMatch;
                  const isBank = !isNonLiquid && isAssetOrLiquidGroup && !isCash && isBankMatch;

                  if (isCash) {
                    cashLedgerIds.add(l.id);
                    totalCash += bal;
                  } else if (isBank) {
                    bankLedgerIds.add(l.id);
                    totalBank += bal;
                  }
                }

                if (needTopExpenses) {
                  const isExpense =
                    l.nature === 'Expense' ||
                    gName.includes('expense') ||
                    gName.includes('direct expense') ||
                    gName.includes('indirect expense') ||
                    gName.includes('cost') ||
                    gName.includes('ব্যয়') ||
                    gName.includes('খরচ') ||
                    lName.includes('expense') ||
                    lName.includes('খরচ') ||
                    lName.includes('ভাড়া') ||
                    lName.includes('বেতন') ||
                    lName.includes('বিল') ||
                    lName.includes('salary') ||
                    lName.includes('rent') ||
                    lName.includes('utility') ||
                    lName.includes('freight') ||
                    lName.includes('stationery') ||
                    lName.includes('travel');

                  if (isExpense && Math.abs(bal) > 0) {
                    hasExpenseLedgerBalances = true;
                    const cleanName = l.name.trim();
                    expenseMap[cleanName] = (expenseMap[cleanName] || 0) + Math.abs(bal);
                  }
                }
              });

              // Derive actual transaction expenses and cash/bank flow from real vouchers when needed
              if ((needCashBank || needTopExpenses) && Array.isArray(vouchers) && vouchers.length > 0) {
                let voucherCashNet = 0;
                let voucherBankNet = 0;

                vouchers.forEach((v: any) => {
                  const amt = Number(v.total_amount || 0);
                  if (amt <= 0) return;
                  const vType = v.v_type || '';
                  const pText = (
                    (v.particulars || '') +
                    ' ' +
                    (v.party_ledger_name || '') +
                    ' ' +
                    (v.ledger_name || '')
                  ).toLowerCase();
                  const isBankTx =
                    pText.includes('bank') ||
                    pText.includes('ব্যাংক') ||
                    pText.includes('bkash') ||
                    pText.includes('বিকাশ') ||
                    pText.includes('nagad') ||
                    pText.includes('rocket') ||
                    (v.party_ledger_id && bankLedgerIds.has(v.party_ledger_id));

                  if (vType === 'Payment') {
                    if (needTopExpenses && !hasExpenseLedgerBalances) {
                      let expName = (
                        v.party_ledger_name ||
                        v.particulars ||
                        v.ledger_name ||
                        ''
                      ).trim();
                      expName = expName.replace(/^(Payment to |Payment - |Dr |Paid to )/i, '').trim();
                      if (!expName || expName.toLowerCase() === 'payment') {
                        expName =
                          languageRef.current === 'bn' ? 'সাধারণ পরিচালন ব্যয়' : 'General Operating Expense';
                      }
                      expenseMap[expName] = (expenseMap[expName] || 0) + amt;
                    }
                    if (isBankTx) voucherBankNet -= amt;
                    else voucherCashNet -= amt;
                  } else if (vType === 'Purchase') {
                    if (needTopExpenses && !hasExpenseLedgerBalances) {
                      const pName = (v.party_ledger_name || v.particulars || '').trim();
                      if (
                        pName &&
                        (pName.toLowerCase().includes('expense') || pName.toLowerCase().includes('খরচ'))
                      ) {
                        expenseMap[pName] = (expenseMap[pName] || 0) + amt;
                      }
                    }
                    if (isBankTx) voucherBankNet -= amt;
                    else voucherCashNet -= amt;
                  } else if (vType === 'Receipt' || vType === 'Sales') {
                    if (isBankTx) voucherBankNet += amt;
                    else voucherCashNet += amt;
                  } else if (vType === 'Contra') {
                    if (pText.includes('deposit') || pText.includes('to bank') || isBankTx) {
                      voucherBankNet += amt;
                      voucherCashNet -= amt;
                    } else {
                      voucherCashNet += amt;
                      voucherBankNet -= amt;
                    }
                  }
                });

                if (totalCash === 0 && totalBank === 0 && (voucherCashNet !== 0 || voucherBankNet !== 0)) {
                  totalCash = Math.max(0, voucherCashNet);
                  totalBank = Math.max(0, voucherBankNet);
                } else if (
                  totalCash >= 0 &&
                  totalBank >= 0 &&
                  (voucherCashNet !== 0 || voucherBankNet !== 0)
                ) {
                  const hasExplicitCurrentBal = ledgers.some(
                    (l: any) =>
                      (cashLedgerIds.has(l.id) || bankLedgerIds.has(l.id)) &&
                      l.current_balance !== undefined &&
                      l.current_balance !== null
                  );
                  if (!hasExplicitCurrentBal) {
                    totalCash = Math.max(0, totalCash + voucherCashNet);
                    totalBank = Math.max(0, totalBank + voucherBankNet);
                  }
                }
              }

              if (needDueAlerts) {
                setDueSummary({ totalDue: dueSum, customerCount: dueCusts });
              }

              if (needCashBank) {
                setCashBankData([
                  { name: 'Cash in Hand', value: Math.max(0, totalCash), color: '#10b981' },
                  { name: 'Bank Accounts', value: Math.max(0, totalBank), color: '#3b82f6' },
                ]);
              }

              if (needTopExpenses) {
                const realExpensesList = Object.entries(expenseMap)
                  .map(([name, amount]) => ({ name, amount: Math.round(amount) }))
                  .filter((e) => e.amount > 0)
                  .sort((a, b) => b.amount - a.amount);

                setTopExpensesData(realExpensesList.slice(0, 5));
              }
            }
          } catch {
            // Silent fallback
          }
        }
      } catch (err) {
        console.error('Error fetching dashboard data:', err);
      } finally {
        if (!isStaleReq()) {
          setLoading(false);
        }
      }
    }

    fetchData();
    return () => {
      cancelled = true;
    };
  }, [
    periodStart,
    periodEnd,
    user?.companyId,
    refreshKey,
    needLowStock,
    needLedgersSlice,
    needDueAlerts,
    needCashBank,
    needTopExpenses,
  ]);

  const profitMarginPct = stats.revenue > 0
    ? Math.min(100, Math.max(0, Math.round((stats.profit / stats.revenue) * 100)))
    : 0;
  const revenueRatioPct = (stats.revenue > 0 || stats.sales > 0)
    ? Math.min(100, Math.max(0, Math.round((stats.sales / Math.max(stats.revenue, stats.sales, 1)) * 100)))
    : 0;
  const stockTurnoverPct = (stats.stockValue > 0 && stats.sales > 0)
    ? Math.min(100, Math.max(0, Math.round((stats.sales / (stats.stockValue + stats.sales)) * 100)))
    : 0;
  const collectionEfficiencyPct = (stats.sales > 0 || stats.receipt > 0)
    ? Math.min(100, Math.max(0, Math.round((stats.receipt / Math.max(stats.sales + dueSummary.totalDue, stats.receipt, 1)) * 100)))
    : 0;

  const formatFY = (start: string, end: string) => {
    const s = new Date(start).getFullYear().toString().slice(-2);
    const e = new Date(end).getFullYear().toString().slice(-2);
    return `20${s}-${e}`;
  };

  const formatDate = (dateStr: string) => {
    try {
      if (!dateStr) return 'N/A';
      const d = new Date(dateStr);
      if (isNaN(d.getTime())) return 'N/A';
      return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }).replace(/ /g, '-');
    } catch (e) {
      return 'N/A';
    }
  };

  const formatTimestamp = (ts: number) => {
    if (!ts) return 'Unknown';
    return format(new Date(ts), 'hh:mm:ss a');
  };

  const lastUpdated = erpService._dashboardStatsCache[`${user?.companyId}_${periodStart}_${periodEnd}`]?.timestamp || 0;
  const isStale = Date.now() - lastUpdated > 300000; // 5 minutes

  // Design 5 variables & local state
  const [bookmarks, setBookmarks] = useState<{ id: string; name: string; url: string }[]>(() => {
    try {
      const stored = localStorage.getItem('tallyflow_zero_bookmarks');
      return stored ? JSON.parse(stored) : [
        { id: '1', name: 'Create General Ledger', url: '/accounts' },
        { id: '2', name: 'Instant Stock Master', url: '/inventory/items' },
        { id: '3', name: 'System Setup Configs', url: '/settings' }
      ];
    } catch {
      return [];
    }
  });
  const [newBmkName, setNewBmkName] = useState('');
  const [newBmkUrl, setNewBmkUrl] = useState('/accounts');
  const [calcCost, setCalcCost] = useState(1000);
  const [calcMarkup, setCalcMarkup] = useState(25);

  const [splashTime, setSplashTime] = useState(new Date());
  useEffect(() => {
    if (dashboardDesign !== 'Design 6') return;
    setSplashTime(new Date());
    const timer = setInterval(() => setSplashTime(new Date()), 1000);
    return () => clearInterval(timer);
  }, [dashboardDesign]);

  const handleAddBookmark = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newBmkName.trim() || !newBmkUrl.trim()) return;
    const item = {
      id: Date.now().toString(),
      name: newBmkName.trim(),
      url: newBmkUrl
    };
    const updated = [...bookmarks, item];
    setBookmarks(updated);
    localStorage.setItem('tallyflow_zero_bookmarks', JSON.stringify(updated));
    setNewBmkName('');
  };

  const handleRemoveBookmark = (id: string) => {
    const updated = bookmarks.filter(b => b.id !== id);
    setBookmarks(updated);
    localStorage.setItem('tallyflow_zero_bookmarks', JSON.stringify(updated));
  };

  if (loading) {
    return <SkeletonLoader type="cards" pageKey="dashboard" />;
  }

  if (dashboardDesign === 'workbench') {
    return (
      <DashboardWorkbench
        companyName={companyName}
        company={company}
        isAdmin={isAdmin}
        loading={loading}
        stats={stats}
        selectedCards={selectedCards}
        recentVouchers={recentVouchers}
        periodStart={periodStart}
        periodEnd={periodEnd}
        onPeriodStartChange={setPeriodStart}
        onPeriodEndChange={setPeriodEnd}
        onRefresh={() => setRefreshKey((prev) => prev + 1)}
        lastUpdated={lastUpdated}
        isStale={isStale}
        formatFY={formatFY}
        formatDate={formatDate}
        formatTimestamp={formatTimestamp}
        safeFormat={safeFormat}
        showQuickActions={showQuickActions}
        dashboardQuickActions={dashboardQuickActions}
        showDashboardLowStockAlert={showDashboardLowStockAlert}
        showDashboardDueAlert={showDashboardDueAlert}
        showDashboardCashBank={showDashboardCashBank}
        showDashboardTopExpenses={showDashboardTopExpenses}
        lowStockCount={lowStockCount}
        dueSummary={dueSummary}
        cashBankData={cashBankData}
        topExpensesData={topExpensesData}
        onNavigate={(path) => navigate(path)}
        onShowNotification={showNotification}
      />
    );
  }

  if (dashboardDesign === 'Design 5') {
    const calculatedProfit = (calcCost * (calcMarkup / 100));
    const calculatedPrice = calcCost + calculatedProfit;

    // Theme values selector
    const themeScheme = {
      emerald: {
        bg: 'bg-[#f4fbf7]',
        text: 'text-emerald-700',
        border: 'border-emerald-100',
        badge: 'bg-emerald-500/10 text-emerald-600 border-emerald-200',
        primaryBtn: 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-emerald-100',
        accentText: 'text-emerald-600',
        cardHover: 'hover:border-emerald-200 hover:shadow-emerald-50/50',
        halo: 'from-emerald-500/10',
        iconColor: 'text-emerald-500'
      },
      indigo: {
        bg: 'bg-[#f5f6ff]',
        text: 'text-indigo-700',
        border: 'border-indigo-100',
        badge: 'bg-indigo-500/10 text-indigo-600 border-indigo-200',
        primaryBtn: 'bg-indigo-600 hover:bg-indigo-700 text-white shadow-indigo-100',
        accentText: 'text-indigo-600',
        cardHover: 'hover:border-indigo-200 hover:shadow-indigo-50/50',
        halo: 'from-indigo-500/10',
        iconColor: 'text-indigo-500'
      },
      slate: {
        bg: 'bg-slate-50',
        text: 'text-slate-700',
        border: 'border-slate-200',
        badge: 'bg-slate-600/10 text-slate-700 border-slate-300',
        primaryBtn: 'bg-slate-800 hover:bg-slate-900 text-white shadow-slate-100',
        accentText: 'text-slate-800',
        cardHover: 'hover:border-slate-350 hover:shadow-slate-100',
        halo: 'from-slate-500/10',
        iconColor: 'text-slate-600'
      },
      cyber: {
        bg: 'bg-slate-950',
        text: 'text-cyan-400',
        border: 'border-cyan-500/20',
        badge: 'bg-cyan-500/10 text-cyan-400 border-cyan-500/30 font-mono',
        primaryBtn: 'bg-cyan-600 hover:bg-cyan-500 text-slate-950 font-black shadow-cyan-900/30',
        accentText: 'text-cyan-400',
        cardHover: 'hover:border-cyan-500/40 hover:shadow-cyan-950/40',
        halo: 'from-cyan-500/20',
        iconColor: 'text-cyan-400'
      }
    };

    const scheme = themeScheme[customControlCenterTheme as keyof typeof themeScheme] || themeScheme.emerald;
    const isDark = customControlCenterTheme === 'cyber';

    return (
      <div className={cn("flex flex-col min-h-full font-sans transition-all", isDark ? "bg-slate-950 text-slate-100" : "bg-slate-50/60 text-slate-800")}>
        {/* Sticky Fixed Header Section - Stays fixed as required */}
        <div className={cn("sticky top-0 z-30 border-b shadow-sm px-4 lg:px-6 py-4.5 transition-all", isDark ? "bg-slate-900 border-cyan-950" : "bg-white border-border/80")}>
          <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
            <EditableHeader 
              pageId="dashboard_command"
              defaultTitle={customWelcomeMessage}
              defaultSubtitle={`${companyName} • Modern Management Dashboard`}
            />
          </div>
        </div>

        {/* Scrollable Data Area */}
        <div className="flex-1 p-4 lg:p-6 space-y-6 overflow-y-auto">
          {/* Low Stock Warning Alert Banner */}
          {showDashboardLowStockAlert !== false && lowStockCount > 0 && (
            <div className="p-4 rounded-2xl border border-rose-500/30 bg-rose-500/10 flex flex-col md:flex-row justify-between items-start md:items-center gap-4 transition-all">
              <div className="flex items-start gap-3.5">
                <div className="p-2.5 rounded-xl bg-rose-500/15 text-rose-600 shrink-0">
                  <AlertTriangle className="w-5 h-5" />
                </div>
                <div className="space-y-0.5">
                  <p className="text-xs font-bold uppercase tracking-tight text-rose-600 tabular-nums">
                    Low Stock Warning: {lowStockCount} Item{lowStockCount > 1 ? 's' : ''} Below Reorder Level
                  </p>
                  <p className="text-[11px] text-rose-700/80 dark:text-rose-300/80 leading-relaxed">
                    Inventory items have reached or fallen below safety thresholds. Review and replenish immediately to prevent order fulfillment disruption.
                  </p>
                </div>
              </div>
              <button
                onClick={() => navigate('/inventory?filter=lowStock')}
                className="px-4 py-2 bg-rose-600 text-white rounded-xl text-[10px] font-bold uppercase tracking-wider hover:bg-rose-700 transition-colors flex items-center gap-1.5 shrink-0 shadow-xs whitespace-nowrap"
              >
                <span>Review Stock & Reorder</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Due Payment Alert Banner */}
          {showDashboardDueAlert !== false && dueSummary.customerCount > 0 && (
            <div className="p-4 rounded-2xl border border-amber-500/30 bg-amber-500/10 flex flex-col md:flex-row justify-between items-start md:items-center gap-4 transition-all">
              <div className="flex items-start gap-3.5">
                <div className="p-2.5 rounded-xl bg-amber-500/15 text-amber-600 shrink-0">
                  <AlertCircle className="w-5 h-5" />
                </div>
                <div className="space-y-0.5">
                  <p className="text-xs font-bold uppercase tracking-tight text-amber-600 tabular-nums">
                    {t('dash.duePaymentReminder')}: {dueSummary.customerCount} ({dueSummary.totalDue.toLocaleString()} BDT)
                  </p>
                  <p className="text-[11px] text-amber-700/80 dark:text-amber-300/80 leading-relaxed">
                    Customer payment dues are pending. Send automated payment reminders via WhatsApp, Phone SMS, and Email with formal demand notices.
                  </p>
                </div>
              </div>
              <button
                onClick={() => navigate('/reports/due-payments')}
                className="px-4 py-2 bg-amber-600 text-white rounded-xl text-[10px] font-bold uppercase tracking-wider hover:bg-amber-700 transition-colors flex items-center gap-1.5 shrink-0 shadow-xs whitespace-nowrap"
              >
                <span>{t('dash.sendDueReminders')}</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Active Alert Desk */}
          <div className={cn("p-4.5 rounded-2xl border flex flex-col md:flex-row justify-between items-start md:items-center gap-4 transition-all", isDark ? "bg-cyan-950/10 border-cyan-500/20" : "bg-white border-border shadow-sm")}>
            <div className="flex items-start gap-3.5">
              <div className={cn("p-2.5 rounded-xl shrink-0", isDark ? "bg-cyan-400/10 text-cyan-400" : "bg-primary/5 text-primary")}>
                <ShieldCheck className="w-5 h-5" />
              </div>
              <div className="space-y-0.5">
                <p className="text-xs font-bold uppercase tracking-tight text-foreground">{t('dash.interactiveControl')}</p>
                <p className="text-[11px] text-muted-foreground leading-relaxed">
                  Welcome back! Pin key reports to your local pinboard, calculate dynamic margins, and quickly manage core accounting transaction modules.
                </p>
              </div>
            </div>
            <button
              onClick={() => navigate('/reports/audit-trail')}
              className="px-3.5 py-2 border border-border bg-card hover:bg-muted/50 rounded-xl text-xs font-bold text-foreground transition-all flex items-center gap-1.5 shrink-0 shadow-xs"
            >
              <ShieldCheck className="w-3.5 h-3.5 text-cyan-500" />
              <span>{language === 'bn' ? 'অডিট ট্রেইল লগ' : 'Audit Trail Logs'}</span>
              <ChevronRight className="w-3.5 h-3.5 text-muted-foreground" />
            </button>
          </div>

          {/* Quick Workflows Grid & Control Console */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Left Col: Core Modules Shortcuts (2 cols wide) */}
            <div className="lg:col-span-2 space-y-6">
              <div className="space-y-2">
                <h3 className="text-xs font-black uppercase tracking-widest text-muted-foreground/90 pl-1">{t('dash.workspaces')}</h3>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  
                  {/* Ledger & Accounts */}
                  <div className={cn("p-5 rounded-2xl border transition-all flex flex-col justify-between group", isDark ? "bg-slate-900 border-cyan-950" : "bg-white border-border shadow-sm", scheme.cardHover)}>
                    <div>
                      <div className="flex justify-between items-start mb-3.5">
                        <div className="p-2.5 rounded-xl bg-blue-500/10 text-blue-500">
                          <BookOpen className="w-5 h-5" />
                        </div>
                        <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">{t('nav.accounting')}</span>
                      </div>
                      <h4 className="text-xs font-bold uppercase tracking-tight text-foreground">{t('dash.accountsControl')}</h4>
                      <p className="text-[11px] text-muted-foreground mt-1 leading-relaxed">
                        Establish general ledgers, monitor chart of accounts, adjust matching credits, and set opening balances.
                      </p>
                    </div>
                    <button 
                      onClick={() => navigate('/accounts')} 
                      className="mt-6 w-full py-2 border border-border group-hover:border-foreground/20 rounded-xl text-[10px] font-bold uppercase tracking-wider transition-all flex items-center justify-center gap-1.5 bg-background hover:bg-muted"
                    >
                      {t('dash.enterAccounts')}
                      <ChevronRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
                    </button>
                  </div>

                  {/* Vouchers & DayBook */}
                  <div className={cn("p-5 rounded-2xl border transition-all flex flex-col justify-between group", isDark ? "bg-slate-900 border-cyan-950" : "bg-white border-border shadow-sm", scheme.cardHover)}>
                    <div>
                      <div className="flex justify-between items-start mb-3.5">
                        <div className="p-2.5 rounded-xl bg-emerald-500/10 text-emerald-500">
                          <FileText className="w-5 h-5" />
                        </div>
                        <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">{t('nav.transactions')}</span>
                      </div>
                      <h4 className="text-xs font-bold uppercase tracking-tight text-foreground font-sans">{t('dash.doubleEntryVouchers')}</h4>
                      <p className="text-[11px] text-muted-foreground mt-1 leading-relaxed">
                        Log cash sales, purchase receipts, payments, general receipts, contra transfers, and general journal vouchers.
                      </p>
                    </div>
                    <button 
                      onClick={() => navigate('/vouchers/new')} 
                      className="mt-6 w-full py-2 border border-border group-hover:border-foreground/20 rounded-xl text-[10px] font-bold uppercase tracking-wider transition-all flex items-center justify-center gap-1.5 bg-background hover:bg-muted"
                    >
                      {t('dash.postVouchers')}
                      <ChevronRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
                    </button>
                  </div>

                  {/* Stocks & Godowns */}
                  <div className={cn("p-5 rounded-2xl border transition-all flex flex-col justify-between group", isDark ? "bg-slate-900 border-cyan-950" : "bg-white border-border shadow-sm", scheme.cardHover)}>
                    <div>
                      <div className="flex justify-between items-start mb-3.5">
                        <div className="p-2.5 rounded-xl bg-orange-500/10 text-orange-500">
                          <Package className="w-5 h-5" />
                        </div>
                        <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Inventory</span>
                      </div>
                      <h4 className="text-xs font-bold uppercase tracking-tight text-foreground font-sans">Stock Control</h4>
                      <p className="text-[11px] text-muted-foreground mt-1 leading-relaxed">
                        Configure batch items, view stock value logs, track multi-godown storage allocations, and set unit definitions.
                      </p>
                    </div>
                    <button 
                      onClick={() => navigate('/inventory/items')} 
                      className="mt-6 w-full py-2 border border-border group-hover:border-foreground/20 rounded-xl text-[10px] font-bold uppercase tracking-wider transition-all flex items-center justify-center gap-1.5 bg-background hover:bg-muted"
                    >
                      Explore Inventory
                      <ChevronRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
                    </button>
                  </div>

                </div>
              </div>

              {/* Daybook Preview Shortcut Header & list */}
              <div className="space-y-2">
                <h3 className="text-xs font-black uppercase tracking-widest text-muted-foreground/90 pl-1">Recent Activity Logs</h3>
                <div className={cn("rounded-2xl border overflow-hidden", isDark ? "bg-slate-900 border-cyan-950" : "bg-white border-border shadow-sm")}>
                  <div className="p-4 border-b border-border/80 flex items-center justify-between">
                    <span className="text-[10px] uppercase font-bold text-foreground">Recent Transactions and Adjustments</span>
                    <button onClick={() => navigate('/reports/daybook')} className="text-[9px] font-bold uppercase tracking-wider text-primary hover:underline">Full Daybook &rarr;</button>
                  </div>
                  <div className="divide-y divide-border/60">
                    {recentVouchers.length > 0 ? recentVouchers.map((v, idx) => (
                      <div key={v.id || idx} className="p-4 flex items-center justify-between hover:bg-muted/10 transition-colors">
                        <div className="flex items-center gap-3">
                          <span className={cn("w-2 h-2 rounded-full", v.v_type === 'Sales' ? "bg-emerald-500" : v.v_type === 'Receipt' ? "bg-blue-500" : "bg-amber-500")} />
                          <div>
                            <p className="text-xs font-black uppercase tracking-tight text-foreground">{v.particulars}</p>
                            <p className="text-[9px] text-muted-foreground uppercase leading-none mt-1">{v.v_no} • {v.v_date}</p>
                          </div>
                        </div>
                        <div className="text-right">
                          <p className="text-xs font-bold text-foreground font-mono tabular-nums">৳{v.total_amount?.toLocaleString()}</p>
                          <span className="text-[8px] font-semibold uppercase text-muted-foreground tracking-widest">{v.v_type}</span>
                        </div>
                      </div>
                    )) : (
                      <div className="p-8 text-center text-muted-foreground text-xs font-mono">
                        {t('dash.noRecentTransactions') || (language === 'bn' ? 'নির্বাচিত সময়কালে কোনো লেনদেন নেই' : 'No transactions in period')}
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Design 5 Analytics: Cash vs. Bank & Top 5 Expenses */}
              {(showDashboardCashBank || showDashboardTopExpenses) && (
                <div className={cn(
                  "grid gap-4",
                  showDashboardCashBank && showDashboardTopExpenses ? "grid-cols-1 sm:grid-cols-2" : "grid-cols-1"
                )}>
                  {showDashboardCashBank && (
                    <div className={cn("p-5 rounded-2xl border flex flex-col justify-between", isDark ? "bg-slate-900 border-cyan-950" : "bg-white border-border shadow-sm")}>
                      <div className="flex items-center justify-between border-b border-border/60 pb-3 mb-3">
                        <div className="flex items-center gap-2">
                          <div className="p-2 bg-emerald-500/10 text-emerald-500 rounded-xl">
                            <Landmark className="w-4 h-4" />
                          </div>
                          <h4 className="text-xs font-bold uppercase tracking-tight text-foreground">
                            {language === 'bn' ? 'ক্যাশ বনাম ব্যাংক ব্যালেন্স' : 'Cash vs. Bank Balance'}
                          </h4>
                        </div>
                        <span className="text-[10px] font-mono text-muted-foreground uppercase">Liquidity</span>
                      </div>
                      <div className="h-[190px] w-full flex items-center justify-center">
                        {cashBankData.length > 0 && cashBankData.some(d => d.value > 0) ? (
                          <ResponsiveContainer width="100%" height="100%">
                            <PieChart>
                              <Pie
                                data={cashBankData}
                                cx="50%"
                                cy="50%"
                                innerRadius={50}
                                outerRadius={75}
                                paddingAngle={4}
                                dataKey="value"
                              >
                                {cashBankData.map((entry, index) => (
                                  <Cell key={`cell-${index}`} fill={entry.color} />
                                ))}
                              </Pie>
                              <Tooltip
                                contentStyle={{ borderRadius: '12px', border: '1px solid #e2e8f0', fontSize: '11px', fontFamily: 'monospace' }}
                                formatter={(val: any) => [`৳ ${formatNumber(val)}`, 'Balance']}
                              />
                              <Legend 
                                verticalAlign="bottom" 
                                iconType="circle"
                                formatter={(val: string) => <span className="text-[10px] font-mono text-muted-foreground">{val}</span>}
                              />
                            </PieChart>
                          </ResponsiveContainer>
                        ) : (
                          <div className="text-center text-muted-foreground font-mono p-4">
                            <Wallet className="w-7 h-7 mx-auto mb-1 opacity-40" />
                            <p className="text-[10px]">{language === 'bn' ? 'ব্যালেন্স তথ্য পাওয়া যায়নি' : 'No balance data'}</p>
                          </div>
                        )}
                      </div>
                      <div className="grid grid-cols-2 gap-2 pt-3 border-t border-border/60 text-xs">
                        <div className="bg-emerald-500/5 p-2 rounded-xl border border-emerald-500/10">
                          <span className="text-[9px] text-emerald-600 uppercase font-bold block">Cash:</span>
                          <span className="font-mono font-bold tabular-nums text-foreground">৳{formatNumber(cashBankData.find(d => d.name === 'Cash in Hand')?.value || 0)}</span>
                        </div>
                        <div className="bg-blue-500/5 p-2 rounded-xl border border-blue-500/10">
                          <span className="text-[9px] text-blue-600 uppercase font-bold block">Bank:</span>
                          <span className="font-mono font-bold tabular-nums text-foreground">৳{formatNumber(cashBankData.find(d => d.name === 'Bank Accounts')?.value || 0)}</span>
                        </div>
                      </div>
                    </div>
                  )}

                  {showDashboardTopExpenses && (
                    <div className={cn("p-5 rounded-2xl border flex flex-col justify-between", isDark ? "bg-slate-900 border-cyan-950" : "bg-white border-border shadow-sm")}>
                      <div className="flex items-center justify-between border-b border-border/60 pb-3 mb-3">
                        <div className="flex items-center gap-2">
                          <div className="p-2 bg-rose-500/10 text-rose-500 rounded-xl">
                            <PieChartIcon className="w-4 h-4" />
                          </div>
                          <h4 className="text-xs font-bold uppercase tracking-tight text-foreground">
                            {language === 'bn' ? 'শীর্ষ ৫টি ব্যয় খাত' : 'Top 5 Expenses'}
                          </h4>
                        </div>
                        <span className="text-[10px] font-mono text-rose-500 font-semibold uppercase">Monthly</span>
                      </div>
                      <div className="h-[190px] w-full">
                        {topExpensesData.length > 0 ? (
                          <ResponsiveContainer width="100%" height="100%">
                            <BarChart
                              data={topExpensesData}
                              layout="vertical"
                              margin={{ top: 5, right: 20, left: 5, bottom: 5 }}
                            >
                              <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#e2e8f0" opacity={0.3} />
                              <XAxis type="number" tickFormatter={(val) => `৳${formatNumber(val)}`} fontSize={8} stroke="#888" axisLine={false} tickLine={false} />
                              <YAxis dataKey="name" type="category" width={95} fontSize={9} stroke="#888" axisLine={false} tickLine={false} tickFormatter={(val: string) => val.length > 12 ? `${val.slice(0, 12)}...` : val} />
                              <Tooltip contentStyle={{ borderRadius: '12px', border: '1px solid #e2e8f0', fontSize: '11px', fontFamily: 'monospace' }} formatter={(val: any) => [`৳ ${formatNumber(val)}`, 'Expense']} />
                              <Bar dataKey="amount" radius={[0, 4, 4, 0]} barSize={14}>
                                {topExpensesData.map((_, index) => {
                                  const colors = ['#e11d48', '#f43f5e', '#fb7185', '#fda4af', '#fecdd3'];
                                  return <Cell key={`bar-${index}`} fill={colors[index % colors.length]} />;
                                })}
                              </Bar>
                            </BarChart>
                          </ResponsiveContainer>
                        ) : (
                          <div className="h-full flex flex-col items-center justify-center text-center text-muted-foreground font-mono p-4">
                            <CreditCard className="w-7 h-7 opacity-40 mb-1" />
                            <p className="text-[10px]">{language === 'bn' ? 'কোনো ব্যয়ের তথ্য নেই' : 'No expenses recorded'}</p>
                          </div>
                        )}
                      </div>
                      <div className="flex justify-between items-center text-[10px] font-mono tabular-nums pt-3 border-t border-border/60 text-muted-foreground">
                        <span>Top 5 Total:</span>
                        <span className="font-bold text-rose-500">৳{formatNumber(topExpensesData.reduce((acc, curr) => acc + curr.amount, 0))}</span>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Right Col: Widgets & Calculators */}
            <div className="space-y-6">
              
              {/* Local Pinned Navigation Bookmarks (LocalStorage) */}
              {showPinnedBookmarks && (
                <div className="space-y-2">
                  <h3 className="text-xs font-black uppercase tracking-widest text-muted-foreground/90 pl-1">Interactive Local Bookmarks</h3>
                  <div className={cn("p-5 rounded-2xl border space-y-4", isDark ? "bg-slate-900 border-cyan-950" : "bg-white border-border shadow-sm")}>
                    <div className="flex items-center gap-2">
                      <Bookmark className="w-4 h-4 text-primary" />
                      <h4 className="text-xs font-black uppercase tracking-tight text-foreground">Your Pinboard Nodes</h4>
                    </div>
                    
                    <div className="space-y-2">
                      {bookmarks.length === 0 ? (
                        <p className="text-[9px] text-muted-foreground uppercase font-semibold text-center py-2">No custom bookmark pinned yet.</p>
                      ) : (
                        bookmarks.map(bm => (
                          <div key={bm.id} className="flex items-center justify-between gap-2 p-2.5 bg-muted/20 hover:bg-muted/30 border border-border/80 rounded-xl transition-all">
                            <button 
                              onClick={() => navigate(bm.url)}
                              className="text-left flex-1 min-w-0"
                            >
                              <p className="text-[10px] font-black text-foreground uppercase truncate leading-none mb-0.5">{bm.name}</p>
                              <p className="text-[8px] text-muted-foreground uppercase font-mono leading-none truncate">{bm.url}</p>
                            </button>
                            <button 
                              onClick={() => handleRemoveBookmark(bm.id)}
                              className="text-muted-foreground hover:text-red-500 p-1 rounded-md"
                              title="Delete bookmark"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ))
                      )}
                    </div>

                    {/* Add Bookmark form */}
                    <form onSubmit={handleAddBookmark} className="pt-3 border-t border-border/60 space-y-2.5">
                      <div className="space-y-1">
                        <label className="text-[9px] uppercase font-bold text-muted-foreground tracking-widest">Pin Label</label>
                        <input 
                          type="text"
                          required
                          value={newBmkName}
                          onChange={e => setNewBmkName(e.target.value)}
                          className="w-full bg-background border border-border/80 rounded-lg px-2.5 py-1 text-[10px] focus:ring-1 focus:ring-primary outline-none"
                          placeholder="e.g., matching report"
                        />
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <div className="space-y-1">
                          <label className="text-[9px] uppercase font-bold text-muted-foreground tracking-widest font-sans">Route Choice</label>
                          <select 
                            value={newBmkUrl}
                            onChange={e => setNewBmkUrl(e.target.value)}
                            className="w-full bg-background border border-border/80 rounded-lg px-2 text-[10px] h-[24px] focus:ring-1 focus:ring-primary outline-none"
                          >
                            <option value="/accounts">Ledgers List</option>
                            <option value="/vouchers/new">Create Voucher</option>
                            <option value="/inventory/items">Items Index</option>
                            <option value="/reports">Reports System</option>
                            <option value="/settings">Settings</option>
                          </select>
                        </div>
                        <div className="flex items-end">
                          <button 
                            type="submit"
                            className={cn("w-full py-1 text-[10px] font-black uppercase rounded-lg border", scheme.badge, "hover:opacity-90")}
                          >
                            Pin Node
                          </button>
                        </div>
                      </div>
                    </form>
                  </div>
                </div>
              )}

              {/* Interactive Selling Margin & markup Calculator */}
              {showQuickCalculator && (
                <div className="space-y-2">
                  <h3 className="text-xs font-black uppercase tracking-widest text-muted-foreground/90 pl-1">Interactive Profit Calculator</h3>
                  <div className={cn("p-5 rounded-2xl border space-y-4", isDark ? "bg-slate-900 border-cyan-950" : "bg-white border-border shadow-sm")}>
                    <div className="flex items-center gap-2">
                      <Calculator className={cn("w-4 h-4", scheme.accentText)} />
                      <h4 className="text-xs font-black uppercase tracking-tight text-foreground">Aesthetic Margin Markup Calc</h4>
                    </div>

                    <div className="space-y-3">
                      <div className="space-y-1">
                        <label className="text-[9px] uppercase font-bold text-muted-foreground tracking-widest block">Primary Cost (৳)</label>
                        <input 
                          type="number"
                          value={calcCost}
                          onChange={e => setCalcCost(Number(e.target.value))}
                          className="w-full bg-background border border-border/80 rounded-lg px-2.5 py-1.5 text-xs font-mono focus:ring-1 focus:ring-primary outline-none"
                        />
                      </div>

                      <div className="space-y-1">
                        <label className="text-[9px] uppercase font-bold text-muted-foreground tracking-widest block">Profit Markup (%)</label>
                        <input 
                          type="range"
                          min="1"
                          max="200"
                          value={calcMarkup}
                          onChange={e => setCalcMarkup(Number(e.target.value))}
                          className="w-full h-1.5 bg-muted rounded-lg appearance-none cursor-pointer accent-primary"
                        />
                        <div className="flex justify-between items-center text-[10px] font-mono text-muted-foreground mt-1">
                          <span>1%</span>
                          <span className="font-extrabold text-foreground">{calcMarkup}% Markup</span>
                          <span>200%</span>
                        </div>
                      </div>

                      <div className="p-3 bg-muted/35 border border-border/80 rounded-xl space-y-2 font-mono text-xs">
                        <div className="flex justify-between items-center text-[10px]">
                          <span className="text-muted-foreground uppercase font-black">Estimated Profit:</span>
                          <span className="text-foreground tracking-tight font-black font-sans">৳{(parseInt(calculatedProfit.toFixed(0))).toLocaleString()}</span>
                        </div>
                        <div className="flex justify-between items-center border-t border-border/40 pt-1.5">
                          <span className="text-muted-foreground uppercase font-black leading-none mt-0.5">Recommended Price:</span>
                          <span className={cn("text-sm font-black font-sans leading-none", scheme.accentText)}>
                            ৳{(parseInt(calculatedPrice.toFixed(0))).toLocaleString()}
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Compact Quick Guidelines Support Card */}
              <div className={cn("p-4 rounded-xl border border-dashed", isDark ? "border-cyan-500/20" : "border-border")}>
                <p className="text-[10px] text-muted-foreground uppercase tracking-widest font-black leading-none mb-1.5">Sandbox Operations Guide</p>
                <p className="text-[9px] text-muted-foreground uppercase leading-relaxed font-mono">
                  This console stores your bookmark configurations locally inside the Browser LocalStorage database. Any updates made in settings or menus are saved instantly without loading the cloud infrastructure.
                </p>
              </div>

            </div>
          </div>
        </div>
      </div>
    );
  }

  if (dashboardDesign === 'Design 6') {
    const timeString = splashTime.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    const dateString = splashTime.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
    
    // Day greeting
    const hour = splashTime.getHours();
    let greeting = "Good Day";
    if (hour < 12) greeting = "Good Morning";
    else if (hour < 17) greeting = "Good Afternoon";
    else greeting = "Good Evening";

    const shortcuts = [
      {
        id: 'vouchers',
        title: 'New Voucher entry',
        desc: 'Log sales, receipts, payments & purchases',
        descNeon: 'DEPLOY TRANSACTION ENTRIES',
        descEditorial: 'Compose journal ledger entries',
        icon: FileText,
        url: '/vouchers/new',
        color: 'from-blue-500 to-indigo-500',
        badge: 'Transactions'
      },
      {
        id: 'ledgers',
        title: 'Ledgers Registry',
        desc: 'Monitor company accounts & opening credits',
        descNeon: 'RESOLVE REGISTRY BALANCES',
        descEditorial: 'Browse accounts and chart of balances',
        icon: Users,
        url: '/accounts',
        color: 'from-emerald-500 to-teal-500',
        badge: 'Accounting'
      },
      {
        id: 'inventory',
        title: 'Inventory stock',
        desc: 'View active items, batch definitions & stores',
        descNeon: 'QUERY RAW STORES & UNITS',
        descEditorial: 'Oversee inventory and unit indices',
        icon: Package,
        url: '/inventory/items',
        color: 'from-amber-500 to-orange-500',
        badge: 'Inventory'
      },
      {
        id: 'bi-dashboard',
        title: 'Business Intelligence',
        desc: 'Cash vs. Bank, Trends, Ratios & Top Overhead Expenses',
        descNeon: 'VISUAL TELEMETRY & ANALYTICS',
        descEditorial: 'Visual financial ratios and liquidity intelligence',
        icon: TrendingUp,
        url: '/business-intelligence',
        color: 'from-emerald-500 to-cyan-500',
        badge: 'Intelligence'
      },
      {
        id: 'reports',
        title: 'Reports Gateway',
        desc: 'Unlock financial summaries & trial balances',
        descNeon: 'COMPILE FISCAL TELEMETRIES',
        descEditorial: 'Examine ledger books and statements',
        icon: TrendingUp,
        url: '/reports',
        color: 'from-pink-500 to-rose-500',
        badge: 'Analytics'
      },
      {
        id: 'daybook',
        title: 'Daybook stream',
        desc: "Examine today's running register list",
        descNeon: 'AUDIT HISTORICAL STREAM',
        descEditorial: "Browse current day's business logs",
        icon: Clock,
        url: '/reports/daybook',
        color: 'from-violet-500 to-fuchsia-500',
        badge: 'Daybook'
      },
      {
        id: 'due-payments',
        title: 'Due Payment Alerts',
        desc: 'Follow up receivables with WhatsApp, SMS, & Demand Notices',
        descNeon: 'DISPATCH RECEIVABLE REMINDERS',
        descEditorial: 'Customer overdue balances & legal demand notices',
        icon: BellRing,
        url: '/reports/due-payments',
        color: 'from-amber-500 to-rose-500',
        badge: 'Reminders'
      },
      {
        id: 'audit-trail',
        title: 'Audit Trail & Logs',
        desc: 'Track voucher changes, deletions & certified activity logs',
        descNeon: 'MONITOR AUDIT INTEGRITY STREAM',
        descEditorial: 'Chronological activity stream & auditor logs',
        icon: ShieldCheck,
        url: '/reports/audit-trail',
        color: 'from-emerald-500 to-teal-500',
        badge: 'Compliance'
      }
    ];

    if (splashSubDesign === 'neon') {
      return (
        <div className="flex flex-col min-h-[calc(100vh-120px)] bg-slate-950 text-cyan-100 p-6 sm:p-8 md:p-12 font-sans transition-all relative overflow-hidden">
          {/* Futuristic corner glows */}
          <div className="absolute top-0 left-0 w-80 h-80 bg-cyan-500/5 rounded-full blur-[100px] pointer-events-none" />
          <div className="absolute bottom-0 right-0 w-80 h-80 bg-fuchsia-500/5 rounded-full blur-[100px] pointer-events-none" />
          
          <div className="max-w-5xl mx-auto w-full flex-grow flex flex-col justify-center space-y-10 relative z-10">
            
            {/* Header */}
            <div className="text-center space-y-3">
              <div className="inline-flex items-center gap-1.5 px-3 py-1 bg-cyan-950/40 border border-cyan-500/30 rounded-lg text-[10px] font-semibold uppercase tracking-widest text-cyan-400 font-mono">
                <LayoutDashboard className="w-3.5 h-3.5 text-cyan-400" />
                Enterprise Workspace
              </div>
              
              <h1 className="text-3xl md:text-5xl font-black text-transparent bg-clip-text bg-gradient-to-r from-white via-cyan-100 to-fuchsia-200 tracking-tight leading-none uppercase">
                {greeting}, {user?.displayName || "User"}
              </h1>
              
              <p className="text-xs text-cyan-400/80 uppercase tracking-wider font-mono">
                {companyName || "Enterprise"} {slogan ? `| ${slogan}` : ""}
              </p>
              
              {/* Clock & Date */}
              <div className="inline-flex items-center gap-4 px-4 py-1.5 bg-slate-900/60 border border-slate-800 rounded-xl text-[11px] font-mono tabular-nums text-cyan-300 mt-2">
                <span className="flex items-center gap-1.5 text-cyan-400"><Clock className="w-3.5 h-3.5" /> {timeString}</span>
                <span className="text-slate-800">|</span>
                <span className="text-fuchsia-400">{dateString.toUpperCase()}</span>
              </div>
            </div>

            <div className="h-px bg-gradient-to-r from-transparent via-cyan-500/20 to-transparent w-full" />

            {/* Critical Alerts in Dark Minimalist Splash */}
            {( (showDashboardLowStockAlert !== false && lowStockCount > 0) || (showDashboardDueAlert !== false && dueSummary.customerCount > 0) ) && (
              <div className="space-y-2">
                {showDashboardLowStockAlert !== false && lowStockCount > 0 && (
                  <button
                    onClick={() => navigate('/inventory?filter=lowStock')}
                    className="w-full flex items-center justify-between p-3.5 bg-rose-950/40 border border-rose-500/40 hover:border-rose-400 rounded-xl text-left text-rose-300 font-mono text-xs transition-all group"
                  >
                    <div className="flex items-center gap-2.5 tabular-nums">
                      <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
                      <span><strong>Low Stock Alert:</strong> {lowStockCount} inventory items at or below reorder threshold</span>
                    </div>
                    <span className="text-[10px] text-rose-400 uppercase font-bold group-hover:translate-x-1 transition-transform flex items-center gap-1 whitespace-nowrap">
                      Review Stock &rarr;
                    </span>
                  </button>
                )}
                {showDashboardDueAlert !== false && dueSummary.customerCount > 0 && (
                  <button
                    onClick={() => navigate('/reports/due-payments')}
                    className="w-full flex items-center justify-between p-3.5 bg-amber-950/40 border border-amber-500/40 hover:border-amber-400 rounded-xl text-left text-amber-300 font-mono text-xs transition-all group"
                  >
                    <div className="flex items-center gap-2.5 tabular-nums">
                      <BellRing className="w-4 h-4 text-amber-400 shrink-0" />
                      <span><strong>Due Receivables Alert:</strong> {dueSummary.customerCount} customers have overdue balance (৳{dueSummary.totalDue.toLocaleString()})</span>
                    </div>
                    <span className="text-[10px] text-amber-400 uppercase font-bold group-hover:translate-x-1 transition-transform flex items-center gap-1 whitespace-nowrap">
                      Send Reminders &rarr;
                    </span>
                  </button>
                )}
              </div>
            )}

            {/* Bento grid */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
              {shortcuts.map(sc => {
                const Icon = sc.icon;
                return (
                  <button
                    key={sc.id}
                    onClick={() => navigate(sc.url)}
                    className="p-6 bg-slate-900/40 backdrop-blur-md border border-cyan-500/15 hover:border-cyan-400/70 rounded-2xl text-left flex flex-col justify-between group transition-all duration-200 hover:-translate-y-0.5 outline-none"
                  >
                    <div className="w-full">
                      <div className="flex justify-between items-center mb-4">
                        <div className="p-2.5 rounded-xl bg-cyan-950/60 border border-cyan-500/20 text-cyan-400 group-hover:text-fuchsia-400 group-hover:border-fuchsia-500/30 transition-colors">
                          <Icon className="w-5 h-5" />
                        </div>
                        <span className="text-[10px] font-mono uppercase font-semibold tracking-wider text-cyan-500/80">
                          {sc.badge}
                        </span>
                      </div>
                      <h3 className="text-xs font-bold text-white group-hover:text-cyan-400 uppercase tracking-wider font-mono transition-colors">
                        {sc.title}
                      </h3>
                      <p className="text-[11px] text-cyan-200/60 mt-1.5 leading-relaxed">
                        {sc.desc}
                      </p>
                    </div>
                    
                    <div className="flex items-center gap-1.5 mt-5 text-[10px] uppercase font-bold tracking-wider text-cyan-500 group-hover:text-cyan-300 font-mono transition-colors">
                      Open Module
                      <ChevronRight className="w-3.5 h-3.5 transform group-hover:translate-x-1 transition-transform" />
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="text-center pt-4 opacity-50">
              <span className="text-[10px] text-fuchsia-500/60 font-mono uppercase tracking-[0.18em]">
                Secure Enterprise Portal • Active Session
              </span>
            </div>

          </div>
        </div>
      );
    }

    if (splashSubDesign === 'editorial') {
      return (
        <div className="flex flex-col min-h-[calc(100vh-120px)] bg-[#faf8f5] text-stone-850 p-6 sm:p-8 md:p-14 font-sans transition-all">
          <div className="max-w-4xl mx-auto w-full flex-grow flex flex-col justify-center space-y-12">
            
            {/* Elegant Top Meta line */}
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center border-b border-stone-200 pb-5 gap-3">
              <div className="text-[11px] font-medium tracking-wider text-stone-500 uppercase font-sans">
                {companyName || "Modina Enterprise"} {slogan ? `| ${slogan}` : ""}
              </div>
              <div className="text-[11px] font-mono text-stone-500 flex items-center gap-2">
                {dateString.toUpperCase()} &nbsp;—&nbsp; {timeString}
              </div>
            </div>

            {/* Editorial Column Split */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-14 items-center">
              
              {/* Left Column Welcome Message */}
              <div className="lg:col-span-5 space-y-4">
                <span className="text-[10px] uppercase font-bold tracking-[0.25em] text-amber-700 font-serif italic">
                  Atelier Executive Hub
                </span>
                
                <h1 className="text-4xl md:text-5xl font-serif text-stone-900 tracking-tight leading-[1.05]">
                  {greeting}, {user?.displayName || "User"}
                </h1>
                
                <p className="text-xs text-stone-500 leading-relaxed font-serif italic">
                  "Simplicity is the ultimate sophistication." A bespoke minimal directory crafted for quiet focus, instant performance, and smooth business administration.
                </p>
              </div>

              {/* Right Column List Menu */}
              <div className="lg:col-span-7 space-y-3">
                {showDashboardLowStockAlert !== false && lowStockCount > 0 && (
                  <button
                    onClick={() => navigate('/inventory?filter=lowStock')}
                    className="w-full text-left p-3.5 bg-rose-50 border border-rose-200 hover:border-rose-400 rounded-xl flex items-center justify-between group transition-all text-rose-900 text-xs font-serif shadow-xs"
                  >
                    <div className="flex items-center gap-2.5">
                      <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                      <span><strong>Stock Notice:</strong> {lowStockCount} item{lowStockCount > 1 ? 's' : ''} have reached minimum reorder quantity.</span>
                    </div>
                    <span className="text-[11px] font-sans font-bold underline group-hover:translate-x-0.5 transition-transform">
                      Review &rarr;
                    </span>
                  </button>
                )}
                {showDashboardDueAlert !== false && dueSummary.customerCount > 0 && (
                  <button
                    onClick={() => navigate('/reports/due-payments')}
                    className="w-full text-left p-3.5 bg-amber-50 border border-amber-200 hover:border-amber-400 rounded-xl flex items-center justify-between group transition-all text-amber-900 text-xs font-serif shadow-xs"
                  >
                    <div className="flex items-center gap-2.5">
                      <BellRing className="w-4 h-4 text-amber-600 shrink-0" />
                      <span><strong>Receivables Alert:</strong> {dueSummary.customerCount} customers with overdue balances.</span>
                    </div>
                    <span className="text-[11px] font-sans font-bold underline group-hover:translate-x-0.5 transition-transform">
                      Reminders &rarr;
                    </span>
                  </button>
                )}
                {shortcuts.map(sc => {
                  const Icon = sc.icon;
                  return (
                    <button
                      key={sc.id}
                      onClick={() => navigate(sc.url)}
                      className="w-full text-left p-4.5 bg-stone-100 hover:bg-stone-200/55 border border-stone-200/40 hover:border-stone-300 rounded-xl flex items-center justify-between group transition-all duration-300 outline-none"
                    >
                      <div className="flex items-center gap-4">
                        <div className="p-2.5 rounded-lg bg-stone-200 text-stone-700 group-hover:bg-amber-100 group-hover:text-amber-800 transition-colors">
                          <Icon className="w-4 h-4" />
                        </div>
                        <div>
                          <p className="text-xs font-black uppercase tracking-widest text-stone-800 group-hover:text-amber-900 transition-colors">
                            {sc.title}
                          </p>
                          <p className="text-[11px] text-stone-500 mt-0.5 leading-normal">
                            {sc.descEditorial}
                          </p>
                        </div>
                      </div>
                      
                      <div className="p-1 rounded-full text-stone-400 group-hover:text-stone-700 group-hover:translate-x-0.5 transition-all">
                        <ChevronRight className="w-4 h-4" />
                      </div>
                    </button>
                  );
                })}
              </div>

            </div>

            {/* Fine Print Footer */}
            <div className="text-center border-t border-stone-200/30 pt-6">
              <p className="text-[9px] text-stone-400 uppercase tracking-widest">
                BESPOKE ENTERPRISE SOLUTIONS • POWERED BY TALLYFLOW
              </p>
            </div>

          </div>
        </div>
      );
    }

    // Default 'grid' style
    return (
      <div className="flex flex-col min-h-[calc(100vh-120px)] bg-background text-foreground p-6 sm:p-8 md:p-12 font-sans transition-all">
        <div className="max-w-5xl mx-auto w-full flex-grow flex flex-col justify-center space-y-10">
          
          {/* Header section */}
          <div className="text-center space-y-3">
            <div className="inline-flex items-center gap-1.5 px-3 py-1 bg-blue-50 border border-blue-200/60 rounded-lg text-[10px] font-semibold uppercase tracking-widest text-blue-600 font-mono">
              <LayoutDashboard className="w-3.5 h-3.5 text-blue-500" />
              Enterprise Workspace
            </div>
            
            <h1 className="text-3xl md:text-4xl font-black text-foreground tracking-tight leading-none">
              {greeting}, {user?.displayName || "User"}
            </h1>
            
            <p className="text-xs md:text-sm text-muted-foreground font-medium uppercase tracking-wider">
              {companyName || "Enterprise"} {slogan ? `| ${slogan}` : ""}
            </p>
            
            <div className="flex items-center justify-center gap-3 pt-2 text-xs text-muted-foreground font-mono tabular-nums">
              <span className="flex items-center gap-1"><Clock className="w-3.5 h-3.5 text-blue-500" /> {timeString}</span>
              <span className="text-border">|</span>
              <span>{dateString}</span>
            </div>
          </div>

          <div className="h-px bg-gradient-to-r from-transparent via-border to-transparent w-full" />

          {/* Alert banners in Minimalist Splash Grid */}
          {( (showDashboardLowStockAlert !== false && lowStockCount > 0) || (showDashboardDueAlert !== false && dueSummary.customerCount > 0) ) && (
            <div className="space-y-2.5">
              {showDashboardLowStockAlert !== false && lowStockCount > 0 && (
                <button
                  onClick={() => navigate('/inventory?filter=lowStock')}
                  className="w-full flex items-center justify-between p-3.5 bg-rose-50 border border-rose-200/90 hover:border-rose-400 rounded-xl text-left text-rose-800 text-xs font-medium transition-all shadow-xs group cursor-pointer"
                >
                  <div className="flex items-center gap-2.5 tabular-nums">
                    <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                    <span><strong>Low Stock Warning:</strong> {lowStockCount} Item{lowStockCount > 1 ? 's' : ''} currently below reorder level.</span>
                  </div>
                  <span className="text-[11px] font-bold text-rose-700 flex items-center gap-1 group-hover:translate-x-0.5 transition-transform whitespace-nowrap">
                    Review Stock & Reorder <ChevronRight className="w-3.5 h-3.5" />
                  </span>
                </button>
              )}
              {showDashboardDueAlert !== false && dueSummary.customerCount > 0 && (
                <button
                  onClick={() => navigate('/reports/due-payments')}
                  className="w-full flex items-center justify-between p-3.5 bg-amber-50/80 border border-amber-200/90 hover:border-amber-400 rounded-xl text-left text-amber-900 text-xs font-medium transition-all shadow-xs group cursor-pointer"
                >
                  <div className="flex items-center gap-2.5 tabular-nums">
                    <BellRing className="w-4 h-4 text-amber-600 shrink-0" />
                    <span><strong>Due Receivables Alert:</strong> {dueSummary.customerCount} customers have overdue balance (৳{dueSummary.totalDue.toLocaleString()}).</span>
                  </div>
                  <span className="text-[11px] font-bold text-amber-700 flex items-center gap-1 group-hover:translate-x-0.5 transition-transform whitespace-nowrap">
                    Send Reminders <ChevronRight className="w-3.5 h-3.5" />
                  </span>
                </button>
              )}
            </div>
          )}

          {/* Cash vs. Bank & Top 5 Expenses */}
          {(showDashboardCashBank || showDashboardTopExpenses) && (
            <div className={cn(
              "grid gap-4",
              showDashboardCashBank && showDashboardTopExpenses ? "grid-cols-1 lg:grid-cols-2" : "grid-cols-1"
            )}>
              {showDashboardCashBank && (
                <div className="p-5 bg-white border border-slate-200/80 rounded-2xl flex flex-col justify-between shadow-xs">
                  <div className="flex items-center justify-between border-b border-slate-100 pb-3 mb-3">
                    <div className="flex items-center gap-2">
                      <div className="p-1.5 bg-emerald-50 text-emerald-600 rounded-lg">
                        <Landmark className="w-4 h-4" />
                      </div>
                      <div>
                        <h3 className="text-xs font-bold uppercase tracking-tight text-slate-800">
                          {language === 'bn' ? 'ক্যাশ বনাম ব্যাংক ব্যালেন্স' : 'Cash vs. Bank Balance'}
                        </h3>
                        <p className="text-[9px] text-slate-400 font-mono">
                          {language === 'bn' ? 'তরল তহবিলের রিয়েল-টাইম অনুপাত' : 'Real-time liquidity composition'}
                        </p>
                      </div>
                    </div>
                    <span className="text-[10px] font-mono uppercase text-emerald-600 font-semibold">
                      Liquidity
                    </span>
                  </div>
                  <div className="h-[180px] w-full flex items-center justify-center">
                    {cashBankData.length > 0 && cashBankData.some(d => d.value > 0) ? (
                      <ResponsiveContainer width="100%" height="100%">
                        <PieChart>
                          <Pie
                            data={cashBankData}
                            cx="50%"
                            cy="50%"
                            innerRadius={45}
                            outerRadius={70}
                            paddingAngle={4}
                            dataKey="value"
                          >
                            {cashBankData.map((entry, index) => (
                              <Cell key={`cell-${index}`} fill={entry.color} />
                            ))}
                          </Pie>
                          <Tooltip 
                            contentStyle={{ borderRadius: '8px', border: '1px solid #e2e8f0', fontSize: '11px', fontFamily: 'monospace' }}
                            formatter={(val: any) => [`৳ ${formatNumber(val)}`, 'Balance']}
                          />
                          <Legend 
                            verticalAlign="bottom" 
                            iconType="circle"
                            formatter={(val: string) => <span className="text-[10px] font-mono text-slate-500">{val}</span>}
                          />
                        </PieChart>
                      </ResponsiveContainer>
                    ) : (
                      <div className="text-center text-slate-400 font-mono p-4">
                        <Wallet className="w-7 h-7 mx-auto mb-1 opacity-40" />
                        <p className="text-[10px]">{language === 'bn' ? '৳০ নগদ ও ব্যাংক ব্যালেন্স' : '৳0 cash & bank balance'}</p>
                      </div>
                    )}
                  </div>
                  <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-100 text-xs font-mono mt-1">
                    <div className="p-2 bg-emerald-50/60 rounded-lg border border-emerald-100">
                      <span className="text-[9px] text-emerald-600 uppercase font-black block">Cash:</span>
                      <span className="font-bold text-slate-800">৳{formatNumber(cashBankData.find(d => d.name === 'Cash in Hand')?.value || 0)}</span>
                    </div>
                    <div className="p-2 bg-blue-50/60 rounded-lg border border-blue-100">
                      <span className="text-[9px] text-blue-600 uppercase font-black block">Bank:</span>
                      <span className="font-bold text-slate-800">৳{formatNumber(cashBankData.find(d => d.name === 'Bank Accounts')?.value || 0)}</span>
                    </div>
                  </div>
                </div>
              )}

              {showDashboardTopExpenses && (
                <div className="p-5 bg-white border border-slate-200/80 rounded-2xl flex flex-col justify-between shadow-xs">
                  <div className="flex items-center justify-between border-b border-slate-100 pb-3 mb-3">
                    <div className="flex items-center gap-2">
                      <div className="p-1.5 bg-rose-50 text-rose-600 rounded-lg">
                        <PieChartIcon className="w-4 h-4" />
                      </div>
                      <div>
                        <h3 className="text-xs font-black uppercase tracking-tight text-slate-800">
                          {language === 'bn' ? 'শীর্ষ ৫টি ব্যয় খাত' : 'Top 5 Expenses'}
                        </h3>
                        <p className="text-[9px] text-slate-400 font-mono">
                          {language === 'bn' ? 'সর্বোচ্চ খরচের প্রধান খাতসমূহ' : 'Highest operational overheads'}
                        </p>
                      </div>
                    </div>
                    <span className="text-[10px] font-mono uppercase text-rose-600 font-semibold">
                      Monthly
                    </span>
                  </div>
                  <div className="h-[180px] w-full">
                    {topExpensesData.length > 0 ? (
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={topExpensesData} layout="vertical" margin={{ top: 5, right: 15, left: 5, bottom: 5 }}>
                          <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#f1f5f9" />
                          <XAxis type="number" tickFormatter={v => `৳${formatNumber(v)}`} fontSize={8} stroke="#94a3b8" axisLine={false} tickLine={false} />
                          <YAxis dataKey="name" type="category" width={100} fontSize={9} stroke="#64748b" axisLine={false} tickLine={false} tickFormatter={v => v.length > 13 ? `${v.slice(0, 13)}...` : v} />
                          <Tooltip contentStyle={{ borderRadius: '8px', border: '1px solid #e2e8f0', fontSize: '11px', fontFamily: 'monospace' }} formatter={(val: any) => [`৳ ${formatNumber(val)}`, 'Expense']} />
                          <Bar dataKey="amount" radius={[0, 4, 4, 0]} barSize={14}>
                            {topExpensesData.map((_, index) => {
                              const colors = ['#e11d48', '#f43f5e', '#fb7185', '#fda4af', '#fecdd3'];
                              return <Cell key={`bar-${index}`} fill={colors[index % colors.length]} />;
                            })}
                          </Bar>
                        </BarChart>
                      </ResponsiveContainer>
                    ) : (
                      <div className="h-full flex flex-col items-center justify-center text-center text-slate-400 font-mono p-4">
                        <CreditCard className="w-7 h-7 opacity-40 mb-1" />
                        <p className="text-[10px]">{language === 'bn' ? 'কোনো ব্যয়ের খাত পাওয়া যায়নি' : 'No expense heads recorded'}</p>
                      </div>
                    )}
                  </div>
                  <div className="flex justify-between items-center text-[10px] font-mono tabular-nums pt-2 border-t border-slate-100 text-slate-500 mt-1">
                    <span>Top 5 Total:</span>
                    <span className="font-bold text-rose-600">৳{formatNumber(topExpensesData.reduce((acc, curr) => acc + curr.amount, 0))}</span>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Main shortcuts grid - 8 items in 4 columns on large screens */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            {shortcuts.map(sc => {
              const Icon = sc.icon;
              return (
                <button
                  key={sc.id}
                  onClick={() => navigate(sc.url)}
                  className="p-6 bg-white border border-slate-200/80 rounded-2xl text-left flex flex-col justify-between group hover:border-blue-500 hover:shadow-md transition-all duration-200 hover:-translate-y-0.5 outline-none"
                >
                  <div className="w-full">
                    <div className="flex justify-between items-center mb-4">
                      <div className={cn("p-2.5 rounded-xl bg-gradient-to-br text-white shadow-sm", sc.color)}>
                        <Icon className="w-5 h-5" />
                      </div>
                      <span className="text-[10px] uppercase font-semibold tracking-wider text-slate-400 group-hover:text-blue-600 transition-colors">
                        {sc.badge}
                      </span>
                    </div>
                    <h3 className="text-sm font-bold text-slate-800 tracking-tight group-hover:text-blue-600 transition-colors">
                      {sc.title}
                    </h3>
                    <p className="text-[11px] text-slate-500 mt-1.5 leading-relaxed">
                      {sc.desc}
                    </p>
                  </div>
                  
                  <div className="flex items-center gap-1.5 mt-5 text-[10px] uppercase font-bold tracking-wider text-slate-400 group-hover:text-blue-600 font-mono transition-colors">
                    Open Module
                    <ChevronRight className="w-3.5 h-3.5 transform group-hover:translate-x-1 transition-transform" />
                  </div>
                </button>
              );
            })}
          </div>

          <div className="text-center pt-4 opacity-75">
            <p className="text-[10px] text-slate-400 uppercase tracking-widest font-mono">
              Secure Cloud Enterprise Environment • Active Session
            </p>
          </div>

        </div>
      </div>
    );
  }

  if (dashboardDesign === 'Design 3') {
    return (
      <div className="flex flex-col min-h-full bg-slate-50 transition-colors font-sans overflow-y-auto">
        {/* Fixed Header Section */}
        <div className="sticky top-0 bg-white border-b border-gray-100 shadow-sm px-4 lg:px-6 py-4 z-30">
          <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
            <EditableHeader 
              pageId="dashboard_min"
              defaultTitle={t('dash.overview')}
              defaultSubtitle={`${companyName} • ${t('dash.minimalistMode')}`}
            />
            <div className="flex items-center gap-3">
              <div className="hidden md:flex items-center gap-2 px-3 py-1 bg-amber-50 border border-amber-100 rounded text-[9px] text-amber-700 font-bold uppercase tracking-widest">
                <Clock className="w-3 h-3" />
                Quota Saver Active
              </div>
              <button 
                onClick={() => setRefreshKey(prev => prev + 1)}
                className="flex items-center gap-2 px-4 py-1.5 bg-blue-600 text-white text-[10px] font-bold uppercase tracking-widest rounded hover:bg-blue-700 transition-all shadow-sm"
              >
                <RefreshCw className={cn("w-3 h-3", loading && "animate-spin")} />
                {t('common.refresh')}
              </button>
            </div>
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-4 border-t border-gray-50 pt-3">
            <div className="flex items-center gap-2">
               <span className="text-[9px] font-bold text-gray-400 uppercase">{t('dash.period')}:</span>
               <DateInput
                 value={periodStart}
                 onChange={setPeriodStart}
                 ariaLabel={t('dash.from')}
                 compact
                 hideCalendarIcon
                 className="w-[82px] shrink-0"
                 inputClassName="text-[10px] bg-transparent border-0 focus:ring-0 p-0 h-5 font-bold text-gray-600"
               />
               <span className="text-gray-300">-</span>
               <DateInput
                 value={periodEnd}
                 onChange={setPeriodEnd}
                 ariaLabel={t('dash.to')}
                 compact
                 hideCalendarIcon
                 className="w-[82px] shrink-0"
                 inputClassName="text-[10px] bg-transparent border-0 focus:ring-0 p-0 h-5 font-bold text-gray-600"
               />
            </div>
            <div className="ml-auto text-[9px] text-gray-400 font-bold uppercase tracking-widest flex items-center gap-1">
              <Activity className={cn("w-2.5 h-2.5", isStale ? "text-amber-500" : "text-emerald-500")} />
              {t('dash.lastUpdated')}: {formatTimestamp(lastUpdated)}
            </div>
          </div>
        </div>

        <div className="p-4 lg:p-6 space-y-6">
          {/* Big Metrics Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
             {selectedCards.slice(0, 4).map((card: any, idx: number) => (
                <motion.div 
                   key={card.key} 
                   initial={{ opacity: 0, y: 12 }}
                   animate={{ opacity: 1, y: 0 }}
                   transition={{ duration: 0.35, delay: idx * 0.05, ease: [0.25, 0.1, 0.25, 1.0] }}
                   className="bg-white p-6 rounded-2xl border border-gray-100 shadow-sm hover:shadow-md transition-all group"
                >
                   <div className="flex justify-between items-center mb-4">
                      <div className={cn("p-2 rounded-xl bg-opacity-10", card.color.replace('bg-', 'bg-opacity-10 text-'))}>
                         <card.icon className="w-5 h-5" />
                      </div>
                   </div>
                   <h3 className="text-[10px] font-bold text-gray-400 uppercase tracking-widest mb-1">{card.title}</h3>
                   <p className="text-2xl font-bold text-gray-900 font-mono">
                      {card.key === 'activeLedgers' ? stats[card.key as keyof typeof stats] : `৳${formatNumber(stats[card.key as keyof typeof stats] as number)}`}
                   </p>
                </motion.div>
             ))}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Quick List - Transactions */}
            <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
               <div className="p-5 border-b border-gray-50 flex justify-between items-center">
                  <h3 className="text-xs font-black text-gray-800 uppercase tracking-tighter">{t('dash.latestActivity')}</h3>
                  <button onClick={() => navigate('/reports/daybook')} className="text-[9px] font-bold text-blue-600 uppercase hover:underline">{t('dash.fullDaybook')}</button>
               </div>
               <div className="divide-y divide-gray-50">
                  {recentVouchers.length > 0 ? recentVouchers.map((v) => (
                    <div key={v.id} className="p-4 flex items-center justify-between hover:bg-slate-50 transition-all">
                       <div className="flex items-center gap-3">
                          <div className={cn(
                            "w-8 h-8 rounded-full flex items-center justify-center text-[10px] font-bold",
                            v.v_type === 'Sales' ? "bg-emerald-100 text-emerald-600" :
                            v.v_type === 'Purchase' ? "bg-amber-100 text-amber-600" :
                            "bg-blue-100 text-blue-600"
                          )}>
                             {v.v_type[0]}
                          </div>
                          <div>
                             <p className="text-xs font-bold text-gray-800">{v.particulars}</p>
                             <p className="text-[9px] text-gray-400 font-medium uppercase">{v.v_no} • {formatDate(v.v_date)}</p>
                          </div>
                       </div>
                       <div className="text-right">
                          <p className="text-xs font-bold text-gray-900">৳{formatNumber(v.total_amount)}</p>
                          <p className={`text-[8px] font-bold uppercase ${v.v_type === 'Sales' ? 'text-emerald-500' : 'text-gray-400'}`}>{v.v_type}</p>
                       </div>
                    </div>
                  )) : (
                    <div className="p-8 text-center text-gray-400 text-xs font-medium">
                      {t('dash.noRecentTransactions') || (language === 'bn' ? 'নির্বাচিত সময়কালে কোনো লেনদেন নেই' : 'No transactions in period')}
                    </div>
                  )}
               </div>
            </div>

            {/* Performance Snapshot */}
            <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6 space-y-6">
                <h3 className="text-xs font-black text-gray-800 uppercase tracking-tighter mb-4">Financial Health</h3>
                <div className="space-y-4">
                   <div className="p-4 bg-emerald-50 border border-emerald-100 rounded-xl flex items-center justify-between">
                      <div className="flex items-center gap-3">
                         <div className="p-2 bg-emerald-500 rounded-lg text-white">
                            <TrendingUp className="w-4 h-4" />
                         </div>
                         <div>
                            <p className="text-[10px] font-bold text-emerald-800 uppercase">{t('dash.profitMargin') || 'Profit Margin'}</p>
                            <p className="text-xs text-emerald-600">
                              {stats.revenue > 0 ? `${t('dash.revenue') || 'Revenue'}: ৳${formatNumber(stats.revenue)}` : (language === 'bn' ? 'নির্বাচিত সময়কালে কোনো আয় নেই' : 'No transactions in period')}
                            </p>
                         </div>
                      </div>
                      <span className="text-xl font-bold text-emerald-700">{profitMarginPct}%</span>
                   </div>

                   <div className="p-4 bg-blue-50 border border-blue-100 rounded-xl flex items-center justify-between">
                      <div className="flex items-center gap-3">
                         <div className="p-2 bg-blue-500 rounded-lg text-white">
                            <Users className="w-4 h-4" />
                         </div>
                         <div>
                            <p className="text-[10px] font-bold text-blue-800 uppercase">{t('dash.activeLedgers') || 'Active Ledgers'}</p>
                            <p className="text-xs text-blue-600">
                              {dueSummary.customerCount > 0
                                ? `${dueSummary.customerCount} ${language === 'bn' ? 'বকেয়া হিসাব' : 'receivable accounts'}`
                                : (language === 'bn' ? 'নিবন্ধিত হিসাব সংখ্যা' : 'Registered ledger accounts')}
                            </p>
                         </div>
                      </div>
                      <span className="text-xl font-bold text-blue-700">{stats.activeLedgers}</span>
                   </div>
                </div>
            </div>
          </div>

          {/* Design 3 Visual Breakdown: Cash vs. Bank & Top 5 Expenses */}
          {(showDashboardCashBank || showDashboardTopExpenses) && (
            <div className={cn(
              "grid gap-6",
              showDashboardCashBank && showDashboardTopExpenses ? "grid-cols-1 lg:grid-cols-2" : "grid-cols-1"
            )}>
              {showDashboardCashBank && (
                <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6 flex flex-col justify-between">
                  <div className="flex items-center justify-between border-b border-gray-50 pb-3 mb-4">
                    <div className="flex items-center gap-2">
                      <div className="p-2 bg-emerald-50 text-emerald-600 rounded-xl">
                        <Landmark className="w-4 h-4" />
                      </div>
                      <h3 className="text-xs font-black text-gray-800 uppercase tracking-tighter">
                        {language === 'bn' ? 'ক্যাশ বনাম ব্যাংক ব্যালেন্স' : 'Cash vs. Bank Balance'}
                      </h3>
                    </div>
                    <span className="text-[10px] font-mono text-gray-400 font-bold uppercase">Liquidity</span>
                  </div>
                  <div className="h-[210px] w-full flex items-center justify-center">
                    {cashBankData.length > 0 && cashBankData.some(d => d.value > 0) ? (
                      <ResponsiveContainer width="100%" height="100%">
                        <PieChart>
                          <Pie
                            data={cashBankData}
                            cx="50%"
                            cy="50%"
                            innerRadius={55}
                            outerRadius={80}
                            paddingAngle={4}
                            dataKey="value"
                          >
                            {cashBankData.map((entry, index) => (
                              <Cell key={`cell-${index}`} fill={entry.color} />
                            ))}
                          </Pie>
                          <Tooltip
                            contentStyle={{ borderRadius: '12px', border: '1px solid #f3f4f6', fontSize: '11px', fontFamily: 'monospace' }}
                            formatter={(val: any) => [`৳ ${formatNumber(val)}`, 'Balance']}
                          />
                          <Legend 
                            verticalAlign="bottom" 
                            iconType="circle"
                            formatter={(val: string) => <span className="text-[11px] font-sans text-gray-600 font-medium">{val}</span>}
                          />
                        </PieChart>
                      </ResponsiveContainer>
                    ) : (
                      <div className="text-center text-gray-400 font-sans p-4">
                        <Wallet className="w-8 h-8 mx-auto mb-1 opacity-40" />
                        <p className="text-xs font-medium">{language === 'bn' ? 'ব্যালেন্স তথ্য পাওয়া যায়নি' : 'No balance data'}</p>
                      </div>
                    )}
                  </div>
                  <div className="grid grid-cols-2 gap-3 pt-3 border-t border-gray-50 text-xs font-sans">
                    <div className="bg-emerald-50/70 p-2.5 rounded-xl text-emerald-800 font-medium flex justify-between items-center">
                      <span>Cash:</span>
                      <span className="font-bold">৳ {formatNumber(cashBankData.find(d => d.name === 'Cash in Hand')?.value || 0)}</span>
                    </div>
                    <div className="bg-blue-50/70 p-2.5 rounded-xl text-blue-800 font-medium flex justify-between items-center">
                      <span>Bank:</span>
                      <span className="font-bold">৳ {formatNumber(cashBankData.find(d => d.name === 'Bank Accounts')?.value || 0)}</span>
                    </div>
                  </div>
                </div>
              )}

              {showDashboardTopExpenses && (
                <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6 flex flex-col justify-between">
                  <div className="flex items-center justify-between border-b border-gray-50 pb-3 mb-4">
                    <div className="flex items-center gap-2">
                      <div className="p-2 bg-rose-50 text-rose-600 rounded-xl">
                        <PieChartIcon className="w-4 h-4" />
                      </div>
                      <h3 className="text-xs font-black text-gray-800 uppercase tracking-tighter">
                        {language === 'bn' ? 'শীর্ষ ৫টি ব্যয় খাত (চলতি মাস)' : 'Top 5 Expenses (Current Month)'}
                      </h3>
                    </div>
                    <span className="text-[10px] font-mono text-rose-500 font-bold uppercase">Ranked</span>
                  </div>
                  <div className="h-[210px] w-full">
                    {topExpensesData.length > 0 ? (
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart
                          data={topExpensesData}
                          layout="vertical"
                          margin={{ top: 5, right: 30, left: 10, bottom: 5 }}
                        >
                          <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#f9fafb" />
                          <XAxis type="number" tickFormatter={(val) => `৳${formatNumber(val)}`} fontSize={9} axisLine={false} tickLine={false} />
                          <YAxis dataKey="name" type="category" width={110} fontSize={10} axisLine={false} tickLine={false} tickFormatter={(val: string) => val.length > 15 ? `${val.slice(0, 15)}...` : val} />
                          <Tooltip contentStyle={{ borderRadius: '12px', border: '1px solid #f3f4f6', fontSize: '11px', fontFamily: 'monospace' }} formatter={(val: any) => [`৳ ${formatNumber(val)}`, 'Expense']} />
                          <Bar dataKey="amount" radius={[0, 4, 4, 0]} barSize={16}>
                            {topExpensesData.map((_, index) => {
                              const colors = ['#e11d48', '#f43f5e', '#fb7185', '#fda4af', '#fecdd3'];
                              return <Cell key={`bar-${index}`} fill={colors[index % colors.length]} />;
                            })}
                          </Bar>
                        </BarChart>
                      </ResponsiveContainer>
                    ) : (
                      <div className="h-full flex flex-col items-center justify-center text-center text-gray-400 font-sans p-4">
                        <CreditCard className="w-8 h-8 opacity-40 mb-1" />
                        <p className="text-xs font-medium">{language === 'bn' ? 'চলতি মাসে কোনো ব্যয়ের তথ্য নেই' : 'No expenses recorded this month'}</p>
                      </div>
                    )}
                  </div>
                  <div className="flex justify-between items-center text-xs font-sans pt-3 border-t border-gray-50 text-gray-500">
                    <span>Total Top 5:</span>
                    <span className="font-bold text-rose-600">৳ {formatNumber(topExpensesData.reduce((acc, curr) => acc + curr.amount, 0))}</span>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    );
  }

  if (dashboardDesign === 'Design 4') {
    return (
      <div className="flex flex-col min-h-full bg-slate-900 text-slate-100 transition-colors font-sans">
        <div className="sticky top-0 z-30 bg-slate-900/95 backdrop-blur-sm border-b border-slate-800 px-6 lg:px-8 py-5">
          <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
             <div>
                <h1 className="text-3xl font-black tracking-tighter uppercase mb-1">{t('dash.executiveSummary')}</h1>
                <p className="text-[10px] text-slate-500 font-bold uppercase tracking-[0.2em]">Real-time analysis • {companyName}</p>
             </div>
             <div className="flex items-center gap-4">
                <div className="text-right hidden sm:block">
                   <p className="text-[9px] text-slate-500 font-bold uppercase tracking-widest">{t('dash.lastSynced')}</p>
                   <p className="text-xs font-mono">{formatTimestamp(lastUpdated)}</p>
                </div>
                <button 
                   onClick={() => setRefreshKey(prev => prev + 1)}
                   className="w-12 h-12 bg-white text-slate-900 rounded-full flex items-center justify-center hover:scale-105 active:scale-95 transition-all shadow-xl"
                >
                   <RefreshCw className={cn("w-5 h-5", loading && "animate-spin")} />
                </button>
             </div>
          </div>
        </div>
        <div className="p-6 lg:p-8 space-y-8 overflow-y-auto flex-1">

          {/* Minimal KPI Strip */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
             {selectedCards.slice(0, 4).map((card: any, idx: number) => (
               <motion.div 
                 key={card.key} 
                 initial={{ opacity: 0, y: 12 }}
                 animate={{ opacity: 1, y: 0 }}
                 transition={{ duration: 0.35, delay: idx * 0.05, ease: [0.25, 0.1, 0.25, 1.0] }}
                 className="bg-slate-800/50 border border-slate-700 p-6 rounded-3xl hover:bg-slate-800 transition-all"
               >
                  <p className="text-[9px] text-slate-500 font-bold uppercase tracking-widest mb-1">{card.title}</p>
                   <p className="text-xl font-mono font-bold tabular-nums">
                     {card.key === 'activeLedgers' ? stats[card.key as keyof typeof stats] : formatNumber(stats[card.key as keyof typeof stats] as number)}
                   </p>
                </motion.div>
              ))}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
             <div className="lg:col-span-2 bg-slate-800 border border-slate-700 rounded-2xl p-6 sm:p-8 space-y-6">
                <div className="flex justify-between items-center">
                   <h3 className="text-sm font-bold uppercase tracking-widest">{t('dash.recentActivity')}</h3>
                   <span className="text-[10px] font-semibold text-slate-400 uppercase px-3 py-1 border border-slate-700 rounded-lg">{t('dash.top5Records')}</span>
                </div>
                <div className="space-y-3">
                   {recentVouchers.length > 0 ? recentVouchers.map((v) => (
                     <div key={v.id} className="flex items-center justify-between p-4 bg-slate-900/50 rounded-xl border border-slate-700/50 hover:border-slate-600 transition-all">
                        <div className="flex items-center gap-4 min-w-0">
                           <div className="w-2 h-2 rounded-full bg-blue-500 shrink-0" />
                           <span className="text-xs font-mono tabular-nums font-semibold w-16 shrink-0">{v.v_date ? v.v_date.split('-').slice(1).join('/') : '—'}</span>
                           <span className="text-xs text-slate-300 font-medium truncate max-w-[180px] sm:max-w-[260px]">{v.particulars}</span>
                        </div>
                        <span className="text-xs font-mono tabular-nums font-bold shrink-0">৳{formatNumber(v.total_amount)}</span>
                     </div>
                   )) : (
                     <div className="p-8 text-center text-slate-400 text-xs font-mono border border-dashed border-slate-700/60 rounded-xl">
                       {t('dash.noRecentTransactions') || (language === 'bn' ? 'নির্বাচিত সময়কালে কোনো লেনদেন নেই' : 'No transactions in period')}
                     </div>
                   )}
                </div>
             </div>

             <div className="bg-slate-800 border border-slate-700 rounded-2xl p-6 sm:p-8 flex flex-col justify-between">
                <div className="space-y-6">
                   <h3 className="text-sm font-bold uppercase tracking-widest">{t('dash.financialSnapshot')}</h3>
                   <div className="space-y-4">
                      <div className="flex justify-between items-center">
                         <span className="text-[10px] text-slate-400 uppercase font-bold">{t('dash.activeLedgers') || 'Active Ledgers'}</span>
                         <span className="text-xs font-mono tabular-nums text-emerald-400 font-bold">{stats.activeLedgers}</span>
                      </div>
                      <div className="flex justify-between items-center">
                         <span className="text-[10px] text-slate-400 uppercase font-bold">{t('dash.stockValue') || 'Stock Value'}</span>
                         <span className="text-xs font-mono tabular-nums text-slate-200 font-bold">৳{formatNumber(stats.stockValue)}</span>
                      </div>
                      <div className="flex justify-between items-center">
                         <span className="text-[10px] text-slate-400 uppercase font-bold">{t('dash.collectionEfficiency') || 'Collection Rate'}</span>
                         <span className="text-xs font-mono tabular-nums text-blue-400 font-bold">{collectionEfficiencyPct}%</span>
                      </div>
                      <div className="h-1.5 bg-slate-900 rounded-full overflow-hidden">
                         <div className="h-full bg-emerald-500 transition-all duration-700" style={{ width: `${collectionEfficiencyPct}%` }} />
                      </div>
                      <p className="text-[10px] text-slate-400 uppercase leading-relaxed tabular-nums">
                        {language === 'bn' ? `বকেয়া প্রাপ্য: ৳${formatNumber(dueSummary.totalDue)}` : `Receivables due: ৳${formatNumber(dueSummary.totalDue)}`}
                      </p>
                   </div>
                </div>
                
                <div className="pt-8">
                   <button 
                     onClick={() => navigate('/settings')}
                     className="w-full py-4 border border-slate-700 rounded-2xl text-[10px] font-bold uppercase tracking-widest hover:bg-slate-700 transition-all"
                   >
                      {t('dash.systemPreferences')}
                   </button>
                </div>
             </div>
          </div>

          {/* Design 4 Dark Analytics: Cash vs. Bank & Top 5 Expenses */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
             <div className="bg-slate-800 border border-slate-700 rounded-[2rem] p-8 flex flex-col justify-between">
                <div className="flex items-center justify-between border-b border-slate-700/60 pb-3 mb-4">
                   <div className="flex items-center gap-2">
                      <Landmark className="w-5 h-5 text-emerald-400" />
                      <h3 className="text-sm font-bold uppercase tracking-widest text-slate-100">
                         {language === 'bn' ? 'ক্যাশ বনাম ব্যাংক ব্যালেন্স' : 'Cash vs. Bank Balance'}
                      </h3>
                   </div>
                   <span className="text-[10px] font-mono text-emerald-400 font-bold uppercase px-2 py-0.5 rounded bg-emerald-500/10 border border-emerald-500/20">Liquidity</span>
                </div>
                <div className="h-[220px] w-full flex items-center justify-center">
                   {cashBankData.length > 0 && cashBankData.some(d => d.value > 0) ? (
                      <ResponsiveContainer width="100%" height="100%">
                         <PieChart>
                            <Pie
                               data={cashBankData}
                               cx="50%"
                               cy="50%"
                               innerRadius={60}
                               outerRadius={85}
                               paddingAngle={4}
                               dataKey="value"
                            >
                               {cashBankData.map((entry, index) => (
                                  <Cell key={`cell-${index}`} fill={entry.color} />
                               ))}
                            </Pie>
                            <Tooltip
                               contentStyle={{ backgroundColor: '#0f172a', border: '1px solid #334155', borderRadius: '1rem', fontSize: '11px', fontFamily: 'monospace' }}
                               formatter={(val: any) => [`৳ ${formatNumber(val)}`, 'Balance']}
                            />
                            <Legend 
                               verticalAlign="bottom" 
                               iconType="circle"
                               formatter={(val: string) => <span className="text-[11px] font-mono text-slate-300">{val}</span>}
                            />
                         </PieChart>
                      </ResponsiveContainer>
                   ) : (
                      <div className="text-center text-slate-500 font-mono p-4">
                         <Wallet className="w-8 h-8 mx-auto mb-1 opacity-40 text-slate-400" />
                         <p className="text-xs">{language === 'bn' ? 'ব্যালেন্স তথ্য পাওয়া যায়নি' : 'No balance data'}</p>
                      </div>
                   )}
                </div>
                <div className="grid grid-cols-2 gap-3 pt-4 border-t border-slate-700/60 text-xs font-mono">
                   <div className="bg-slate-900/60 p-3 rounded-2xl border border-slate-700/40 flex justify-between items-center">
                      <span className="text-emerald-400 font-bold">Cash:</span>
                      <span className="text-slate-100 font-bold">৳ {formatNumber(cashBankData.find(d => d.name === 'Cash in Hand')?.value || 0)}</span>
                   </div>
                   <div className="bg-slate-900/60 p-3 rounded-2xl border border-slate-700/40 flex justify-between items-center">
                      <span className="text-blue-400 font-bold">Bank:</span>
                      <span className="text-slate-100 font-bold">৳ {formatNumber(cashBankData.find(d => d.name === 'Bank Accounts')?.value || 0)}</span>
                   </div>
                </div>
             </div>

             <div className="bg-slate-800 border border-slate-700 rounded-[2rem] p-8 flex flex-col justify-between">
                <div className="flex items-center justify-between border-b border-slate-700/60 pb-3 mb-4">
                   <div className="flex items-center gap-2">
                      <PieChartIcon className="w-5 h-5 text-rose-400" />
                      <h3 className="text-sm font-bold uppercase tracking-widest text-slate-100">
                         {language === 'bn' ? 'শীর্ষ ৫টি ব্যয় খাত (চলতি মাস)' : 'Top 5 Expenses (Current Month)'}
                      </h3>
                   </div>
                   <span className="text-[10px] font-mono text-rose-400 font-bold uppercase px-2 py-0.5 rounded bg-rose-500/10 border border-rose-500/20">Ranked</span>
                </div>
                <div className="h-[220px] w-full">
                   {topExpensesData.length > 0 ? (
                      <ResponsiveContainer width="100%" height="100%">
                         <BarChart
                            data={topExpensesData}
                            layout="vertical"
                            margin={{ top: 5, right: 30, left: 10, bottom: 5 }}
                         >
                            <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#334155" />
                            <XAxis type="number" tickFormatter={(val) => `৳${formatNumber(val)}`} fontSize={9} stroke="#64748b" axisLine={false} tickLine={false} />
                            <YAxis dataKey="name" type="category" width={110} fontSize={10} stroke="#94a3b8" axisLine={false} tickLine={false} tickFormatter={(val: string) => val.length > 15 ? `${val.slice(0, 15)}...` : val} />
                            <Tooltip contentStyle={{ backgroundColor: '#0f172a', border: '1px solid #334155', borderRadius: '1rem', fontSize: '11px', fontFamily: 'monospace' }} formatter={(val: any) => [`৳ ${formatNumber(val)}`, 'Expense']} />
                            <Bar dataKey="amount" radius={[0, 6, 6, 0]} barSize={16}>
                               {topExpensesData.map((_, index) => {
                                  const colors = ['#f43f5e', '#fb7185', '#fda4af', '#fecdd3', '#ffe4e6'];
                                  return <Cell key={`bar-${index}`} fill={colors[index % colors.length]} />;
                               })}
                            </Bar>
                         </BarChart>
                      </ResponsiveContainer>
                   ) : (
                      <div className="h-full flex flex-col items-center justify-center text-center text-slate-500 font-mono p-4">
                         <CreditCard className="w-8 h-8 opacity-40 mb-1" />
                         <p className="text-xs">{language === 'bn' ? 'চলতি মাসে কোনো ব্যয়ের তথ্য নেই' : 'No expenses recorded this month'}</p>
                      </div>
                   )}
                </div>
                <div className="flex justify-between items-center text-xs font-mono pt-4 border-t border-slate-700/60 text-slate-400">
                   <span>Total Top 5:</span>
                   <span className="font-bold text-rose-400">৳ {formatNumber(topExpensesData.reduce((acc, curr) => acc + curr.amount, 0))}</span>
                </div>
             </div>
          </div>
        </div>
      </div>
    );
  }

  if (dashboardDesign === 'Design 2') {
    const { revenue, profit, activeLedgers, stockValue, chartData } = stats;

    return (
      <div className="flex flex-col min-h-full bg-[#f8f9fa] transition-colors font-sans">
        {/* Fixed Header Section */}
        <div className="sticky top-0 bg-white border-b border-gray-100 shadow-sm px-4 lg:px-6 py-4 z-30">
          <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
            <EditableHeader 
              pageId="dashboard"
              defaultTitle={t('dash.overview')}
              defaultSubtitle={`${t('dash.financialSummary')} • ${companyName}`}
            />
            <div className="flex flex-col sm:flex-row items-center gap-3">
              <div className="flex items-center gap-2">
                <DateInput
                  value={periodStart || ''}
                  onChange={setPeriodStart}
                  ariaLabel={t('dash.from')}
                  compact
                  className="w-[116px] shrink-0"
                  inputClassName="bg-gray-50 border border-gray-200 text-[10px] p-1.5 h-7 rounded outline-none focus:border-blue-500 font-mono text-gray-900"
                />
                <span className="text-gray-400">/</span>
                <DateInput
                  value={periodEnd || ''}
                  onChange={setPeriodEnd}
                  ariaLabel={t('dash.to')}
                  compact
                  className="w-[116px] shrink-0"
                  inputClassName="bg-gray-50 border border-gray-200 text-[10px] p-1.5 h-7 rounded outline-none focus:border-blue-500 font-mono text-gray-900"
                />
              </div>
              <button 
                onClick={() => setRefreshKey(prev => prev + 1)}
                className="text-[11px] font-bold text-gray-500 uppercase hover:text-gray-800 transition-colors"
              >
                {t('common.refresh')}
              </button>
            </div>
          </div>
        </div>

        {/* Content Section */}
        <div className="p-4 lg:p-6 space-y-6">
          {/* Metric Cards Section */}
          <div className="space-y-4">
            <h2 className="text-xs font-bold text-gray-400 uppercase tracking-widest">{t('dash.kpi')}</h2>
            <div className={cn(
              "grid gap-4",
              selectedCards.length === 5 ? "grid-cols-1 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-5" : "grid-cols-1 sm:grid-cols-2 lg:grid-cols-4"
            )}>
              {selectedCards.map((card: any, idx: number) => (
                <motion.div 
                  key={card.key} 
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.35, delay: idx * 0.05, ease: [0.25, 0.1, 0.25, 1.0] }}
                  className={cn("p-4 rounded-sm shadow-sm flex justify-between items-start group hover:brightness-95 transition-all cursor-pointer", card.color || "bg-blue-600")}
                >
                  <div className="space-y-4">
                    <card.icon className={cn("w-6 h-6", (card.color === 'bg-[#ffbf00]' || !card.color) ? "text-black/60" : "text-white/60")} />
                    <p className={cn("text-[10px] font-bold uppercase leading-tight", (card.color === 'bg-[#ffbf00]' || !card.color) ? "text-black/60" : "text-white/60")}>{card.title}</p>
                  </div>
                  <span className={cn("text-2xl font-normal font-mono tabular-nums", (card.color === 'bg-[#ffbf00]' || !card.color) ? "text-black/80" : "text-white/95")}>
                    {card.key === 'activeLedgers' ? stats[card.key as keyof typeof stats] : `৳ ${formatNumber(stats[card.key as keyof typeof stats] as number)}`}
                  </span>
                </motion.div>
              ))}
            </div>
          </div>

        {/* Charts Section */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Sales Trend */}
          <div className="bg-white p-6 rounded-sm shadow-sm border border-gray-100 lg:col-span-2">
            <h3 className="text-sm font-bold text-gray-500 uppercase tracking-widest mb-6">{t('dash.monthlySalesTrend')}</h3>
            <div className="h-[300px] w-full flex items-center justify-center">
              {chartData && chartData.length > 0 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={chartData}>
                    <defs>
                      <linearGradient id="colorValue" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#4285f4" stopOpacity={0.1}/>
                        <stop offset="95%" stopColor="#4285f4" stopOpacity={0}/>
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f1f1" />
                    <XAxis dataKey="name" fontSize={10} axisLine={false} tickLine={false} />
                    <YAxis fontSize={10} axisLine={false} tickLine={false} />
                    <Tooltip 
                      contentStyle={{ borderRadius: '4px', border: 'none', boxShadow: '0 4px 6px -1px rgb(0 0 0 / 0.1)' }}
                    />
                    <Area type="monotone" dataKey="value" stroke="#4285f4" strokeWidth={2} fillOpacity={1} fill="url(#colorValue)" />
                  </AreaChart>
                </ResponsiveContainer>
              ) : (
                <div className="text-center text-gray-400 font-sans p-6">
                  <Activity className="w-8 h-8 mx-auto mb-2 opacity-40" />
                  <p className="text-xs font-medium">{language === 'bn' ? 'নির্বাচিত সময়কালে কোনো লেনদেন নেই' : 'No transactions in period'}</p>
                </div>
              )}
            </div>
          </div>

          {/* Performance Breakdown */}
          <div className="bg-white p-6 rounded-sm shadow-sm border border-gray-100">
            <h3 className="text-sm font-bold text-gray-500 uppercase tracking-widest mb-6">{t('dash.performanceMetrics')}</h3>
            <div className="space-y-6">
              {[
                { label: t('dash.revenueTarget'), value: revenueRatioPct, color: '#4285f4' },
                { label: t('dash.profitMargin'), value: profitMarginPct, color: '#673ab7' },
                { label: t('dash.stockTurnover'), value: stockTurnoverPct, color: '#00bcd4' },
                { label: t('dash.collectionEfficiency'), value: collectionEfficiencyPct, color: '#34a853' },
              ].map((item) => (
                <div key={item.label} className="space-y-2">
                  <div className="flex justify-between text-[10px] font-bold text-gray-500 uppercase">
                    <span>{item.label}</span>
                    <span>{item.value}%</span>
                  </div>
                  <div className="h-2 bg-gray-100 rounded-full overflow-hidden">
                    <div 
                      className="h-full transition-all duration-1000" 
                      style={{ width: `${item.value}%`, backgroundColor: item.color }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Design 2: Cash vs. Bank & Top 5 Expenses */}
        {(showDashboardCashBank || showDashboardTopExpenses) && (
          <div className={cn(
            "grid gap-6",
            showDashboardCashBank && showDashboardTopExpenses ? "grid-cols-1 lg:grid-cols-2" : "grid-cols-1"
          )}>
            {showDashboardCashBank && (
              <div className="bg-white p-6 rounded-sm shadow-sm border border-gray-100 flex flex-col justify-between">
                <div className="flex items-center justify-between border-b border-gray-100 pb-3 mb-4">
                  <div className="flex items-center gap-2">
                    <Landmark className="w-4 h-4 text-emerald-600" />
                    <h3 className="text-xs font-bold text-gray-800 uppercase tracking-widest">
                      {language === 'bn' ? 'ক্যাশ বনাম ব্যাংক ব্যালেন্স' : 'Cash vs. Bank Balance'}
                    </h3>
                  </div>
                  <span className="text-[10px] font-mono text-gray-400 uppercase">Liquidity Ratio</span>
                </div>
                <div className="h-[220px] w-full flex items-center justify-center">
                  {cashBankData.length > 0 && cashBankData.some(d => d.value > 0) ? (
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={cashBankData}
                          cx="50%"
                          cy="50%"
                          innerRadius={60}
                          outerRadius={85}
                          paddingAngle={4}
                          dataKey="value"
                        >
                          {cashBankData.map((entry, index) => (
                            <Cell key={`cell-${index}`} fill={entry.color} />
                          ))}
                        </Pie>
                        <Tooltip
                          contentStyle={{ borderRadius: '6px', border: '1px solid #e5e7eb', fontSize: '11px', fontFamily: 'monospace' }}
                          formatter={(val: any) => [`৳ ${formatNumber(val)}`, 'Balance']}
                        />
                        <Legend 
                          verticalAlign="bottom" 
                          iconType="circle"
                          formatter={(val: string) => <span className="text-[11px] font-sans text-gray-600 font-medium">{val}</span>}
                        />
                      </PieChart>
                    </ResponsiveContainer>
                  ) : (
                    <div className="text-center text-gray-400 font-sans p-4">
                      <Wallet className="w-8 h-8 mx-auto mb-1 opacity-40" />
                      <p className="text-xs font-medium">{language === 'bn' ? 'ব্যালেন্স তথ্য পাওয়া যায়নি' : 'No balance data'}</p>
                    </div>
                  )}
                </div>
                <div className="grid grid-cols-2 gap-3 pt-4 border-t border-gray-100 text-xs font-sans">
                  <div className="bg-emerald-50 p-2.5 rounded text-emerald-800 font-medium flex justify-between items-center">
                    <span>Cash:</span>
                    <span className="font-bold">৳ {formatNumber(cashBankData.find(d => d.name === 'Cash in Hand')?.value || 0)}</span>
                  </div>
                  <div className="bg-blue-50 p-2.5 rounded text-blue-800 font-medium flex justify-between items-center">
                    <span>Bank:</span>
                    <span className="font-bold">৳ {formatNumber(cashBankData.find(d => d.name === 'Bank Accounts')?.value || 0)}</span>
                  </div>
                </div>
              </div>
            )}

            {showDashboardTopExpenses && (
              <div className="bg-white p-6 rounded-sm shadow-sm border border-gray-100 flex flex-col justify-between">
                <div className="flex items-center justify-between border-b border-gray-100 pb-3 mb-4">
                  <div className="flex items-center gap-2">
                    <PieChartIcon className="w-4 h-4 text-rose-600" />
                    <h3 className="text-xs font-bold text-gray-800 uppercase tracking-widest">
                      {language === 'bn' ? 'শীর্ষ ৫টি ব্যয় খাত (চলতি মাস)' : 'Top 5 Expenses (Current Month)'}
                    </h3>
                  </div>
                  <span className="text-[10px] font-mono text-rose-500 font-bold uppercase">Ranked</span>
                </div>
                <div className="h-[220px] w-full">
                  {topExpensesData.length > 0 ? (
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={topExpensesData}
                        layout="vertical"
                        margin={{ top: 5, right: 30, left: 10, bottom: 5 }}
                      >
                        <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#f5f5f5" />
                        <XAxis type="number" tickFormatter={(val) => `৳${formatNumber(val)}`} fontSize={9} axisLine={false} tickLine={false} />
                        <YAxis dataKey="name" type="category" width={110} fontSize={10} axisLine={false} tickLine={false} tickFormatter={(val: string) => val.length > 15 ? `${val.slice(0, 15)}...` : val} />
                        <Tooltip contentStyle={{ borderRadius: '6px', border: '1px solid #e5e7eb', fontSize: '11px', fontFamily: 'monospace' }} formatter={(val: any) => [`৳ ${formatNumber(val)}`, 'Expense']} />
                        <Bar dataKey="amount" radius={[0, 4, 4, 0]} barSize={16}>
                          {topExpensesData.map((_, index) => {
                            const colors = ['#e11d48', '#f43f5e', '#fb7185', '#fda4af', '#fecdd3'];
                            return <Cell key={`bar-${index}`} fill={colors[index % colors.length]} />;
                          })}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  ) : (
                    <div className="h-full flex flex-col items-center justify-center text-center text-gray-400 font-sans p-4">
                      <CreditCard className="w-8 h-8 opacity-40 mb-1" />
                      <p className="text-xs font-medium">{language === 'bn' ? 'চলতি মাসে কোনো ব্যয়ের তথ্য নেই' : 'No expenses recorded this month'}</p>
                    </div>
                  )}
                </div>
                <div className="flex justify-between items-center text-xs font-sans pt-4 border-t border-gray-100 text-gray-500">
                  <span>Total Top 5:</span>
                  <span className="font-bold text-rose-600">৳ {formatNumber(topExpensesData.reduce((acc, curr) => acc + curr.amount, 0))}</span>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Table Section */}
        <div className="bg-white rounded-sm shadow-sm border border-gray-100 overflow-hidden">
          <div className="p-4 border-b border-gray-100 flex justify-between items-center">
            <h3 className="text-sm font-bold text-gray-500 uppercase tracking-widest">{t('dash.recentTransactions')}</h3>
            <button 
              onClick={() => navigate('/reports/daybook')}
              className="text-[10px] font-bold text-blue-600 uppercase hover:underline"
            >
              {t('dash.viewAll')}
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left font-sans text-xs min-w-[640px]">
              <thead>
                <tr className="bg-gray-50 text-gray-500 uppercase font-bold border-b border-gray-100">
                  <th className="px-6 py-3 align-middle">{t('common.date')}</th>
                  <th className="px-6 py-3 align-middle">{t('common.voucherNo')}</th>
                  <th className="px-6 py-3 align-middle">{t('common.particulars')}</th>
                  <th className="px-6 py-3 align-middle">{t('common.type')}</th>
                  <th className="px-6 py-3 text-right align-middle">{t('common.amount')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {recentVouchers.map((v, i) => (
                  <tr key={i} className="hover:bg-gray-50 transition-colors">
                    <td className="px-6 py-4 text-gray-600 align-middle whitespace-nowrap">{v.v_date}</td>
                    <td className="px-6 py-4 text-blue-600 font-medium hover:underline cursor-pointer align-middle whitespace-nowrap" onClick={() => navigate(`/vouchers/edit/${v.id}`)}>
                      {v.v_no}
                    </td>
                    <td className="px-6 py-4 text-gray-600 truncate max-w-[200px] align-middle">{v.particulars}</td>
                    <td className="px-6 py-4 align-middle">
                      <span className={cn(
                        "inline-flex items-center px-2 py-1 rounded-full text-[10px] font-bold uppercase",
                        v.v_type === 'Sales' ? "bg-green-100 text-green-700" :
                        v.v_type === 'Payment' ? "bg-red-100 text-red-700" :
                        "bg-blue-100 text-blue-700"
                      )}>
                        {v.v_type}
                      </span>
                    </td>
                    <td className="px-6 py-4 text-right font-medium text-gray-900 align-middle whitespace-nowrap">৳ {formatNumber(v.total_amount)}</td>
                  </tr>
                ))}
                {recentVouchers.length === 0 && (
                  <EmptyState
                    variant="vouchers"
                    size="sm"
                    colSpan={5}
                    title={t('dash.noRecentTransactions')}
                    action={{
                      label: t('nav.voucherEntry') || 'New Voucher',
                      onClick: () => navigate('/vouchers')
                    }}
                  />
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Footer Info */}
        <div className="flex-none bg-[#0078d4] p-2 text-white text-[10px] font-medium flex justify-between items-center px-4">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-3 h-3" />
            <span>{t('dash.financialYear')}: {formatFY(financialYearStart, financialYearEnd)} • {t('dash.systemStatus')}: {t('dash.online')}</span>
          </div>
          <div className="flex gap-4">
            <span className="uppercase font-bold">{t('dash.support')}</span>
            <span className="uppercase font-bold">{t('dash.documentation')}</span>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col min-h-full bg-background transition-colors font-sans tracking-tight">
      {/* Experience Hub Demo Mode Notice Banner */}
      {localStorage.getItem('erp_is_demo_mode') === 'true' && (
        <div className="bg-emerald-950/25 border-b border-emerald-500/25 px-4 lg:px-6 py-2.5 flex items-center justify-between text-emerald-400 text-xs font-semibold gap-3 animate-fadeIn">
          <div className="flex items-center gap-2">
            <Activity className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>
              {localStorage.getItem('erp_demo_visitor') ? (
                <>
                  {language === 'bn' ? (
                    <><strong>এক্সপেরিয়েন্স হাব সক্রিয়:</strong> আপনার এন্ট্রি করা ডেটা ক্লাউডে যাবে না এবং ব্রাউজার ক্যাশে থাকবে।</>
                  ) : (
                    <><strong>Experience Hub Active:</strong> Running in client-side memory. Your entries won't touch the cloud database.</>
                  )}
                </>
              ) : (
                <>Experience Hub Active: Running in client-side memory.</>
              )}
            </span>
          </div>
          <button
            onClick={() => {
              localStorage.removeItem('erp_is_demo_mode');
              localStorage.removeItem('erp_demo_visitor');
              localStorage.removeItem('erp_demo_db');
              localStorage.removeItem('erp_demo_db_initialized');
              window.location.href = '/';
            }}
            className="text-[10px] uppercase font-bold tracking-wider px-2.5 py-1 rounded bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-300 border border-emerald-500/20 transition-all cursor-pointer shrink-0 whitespace-nowrap"
          >
            {language === 'bn' ? 'আসল অ্যাপে ফিরুন' : 'Exit Hub'}
          </button>
        </div>
      )}

      {/* Sticky Header Section */}
      <div className="sticky top-0 bg-background border-b border-border shadow-sm px-4 lg:px-6 py-4 z-30">
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-end gap-4">
          <EditableHeader 
            pageId="dashboard_main"
            defaultTitle={`${t('dash.gatewayOf')} ${companyName}`}
            defaultSubtitle={`${t('dash.technicalOverview')} • ${t('dash.financialYear')} ${formatFY(periodStart, periodEnd)}`}
          />
          <div className="flex flex-col items-end sm:items-end gap-2 w-full sm:w-auto">
            <div className="flex items-center gap-2 w-full sm:w-auto">
              <div className="flex-1">
                <label className="text-[9px] text-gray-500 uppercase font-bold mb-1 block">{t('dash.from')}</label>
                <DateInput
                  value={periodStart || ''}
                  onChange={setPeriodStart}
                  ariaLabel={t('dash.from')}
                  compact
                  className="w-full min-w-[118px]"
                  inputClassName="w-full bg-card border border-border text-foreground text-[10px] p-2 h-8 rounded-none outline-none focus:border-foreground"
                />
              </div>
              <div className="flex-1">
                <label className="text-[9px] text-gray-500 uppercase font-bold mb-1 block">{t('dash.to')}</label>
                <DateInput
                  value={periodEnd || ''}
                  onChange={setPeriodEnd}
                  ariaLabel={t('dash.to')}
                  compact
                  className="w-full min-w-[118px]"
                  inputClassName="w-full bg-card border border-border text-foreground text-[10px] p-2 h-8 rounded-none outline-none focus:border-foreground"
                />
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Content Section */}
      <div className="p-4 lg:p-6 space-y-6">
        <div className={cn(
          "grid gap-4",
          selectedCards.length === 5 ? "grid-cols-1 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-5" : "grid-cols-1 sm:grid-cols-2 lg:grid-cols-4"
        )}>
          {selectedCards.map((card: any, idx: number) => (
            <StatCard 
              key={card.key}
              index={idx}
              title={card.title} 
              value={['activeLedgers'].includes(card.key) ? stats[card.key as keyof typeof stats] : `৳ ${formatNumber(stats[card.key as keyof typeof stats] as number)}`} 
              icon={card.icon} 
              loading={loading}
              color={card.color}
              uiStyle={uiStyle}
            />
          ))}
        </div>

      {/* Subscription Status Widget - Only show if access is disabled */}
      {company && company.isAccessEnabled === false && (
        <div className={`bg-card border p-4 flex flex-col sm:flex-row items-center justify-between gap-4 ${
          company.subscriptionStatus === 'trial' ? 'border-amber-500/20 bg-amber-500/5' :
          company.subscriptionStatus === 'active' ? 'border-emerald-500/20 bg-emerald-500/5' :
          'border-rose-500/20 bg-rose-500/5'
        }`}>
          <div className="flex items-center gap-4">
            <div className={`p-3 rounded-full ${
              company.subscriptionStatus === 'trial' ? 'bg-amber-500/10 text-amber-500' :
              company.subscriptionStatus === 'active' ? 'bg-emerald-500/10 text-emerald-500' :
              'bg-rose-500/10 text-rose-500'
            }`}>
              {company.subscriptionStatus === 'trial' ? <AlertTriangle className="w-6 h-6" /> :
               company.subscriptionStatus === 'active' ? <ShieldCheck className="w-6 h-6" /> :
               <Activity className="w-6 h-6" />}
            </div>
            <div>
              <h3 className="text-sm font-bold text-foreground uppercase tracking-tight">
                {company.subscriptionStatus === 'trial' ? t('dash.trialPeriod') : 
                 company.subscriptionStatus === 'active' ? t('dash.subscriptionActive') : 
                 t('dash.subscriptionInactive')}
              </h3>
              <p className="text-[10px] text-muted-foreground uppercase tracking-widest">
                {t('dash.plan')}: {company.planType} • {company.expiryDate ? differenceInDays(ensureDate(company.expiryDate), new Date()) : 'N/A'} {t('dash.daysRemaining')}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-4">
            <div className="text-right hidden sm:block">
              <p className="text-[10px] text-gray-500 uppercase tracking-widest font-mono">{t('dash.expiresOn')}</p>
              <p className="text-sm font-mono text-foreground">
                {company.expiryDate ? safeFormat(company.expiryDate, 'dd MMM yyyy') : t('dash.notSet')}
              </p>
            </div>
            <button 
              onClick={() => {
                if (company.subscriptionStatus === 'inactive') {
                  showNotification('Your subscription has expired. Please contact support at sapientman46@gmail.com to renew your plan.', 'error');
                } else {
                  window.location.href = 'mailto:sapientman46@gmail.com?subject=Subscription Renewal Request for ' + company.name;
                }
              }}
              className="px-4 py-2 bg-foreground text-background text-[10px] font-bold uppercase tracking-widest hover:opacity-90 transition-opacity flex items-center gap-2"
            >
              <CreditCard className="w-3 h-3" /> {t('dash.renewPlan')}
            </button>
          </div>
        </div>
      )}

      {/* Quick Actions */}
      {showQuickActions && (
        <div className="bg-card border border-border p-4">
          <div className="flex flex-col md:flex-row md:items-center gap-4">
            <h3 className="text-[11px] font-mono text-gray-500 uppercase tracking-widest hidden sm:block">{t('dash.quickActions')}</h3>
            <div className="grid grid-cols-3 sm:flex flex-wrap gap-2 lg:gap-3 flex-1">
              {dashboardQuickActions.includes('voucher') && (
                <button 
                  onClick={() => navigate('/vouchers/new')}
                  className={cn(
                    "px-2 py-1.5 lg:px-4 lg:py-2 border text-[8px] lg:text-[10px] font-bold uppercase tracking-widest transition-all flex items-center justify-center gap-2",
                    uiStyle === 'UI/UX 2' 
                      ? "bg-blue-600 border-blue-500 text-white hover:bg-blue-700" 
                      : "bg-foreground/5 border-border text-foreground hover:bg-foreground hover:text-background"
                  )}
                >
                  <Plus className="w-3 h-3" /> <span className="text-center">{t('dash.voucher')}</span>
                </button>
              )}
              {dashboardQuickActions.includes('item') && (
                <button 
                  onClick={() => navigate('/inventory/items/new')}
                  className={cn(
                    "px-2 py-1.5 lg:px-4 lg:py-2 border text-[8px] lg:text-[10px] font-bold uppercase tracking-widest transition-all flex items-center justify-center gap-2",
                    uiStyle === 'UI/UX 2' 
                      ? "bg-emerald-600 border-emerald-500 text-white hover:bg-emerald-700" 
                      : "bg-foreground/5 border-border text-foreground hover:bg-foreground hover:text-background"
                  )}
                >
                  <Plus className="w-3 h-3" /> <span className="text-center">{t('dash.item')}</span>
                </button>
              )}
              {dashboardQuickActions.includes('ledger') && (
                <button 
                  onClick={() => navigate('/accounts/ledgers/new')}
                  className={cn(
                    "px-2 py-1.5 lg:px-4 lg:py-2 border text-[8px] lg:text-[10px] font-bold uppercase tracking-widest transition-all flex items-center justify-center gap-2",
                    uiStyle === 'UI/UX 2' 
                      ? "bg-amber-600 border-amber-500 text-white hover:bg-amber-700" 
                      : "bg-foreground/5 border-border text-foreground hover:bg-foreground hover:text-background"
                  )}
                >
                  <Plus className="w-3 h-3" /> <span className="text-center">{t('dash.ledger')}</span>
                </button>
              )}
              {dashboardQuickActions.includes('godown') && (
                <button 
                  onClick={() => navigate('/inventory/godowns')}
                  className={cn(
                    "px-2 py-1.5 lg:px-4 lg:py-2 border text-[8px] lg:text-[10px] font-bold uppercase tracking-widest transition-all flex items-center justify-center gap-2",
                    uiStyle === 'UI/UX 2' 
                      ? "bg-rose-600 border-rose-500 text-white hover:bg-rose-700" 
                      : "bg-foreground/5 border-border text-foreground hover:bg-foreground hover:text-background"
                  )}
                >
                  <Plus className="w-3 h-3" /> <span className="text-center">{t('dash.godown')}</span>
                </button>
              )}
              {isAdmin && dashboardQuickActions.includes('users') && (
                <button 
                  onClick={() => navigate('/users')}
                  className={cn(
                    "px-2 py-1.5 lg:px-4 lg:py-2 border text-[8px] lg:text-[10px] font-bold uppercase tracking-widest transition-all flex items-center justify-center gap-2",
                    uiStyle === 'UI/UX 2' 
                      ? "bg-indigo-600 border-indigo-500 text-white hover:bg-indigo-700" 
                      : "bg-emerald-500/10 border-emerald-500/20 text-emerald-500 hover:bg-emerald-500 hover:text-white"
                  )}
                >
                  <Users className="w-3 h-3" /> <span className="text-center">{t('dash.users')}</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Spotlight: Business Intelligence Hub Banner */}
      <div className="bg-card border border-border rounded-xl p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 shadow-[var(--shadow-surface)]">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-lg bg-primary/10 text-primary border border-primary/15 shrink-0">
            <BarChart3 className="w-4 h-4" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h4 className="text-xs font-bold uppercase tracking-wider text-foreground">
                {language === 'bn' ? 'বিজনেস ইন্টেলিজেন্স ও অ্যাডভান্সড অ্যানালিটিক্স হাব' : 'Business Intelligence & Analytics Hub'}
              </h4>
              <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-semibold uppercase tracking-wider">
                Real-Time In-Memory
              </span>
            </div>
            <p className="text-[11px] text-muted-foreground mt-0.5">
              {language === 'bn' 
                ? 'Trading Details, Ratios, Assets/Liabilities, All Trends, Inventory & Banking কার্যক্রমের বিস্তারিত বিশ্লেষণ দেখুন' 
                : 'Deep dive into Trading Details, Ratios, Balance Trends, Inventory Dynamics & Banking Activities'}
            </p>
          </div>
        </div>
        <button
          onClick={() => navigate('/business-intelligence')}
          className="px-3.5 py-2 bg-primary text-primary-foreground text-[11px] font-semibold rounded-lg hover:opacity-90 transition-opacity flex items-center gap-1.5 shrink-0 whitespace-nowrap"
        >
          <span>{language === 'bn' ? 'অ্যানালিটিক্স ওপেন করুন' : 'Open Analytics'}</span>
          <ChevronRight className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Advanced Visual Analytics: Cash vs. Bank Balances & Top 5 Current Month Expenses */}
      {(showDashboardCashBank || showDashboardTopExpenses) && (
        <div className={cn(
          "grid gap-4",
          showDashboardCashBank && showDashboardTopExpenses ? "grid-cols-1 lg:grid-cols-2" : "grid-cols-1"
        )}>
          {/* Cash vs. Bank Balance Donut Chart */}
          {showDashboardCashBank && (
            <div className="bg-card border border-border p-4 transition-all flex flex-col justify-between shadow-xs">
              <div className="flex items-center justify-between border-b border-border/40 pb-2 mb-3">
                <div className="flex items-center gap-2">
                  <div className="p-1.5 bg-emerald-500/10 text-emerald-500 rounded">
                    <Landmark className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="text-xs font-mono uppercase font-bold text-foreground">
                      {language === 'bn' ? 'ক্যাশ বনাম ব্যাংক ব্যালেন্স' : 'Cash vs. Bank Balance'}
                    </h3>
                    <p className="text-[9px] text-gray-500 font-mono">
                      {language === 'bn' ? 'তরল তহবিলের রিয়েল-টাইম অনুপাত' : 'Real-time liquidity composition'}
                    </p>
                  </div>
                </div>
                <span className="text-[9px] bg-foreground/5 border border-border px-2 py-0.5 rounded text-gray-500 font-mono uppercase">
                  Liquidity
                </span>
              </div>

              <div className="h-[210px] w-full flex items-center justify-center">
                {cashBankData.length > 0 && cashBankData.some(d => d.value > 0) ? (
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={cashBankData}
                        cx="50%"
                        cy="50%"
                        innerRadius={55}
                        outerRadius={80}
                        paddingAngle={4}
                        dataKey="value"
                      >
                        {cashBankData.map((entry, index) => (
                          <Cell key={`cell-${index}`} fill={entry.color} />
                        ))}
                      </Pie>
                      <Tooltip
                        contentStyle={{
                          backgroundColor: theme === 'dark' ? '#141414' : '#ffffff',
                          border: `1px solid ${theme === 'dark' ? '#333' : '#e5e5e5'}`,
                          fontSize: '11px',
                          fontFamily: 'monospace'
                        }}
                        formatter={(val: any) => [`৳ ${formatNumber(val)}`, 'Balance']}
                      />
                      <Legend 
                        verticalAlign="bottom" 
                        iconType="circle"
                        formatter={(val: string) => <span className="text-[10px] font-mono text-gray-400">{val}</span>}
                      />
                    </PieChart>
                  </ResponsiveContainer>
                ) : (
                  <div className="text-center text-gray-500 font-mono p-4">
                    <Wallet className="w-8 h-8 mx-auto mb-1 opacity-40" />
                    <p className="text-[10px]">{language === 'bn' ? '৳০ নগদ ও ব্যাংক ব্যালেন্স' : '৳0 cash & bank balance'}</p>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2 pt-3 border-t border-border/40 mt-2">
                <div className="p-2 bg-emerald-500/5 border border-emerald-500/10 rounded flex flex-col">
                  <span className="text-[9px] font-mono uppercase text-emerald-600 dark:text-emerald-400 font-bold flex items-center gap-1">
                    <span className="w-2 h-2 rounded-full bg-emerald-500 inline-block" /> Cash in Hand
                  </span>
                  <span className="text-sm font-mono font-bold text-foreground mt-0.5">
                    ৳ {formatNumber(cashBankData.find(d => d.name === 'Cash in Hand')?.value || 0)}
                  </span>
                </div>
                <div className="p-2 bg-blue-500/5 border border-blue-500/10 rounded flex flex-col">
                  <span className="text-[9px] font-mono uppercase text-blue-600 dark:text-blue-400 font-bold flex items-center gap-1">
                    <span className="w-2 h-2 rounded-full bg-blue-500 inline-block" /> Bank Accounts
                  </span>
                  <span className="text-sm font-mono font-bold text-foreground mt-0.5">
                    ৳ {formatNumber(cashBankData.find(d => d.name === 'Bank Accounts')?.value || 0)}
                  </span>
                </div>
              </div>
            </div>
          )}

          {/* Top 5 Current Month Expenses Bar Chart */}
          {showDashboardTopExpenses && (
            <div className="bg-card border border-border p-4 transition-all flex flex-col justify-between shadow-xs">
              <div className="flex items-center justify-between border-b border-border/40 pb-2 mb-3">
                <div className="flex items-center gap-2">
                  <div className="p-1.5 bg-rose-500/10 text-rose-500 rounded">
                    <PieChartIcon className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="text-xs font-mono uppercase font-bold text-foreground">
                      {language === 'bn' ? 'শীর্ষ ৫টি ব্যয় খাত (চলতি মাস)' : 'Top 5 Expenses (Current Month)'}
                    </h3>
                    <p className="text-[9px] text-gray-500 font-mono">
                      {language === 'bn' ? 'সর্বোচ্চ খরচের প্রধান খাতসমূহ' : 'Highest operational overheads'}
                    </p>
                  </div>
                </div>
                <span className="text-[9px] bg-rose-500/10 border border-rose-500/20 text-rose-500 px-2 py-0.5 rounded font-mono uppercase font-bold">
                  Top 5
                </span>
              </div>

              <div className="h-[210px] w-full flex items-center justify-center">
                {topExpensesData.length > 0 ? (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={topExpensesData}
                      layout="vertical"
                      margin={{ top: 5, right: 30, left: 10, bottom: 5 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke={theme === 'dark' ? '#222' : '#f0f0f0'} />
                      <XAxis 
                        type="number" 
                        tickFormatter={(val) => `৳${formatNumber(val)}`}
                        fontSize={8} 
                        stroke="#666" 
                        axisLine={false} 
                        tickLine={false} 
                      />
                      <YAxis 
                        dataKey="name" 
                        type="category" 
                        width={120}
                        fontSize={9} 
                        stroke="#888" 
                        axisLine={false} 
                        tickLine={false} 
                        tickFormatter={(val: string) => val.length > 15 ? `${val.slice(0, 15)}...` : val}
                      />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: theme === 'dark' ? '#141414' : '#ffffff',
                          border: `1px solid ${theme === 'dark' ? '#333' : '#e5e5e5'}`,
                          fontSize: '11px',
                          fontFamily: 'monospace'
                        }}
                        formatter={(val: any) => [`৳ ${formatNumber(val)}`, 'Total Expense']}
                      />
                      <Bar dataKey="amount" fill="#f43f5e" radius={[0, 4, 4, 0]} barSize={16}>
                        {topExpensesData.map((_, index) => {
                          const colors = ['#e11d48', '#f43f5e', '#fb7185', '#fda4af', '#fecdd3'];
                          return <Cell key={`bar-${index}`} fill={colors[index % colors.length]} />;
                        })}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                ) : (
                  <div className="text-center text-gray-500 font-mono p-4">
                    <CreditCard className="w-8 h-8 mx-auto mb-1 opacity-40" />
                    <p className="text-[10px]">{language === 'bn' ? 'কোনো ব্যয়ের খাত পাওয়া যায়নি' : 'No expense heads recorded'}</p>
                  </div>
                )}
              </div>

              <div className="flex items-center justify-between text-[10px] font-mono pt-3 border-t border-border/40 mt-2 text-gray-500">
                <span>Total Top 5 Overheads</span>
                <span className="font-bold text-rose-500">
                  ৳ {formatNumber(topExpensesData.reduce((acc, curr) => acc + curr.amount, 0))}
                </span>
              </div>
            </div>
          )}
        </div>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className={cn(
          "bg-card border border-border p-2 transition-all",
          uiStyle === 'UI/UX 2' && "bg-blue-600 border-blue-700 text-white shadow-lg scale-[1.02] z-10"
        )}>
          <h3 className={cn(
            "text-[10px] font-mono uppercase mb-2 tracking-widest px-1 text-center border-b border-border/10 pb-1",
            uiStyle === 'UI/UX 2' ? "text-white/80" : "text-gray-500"
          )}>{t('dash.revenueTrajectory')}</h3>
          <div className="h-[150px] lg:h-[180px] w-full flex items-center justify-center">
            {stats.chartData.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={stats.chartData} margin={{ top: 5, right: 10, left: 60, bottom: 0 }}>
                  <defs>
                    <linearGradient id="colorValue" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor={uiStyle === 'UI/UX 2' ? '#fff' : theme === 'dark' ? '#ffffff' : '#000000'} stopOpacity={0.2}/>
                      <stop offset="95%" stopColor={uiStyle === 'UI/UX 2' ? '#fff' : theme === 'dark' ? '#ffffff' : '#000000'} stopOpacity={0}/>
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke={uiStyle === 'UI/UX 2' ? 'rgba(255,255,255,0.1)' : theme === 'dark' ? '#222' : '#e5e5e5'} vertical={false} />
                  <XAxis dataKey="name" stroke={uiStyle === 'UI/UX 2' ? 'rgba(255,255,255,0.6)' : "#666"} fontSize={8} tickLine={false} axisLine={false} />
                  <YAxis stroke={uiStyle === 'UI/UX 2' ? 'rgba(255,255,255,0.6)' : "#666"} fontSize={8} tickLine={false} axisLine={false} tickFormatter={(value) => formatNumber(value)} />
                  <Tooltip 
                    contentStyle={{ 
                      backgroundColor: uiStyle === 'UI/UX 2' ? '#fff' : theme === 'dark' ? '#141414' : '#ffffff', 
                      border: `1px solid ${uiStyle === 'UI/UX 2' ? '#fff' : theme === 'dark' ? '#333' : '#e5e5e5'}`, 
                      fontSize: '10px', 
                      fontFamily: 'monospace',
                      color: uiStyle === 'UI/UX 2' ? '#1e293b' : 'inherit'
                    }}
                    itemStyle={{ color: uiStyle === 'UI/UX 2' ? '#2563eb' : theme === 'dark' ? '#fff' : '#000' }}
                    formatter={(value: any) => [formatNumber(value), t('dash.revenue')]}
                  />
                  <Area type="monotone" dataKey="value" stroke={uiStyle === 'UI/UX 2' ? '#fff' : theme === 'dark' ? '#fff' : '#000'} fillOpacity={1} fill="url(#colorValue)" />
                </AreaChart>
              </ResponsiveContainer>
            ) : (
              <p className={cn("text-[10px] font-mono text-center px-3", uiStyle === 'UI/UX 2' ? "text-white/75" : "text-gray-500")}>
                {language === 'bn' ? 'নির্বাচিত সময়কালে কোনো লেনদেন নেই' : 'No transactions in period'}
              </p>
            )}
          </div>
        </div>

        <div className={cn(
          "bg-card border border-border p-2 transition-all",
          uiStyle === 'UI/UX 2' && "bg-emerald-600 border-emerald-700 text-white shadow-lg scale-[1.02] z-10"
        )}>
          <h3 className={cn(
            "text-[10px] font-mono uppercase mb-2 tracking-widest px-1 text-center border-b border-border/10 pb-1",
            uiStyle === 'UI/UX 2' ? "text-white/80" : "text-gray-500"
          )}>{t('dash.expenseDistribution')}</h3>
          <div className="h-[150px] lg:h-[180px] w-full flex items-center justify-center">
            {stats.chartData.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={stats.chartData} margin={{ top: 5, right: 10, left: 60, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke={uiStyle === 'UI/UX 2' ? 'rgba(255,255,255,0.1)' : theme === 'dark' ? '#222' : '#e5e5e5'} vertical={false} />
                  <XAxis dataKey="name" stroke={uiStyle === 'UI/UX 2' ? 'rgba(255,255,255,0.6)' : "#666"} fontSize={8} tickLine={false} axisLine={false} />
                  <YAxis stroke={uiStyle === 'UI/UX 2' ? 'rgba(255,255,255,0.6)' : "#666"} fontSize={8} tickLine={false} axisLine={false} tickFormatter={(value) => formatNumber(value)} />
                  <Tooltip 
                    contentStyle={{ 
                      backgroundColor: uiStyle === 'UI/UX 2' ? '#fff' : theme === 'dark' ? '#141414' : '#ffffff', 
                      border: `1px solid ${uiStyle === 'UI/UX 2' ? '#fff' : theme === 'dark' ? '#333' : '#e5e5e5'}`, 
                      fontSize: '10px', 
                      fontFamily: 'monospace',
                      color: uiStyle === 'UI/UX 2' ? '#1e293b' : 'inherit'
                    }}
                    itemStyle={{ color: uiStyle === 'UI/UX 2' ? '#059669' : theme === 'dark' ? '#fff' : '#000' }}
                    formatter={(value: any) => [formatNumber(value), t('dash.purchase')]}
                  />
                  <Bar dataKey="expense" fill={uiStyle === 'UI/UX 2' ? '#fff' : theme === 'dark' ? '#ffffff' : '#000000'} radius={[2, 2, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <p className={cn("text-[10px] font-mono text-center px-3", uiStyle === 'UI/UX 2' ? "text-white/75" : "text-gray-500")}>
                {language === 'bn' ? 'নির্বাচিত সময়কালে কোনো লেনদেন নেই' : 'No transactions in period'}
              </p>
            )}
          </div>
        </div>

        <div className={cn(
          "bg-card border border-border p-2 transition-all",
          uiStyle === 'UI/UX 2' && "bg-amber-600 border-amber-700 text-white shadow-lg scale-[1.02] z-10"
        )}>
          <h3 className={cn(
            "text-[10px] font-mono uppercase mb-2 tracking-widest px-1 text-center border-b border-border/10 pb-1",
            uiStyle === 'UI/UX 2' ? "text-white/80" : "text-gray-500"
          )}>{t('dash.netProfitMargin')}</h3>
          <div className="h-[150px] lg:h-[180px] w-full flex items-center justify-center">
            {stats.chartData.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={stats.chartData} margin={{ top: 5, right: 10, left: 60, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke={uiStyle === 'UI/UX 2' ? 'rgba(255,255,255,0.1)' : theme === 'dark' ? '#222' : '#e5e5e5'} vertical={false} />
                  <XAxis dataKey="name" stroke={uiStyle === 'UI/UX 2' ? 'rgba(255,255,255,0.6)' : "#666"} fontSize={8} tickLine={false} axisLine={false} />
                  <YAxis stroke={uiStyle === 'UI/UX 2' ? 'rgba(255,255,255,0.6)' : "#666"} fontSize={8} tickLine={false} axisLine={false} tickFormatter={(value) => formatNumber(value)} />
                  <Tooltip 
                    contentStyle={{ 
                      backgroundColor: uiStyle === 'UI/UX 2' ? '#fff' : theme === 'dark' ? '#141414' : '#ffffff', 
                      border: `1px solid ${uiStyle === 'UI/UX 2' ? '#fff' : theme === 'dark' ? '#333' : '#e5e5e5'}`, 
                      fontSize: '10px', 
                      fontFamily: 'monospace',
                      color: uiStyle === 'UI/UX 2' ? '#1e293b' : 'inherit'
                    }}
                    itemStyle={{ color: uiStyle === 'UI/UX 2' ? '#d97706' : theme === 'dark' ? '#fff' : '#000' }}
                    formatter={(value: any) => [formatNumber(value), t('dash.profit')]}
                  />
                  <Line type="monotone" dataKey="profit" stroke={uiStyle === 'UI/UX 2' ? '#fff' : "#10b981"} strokeWidth={2} dot={false} />
                </LineChart>
              </ResponsiveContainer>
            ) : (
              <p className={cn("text-[10px] font-mono text-center px-3", uiStyle === 'UI/UX 2' ? "text-white/75" : "text-gray-500")}>
                {language === 'bn' ? 'নির্বাচিত সময়কালে কোনো লেনদেন নেই' : 'No transactions in period'}
              </p>
            )}
          </div>
        </div>

        <div className={cn(
          "bg-card border border-border p-2 transition-all",
          uiStyle === 'UI/UX 2' && "bg-rose-600 border-rose-700 text-white shadow-lg scale-[1.02] z-10"
        )}>
          <h3 className={cn(
            "text-[10px] font-mono uppercase mb-2 tracking-widest px-1 text-center border-b border-border/10 pb-1",
            uiStyle === 'UI/UX 2' ? "text-white/80" : "text-gray-500"
          )}>{t('dash.cashFlowProjection')}</h3>
          <div className="h-[150px] lg:h-[180px] w-full flex items-center justify-center">
            {stats.chartData.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={stats.chartData} margin={{ top: 5, right: 10, left: 60, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke={uiStyle === 'UI/UX 2' ? 'rgba(255,255,255,0.1)' : theme === 'dark' ? '#222' : '#e5e5e5'} vertical={false} />
                  <XAxis dataKey="name" stroke={uiStyle === 'UI/UX 2' ? 'rgba(255,255,255,0.6)' : "#666"} fontSize={8} tickLine={false} axisLine={false} />
                  <YAxis stroke={uiStyle === 'UI/UX 2' ? 'rgba(255,255,255,0.6)' : "#666"} fontSize={8} tickLine={false} axisLine={false} tickFormatter={(value) => formatNumber(value)} />
                  <Tooltip 
                    contentStyle={{ 
                      backgroundColor: uiStyle === 'UI/UX 2' ? '#fff' : theme === 'dark' ? '#141414' : '#ffffff', 
                      border: `1px solid ${uiStyle === 'UI/UX 2' ? '#fff' : theme === 'dark' ? '#333' : '#e5e5e5'}`, 
                      fontSize: '10px', 
                      fontFamily: 'monospace',
                      color: uiStyle === 'UI/UX 2' ? '#1e293b' : 'inherit'
                    }}
                    itemStyle={{ color: uiStyle === 'UI/UX 2' ? '#e11d48' : theme === 'dark' ? '#fff' : '#000' }}
                    formatter={(value: any) => [formatNumber(value), 'Cash Flow']}
                  />
                  <Area type="monotone" dataKey="value" stroke={uiStyle === 'UI/UX 2' ? '#fff' : "#3b82f6"} fill={uiStyle === 'UI/UX 2' ? '#fff' : "#3b82f6"} fillOpacity={0.1} />
                </AreaChart>
              </ResponsiveContainer>
            ) : (
              <p className={cn("text-[10px] font-mono text-center px-3", uiStyle === 'UI/UX 2' ? "text-white/75" : "text-gray-500")}>
                {language === 'bn' ? 'নির্বাচিত সময়কালে কোনো লেনদেন নেই' : 'No transactions in period'}
              </p>
            )}
          </div>
        </div>
      </div>

      <div className="bg-card border border-border overflow-hidden">
        <div className="px-4 py-3 border-b border-border flex justify-between items-center">
          <h3 className="text-[11px] font-mono text-gray-500 uppercase tracking-widest">{t('dash.recentTransactions')}</h3>
          <button 
            onClick={() => navigate('/reports/daybook')}
            className="text-[10px] font-mono text-gray-400 hover:text-foreground uppercase"
          >
            {t('dash.viewDaybook')}
          </button>
        </div>
        <div className="block sm:hidden divide-y divide-border/50">
          {recentVouchers.map((v) => (
            <div 
              key={v.id} 
              className="p-4 space-y-2 hover:bg-foreground/5 transition-colors cursor-pointer"
              onClick={() => navigate(`/reports/daybook`)}
            >
              <div className="flex justify-between items-start">
                <span className="text-[10px] text-gray-500 uppercase">{formatDate(v.v_date)}</span>
                <span className="text-[10px] font-bold text-emerald-500 uppercase">{v.v_type}</span>
              </div>
              <div className="flex justify-between items-end">
                <div className="flex flex-col">
                  <span className="text-xs font-bold text-foreground">
                    {v.party_ledger_name || v.ledger_name || v.ledgers || (['Sales', 'Purchase'].includes(v.particulars) ? '' : v.particulars) || v.v_type}
                  </span>
                  {v.item_names && (
                    <span className="text-[9px] text-muted-foreground uppercase tracking-widest">{v.item_names}</span>
                  )}
                </div>
                <span className="text-sm font-bold text-foreground">৳ {formatNumber(v.total_amount)}</span>
              </div>
            </div>
          ))}
          {recentVouchers.length === 0 && !loading && (
            <EmptyState
              variant="vouchers"
              size="sm"
              title={t('dash.noRecentTransactions')}
              action={{
                label: t('nav.voucherEntry') || 'New Voucher',
                onClick: () => navigate('/vouchers')
              }}
            />
          )}
        </div>

        <div className="hidden sm:block overflow-x-auto no-scrollbar">
          <table className="w-full text-left font-mono text-xs min-w-[600px] sm:min-w-0">
            <thead>
              <tr className="border-b border-border text-gray-500 uppercase">
                <th className="px-4 py-3 font-medium align-middle">{t('common.date')}</th>
                <th className="px-4 py-3 font-medium align-middle">{t('common.particulars')}</th>
                <th className="px-4 py-3 font-medium align-middle">{t('common.type')}</th>
                <th className="px-4 py-3 font-medium text-right align-middle">{t('common.amount')}</th>
              </tr>
            </thead>
            <tbody className="text-foreground/80">
              {recentVouchers.map((v) => (
                <tr 
                  key={v.id} 
                  className="border-b border-border/50 hover:bg-foreground/5 transition-colors cursor-pointer"
                  onClick={() => navigate(`/reports/daybook`)}
                >
                  <td className="px-4 py-3 align-middle whitespace-nowrap tabular-nums">{formatDate(v.v_date)}</td>
                  <td className="px-4 py-3 align-middle">
                    <div className="flex flex-col justify-center">
                      <span className="text-foreground font-bold">
                        {v.party_ledger_name || v.ledger_name || v.ledgers || (['Sales', 'Purchase'].includes(v.particulars) ? '' : v.particulars) || v.v_type}
                      </span>
                      {v.item_names && (
                        <span className="text-[9px] text-muted-foreground uppercase tracking-widest">{v.item_names}</span>
                      )}
                    </div>
                  </td>
                  <td className="px-4 py-3 align-middle whitespace-nowrap">{v.v_type}</td>
                  <td className="px-4 py-3 text-right align-middle whitespace-nowrap font-mono tabular-nums font-semibold">৳ {formatNumber(v.total_amount)}</td>
                </tr>
              ))}
              {recentVouchers.length === 0 && !loading && (
                <EmptyState
                  variant="vouchers"
                  size="sm"
                  colSpan={4}
                  title={t('dash.noRecentTransactions')}
                  action={{
                    label: t('nav.voucherEntry') || 'New Voucher',
                    onClick: () => navigate('/vouchers')
                  }}
                />
              )}
              {loading && (
                <tr>
                  <td colSpan={4} className="px-4 py-10 text-center">
                    <Loader2 className="w-5 h-5 animate-spin mx-auto text-gray-600" />
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  </div>
);
}

