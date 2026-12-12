import React from 'react';
import { motion } from 'motion/react';
import { Lock, CreditCard, Mail, LogOut } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useLanguage } from '../contexts/LanguageContext';

export default function SubscriptionRequired() {
  const { logout, company } = useAuth();
  const { t } = useLanguage();
  const supportEmail = 'sapientman46@gmail.com';

  return (
    <div className="min-h-screen bg-background text-foreground flex items-center justify-center p-4">
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        className="max-w-md w-full bg-card border border-border rounded-xl shadow-sm p-7 sm:p-8 text-center space-y-6"
      >
        <div className="w-14 h-14 bg-rose-500/10 border border-rose-500/20 rounded-xl flex items-center justify-center mx-auto">
          <Lock className="w-7 h-7 text-rose-600 dark:text-rose-400" />
        </div>

        <div className="space-y-2">
          <h1 className="text-xl font-bold text-foreground tracking-tight">
            {t('subscriptionGate.title')}
          </h1>
          <p className="text-sm text-muted-foreground leading-relaxed">
            {t('subscriptionGate.desc', { company: company?.name || 'Workspace' })}
          </p>
        </div>

        <div className="bg-muted/40 border border-border rounded-xl p-4 text-left space-y-3">
          <div className="flex items-start gap-3">
            <CreditCard className="w-4 h-4 text-primary mt-0.5 shrink-0" />
            <div>
              <p className="text-xs font-semibold text-foreground">
                {t('subscriptionGate.renewTitle')}
              </p>
              <p className="text-xs text-muted-foreground mt-0.5 leading-relaxed">
                {t('subscriptionGate.renewDesc')}
              </p>
            </div>
          </div>
          <div className="flex items-start gap-3">
            <Mail className="w-4 h-4 text-primary mt-0.5 shrink-0" />
            <div>
              <p className="text-xs font-semibold text-foreground">
                {t('subscriptionGate.supportTitle')}
              </p>
              <p className="text-xs text-muted-foreground mt-0.5 leading-relaxed">
                {t('subscriptionGate.supportDesc', { email: supportEmail })}
              </p>
            </div>
          </div>
        </div>

        <div className="pt-2 flex flex-col gap-2.5">
          <a
            href={`mailto:${supportEmail}`}
            className="w-full py-2.5 px-4 bg-primary text-primary-foreground rounded-lg text-xs font-semibold hover:bg-primary/90 transition-colors inline-flex items-center justify-center"
          >
            {t('subscriptionGate.contactBtn')}
          </a>
          <button
            type="button"
            onClick={logout}
            className="w-full py-2.5 px-4 bg-muted border border-border text-foreground rounded-lg text-xs font-semibold hover:bg-muted/80 transition-colors flex items-center justify-center gap-2 cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            <span>{t('subscriptionGate.signOutBtn')}</span>
          </button>
        </div>
      </motion.div>
    </div>
  );
}
