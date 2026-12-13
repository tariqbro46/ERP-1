import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { erpService } from '../services/erpService';
import { useAuth } from '../contexts/AuthContext';
import { useNotification } from '../contexts/NotificationContext';
import { useLanguage } from '../contexts/LanguageContext';
import { useSettings } from '../contexts/SettingsContext';
import { useCacheSync } from '../hooks/useCacheSync';
import { 
  Save,
  FileText,
  Package,
  User,
  Truck,
  Plus,
  Trash2,
  Printer,
  ChevronLeft
} from 'lucide-react';
import { PrintingOrder, PrintingMachine, Ledger, Item, UserProfile } from '../types';
import { format } from 'date-fns';
import { SearchableSelect } from './SearchableSelect';
import { cn, formatNumber } from '../lib/utils';
import { DateInput } from './DateInput';
import { containVoucherTab, isVisibleFocusableElement } from './voucher/types';

export default function OrderEntry() {
  const { user } = useAuth();
  const { t } = useLanguage();
  const settings = useSettings();
  const isWorkbenchMode = settings.productionOrdersPageUiStyle === 'workbench';
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const { showNotification } = useNotification();
  const prefilledFromStateRef = useRef(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  
  const [loading, setLoading] = useState(false);
  const [ledgers, setLedgers] = useState<Ledger[]>([]);
  const [items, setItems] = useState<Item[]>([]);
  const [machines, setMachines] = useState<PrintingMachine[]>([]);
  const [uniqueDesigns, setUniqueDesigns] = useState<string[]>([]);
  const [balances, setBalances] = useState<Record<string, number>>({});
  const [users, setUsers] = useState<UserProfile[]>([]);
  const companyUsersRef = useRef<UserProfile[]>([]);
  
  const [formData, setFormData] = useState<Partial<PrintingOrder>>({
    orderNumber: `PO-${format(new Date(), 'yyMMdd')}-${String(new Date().getMinutes()).padStart(2, '0')}${String(new Date().getSeconds()).padStart(2, '0').slice(0, 1)}`,
    shift: 'Day',
    clientId: '',
    clientName: '',
    orderType: 'Production',
    receivedBy: '',
    items: [{
      itemId: '',
      itemName: '',
      quantity: 0,
      price: 0,
      printDesign: '',
      printType: 'Analog',
      isDoubleSided: false,
      machineId: '',
      machineName: '',
    }],
    deliveryDate: format(new Date(), 'yyyy-MM-dd'),
    deliveryTime: '12:00',
    deliveryLocation: '',
    notes: '',
    status: 'Pending'
  });

  const handleFormEnter = useCallback((e: React.KeyboardEvent<HTMLElement>) => {
    if (e.key !== 'Enter' || e.shiftKey || e.ctrlKey || e.metaKey || e.altKey) return;
    const target = e.target as HTMLElement | null;
    if (target?.tagName === 'TEXTAREA') return;
    const scope = formRef.current;
    const currentEl = (e.currentTarget as HTMLElement) || target;
    if (!scope || !currentEl) return;

    e.preventDefault();
    e.stopPropagation();

    const focusables = Array.from(
      scope.querySelectorAll<HTMLElement>(
        'input:not([type="hidden"]):not([disabled]), select:not([disabled]), button[type="submit"]:not([disabled])'
      )
    ).filter((el) => isVisibleFocusableElement(el) && el.dataset.enterSkip !== 'true');

    const idx = focusables.indexOf(currentEl);
    if (idx === -1 || focusables.length === 0) return;

    const nextEl = focusables[(idx + 1) % focusables.length];
    nextEl?.focus();
    if (
      nextEl instanceof HTMLInputElement &&
      nextEl.type === 'text' &&
      nextEl.dataset.segmentedDate !== 'true'
    ) {
      nextEl.select();
    }
  }, []);

  useEffect(() => {
    if (user?.companyId) {
      fetchMasterData();
      if (id) {
        fetchOrder();
      }
    }
  }, [user?.companyId, id]);

  useEffect(() => {
    if (id || prefilledFromStateRef.current) return;
    const navState = location.state as {
      prefillClientId?: string;
      prefillClientName?: string;
      prefillNotes?: string;
      prefillOrderType?: 'Production' | 'Sales';
    } | null;
    if (!navState) return;
    if (!navState.prefillClientId && !navState.prefillClientName && !navState.prefillNotes && !navState.prefillOrderType) {
      return;
    }

    const matchedLedger =
      (navState.prefillClientId && ledgers.find((l) => l.id === navState.prefillClientId)) ||
      (navState.prefillClientName &&
        ledgers.find(
          (l) => l.name?.trim().toLowerCase() === navState.prefillClientName?.trim().toLowerCase()
        ));

    if (matchedLedger || ledgers.length > 0 || navState.prefillClientName || navState.prefillNotes) {
      setFormData((prev) => ({
        ...prev,
        clientId: matchedLedger?.id || navState.prefillClientId || prev.clientId || '',
        clientName: matchedLedger?.name || navState.prefillClientName || prev.clientName || '',
        notes: navState.prefillNotes || prev.notes || '',
        orderType: navState.prefillOrderType || prev.orderType || 'Production',
      }));
      if (ledgers.length > 0 || matchedLedger) {
        prefilledFromStateRef.current = true;
      }
    }
  }, [id, ledgers, location.state]);

  async function fetchMasterData() {
    try {
      const [ledgersData, itemsData, designsData, usersData, employeesData, machinesData] = await Promise.all([
        erpService.getLedgers(user!.companyId),
        erpService.getItems(user!.companyId),
        erpService.getUniquePrintDesigns(user!.companyId),
        erpService.getCompanyUsers(user!.companyId),
        erpService.getEmployees(user!.companyId),
        erpService.getMachines(user!.companyId)
      ]);
      setLedgers(ledgersData);
      setItems(itemsData);
      setUniqueDesigns(designsData);
      setMachines(machinesData);
      companyUsersRef.current = usersData;
      
      // Combine users and employees for "Order Received By"
      const combinedStaff = [
        ...usersData,
        ...employeesData.map((e: any) => ({
          uid: e.id,
          displayName: e.name,
          email: e.email || '',
          role: 'Staff' as any,
          companyId: user!.companyId
        }))
      ];
      setUsers(combinedStaff);

      // Derive balances directly from already-loaded ledger masters (0 extra reads)
      const balanceMap: Record<string, number> = {};
      ledgersData.forEach((l: any) => {
        balanceMap[l.id] = Number(l.current_balance ?? l.opening_balance ?? 0);
      });
      setBalances(balanceMap);
    } catch (err) {
      console.error('Error fetching master data:', err);
    }
  }

  const syncOrderMasterFromCache = useCallback((colName: string) => {
    if (!user?.companyId) return;
    const snap = erpService.getCachedCollectionSnapshot(colName, user.companyId);
    if (!snap) return;
    if (colName === 'ledgers') {
      setLedgers(snap);
      const balanceMap: Record<string, number> = {};
      snap.forEach((l: any) => {
        balanceMap[l.id] = Number(l.current_balance ?? l.opening_balance ?? 0);
      });
      setBalances(balanceMap);
    } else if (colName === 'items') {
      setItems(snap);
    } else if (colName === 'machines') {
      setMachines(snap);
    } else if (colName === 'employees') {
      const combinedStaff = [
        ...companyUsersRef.current,
        ...snap.map((e: any) => ({
          uid: e.id,
          displayName: e.name,
          email: e.email || '',
          role: 'Staff' as any,
          companyId: user.companyId
        }))
      ];
      setUsers(combinedStaff);
    }
  }, [user?.companyId]);

  useCacheSync(user?.companyId, ['ledgers', 'items', 'employees', 'machines'], syncOrderMasterFromCache);

  const handleClientChange = async (clientId: string) => {
    if (!clientId) {
      setFormData(prev => ({ ...prev, clientId: '', clientName: '' }));
      return;
    }
    const ledger = ledgers.find(l => l.id === clientId);
    if (!ledger) return;

    setFormData(prev => ({ ...prev, clientId, clientName: ledger.name }));

    // Intelligent Suggestions for the first item if it's empty
    if (formData.items?.[0] && !formData.items[0].itemId) {
      try {
        const history = await erpService.getClientOrderHistory(user!.companyId, clientId);
        if (history.length > 0) {
          const itemCounts: Record<string, number> = {};
          const designCounts: Record<string, number> = {};
          
          history.forEach(order => {
            const orderItems = order.items || [];
            orderItems.forEach(item => {
              if (item.itemId) itemCounts[item.itemId] = (itemCounts[item.itemId] || 0) + 1;
              if (item.printDesign) designCounts[item.printDesign] = (designCounts[item.printDesign] || 0) + 1;
            });
          });

          const topItemId = Object.entries(itemCounts).sort((a, b) => b[1] - a[1])[0]?.[0];
          const topDesign = Object.entries(designCounts).sort((a, b) => b[1] - a[1])[0]?.[0];

          if (topItemId) {
            const item = items.find(i => i.id === topItemId);
            if (item) {
              updateItem(0, { itemId: item.id, itemName: item.name, printDesign: topDesign || '' });
            }
          }
        }
      } catch (err) {
        console.error('Error fetching client history:', err);
      }
    }
  };

  const addItem = () => {
    setFormData(prev => ({
      ...prev,
      items: [
        ...(prev.items || []),
        {
          itemId: '',
          itemName: '',
          quantity: 0,
          price: 0,
          printDesign: '',
          printType: 'Analog',
          isDoubleSided: false,
          machineId: '',
          machineName: ''
        }
      ]
    }));
  };

  const removeItem = (index: number) => {
    setFormData(prev => ({
      ...prev,
      items: (prev.items || []).filter((_, i) => i !== index)
    }));
  };

  const updateItem = (index: number, updates: Partial<any>) => {
    setFormData(prev => {
      const newItems = [...(prev.items || [])];
      newItems[index] = { ...newItems[index], ...updates };
      return { ...prev, items: newItems };
    });
  };

  async function fetchOrder() {
    setLoading(true);
    try {
      const orders = await erpService.getOrders(user!.companyId);
      const order = orders.find(o => o.id === id);
      if (order) {
        setFormData({
          ...order,
          orderNumber: order.orderNumber || '',
          shift: order.shift || 'Day',
          clientId: order.clientId || '',
          clientName: order.clientName || '',
          orderType: order.orderType || 'Production',
          receivedBy: order.receivedBy || '',
          deliveryDate: order.deliveryDate || format(new Date(), 'yyyy-MM-dd'),
          deliveryTime: order.deliveryTime || '12:00',
          deliveryLocation: order.deliveryLocation || '',
          notes: order.notes || '',
          status: order.status || 'Pending',
          items: (order.items || []).map((i: any) => ({
            itemId: i.itemId || '',
            itemName: i.itemName || '',
            quantity: i.quantity || 0,
            price: i.price || 0,
            printDesign: i.printDesign || '',
            printType: i.printType || 'Analog',
            isDoubleSided: i.isDoubleSided || false,
            machineId: i.machineId || '',
            machineName: i.machineName || ''
          }))
        });
      }
    } catch (err) {
      console.error('Error fetching order:', err);
    } finally {
      setLoading(false);
    }
  }

  const focusInvalidField = useCallback((selector: string) => {
    const scope = formRef.current;
    if (!scope) return;
    const el = scope.querySelector<HTMLElement>(selector);
    if (!el) return;
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    el.focus({ preventScroll: true });
    if (el instanceof HTMLInputElement && el.type !== 'date' && el.type !== 'time') {
      el.select();
    }
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user?.companyId) return;

    const validClient = Boolean(formData.clientId && ledgers.some(l => l.id === formData.clientId));
    if (!validClient) {
      showNotification(t('prodEntry.validationClientRequired'), 'error');
      focusInvalidField('[data-order-field="client"] input');
      return;
    }

    if (!formData.items || formData.items.length === 0) {
      showNotification(t('prodEntry.validationItemRequired'), 'error');
      return;
    }

    for (let i = 0; i < formData.items.length; i++) {
      const it = formData.items[i];
      const hasValidItem = Boolean(it.itemId && items.some(m => m.id === it.itemId));
      if (!hasValidItem) {
        showNotification(t('prodEntry.validationSelectValidItem', { num: i + 1 }), 'error');
        focusInvalidField(`[data-order-item-index="${i}"] [data-order-field="item"] input`);
        return;
      }
      if (!(Number(it.quantity) > 0)) {
        showNotification(t('prodEntry.validationQtyPositive', { num: i + 1 }), 'error');
        focusInvalidField(`[data-order-item-index="${i}"] [data-order-field="quantity"]`);
        return;
      }
    }

    const deliveryDateStr = (formData.deliveryDate || '').trim();
    const parsedDelivery = /^\d{4}-\d{2}-\d{2}$/.test(deliveryDateStr)
      ? new Date(`${deliveryDateStr}T00:00:00`)
      : null;
    if (!parsedDelivery || isNaN(parsedDelivery.getTime())) {
      showNotification(t('prodEntry.validationDeliveryDate'), 'error');
      focusInvalidField('[data-order-field="deliveryDate"] input');
      return;
    }

    const totalAmount = (formData.items || []).reduce(
      (sum, item) => sum + ((Number(item.quantity) || 0) * (Number(item.price) || 0)),
      0
    );

    setLoading(true);
    try {
      if (id) {
        await erpService.updateOrder(id, { ...formData, totalAmount }, user.companyId);
        showNotification('Order updated successfully');
      } else {
        await erpService.createOrder({
          ...formData,
          totalAmount,
          companyId: user.companyId
        } as any);
        showNotification('Order created successfully');
      }
      navigate('/production/orders');
    } catch (err) {
      console.error('Error saving order:', err);
      showNotification('Failed to save order', 'error');
    } finally {
      setLoading(false);
    }
  };

  const orderTotals = useMemo(() => {
    const list = formData.items || [];
    return {
      totalQty: list.reduce((sum, it) => sum + (Number(it.quantity) || 0), 0),
      totalAmount: list.reduce(
        (sum, it) => sum + (Number(it.quantity) || 0) * (Number(it.price) || 0),
        0
      ),
    };
  }, [formData.items]);

  if (isWorkbenchMode) {
    const labelCls = 'text-[10.5px] font-semibold text-muted-foreground tracking-wide block mb-1';
    const inputCls =
      'w-full h-8 bg-background border border-border rounded-lg px-2.5 text-xs font-medium text-foreground outline-none focus:border-primary focus:ring-2 focus:ring-primary/15 transition-colors';

    return (
      <div
        ref={rootRef}
        onKeyDown={(e) => containVoucherTab(e, rootRef.current)}
        className="h-full min-h-0 flex flex-col bg-background overflow-hidden"
      >
        {/* Fixed Enterprise Workbench Header */}
        <div className="flex-none border-b border-border bg-card/95 backdrop-blur-xs px-4 lg:px-5 py-2.5">
          <div className="w-full flex flex-wrap items-center justify-between gap-3">
            <h1 className="text-sm sm:text-base font-bold text-foreground tracking-tight truncate">
              {id ? t('prodEntry.editOrder') : t('prodEntry.newOrderEntry')}
            </h1>

            <div className="flex items-center gap-1 bg-muted/80 p-1 rounded-lg border border-border">
              {(['Production', 'Sales'] as const).map((type) => (
                <button
                  key={type}
                  type="button"
                  onClick={() => setFormData((prev) => ({ ...prev, orderType: type }))}
                  className={cn(
                    'h-7 px-3.5 rounded-md text-[11px] font-bold transition-all cursor-pointer',
                    formData.orderType === type
                      ? 'bg-primary text-primary-foreground shadow-xs'
                      : 'text-muted-foreground hover:text-foreground hover:bg-background/60'
                  )}
                >
                  {type === 'Sales' ? t('prodEntry.typeSales') : t('prodEntry.typeProduction')}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Form wraps both Scrollable Content & Pinned Footer so Enter advances cleanly to Submit */}
        <form
          ref={formRef}
          noValidate
          onSubmit={handleSubmit}
          className="flex-1 min-h-0 flex flex-col overflow-hidden"
        >
          <div className="flex-1 min-h-0 overflow-y-auto px-4 lg:px-5 py-4">
            <div className="w-full space-y-4">
              {/* Section 1: Client & Order Details */}
              <div className="bg-card border border-border rounded-xl shadow-xs p-4 space-y-3">
                <div className="flex items-center justify-between gap-2 border-b border-border/70 pb-2">
                  <div className="flex items-center gap-2 text-xs font-bold text-foreground uppercase tracking-wider">
                    <User className="w-3.5 h-3.5 text-primary" />
                    <span>{t('prodEntry.clientInfo')}</span>
                  </div>
                  {formData.clientId && balances[formData.clientId] !== undefined && (
                    <span className="text-[11px] font-semibold tabular-nums">
                      <span className="text-muted-foreground mr-1">{t('prodEntry.balance')}:</span>
                      <span
                        className={cn(
                          'font-bold',
                          balances[formData.clientId] >= 0
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-rose-600 dark:text-rose-400'
                        )}
                      >
                        ৳ {formatNumber(Math.abs(balances[formData.clientId]))}{' '}
                        {balances[formData.clientId] >= 0 ? 'DR' : 'CR'}
                      </span>
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
                  <div className="md:col-span-5" data-order-field="client">
                    <label className={labelCls}>{t('prodEntry.clientLedger')} *</label>
                    <SearchableSelect
                      options={ledgers.map((l) => ({ id: l.id, name: l.name }))}
                      value={formData.clientId || ''}
                      onChange={handleClientChange}
                      onKeyDown={handleFormEnter}
                      placeholder={t('prodEntry.searchClient')}
                      fieldSize="semi-compact"
                      className="[&_input]:rounded-lg [&_input]:tracking-normal [&_input]:font-semibold"
                    />
                  </div>
                  <div className="md:col-span-3">
                    <label className={labelCls}>{t('prodWb.orderNumber')}</label>
                    <input
                      type="text"
                      value={formData.orderNumber || ''}
                      onChange={(e) => setFormData({ ...formData, orderNumber: e.target.value })}
                      onKeyDown={handleFormEnter}
                      placeholder={t('prodWb.orderNumberPlaceholder')}
                      className={cn(inputCls, 'uppercase font-mono')}
                    />
                  </div>
                  <div className="md:col-span-2">
                    <label className={labelCls}>{t('prodWb.shift')}</label>
                    <select
                      value={formData.shift || 'Day'}
                      onChange={(e) => setFormData({ ...formData, shift: e.target.value })}
                      onKeyDown={handleFormEnter}
                      className={cn(inputCls, 'cursor-pointer')}
                    >
                      <option value="Day">{t('prodWb.shift.Day')}</option>
                      <option value="Night">{t('prodWb.shift.Night')}</option>
                      <option value="General">{t('prodWb.shift.General')}</option>
                      <option value="24x7">{t('prodWb.shift.24x7')}</option>
                    </select>
                  </div>
                  <div className="md:col-span-2">
                    <label className={labelCls}>{t('prodEntry.receivedBy')}</label>
                    <select
                      value={formData.receivedBy || ''}
                      onChange={(e) => setFormData({ ...formData, receivedBy: e.target.value })}
                      onKeyDown={handleFormEnter}
                      className={cn(inputCls, 'cursor-pointer')}
                    >
                      <option value="">{t('prodEntry.selectStaff')}</option>
                      {users.map((u) => (
                        <option key={u.uid} value={u.uid}>
                          {u.displayName || u.email}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              {/* Section 2: Order Items */}
              <div className="bg-card border border-border rounded-xl shadow-xs overflow-hidden">
                <div className="flex items-center justify-between gap-3 px-4 py-2.5 bg-muted/60 border-b border-border">
                  <div className="flex items-center gap-2">
                    <Package className="w-3.5 h-3.5 text-primary" />
                    <span className="text-xs font-bold uppercase tracking-wider text-foreground">
                      {t('prodEntry.orderItems')}
                    </span>
                    <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-background border border-border text-muted-foreground tabular-nums">
                      {formData.items?.length || 0}
                    </span>
                  </div>
                  <button
                    type="button"
                    data-enter-skip="true"
                    onClick={addItem}
                    className="h-7 px-2.5 rounded-lg border border-primary/30 bg-primary/10 text-primary hover:bg-primary/15 text-[11px] font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{t('prodEntry.addItem')}</span>
                  </button>
                </div>

                <div className="divide-y divide-border/70">
                  {formData.items?.map((item, index) => {
                    const lineSubtotal =
                      (Number(item.quantity) || 0) * (Number(item.price) || 0);
                    return (
                      <div key={index} data-order-item-index={index} className="p-3.5 sm:p-4 space-y-3 bg-card">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded bg-muted text-muted-foreground border border-border tabular-nums">
                              {t('prodEntry.lineNo', { num: index + 1 })}
                            </span>
                            <span className="text-[11px] font-semibold text-foreground tabular-nums">
                              {t('prodEntry.subtotal')}: ৳ {formatNumber(lineSubtotal)}
                            </span>
                          </div>
                          {formData.items!.length > 1 && (
                            <button
                              type="button"
                              data-enter-skip="true"
                              onClick={() => removeItem(index)}
                              className="h-6 px-2 rounded-md text-[10.5px] font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 inline-flex items-center gap-1 transition-colors cursor-pointer"
                            >
                              <Trash2 className="w-3 h-3" />
                              <span>{t('prodEntry.remove')}</span>
                            </button>
                          )}
                        </div>

                        {formData.orderType === 'Production' ? (
                          <div className="space-y-3">
                            <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
                              <div className="md:col-span-4" data-order-field="item">
                                <label className={labelCls}>{t('prodEntry.itemBag')} *</label>
                                <SearchableSelect
                                  options={items.map((i) => ({ id: i.id, name: i.name }))}
                                  value={item.itemId || ''}
                                  onChange={(val) => {
                                    const selectedItem = items.find((i) => i.id === val);
                                    updateItem(index, {
                                      itemId: val,
                                      itemName: selectedItem?.name || '',
                                    });
                                  }}
                                  onKeyDown={handleFormEnter}
                                  placeholder={t('prodEntry.searchItem')}
                                  fieldSize="semi-compact"
                                  className="[&_input]:rounded-lg"
                                />
                              </div>

                              <div className="md:col-span-4">
                                <label className={labelCls}>
                                  {t('prodEntry.printDesignNeeded')}
                                </label>
                                <SearchableSelect
                                  options={uniqueDesigns.map((d) => ({ id: d, name: d }))}
                                  value={item.printDesign || ''}
                                  onChange={(val) => updateItem(index, { printDesign: val })}
                                  onKeyDown={handleFormEnter}
                                  placeholder={t('prodEntry.searchOrTypeDesign')}
                                  allowCustom={true}
                                  fieldSize="semi-compact"
                                  className="[&_input]:rounded-lg"
                                />
                              </div>

                              <div className="md:col-span-4">
                                <label className={labelCls}>{t('prodWb.assignedMachine')}</label>
                                <select
                                  value={item.machineId || ''}
                                  onChange={(e) => {
                                    const mId = e.target.value;
                                    const mObj = machines.find((m) => m.id === mId);
                                    updateItem(index, {
                                      machineId: mId,
                                      machineName: mObj?.name || '',
                                    });
                                  }}
                                  onKeyDown={handleFormEnter}
                                  className={cn(inputCls, 'cursor-pointer')}
                                >
                                  <option value="">{t('prodWb.autoAssign')}</option>
                                  {machines.map((m) => (
                                    <option key={m.id} value={m.id}>
                                      {m.name} ({m.status})
                                    </option>
                                  ))}
                                </select>
                              </div>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-12 gap-3 items-end">
                              <div className="md:col-span-3">
                                <label className={labelCls}>{t('prodEntry.quantity')} *</label>
                                <input
                                  type="number"
                                  min={1}
                                  required
                                  data-order-field="quantity"
                                  value={item.quantity}
                                  onChange={(e) =>
                                    updateItem(index, {
                                      quantity: parseInt(e.target.value, 10) || 0,
                                    })
                                  }
                                  onKeyDown={handleFormEnter}
                                  className={cn(inputCls, 'text-right tabular-nums font-bold')}
                                />
                              </div>

                              <div className="md:col-span-3">
                                <label className={labelCls}>
                                  {t('prodEntry.negotiatedPrice')}
                                </label>
                                <input
                                  type="number"
                                  step="any"
                                  required
                                  value={item.price}
                                  onChange={(e) =>
                                    updateItem(index, {
                                      price: parseFloat(e.target.value) || 0,
                                    })
                                  }
                                  onKeyDown={handleFormEnter}
                                  className={cn(inputCls, 'text-right tabular-nums font-bold')}
                                />
                              </div>

                              <div className="md:col-span-3">
                                <label className={labelCls}>{t('prodEntry.printType')}</label>
                                <div className="grid grid-cols-2 gap-1 bg-muted/80 p-1 rounded-lg border border-border h-8">
                                  {(['Analog', 'Digital'] as const).map((type) => (
                                    <button
                                      key={type}
                                      type="button"
                                      data-enter-skip="true"
                                      onClick={() => updateItem(index, { printType: type })}
                                      className={cn(
                                        'rounded-md text-[11px] font-bold transition-all cursor-pointer',
                                        item.printType === type
                                          ? 'bg-primary text-primary-foreground shadow-xs'
                                          : 'text-muted-foreground hover:text-foreground hover:bg-background/60'
                                      )}
                                    >
                                      {t(`prodWb.type.${type}`)}
                                    </button>
                                  ))}
                                </div>
                              </div>

                              <div className="md:col-span-3">
                                <label className={labelCls}>{t('prodEntry.printingSides')}</label>
                                <div className="grid grid-cols-2 gap-1 bg-muted/80 p-1 rounded-lg border border-border h-8">
                                  <button
                                    type="button"
                                    data-enter-skip="true"
                                    onClick={() => updateItem(index, { isDoubleSided: false })}
                                    className={cn(
                                      'rounded-md text-[11px] font-bold transition-all cursor-pointer',
                                      !item.isDoubleSided
                                        ? 'bg-primary text-primary-foreground shadow-xs'
                                        : 'text-muted-foreground hover:text-foreground hover:bg-background/60'
                                    )}
                                  >
                                    {t('prodEntry.singleSide')}
                                  </button>
                                  <button
                                    type="button"
                                    data-enter-skip="true"
                                    onClick={() => updateItem(index, { isDoubleSided: true })}
                                    className={cn(
                                      'rounded-md text-[11px] font-bold transition-all cursor-pointer',
                                      item.isDoubleSided
                                        ? 'bg-primary text-primary-foreground shadow-xs'
                                        : 'text-muted-foreground hover:text-foreground hover:bg-background/60'
                                    )}
                                  >
                                    {t('prodEntry.doubleSide')}
                                  </button>
                                </div>
                              </div>
                            </div>
                          </div>
                        ) : (
                          <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
                            <div className="md:col-span-6" data-order-field="item">
                              <label className={labelCls}>{t('prodEntry.itemBag')} *</label>
                              <SearchableSelect
                                options={items.map((i) => ({ id: i.id, name: i.name }))}
                                value={item.itemId || ''}
                                onChange={(val) => {
                                  const selectedItem = items.find((i) => i.id === val);
                                  updateItem(index, {
                                    itemId: val,
                                    itemName: selectedItem?.name || '',
                                  });
                                }}
                                onKeyDown={handleFormEnter}
                                placeholder={t('prodEntry.searchItem')}
                                fieldSize="semi-compact"
                                className="[&_input]:rounded-lg [&_input]:tracking-normal"
                              />
                            </div>
                            <div className="md:col-span-3">
                              <label className={labelCls}>{t('prodEntry.quantity')} *</label>
                              <input
                                type="number"
                                min={1}
                                required
                                data-order-field="quantity"
                                value={item.quantity}
                                onChange={(e) =>
                                  updateItem(index, {
                                    quantity: parseInt(e.target.value, 10) || 0,
                                  })
                                }
                                onKeyDown={handleFormEnter}
                                className={cn(inputCls, 'text-right tabular-nums font-bold')}
                              />
                            </div>
                            <div className="md:col-span-3">
                              <label className={labelCls}>
                                {t('prodEntry.negotiatedPrice')}
                              </label>
                              <input
                                type="number"
                                step="any"
                                required
                                value={item.price}
                                onChange={(e) =>
                                  updateItem(index, {
                                    price: parseFloat(e.target.value) || 0,
                                  })
                                }
                                onKeyDown={handleFormEnter}
                                className={cn(inputCls, 'text-right tabular-nums font-bold')}
                              />
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Section 3: Delivery Schedule & Additional Notes */}
              <div className="bg-card border border-border rounded-xl shadow-xs p-4">
                <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
                  <div className="md:col-span-6 space-y-3">
                    <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-foreground border-b border-border/70 pb-2">
                      <Truck className="w-3.5 h-3.5 text-primary" />
                      <span>{t('prodEntry.deliverySchedule')}</span>
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div data-order-field="deliveryDate">
                        <label className={labelCls}>{t('prodEntry.dateRequired')}</label>
                        <DateInput
                          required
                          value={formData.deliveryDate || ''}
                          onChange={(val) => setFormData({ ...formData, deliveryDate: val })}
                          onKeyDown={handleFormEnter}
                          ariaLabel={t('prodEntry.dateRequired')}
                          fieldSize="semi-compact"
                          inputClassName="w-full h-8 rounded-lg border-border text-xs"
                        />
                      </div>
                      <div>
                        <label className={labelCls}>{t('prodEntry.timeRequired')}</label>
                        <input
                          type="time"
                          required
                          value={formData.deliveryTime}
                          onChange={(e) =>
                            setFormData({ ...formData, deliveryTime: e.target.value })
                          }
                          onKeyDown={handleFormEnter}
                          className={cn(inputCls, 'tabular-nums')}
                        />
                      </div>
                    </div>
                    <div>
                      <label className={labelCls}>{t('prodEntry.deliveryLocation')}</label>
                      <input
                        type="text"
                        value={formData.deliveryLocation}
                        onChange={(e) =>
                          setFormData({ ...formData, deliveryLocation: e.target.value })
                        }
                        onKeyDown={handleFormEnter}
                        placeholder={t('prodEntry.enterAddress')}
                        className={cn(inputCls, 'uppercase')}
                      />
                    </div>
                  </div>

                  <div className="md:col-span-6 space-y-3 flex flex-col">
                    <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-foreground border-b border-border/70 pb-2">
                      <FileText className="w-3.5 h-3.5 text-primary" />
                      <span>{t('prodEntry.additionalInfo')}</span>
                    </div>
                    <div className="flex-1 flex flex-col">
                      <label className={labelCls}>{t('prodEntry.notes')}</label>
                      <textarea
                        value={formData.notes}
                        onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                        placeholder={t('prodEntry.notesPlaceholder')}
                        className="w-full flex-1 min-h-[86px] bg-background border border-border rounded-lg p-2.5 text-xs text-foreground outline-none focus:border-primary focus:ring-2 focus:ring-primary/15 resize-y"
                      />
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Pinned Bottom Workbench Summary & Action Bar */}
          <div className="flex-none border-t border-border bg-card/95 backdrop-blur-xs px-4 lg:px-5 py-2.5">
            <div className="w-full flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-4 text-xs font-semibold tabular-nums">
                <div>
                  <span className="text-muted-foreground mr-1.5">{t('prodWb.totalQty')}:</span>
                  <span className="font-bold text-primary">
                    {Math.round(orderTotals.totalQty).toLocaleString()} Pcs
                  </span>
                </div>
                <div className="border-l border-border pl-4">
                  <span className="text-muted-foreground mr-1.5">{t('prodWb.totalValue')}:</span>
                  <span className="font-bold text-foreground">
                    ৳ {formatNumber(orderTotals.totalAmount)}
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  data-enter-skip="true"
                  onClick={() => navigate('/production/orders')}
                  className="h-9 px-4 rounded-lg border border-border bg-background hover:bg-muted text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
                >
                  {t('common.cancel')}
                </button>
                <button
                  type="submit"
                  disabled={loading}
                  className="h-9 px-5 rounded-lg bg-primary text-primary-foreground hover:bg-primary/90 text-xs font-bold inline-flex items-center gap-1.5 shadow-xs transition-colors disabled:opacity-50 cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>
                    {loading
                      ? t('prodEntry.saving')
                      : id
                      ? t('prodEntry.updateOrder')
                      : t('prodEntry.confirmOrder')}
                  </span>
                </button>
              </div>
            </div>
          </div>
        </form>
      </div>
    );
  }

  return (
    <div
      ref={rootRef}
      onKeyDown={(e) => containVoucherTab(e, rootRef.current)}
      className="flex flex-col min-h-full bg-background font-mono"
    >
      {/* Sticky Header */}
      <div className="sticky top-0 z-30 bg-background/80 backdrop-blur-md border-b border-border shadow-sm px-4 lg:px-8 py-6">
        <div className="max-w-7xl mx-auto flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => navigate('/production/orders')}
              className="p-2 hover:bg-muted rounded-full transition-colors cursor-pointer"
            >
              <ChevronLeft className="w-6 h-6" />
            </button>
            <div>
              <div className="flex items-center gap-2 text-primary mb-1">
                <Printer className="w-4 h-4" />
                <span className="text-[10px] uppercase tracking-[0.3em] font-bold">
                  {formData.orderType} Order
                </span>
              </div>
              <h1 className="text-2xl lg:text-3xl font-bold tracking-tighter text-foreground uppercase">
                {id ? 'Edit Order' : 'New Order Entry'}
              </h1>
            </div>
          </div>

          <div className="flex gap-2 bg-muted p-1 rounded-sm">
            {(['Production', 'Sales'] as const).map(type => (
              <button
                key={type}
                type="button"
                onClick={() => setFormData(prev => ({ ...prev, orderType: type }))}
                className={cn(
                  "px-4 py-2 text-[10px] font-bold uppercase tracking-widest transition-all",
                  formData.orderType === type 
                    ? "bg-background text-foreground shadow-sm" 
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                {type}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Scrollable Content */}
      <div className="flex-1 overflow-y-auto no-scrollbar">
        <div className="max-w-4xl mx-auto p-4 lg:p-8">
          <form ref={formRef} noValidate onSubmit={handleSubmit} className="space-y-8">
            {/* Client Information */}
            <div className="bg-card border border-border p-8">
              <div className="flex items-center gap-2 text-primary mb-6">
                <User className="w-4 h-4" />
                <span className="text-[10px] uppercase font-bold tracking-widest">Client Information</span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
                <div className="md:col-span-2 space-y-2" data-order-field="client">
                  <div className="flex justify-between items-end">
                    <label className="text-[10px] text-muted-foreground uppercase font-bold tracking-widest">Client Name (Ledger)</label>
                    {formData.clientId && balances[formData.clientId] !== undefined && (
                      <span className="text-[10px] font-bold uppercase tracking-widest">
                        Balance: <span className={cn(balances[formData.clientId] >= 0 ? "text-emerald-500" : "text-rose-500")}>
                          {Math.abs(balances[formData.clientId]).toLocaleString()} {balances[formData.clientId] >= 0 ? 'DR' : 'CR'}
                        </span>
                      </span>
                    )}
                  </div>
                  <SearchableSelect
                    options={ledgers.map(l => ({ id: l.id, name: l.name }))}
                    value={formData.clientId || ''}
                    onChange={handleClientChange}
                    onKeyDown={handleFormEnter}
                    placeholder="SEARCH CLIENT..."
                    className="text-lg font-bold"
                  />
                </div>
                <div className="space-y-2">
                  <label className="text-[10px] text-muted-foreground uppercase font-bold tracking-widest">{t('prodWb.orderNumber')}</label>
                  <input
                    type="text"
                    value={formData.orderNumber || ''}
                    onChange={(e) => setFormData({ ...formData, orderNumber: e.target.value })}
                    onKeyDown={handleFormEnter}
                    placeholder={t('prodWb.orderNumberPlaceholder')}
                    className="w-full bg-background border border-border p-3 text-xs uppercase outline-none focus:border-primary font-bold"
                  />
                </div>
                <div className="space-y-2">
                  <label className="text-[10px] text-muted-foreground uppercase font-bold tracking-widest">{t('prodWb.shift')}</label>
                  <select
                    value={formData.shift || 'Day'}
                    onChange={(e) => setFormData({ ...formData, shift: e.target.value })}
                    onKeyDown={handleFormEnter}
                    className="w-full bg-background border border-border p-3 text-xs outline-none focus:border-primary font-bold"
                  >
                    <option value="Day">{t('prodWb.shift.Day')}</option>
                    <option value="Night">{t('prodWb.shift.Night')}</option>
                    <option value="General">{t('prodWb.shift.General')}</option>
                    <option value="24x7">{t('prodWb.shift.24x7')}</option>
                  </select>
                </div>
                <div className="md:col-span-4 space-y-2">
                  <label className="text-[10px] text-muted-foreground uppercase font-bold tracking-widest">Order Received By</label>
                  <select
                    value={formData.receivedBy || ''}
                    onChange={(e) => setFormData({ ...formData, receivedBy: e.target.value })}
                    onKeyDown={handleFormEnter}
                    className="w-full bg-background border border-border p-3 text-xs outline-none focus:border-primary font-bold"
                  >
                    <option value="">Select Staff...</option>
                    {users.map(u => (
                      <option key={u.uid} value={u.uid}>{u.displayName || u.email}</option>
                    ))}
                  </select>
                </div>
              </div>
            </div>

          {/* Items Section */}
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-primary">
                <Package className="w-4 h-4" />
                <span className="text-[10px] uppercase font-bold tracking-widest">Order Items</span>
              </div>
              <button
                type="button"
                data-enter-skip="true"
                onClick={addItem}
                className="text-[10px] font-bold uppercase tracking-widest text-primary hover:underline cursor-pointer"
              >
                + Add Item
              </button>
            </div>

            {formData.items?.map((item, index) => (
              <div key={index} data-order-item-index={index} className="bg-card border border-border p-8 relative group">
                {formData.items!.length > 1 && (
                  <button
                    type="button"
                    data-enter-skip="true"
                    onClick={() => removeItem(index)}
                    className="absolute top-4 right-4 text-muted-foreground hover:text-destructive transition-colors cursor-pointer"
                  >
                    <span className="text-[10px] uppercase font-bold">Remove</span>
                  </button>
                )}

                <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                  <div className="space-y-4">
                    <div className="space-y-1" data-order-field="item">
                      <label className="text-[9px] text-muted-foreground uppercase font-bold tracking-widest">Item / Bag</label>
                      <SearchableSelect
                        options={items.map(i => ({ id: i.id, name: i.name }))}
                        value={item.itemId || ''}
                        onChange={(val) => {
                          const selectedItem = items.find(i => i.id === val);
                          updateItem(index, { itemId: val, itemName: selectedItem?.name || '' });
                        }}
                        onKeyDown={handleFormEnter}
                        placeholder="SEARCH ITEM..."
                      />
                    </div>

                    {formData.orderType === 'Production' && (
                      <>
                        <div className="space-y-1">
                          <label className="text-[9px] text-muted-foreground uppercase font-bold tracking-widest">Print Design Needed</label>
                          <SearchableSelect
                            options={uniqueDesigns.map(d => ({ id: d, name: d }))}
                            value={item.printDesign || ''}
                            onChange={(val) => updateItem(index, { printDesign: val })}
                            onKeyDown={handleFormEnter}
                            placeholder="SEARCH OR TYPE DESIGN NAME..."
                            allowCustom={true}
                          />
                        </div>

                        <div className="space-y-1">
                          <label className="text-[9px] text-muted-foreground uppercase font-bold tracking-widest">{t('prodWb.assignedMachine')}</label>
                          <select
                            value={item.machineId || ''}
                            onChange={(e) => {
                              const mId = e.target.value;
                              const mObj = machines.find(m => m.id === mId);
                              updateItem(index, { machineId: mId, machineName: mObj?.name || '' });
                            }}
                            onKeyDown={handleFormEnter}
                            className="w-full bg-background border border-border p-2 text-xs outline-none focus:border-primary"
                          >
                            <option value="">{t('prodWb.autoAssign')}</option>
                            {machines.map(m => (
                              <option key={m.id} value={m.id}>{m.name} ({m.status})</option>
                            ))}
                          </select>
                        </div>
                      </>
                    )}
                  </div>

                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-1">
                      <label className="text-[9px] text-muted-foreground uppercase font-bold tracking-widest">Quantity</label>
                      <input 
                        type="number"
                        min={1}
                        required
                        data-order-field="quantity"
                        value={item.quantity}
                        onChange={(e) => updateItem(index, { quantity: parseInt(e.target.value) || 0 })}
                        onKeyDown={handleFormEnter}
                        className="w-full bg-background border border-border p-2 text-xs outline-none focus:border-primary"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[9px] text-muted-foreground uppercase font-bold tracking-widest">Negotiated Price</label>
                      <input 
                        type="number"
                        required
                        value={item.price}
                        onChange={(e) => updateItem(index, { price: parseFloat(e.target.value) || 0 })}
                        onKeyDown={handleFormEnter}
                        className="w-full bg-background border border-border p-2 text-xs outline-none focus:border-primary"
                      />
                    </div>

                    {formData.orderType === 'Production' && (
                      <>
                        <div className="space-y-1 col-span-2">
                          <label className="text-[9px] text-muted-foreground uppercase font-bold tracking-widest">Print Type</label>
                          <div className="flex gap-2">
                            {(['Analog', 'Digital'] as const).map(type => (
                              <button 
                                key={type}
                                type="button"
                                data-enter-skip="true"
                                onClick={() => updateItem(index, { printType: type })}
                                className={cn(
                                  "flex-1 py-2 text-[10px] font-bold uppercase tracking-widest border transition-all cursor-pointer",
                                  item.printType === type ? "bg-foreground text-background border-foreground" : "bg-background text-muted-foreground border-border hover:border-foreground"
                                )}
                              >
                                {type}
                              </button>
                            ))}
                          </div>
                        </div>
                        <div className="space-y-1 col-span-2">
                          <label className="text-[9px] text-muted-foreground uppercase font-bold tracking-widest">Printing Sides</label>
                          <div className="flex gap-2">
                            <button 
                              type="button"
                              data-enter-skip="true"
                              onClick={() => updateItem(index, { isDoubleSided: false })}
                              className={cn(
                                "flex-1 py-2 text-[10px] font-bold uppercase tracking-widest border transition-all cursor-pointer",
                                !item.isDoubleSided ? "bg-foreground text-background border-foreground" : "bg-background text-muted-foreground border-border hover:border-foreground"
                              )}
                            >
                              Single
                            </button>
                            <button 
                              type="button"
                              data-enter-skip="true"
                              onClick={() => updateItem(index, { isDoubleSided: true })}
                              className={cn(
                                "flex-1 py-2 text-[10px] font-bold uppercase tracking-widest border transition-all cursor-pointer",
                                item.isDoubleSided ? "bg-foreground text-background border-foreground" : "bg-background text-muted-foreground border-border hover:border-foreground"
                              )}
                            >
                              Double
                            </button>
                          </div>
                        </div>
                      </>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* Delivery & Notes */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-8 bg-card border border-border p-8">
            <div className="space-y-4">
              <div className="flex items-center gap-2 text-primary mb-2">
                <Truck className="w-4 h-4" />
                <span className="text-[10px] uppercase font-bold tracking-widest">Delivery Schedule</span>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1" data-order-field="deliveryDate">
                  <label className="text-[9px] text-muted-foreground uppercase font-bold tracking-widest">Date *</label>
                  <DateInput
                    required
                    value={formData.deliveryDate || ''}
                    onChange={(val) => setFormData({ ...formData, deliveryDate: val })}
                    onKeyDown={handleFormEnter}
                    ariaLabel="Delivery Date"
                    fieldSize="semi-compact"
                    inputClassName="w-full bg-background border border-border p-2 h-8 rounded-none text-xs outline-none focus:border-primary"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[9px] text-muted-foreground uppercase font-bold tracking-widest">Time *</label>
                  <input 
                    type="time"
                    required
                    value={formData.deliveryTime}
                    onChange={(e) => setFormData({ ...formData, deliveryTime: e.target.value })}
                    onKeyDown={handleFormEnter}
                    className="w-full bg-background border border-border p-2 text-xs outline-none focus:border-primary"
                  />
                </div>
              </div>
              <div className="space-y-1">
                <label className="text-[9px] text-muted-foreground uppercase font-bold tracking-widest">Delivery Location</label>
                <input 
                  type="text"
                  value={formData.deliveryLocation}
                  onChange={(e) => setFormData({ ...formData, deliveryLocation: e.target.value })}
                  onKeyDown={handleFormEnter}
                  className="w-full bg-background border border-border p-2 text-xs uppercase tracking-widest outline-none focus:border-primary"
                  placeholder="ENTER FULL ADDRESS"
                />
              </div>
            </div>

            <div className="space-y-4">
              <div className="flex items-center gap-2 text-primary mb-2">
                <FileText className="w-4 h-4" />
                <span className="text-[10px] uppercase font-bold tracking-widest">Additional Info</span>
              </div>
              <div className="space-y-1">
                <label className="text-[9px] text-muted-foreground uppercase font-bold tracking-widest">Notes</label>
                <textarea 
                  value={formData.notes}
                  onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                  className="w-full bg-background border border-border p-2 text-xs uppercase tracking-widest outline-none focus:border-primary min-h-[120px]"
                  placeholder="ANY SPECIAL INSTRUCTIONS..."
                />
              </div>
            </div>
          </div>

          {/* Actions */}
          <div className="flex justify-end gap-4">
            <button 
              type="button"
              data-enter-skip="true"
              onClick={() => navigate('/production/orders')}
              className="px-8 py-4 border border-border text-[10px] font-bold uppercase tracking-widest hover:bg-foreground/5 transition-all cursor-pointer"
            >
              Cancel
            </button>
            <button 
              type="submit"
              disabled={loading}
              className="px-12 py-4 bg-foreground text-background text-[10px] font-bold uppercase tracking-widest hover:bg-foreground/90 transition-all flex items-center gap-2 disabled:opacity-50 cursor-pointer"
            >
              <Save className="w-4 h-4" />
              {loading ? 'SAVING...' : id ? 'UPDATE ORDER' : 'CONFIRM ORDER'}
            </button>
          </div>
        </form>
      </div>
      </div>
    </div>
  );
}
