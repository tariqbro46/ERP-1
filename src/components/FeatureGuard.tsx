import React from 'react';
import { useAuth } from '../contexts/AuthContext';
import { useLanguage } from '../contexts/LanguageContext';
import { useSubscription } from '../hooks/useSubscription';
import { ShieldAlert, ArrowRight } from 'lucide-react';
import { Link } from 'react-router-dom';

interface FeatureGuardProps {
  feature?: string;
  permission?: string;
  children: React.ReactNode;
  fallback?: React.ReactNode;
}

export const FeatureGuard: React.FC<FeatureGuardProps> = ({ feature, permission, children, fallback }) => {
  const { company, isSuperAdmin, hasPermission } = useAuth();
  const { t } = useLanguage();
  const { isFeatureEnabled, activePlan } = useSubscription();

  // Super admins have access to everything
  if (isSuperAdmin) {
    return <>{children}</>;
  }

  if (!company) {
    return null;
  }

  // 1. Check Role-based permissions first (HIDE if no permission)
  if (permission && !hasPermission(permission)) {
    return null;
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
