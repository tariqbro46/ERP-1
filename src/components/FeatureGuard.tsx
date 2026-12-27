import React from 'react';
import { useAuth } from '../contexts/AuthContext';
import { useLanguage } from '../contexts/LanguageContext';
import { useSubscription } from '../hooks/useSubscription';
import { ShieldAlert, ArrowRight, RefreshCw, LogOut, Lock, Building2, Loader2 } from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';

interface FeatureGuardProps {
  feature?: string;
  permission?: string;
  children: React.ReactNode;
  fallback?: React.ReactNode;
}

export const FeatureGuard: React.FC<FeatureGuardProps> = ({ feature, permission, children, fallback }) => {
  const { company, user, loading, isSuperAdmin, hasPermission, logout } = useAuth();
  const { t, language } = useLanguage();
  const { isFeatureEnabled, activePlan } = useSubscription();
  const location = useLocation();
  const isBn = language === 'bn';

  // Super admins have access to everything
  if (isSuperAdmin) {
    return <>{children}</>;
  }

  if (!company) {
    if (loading) {
      return (
        <div className="min-h-[55vh] flex items-center justify-center p-6">
          <div className="flex items-center gap-3 px-5 py-3.5 rounded-xl border border-border bg-card shadow-sm">
            <Loader2 className="w-4 h-4 animate-spin text-primary" />
            <span className="text-xs font-medium text-muted-foreground">
              {t('common.loading')}
            </span>
          </div>
        </div>
      );
    }

    return (
      <div className="min-h-[55vh] flex items-center justify-center p-6">
        <div className="p-8 sm:p-10 text-center space-y-5 bg-card border border-border rounded-xl shadow-sm max-w-md w-full">
          <div className="w-12 h-12 bg-amber-500/10 border border-amber-500/20 rounded-xl flex items-center justify-center mx-auto">
            <Building2 className="w-6 h-6 text-amber-600 dark:text-amber-400" />
          </div>
          <div className="space-y-2">
            <h3 className="text-base sm:text-lg font-bold tracking-tight text-foreground">
              {isBn ? 'কোম্পানির তথ্য লোড করা যায়নি' : 'Company Data Unavailable'}
            </h3>
            <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
              {isBn
                ? 'অনুমতির সমস্যা, নেটওয়ার্ক বিচ্ছিন্নতা অথবা কোটা সীমার কারণে আপনার কোম্পানির তথ্য পাওয়া যায়নি। আবার চেষ্টা করুন অথবা অ্যাডমিনের সাথে যোগাযোগ করুন।'
                : 'Unable to load your company workspace due to permissions, connectivity, or quota cooldown. Please retry or contact your administrator.'}
            </p>
            {user?.companyId && (
              <p className="text-[11px] font-mono text-muted-foreground pt-1">
                {user.companyId}
              </p>
            )}
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex items-center gap-2 px-4 py-2 bg-primary text-primary-foreground text-xs font-semibold rounded-lg hover:bg-primary/90 transition-colors cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>{isBn ? 'আবার চেষ্টা করুন' : 'Retry'}</span>
            </button>
            <button
              type="button"
              onClick={() => logout()}
              className="inline-flex items-center gap-2 px-4 py-2 border border-border bg-background hover:bg-muted text-xs font-semibold text-rose-600 dark:text-rose-400 rounded-lg transition-colors cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>{t('common.logout')}</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  // 1. Check Role-based permissions first (show clear restricted state instead of blank screen)
  if (permission && !hasPermission(permission)) {
    const isOnDashboard = location.pathname === '/dashboard' || location.pathname === '/';
    return (
      <div className="min-h-[55vh] flex items-center justify-center p-6">
        <div className="p-8 sm:p-10 text-center space-y-5 bg-card border border-border rounded-xl shadow-sm max-w-md w-full">
          <div className="w-12 h-12 bg-rose-500/10 border border-rose-500/20 rounded-xl flex items-center justify-center mx-auto">
            <Lock className="w-6 h-6 text-rose-600 dark:text-rose-400" />
          </div>
          <div className="space-y-2">
            <h3 className="text-base sm:text-lg font-bold tracking-tight text-foreground">
              {isBn ? 'এই পেজে প্রবেশের অনুমতি নেই' : 'Access Restricted'}
            </h3>
            <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
              {isBn
                ? `আপনার বর্তমান রোলের (${user?.role || 'Staff'}) জন্য এই মডিউলটির অনুমতি সক্রিয় নেই। অনুমতির জন্য কোম্পানি অ্যাডমিনের সাথে যোগাযোগ করুন।`
                : `Your current role (${user?.role || 'Staff'}) does not have permission to view this module. Please ask your company administrator to enable access.`}
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
            {!isOnDashboard ? (
              <Link
                to="/dashboard"
                className="inline-flex items-center gap-2 px-4 py-2 bg-primary text-primary-foreground text-xs font-semibold rounded-lg hover:bg-primary/90 transition-colors"
              >
                <span>{isBn ? 'ড্যাশবোর্ডে ফিরে যান' : 'Back to Dashboard'}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            ) : (
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="inline-flex items-center gap-2 px-4 py-2 bg-primary text-primary-foreground text-xs font-semibold rounded-lg hover:bg-primary/90 transition-colors cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>{isBn ? 'রিফ্রেশ করুন' : 'Refresh'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => logout()}
              className="inline-flex items-center gap-2 px-4 py-2 border border-border bg-background hover:bg-muted text-xs font-semibold text-rose-600 dark:text-rose-400 rounded-lg transition-colors cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>{t('common.logout')}</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  // 2. Check Subscription Feature (NUDGE if not subscribed but has permission)
  const isSubscribed = !feature || isFeatureEnabled(feature);

  if (isSubscribed) {
    return <>{children}</>;
  }

  // If they have the role permission but NOT the subscription, show the blurred/upgrade UI
  if (fallback) {
    return <>{fallback}</>;
  }

  return (
    <div className="min-h-[55vh] flex items-center justify-center p-6">
      <div className="p-8 sm:p-10 text-center space-y-5 bg-card border border-border rounded-xl shadow-sm max-w-md w-full">
        <div className="w-12 h-12 bg-primary/10 border border-primary/20 rounded-xl flex items-center justify-center mx-auto">
          <ShieldAlert className="w-6 h-6 text-primary" />
        </div>
        <div className="space-y-2">
          <h3 className="text-base sm:text-lg font-bold tracking-tight text-foreground">
            {t('featureGuard.title')}
          </h3>
          <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
            {t('featureGuard.desc', { plan: activePlan?.name || t('featureGuard.defaultPlan') })}
          </p>
        </div>
        <div className="pt-1">
          <Link
            to="/subscription"
            className="inline-flex items-center gap-2 px-5 py-2.5 bg-primary text-primary-foreground text-xs font-semibold rounded-lg hover:bg-primary/90 transition-colors"
          >
            <span>{t('featureGuard.viewOptionsBtn')}</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      </div>
    </div>
  );
};
