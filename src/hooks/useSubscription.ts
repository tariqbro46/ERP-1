import React from 'react';
import { useAuth } from '../contexts/AuthContext';
import { useSettings } from '../contexts/SettingsContext';
import { useNotification } from '../contexts/NotificationContext';
import { AVAILABLE_FEATURES } from '../constants/features';

export function useSubscription() {
  const { company } = useAuth();
  const { subscriptionPlans } = useSettings();
  const settings = useSettings();
  const { showNotification } = useNotification();

    const activePlan = subscriptionPlans.find(p => p.id === company?.planId);
  
    const checkLimit = React.useCallback((type: 'vouchers' | 'items' | 'ledgers' | 'users' | 'godowns' | 'employees' | 'units' | 'multiCurrency' | 'rolePermissions', currentCount?: number) => {
      // 1. Check Custom Limits first (Extra Features & Custom Limits)
      const customLimit = (company?.customLimits as any)?.[type];
      
      if (type === 'multiCurrency') {
        const isEnabled = customLimit ?? activePlan?.limits?.multiCurrency;
        if (!isEnabled) {
          showNotification('Multi-Currency is not available in your current plan. Please upgrade.', 'error');
          return false;
        }
        return true;
      }

      if (type === 'rolePermissions') {
        const isEnabled = customLimit ?? activePlan?.limits?.rolePermissions;
        if (!isEnabled) {
          showNotification('Role-based permissions are not available in your current plan. Please upgrade.', 'error');
          return false;
        }
        return true;
      }

      // For numeric limits
      const rawLimit = customLimit ?? (activePlan?.limits as any)?.[type];
      if (rawLimit === undefined || rawLimit === null) return true;

      const limit = Number(rawLimit);
      if (Number.isNaN(limit) || limit === -1) return true;
      if (limit <= 0) {
        const limitSource = customLimit !== undefined ? 'custom limit' : 'current plan';
        showNotification(`Limit reached: Your ${limitSource} allows up to ${limit} ${type}. Please upgrade your plan.`, 'error');
        return false;
      }

      if (currentCount !== undefined && currentCount >= limit) {
        const limitSource = customLimit !== undefined ? 'custom limit' : 'current plan';
        showNotification(`Limit reached: Your ${limitSource} allows up to ${limit} ${type}. Please upgrade your plan.`, 'error');
        return false;
      }

      return true;
    }, [company, activePlan, showNotification]);

    const isUnlimitedLimit = React.useCallback((type: 'vouchers' | 'items' | 'ledgers' | 'users' | 'godowns' | 'employees' | 'units' | 'storageMb') => {
      const customLimit = (company?.customLimits as any)?.[type];
      const rawLimit = customLimit ?? (activePlan?.limits as any)?.[type];
      if (rawLimit === undefined || rawLimit === null) return true;
      const limit = Number(rawLimit);
      return Number.isNaN(limit) || limit === -1;
    }, [company, activePlan]);

    const resolvedLimits = React.useMemo(() => {
      const resolveNum = (key: 'vouchers' | 'items' | 'ledgers' | 'users' | 'godowns' | 'employees' | 'storageMb'): number => {
        const customLimit = (company?.customLimits as any)?.[key];
        const planLimit = (activePlan?.limits as any)?.[key];
        const raw = customLimit ?? planLimit;
        if (raw === undefined || raw === null || Number.isNaN(Number(raw))) return -1;
        return Number(raw);
      };
      return {
        vouchers: resolveNum('vouchers'),
        items: resolveNum('items'),
        ledgers: resolveNum('ledgers'),
        users: resolveNum('users'),
        godowns: resolveNum('godowns'),
        employees: resolveNum('employees'),
        // Display-only: intentionally NOT enforced in checkLimit()
        storageMb: resolveNum('storageMb'),
        multiCurrency: Boolean(company?.customLimits?.multiCurrency ?? activePlan?.limits?.multiCurrency),
        rolePermissions: Boolean(company?.customLimits?.rolePermissions ?? activePlan?.limits?.rolePermissions),
      };
    }, [company?.customLimits, activePlan?.limits]);

    const storageMbLimit = resolvedLimits.storageMb;

    const isFeatureEnabled = React.useCallback((featureId: string) => {
      // 0. Check settings toggles first for advanced modules
      const { 
        enableTax, 
        enableCRM, 
        enableSupplyChain, 
        enableInventory, 
        enableDataExport, 
        enableAI,
        appFeatures
      } = settings;
  
      const settingsMap: Record<string, boolean> = {
        enableTax,
        enableCRM,
        enableSupplyChain,
        enableInventory,
        enableDataExport,
        enableAI
      };
  
      if (settingsMap[featureId] === false) return false;
      if (settingsMap[featureId] === true) return true;
  
      // Check extra features first
      if (company?.extraFeatures?.includes(featureId)) return true;
      
      if (!activePlan) return true;
  
      const planFeatures = activePlan.features || [];
      
      // 1. Direct match (e.g., 'pay' or 'pay_masters')
      if (planFeatures.includes(featureId)) return true;

      const dynamicFeatures = (appFeatures && appFeatures.length > 0)
        ? appFeatures.flatMap(cat => cat.features || [])
        : [];
      const mergedFeaturesMap = new Map<string, { id: string; subscriptionFeatureId?: string }>();
      AVAILABLE_FEATURES.forEach(f => mergedFeaturesMap.set(f.id, f));
      dynamicFeatures.forEach(f => mergedFeaturesMap.set(f.id, f));
      const allFeatures = Array.from(mergedFeaturesMap.values());
      
      // 2. If featureId is a broad ID (like 'pay'), check if any granular ID that maps to this broad ID is enabled in the plan
      const granularIdsForBroadId = allFeatures
        .filter(f => f.subscriptionFeatureId === featureId)
        .map(f => f.id);
        
      if (granularIdsForBroadId.some(gid => planFeatures.includes(gid))) return true;
  
      // 3. If featureId is a granular ID (like 'pay_masters'), check if its broad ID ('pay') is enabled in the plan
      const featureProfile = allFeatures.find(f => f.id === featureId);
      if (featureProfile?.subscriptionFeatureId && planFeatures.includes(featureProfile.subscriptionFeatureId)) return true;
  
      // 4. Special case: If it's a Gold or Platinum plan, grant broad access to major modules
      // using both broad module IDs and granular IDs mapped in src/constants/features.ts
      if (activePlan.tier >= 3) {
        const goldBroadModuleIds = ['pay', 'ord', 'mac', 'adv_reports', 'insights'];
        const goldGranularFallbackIds = [
          'pay_masters', 'pay_transactions', 'pay_reports',
          'ord_create', 'ord_process', 'ord_reports',
          'mac_manage', 'mac_production',
          'ana_ratio', 'ana_cashflow', 'ana_ageing', 'ana_insights',
        ];
        if (goldBroadModuleIds.includes(featureId) || goldGranularFallbackIds.includes(featureId)) {
          return true;
        }
        if (featureProfile?.subscriptionFeatureId && goldBroadModuleIds.includes(featureProfile.subscriptionFeatureId)) {
          return true;
        }
        if (granularIdsForBroadId.some(gid => goldGranularFallbackIds.includes(gid))) {
          return true;
        }
      }
  
      return false;
    }, [settings, company, activePlan]);
  
    return React.useMemo(() => ({
      activePlan,
      checkLimit,
      isUnlimitedLimit,
      isFeatureEnabled,
      limits: activePlan?.limits,
      resolvedLimits,
      storageMbLimit,
    }), [activePlan, checkLimit, isUnlimitedLimit, isFeatureEnabled, resolvedLimits, storageMbLimit]);
  }
