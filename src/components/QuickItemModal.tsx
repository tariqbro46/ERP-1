import React, { useState, useEffect, useCallback } from 'react';
import { Save, Loader2, Package } from 'lucide-react';
import { deduplicateByName, erpService } from '../services/erpService';
import { useAuth } from '../contexts/AuthContext';
import { useNotification } from '../contexts/NotificationContext';
import { useCacheSync } from '../hooks/useCacheSync';
import { EnterpriseModal } from './ui/EnterpriseModal';

interface QuickItemModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (item: any) => void;
}

interface CategoryOption {
  id?: string;
  name: string;
}

function buildCategoryOptions(stockCats: any[] = [], items: any[] = []): CategoryOption[] {
  const byName = new Map<string, CategoryOption>();
  for (const sc of stockCats) {
    const rawName = String(sc?.name || '').trim();
    if (!rawName) continue;
    const key = rawName.toLowerCase();
    if (!byName.has(key)) {
      byName.set(key, { id: sc.id, name: rawName });
    }
  }
  for (const it of items) {
    const rawName = String(it?.category || '').trim();
    if (!rawName) continue;
    const key = rawName.toLowerCase();
    if (!byName.has(key)) {
      byName.set(key, { id: it.category_id || undefined, name: rawName });
    }
  }
  if (!byName.has('general items')) {
    byName.set('general items', { name: 'General Items' });
  }
  return Array.from(byName.values()).sort((a, b) => a.name.localeCompare(b.name));
}

export function QuickItemModal({ isOpen, onClose, onSuccess }: QuickItemModalProps) {
  const { user } = useAuth();
  const { showNotification } = useNotification();
  const [loading, setLoading] = useState(false);
  const [units, setUnits] = useState<any[]>([]);
  const [categoryOptions, setCategoryOptions] = useState<CategoryOption[]>([{ name: 'General Items' }]);
  const [showNewCategory, setShowNewCategory] = useState(false);
  const [formData, setFormData] = useState({
    name: '',
    category: 'General Items',
    category_id: '',
    unit_id: '',
    opening_qty: 0,
    opening_rate: 0,
    newCategoryName: ''
  });

  useEffect(() => {
    if (isOpen) {
      fetchData();
    }
  }, [isOpen, user?.companyId]);

  const syncFromCache = useCallback(() => {
    if (!user?.companyId) return;
    const uSnap = erpService.getCachedCollectionSnapshot('units', user.companyId);
    const scSnap = erpService.getCachedCollectionSnapshot('stock_categories', user.companyId);
    const iSnap = erpService.getCachedCollectionSnapshot('items', user.companyId);

    if (uSnap && uSnap.length > 0) {
      const uniqueUnits = deduplicateByName(uSnap);
      setUnits(uniqueUnits);
      setFormData(prev => {
        if (prev.unit_id && uniqueUnits.some((u: any) => u.id === prev.unit_id)) return prev;
        const pcs = uniqueUnits.find((u: any) => String(u.name || '').trim().toLowerCase() === 'pcs');
        return { ...prev, unit_id: pcs?.id || uniqueUnits[0]?.id || '' };
      });
    }
    if (scSnap || iSnap) {
      setCategoryOptions(buildCategoryOptions(scSnap || [], iSnap || []));
    }
  }, [user?.companyId]);

  useCacheSync(user?.companyId, ['units', 'stock_categories', 'items'], syncFromCache);

  async function fetchData() {
    if (!user?.companyId) return;
    try {
      const [uData, scData, iData] = await Promise.all([
        erpService.getUnits(user.companyId),
        erpService.getStockCategories(user.companyId),
        erpService.getItems(user.companyId)
      ]);
      if (uData && uData.length > 0) {
        const uniqueUnits = deduplicateByName(uData);
        setUnits(uniqueUnits);
        const pcs = uniqueUnits.find((u: any) => String(u.name || '').trim().toLowerCase() === 'pcs');
        setFormData(prev => ({
          ...prev,
          unit_id: prev.unit_id && uniqueUnits.some((u: any) => u.id === prev.unit_id) ? prev.unit_id : (pcs?.id || uniqueUnits[0]?.id || '')
        }));
      }

      setCategoryOptions(buildCategoryOptions(scData || [], iData || []));
    } catch (err) {
      console.error('Error fetching quick item data:', err);
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.name || !formData.unit_id || !user?.companyId) return;

    setLoading(true);
    try {
      const selectedUnit = units.find(u => u.id === formData.unit_id);
      let resolvedCategory = formData.category || 'General Items';
      let resolvedCategoryId = formData.category_id || '';

      if (showNewCategory) {
        const trimmedName = formData.newCategoryName.trim();
        if (!trimmedName) {
          setLoading(false);
          return;
        }
        const existingCat = categoryOptions.find(
          c => c.name.toLowerCase() === trimmedName.toLowerCase() && Boolean(c.id)
        );
        if (existingCat && existingCat.id) {
          resolvedCategory = existingCat.name;
          resolvedCategoryId = existingCat.id;
        } else {
          const createdCat = await erpService.createStockCategory(user.companyId, { name: trimmedName });
          resolvedCategory = createdCat?.name || trimmedName;
          resolvedCategoryId = createdCat?.id || '';
          setCategoryOptions(prev => buildCategoryOptions([...prev, { id: resolvedCategoryId, name: resolvedCategory }], []));
        }
      } else {
        const matchedCat = categoryOptions.find(
          c => c.name.toLowerCase() === resolvedCategory.toLowerCase()
        );
        if (matchedCat) {
          resolvedCategory = matchedCat.name;
          resolvedCategoryId = matchedCat.id || '';
        }
      }

      const payload: any = {
        name: formData.name,
        category: resolvedCategory,
        ...(resolvedCategoryId ? { category_id: resolvedCategoryId } : {}),
        unit_id: formData.unit_id,
        unit_name: selectedUnit?.name || 'pcs',
        opening_qty: formData.opening_qty,
        opening_rate: formData.opening_rate
      };

      const newItem = await erpService.createItem(user.companyId, payload);
      onSuccess(newItem);
      showNotification('Item created successfully!', 'success');
      onClose();
      const pcs = units.find((u: any) => (u.name || '').toLowerCase() === 'pcs');
      setFormData({
        name: '',
        category: 'General Items',
        category_id: '',
        unit_id: pcs?.id || units[0]?.id || '',
        opening_qty: 0,
        opening_rate: 0,
        newCategoryName: ''
      });
      setShowNewCategory(false);
    } catch (err) {
      console.error('Error creating quick item:', err);
      showNotification('Failed to create item.', 'error');
    } finally {
      setLoading(false);
    }
  };

  return (
    <EnterpriseModal
      isOpen={isOpen}
      onClose={onClose}
      size="lg"
      icon={<Package className="w-4 h-4" />}
      title="Quick Item Creation"
      subtitle="Add a stock item directly without leaving your current voucher or workflow."
    >
      <form onSubmit={handleSubmit} className="space-y-5">
        <div className="space-y-2">
          <label className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider block">
            Item Name
          </label>
          <input
            autoFocus
            type="text"
            required
            value={formData.name}
            onChange={e => setFormData({ ...formData, name: e.target.value })}
            className="w-full bg-background border border-border rounded-lg text-foreground px-3.5 py-2.5 text-sm outline-none focus:border-primary transition-colors"
            placeholder="e.g. Samsung Galaxy S21"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-2">
            <div className="flex justify-between items-center">
              <label className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider block">
                Category
              </label>
              <button
                type="button"
                onClick={() => setShowNewCategory(!showNewCategory)}
                className="text-[10px] text-primary hover:underline font-bold uppercase cursor-pointer"
              >
                {showNewCategory ? 'Select Existing' : '+ New Category'}
              </button>
            </div>
            {showNewCategory ? (
              <input
                type="text"
                required
                value={formData.newCategoryName}
                onChange={e => setFormData({ ...formData, newCategoryName: e.target.value })}
                className="w-full bg-background border border-border rounded-lg text-foreground px-3.5 py-2.5 text-sm outline-none focus:border-primary transition-colors"
                placeholder="New Category..."
              />
            ) : (
              <select
                value={formData.category}
                onChange={e => {
                  const selectedName = e.target.value;
                  const matched = categoryOptions.find(c => c.name === selectedName);
                  setFormData({
                    ...formData,
                    category: selectedName,
                    category_id: matched?.id || ''
                  });
                }}
                className="w-full bg-background border border-border rounded-lg text-foreground px-3.5 py-2.5 text-sm outline-none focus:border-primary transition-colors"
              >
                {categoryOptions.map(c => (
                  <option key={c.id || c.name} value={c.name}>{c.name}</option>
                ))}
              </select>
            )}
          </div>
          <div className="space-y-2">
            <label className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider block">
              Unit
            </label>
            <select
              required
              value={formData.unit_id}
              onChange={e => setFormData({ ...formData, unit_id: e.target.value })}
              className="w-full bg-background border border-border rounded-lg text-foreground px-3.5 py-2.5 text-sm outline-none focus:border-primary transition-colors"
            >
              {units.map(u => <option key={u.id} value={u.id}>{u.name}</option>)}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-2">
            <label className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider block">
              Opening Qty
            </label>
            <input
              type="number"
              value={formData.opening_qty || ''}
              onFocus={e => e.target.value === '0' && e.target.select()}
              onChange={e => setFormData({ ...formData, opening_qty: Number(e.target.value) })}
              className="w-full bg-background border border-border rounded-lg text-foreground px-3.5 py-2.5 text-sm outline-none focus:border-primary transition-colors text-right tabular-nums"
            />
          </div>
          <div className="space-y-2">
            <label className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider block">
              Opening Rate
            </label>
            <input
              type="number"
              value={formData.opening_rate || ''}
              onFocus={e => e.target.value === '0' && e.target.select()}
              onChange={e => setFormData({ ...formData, opening_rate: Number(e.target.value) })}
              className="w-full bg-background border border-border rounded-lg text-foreground px-3.5 py-2.5 text-sm outline-none focus:border-primary transition-colors text-right tabular-nums"
            />
          </div>
        </div>

        <div className="flex justify-end gap-3 pt-4 border-t border-border">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg border border-border text-xs font-semibold text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={loading || !formData.name || !formData.unit_id}
            className="flex items-center gap-2 px-5 py-2 rounded-lg bg-primary text-primary-foreground text-xs font-semibold hover:opacity-90 transition-all disabled:opacity-50 cursor-pointer"
          >
            {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
            Create Item
          </button>
        </div>
      </form>
    </EnterpriseModal>
  );
}

