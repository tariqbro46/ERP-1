import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { 
  Building2, 
  BarChart3, 
  Calculator, 
  CalendarCheck, 
  Layers, 
  Coins, 
  Users, 
  HandCoins, 
  Gift, 
  Calendar, 
  Plus, 
  Trash2, 
  Edit2, 
  CheckCircle, 
  CheckCircle2,
  Clock, 
  Printer, 
  FileText, 
  TrendingUp, 
  TrendingDown, 
  Check, 
  X, 
  ArrowRight, 
  ShieldCheck, 
  RotateCcw, 
  CreditCard, 
  Search, 
  Filter, 
  Download, 
  Percent, 
  Timer,
  Info,
  UserCheck,
  History,
  Eye,
  BookOpen,
  HelpCircle,
  AlertTriangle,
  Loader2
} from 'lucide-react';
import { EnterpriseModal } from './ui/EnterpriseModal';
import { erpService, deduplicateByName } from '../services/erpService';
import { useAuth } from '../contexts/AuthContext';
import { useNotification } from '../contexts/NotificationContext';
import { useSettings } from '../contexts/SettingsContext';
import { useLanguage } from '../contexts/LanguageContext';
import { useCacheSync } from '../hooks/useCacheSync';
import { formatCurrency, formatNumber, cn } from '../lib/utils';
import { format, startOfMonth, endOfMonth, differenceInDays, subMonths } from 'date-fns';
import { DateInput } from './DateInput';
import { buildPayslipsPrintHtml, buildReportPrintHtml, executePrint, type ReportPrintRow } from '../utils/printUtils';
import { printToPDF } from '../utils/pdfExportService';
import { exportStructuredExcel, shareReportViaEmail } from '../utils/exportUtils';
import { PayrollWorkbench } from './payroll/PayrollWorkbench';
import {
  PayrollConfigModal,
  PayrollUiConfig,
  DEFAULT_PAYROLL_UI_CONFIG,
} from './payroll/PayrollConfigModal';

type PayrollTab = 'analytics' | 'processing' | 'attendance' | 'structures' | 'components' | 'groups' | 'advances' | 'bonus' | 'service';
const PAYROLL_UI_STORAGE_KEY = 'tallyflow_payroll_ui_config_v1';

export function PayrollManagement() {
  const navigate = useNavigate();
  const { user, company } = useAuth();
  const { showNotification } = useNotification();
  const { t, language } = useLanguage();
  const settings = useSettings();
  const { baseCurrencySymbol = '৳', payrollPageUiStyle = 'classic' } = settings;

  const [activeTab, setActiveTab] = useState<PayrollTab>('analytics');
  const [loading, setLoading] = useState(true);

  // Core Data Lists
  const [employees, setEmployees] = useState<any[]>([]);
  const [employeeGroups, setEmployeeGroups] = useState<any[]>([]);
  const [payHeads, setPayHeads] = useState<any[]>([]);
  const [salaryStructures, setSalaryStructures] = useState<any[]>([]);
  const [salarySheets, setSalarySheets] = useState<any[]>([]);
  const [advances, setAdvances] = useState<any[]>([]);
  const [loans, setLoans] = useState<any[]>([]);
  const [attendanceRecords, setAttendanceRecords] = useState<any[]>([]);
  const [ledgers, setLedgers] = useState<any[]>([]);

  // Filters & State
  const [selectedMonth, setSelectedMonth] = useState(format(new Date(), 'yyyy-MM'));
  const [analyticsMonthsCount, setAnalyticsMonthsCount] = useState<number>(6); // 6 or 12
  const [selectedGroupFilter, setSelectedGroupFilter] = useState('all');
  const [searchEmployeeQuery, setSearchEmployeeQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'Pending' | 'Paid'>('all');

  // Attendance Register Matrix state for the selected month
  const [monthlyAttendanceMap, setMonthlyAttendanceMap] = useState<Record<string, { presentDays: number; lwpDays: number; overtimeHours: number }>>({});

  // Modals
  const [isPayComponentModalOpen, setIsPayComponentModalOpen] = useState(false);
  const [editingPayHead, setEditingPayHead] = useState<any>(null);
  const [componentForm, setComponentForm] = useState({
    name: '',
    type: 'Earning' as 'Earning' | 'Deduction',
    calculationType: 'Fixed' as 'Fixed' | 'On Attendance' | 'Percentage' | 'On Overtime',
    basePayHeadId: '',
    percentage: '',
    ratePerHour: '',
    expenseLedgerId: '',
    description: ''
  });

  const [isGroupModalOpen, setIsGroupModalOpen] = useState(false);
  const [groupForm, setGroupForm] = useState({ name: '', description: '' });

  const [isStructureModalOpen, setIsStructureModalOpen] = useState(false);
  const [structureTargetType, setStructureTargetType] = useState<'Employee' | 'Group'>('Group');
  const [structureTargetId, setStructureTargetId] = useState('');
  const [structureEntries, setStructureEntries] = useState<{ payHeadId: string; amount: number; percentage?: number }[]>([]);

  const [isAdvanceModalOpen, setIsAdvanceModalOpen] = useState(false);
  const [advanceForm, setAdvanceForm] = useState({
    employeeId: '',
    amount: '',
    date: format(new Date(), 'yyyy-MM-dd'),
    reason: ''
  });

  const [isLoanModalOpen, setIsLoanModalOpen] = useState(false);
  const [loanForm, setLoanForm] = useState({
    employeeId: '',
    amount: '',
    date: format(new Date(), 'yyyy-MM-dd'),
    interestRate: '0',
    emiDuration: '12',
    monthlyEMI: ''
  });

  const [isDisbursementModalOpen, setIsDisbursementModalOpen] = useState(false);
  const [disbursementForm, setDisbursementForm] = useState({
    paymentDate: format(new Date(), 'yyyy-MM-dd'),
    paymentLedgerId: ''
  });

  const [payslipData, setPayslipData] = useState<any>(null);
  const [isPayslipModalOpen, setIsPayslipModalOpen] = useState(false);

  // Bonus Form
  const [bonusType, setBonusType] = useState('Eid-ul-Fitr');
  const [bonusBasis, setBonusBasis] = useState<'Full' | 'Half' | 'Pro-rata'>('Full');
  const [bonusDate, setBonusDate] = useState(format(new Date(), 'yyyy-MM-dd'));

  // Tooltip state for Analytics Chart
  const [hoveredChartMonth, setHoveredChartMonth] = useState<any>(null);

  // Workbench UI Config & Custom Confirm Dialog
  const [isConfigOpen, setIsConfigOpen] = useState(false);
  const [payrollUiConfig, setPayrollUiConfig] = useState<PayrollUiConfig>(() => {
    try {
      const saved = localStorage.getItem(PAYROLL_UI_STORAGE_KEY);
      if (saved) return { ...DEFAULT_PAYROLL_UI_CONFIG, ...JSON.parse(saved) };
    } catch {}
    return DEFAULT_PAYROLL_UI_CONFIG;
  });

  const handleSavePayrollConfig = (next: PayrollUiConfig) => {
    setPayrollUiConfig(next);
    try {
      localStorage.setItem(PAYROLL_UI_STORAGE_KEY, JSON.stringify(next));
    } catch {}
  };

  const [confirmDialog, setConfirmDialog] = useState<{
    title: string;
    subtitle?: string;
    message: string;
    onConfirm: () => Promise<void> | void;
  } | null>(null);
  const [confirming, setConfirming] = useState(false);
  const confirmBtnRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!confirmDialog) return;
    const raf = requestAnimationFrame(() => {
      confirmBtnRef.current?.focus({ preventScroll: true });
    });
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Enter' && !e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey) {
        const active = document.activeElement as HTMLElement | null;
        if (active?.dataset?.confirmCancel === 'true') return;
        e.preventDefault();
        e.stopPropagation();
        confirmBtnRef.current?.click();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [confirmDialog]);

  // Cleaning duplicates & Service History State
  const [cleaningDuplicates, setCleaningDuplicates] = useState(false);
  const [isIncrementModalOpen, setIsIncrementModalOpen] = useState(false);
  const [isServiceHistoryModalOpen, setIsServiceHistoryModalOpen] = useState(false);
  const [selectedEmployeeForService, setSelectedEmployeeForService] = useState<any>(null);
  const [incrementForm, setIncrementForm] = useState({
    effectiveDate: format(new Date(), 'yyyy-MM-dd'),
    incrementType: 'Fixed' as 'Fixed' | 'Percentage',
    amount: '',
    notes: ''
  });
  const [serviceStatusForm, setServiceStatusForm] = useState({
    status: 'Active',
    joining_date: format(new Date(), 'yyyy-MM-dd'),
    resignation_date: ''
  });

  useEffect(() => {
    if (user?.companyId) {
      loadInitialData(false);
    }
  }, [user?.companyId]);

  const syncPayrollFromCache = useCallback((colName: string) => {
    if (!user?.companyId) return;
    const snap = erpService.getCachedCollectionSnapshot(colName, user.companyId);
    if (!snap) return;
    switch (colName) {
      case 'employees':
        setEmployees(snap);
        break;
      case 'employee_groups':
        setEmployeeGroups(deduplicateByName(snap));
        break;
      case 'salary_sheets':
        setSalarySheets(snap);
        break;
      case 'advances':
        setAdvances(snap);
        break;
      case 'loans':
        setLoans(snap);
        break;
      case 'attendance':
        setAttendanceRecords(snap);
        break;
      case 'pay_heads':
        setPayHeads(snap);
        break;
      case 'salary_structures':
        setSalaryStructures(snap);
        break;
      case 'ledgers':
        setLedgers(snap);
        break;
    }
  }, [user?.companyId]);

  useCacheSync(
    user?.companyId,
    ['employees', 'employee_groups', 'salary_sheets', 'advances', 'loans', 'attendance', 'pay_heads', 'salary_structures', 'ledgers'],
    syncPayrollFromCache
  );

  // Sync loan EMI calculation
  useEffect(() => {
    if (loanForm.amount && loanForm.emiDuration) {
      const P = parseFloat(loanForm.amount) || 0;
      const R = (parseFloat(loanForm.interestRate || '0') / 100) / 12;
      const N = parseInt(loanForm.emiDuration) || 12;
      if (P > 0 && N > 0) {
        if (R > 0) {
          const emi = (P * R * Math.pow(1 + R, N)) / (Math.pow(1 + R, N) - 1);
          setLoanForm(prev => ({ ...prev, monthlyEMI: emi.toFixed(2) }));
        } else {
          setLoanForm(prev => ({ ...prev, monthlyEMI: (P / N).toFixed(2) }));
        }
      }
    }
  }, [loanForm.amount, loanForm.interestRate, loanForm.emiDuration]);

  const totalMonthDays = useMemo(() => {
    try {
      const monthStart = startOfMonth(new Date(selectedMonth + '-01'));
      const monthEnd = endOfMonth(monthStart);
      return monthEnd.getDate() || 30;
    } catch {
      return 30;
    }
  }, [selectedMonth]);

  // Load and calculate attendance map whenever selectedMonth or attendance changes
  useEffect(() => {
    const newMap: Record<string, { presentDays: number; lwpDays: number; overtimeHours: number }> = {};
    employees.forEach(emp => {
      const empMonthlyAtt = attendanceRecords.filter(
        a => a.employeeId === emp.id && (a.month === selectedMonth || a.date?.startsWith(selectedMonth))
      );
      if (empMonthlyAtt.length > 0) {
        const numericDocs = empMonthlyAtt.filter(a => typeof a.presentDays === 'number');
        if (numericDocs.length > 0) {
          const detDoc = numericDocs.find(a => String(a.id || '').startsWith('att_')) || numericDocs[numericDocs.length - 1];
          newMap[emp.id] = {
            presentDays: Number(detDoc.presentDays) || 0,
            lwpDays: Number(detDoc.lwpDays) || 0,
            overtimeHours: Number(detDoc.overtimeHours) || 0
          };
        } else {
          const present = empMonthlyAtt.reduce((sum, a) => {
            if (a.status === 'Present') return sum + 1;
            if (a.status === 'Half Day') return sum + 0.5;
            return sum;
          }, 0);
          const lwp = empMonthlyAtt.filter(a => a.status === 'Absent').length;
          const overtime = empMonthlyAtt.reduce((sum, a) => sum + (Number(a.overtimeHours) || 0), 0);
          newMap[emp.id] = { presentDays: present, lwpDays: lwp, overtimeHours: overtime };
        }
      } else {
        newMap[emp.id] = {
          presentDays: 0,
          lwpDays: 0,
          overtimeHours: 0
        };
      }
    });
    setMonthlyAttendanceMap(newMap);
  }, [employees, attendanceRecords, selectedMonth, totalMonthDays]);

  async function loadInitialData(forceRefresh = false) {
    if (!user?.companyId) return;
    setLoading(true);
    try {
      const [
        empData,
        groupsData,
        sheetsData,
        advData,
        loansData,
        attData,
        phData,
        structData,
        ledgersData
      ] = await Promise.all([
        erpService.getEmployees(user.companyId, forceRefresh),
        erpService.getEmployeeGroups(user.companyId),
        erpService.getSalarySheets(user.companyId, forceRefresh),
        erpService.getAdvances(user.companyId, forceRefresh),
        erpService.getLoans(user.companyId, forceRefresh),
        erpService.getAttendance(user.companyId, undefined, undefined, forceRefresh),
        erpService.getPayHeads(user.companyId, forceRefresh),
        erpService.getSalaryStructures(user.companyId, undefined, forceRefresh),
        erpService.getLedgers(user.companyId)
      ]);

      setEmployees(empData || []);
      setEmployeeGroups(groupsData || []);
      setSalarySheets(sheetsData || []);
      setAdvances(advData || []);
      setLoans(loansData || []);
      setAttendanceRecords(attData || []);
      setPayHeads(phData || []);
      setSalaryStructures(structData || []);
      setLedgers(ledgersData || []);
    } catch (err) {
      console.error('Error loading payroll data:', err);
      showNotification(t('payWb.msg.loadError'), 'error');
    } finally {
      setLoading(false);
    }
  }

  // --- ATTENDANCE HELPERS ---
  const handleAutoFillAttendance = (days: number) => {
    const newMap = { ...monthlyAttendanceMap };
    employees.forEach(emp => {
      newMap[emp.id] = {
        presentDays: Math.min(days, totalMonthDays),
        lwpDays: 0,
        overtimeHours: newMap[emp.id]?.overtimeHours || 0
      };
    });
    setMonthlyAttendanceMap(newMap);
    showNotification(t('payWb.msg.attendanceFilled'));
  };

  const handleAttendanceChange = (empId: string, field: 'presentDays' | 'lwpDays' | 'overtimeHours', val: number) => {
    setMonthlyAttendanceMap(prev => ({
      ...prev,
      [empId]: {
        ...prev[empId],
        [field]: Math.max(0, val || 0)
      }
    }));
  };

  const handleSaveAttendanceMatrix = async () => {
    if (!user?.companyId) return;
    setLoading(true);
    try {
      const recordsToSave: any[] = [];
      const dateSample = `${selectedMonth}-01`;
      const staleIdsToDelete = attendanceRecords
        .filter(a => (a.month === selectedMonth || a.date?.startsWith(selectedMonth)) && a.id && !String(a.id).startsWith('att_'))
        .map(a => a.id);

      for (const emp of employees) {
        const att = monthlyAttendanceMap[emp.id] || { presentDays: 0, lwpDays: 0, overtimeHours: 0 };
        recordsToSave.push({
          employeeId: emp.id,
          employeeName: emp.name,
          date: dateSample,
          status: att.lwpDays > 0 ? 'Absent' : 'Present',
          presentDays: att.presentDays,
          lwpDays: att.lwpDays,
          overtimeHours: att.overtimeHours,
          month: selectedMonth
        });
      }

      await erpService.bulkCreateAttendance(user.companyId, recordsToSave, staleIdsToDelete);

      // Auto-recalculate only unlocked regular salary sheets (never overwrite Bonus, Paid, or Journal-posted sheets)
      const existingSheets = salarySheets.filter(
        s => s.month === selectedMonth && s.type !== 'Bonus' && s.paymentStatus !== 'Paid' && !s.journalVoucherId
      );
      if (existingSheets.length > 0) {
        for (const sheet of existingSheets) {
          const emp = employees.find(e => e.id === sheet.employeeId);
          if (emp) {
            const calc = calculateEmployeeSalary(emp, selectedMonth);
            await erpService.updateSalarySheet(sheet.id, {
              basicSalary: calc.basicSalary,
              allowances: calc.allowances,
              deductions: calc.deductions,
              advanceDeduction: calc.advanceDeduction,
              loanDeduction: calc.loanDeduction,
              netSalary: calc.netSalary,
              presentDays: calc.presentDays,
              totalDays: calc.totalDays,
              overtimeHours: calc.overtimeHours,
              overtimeAmount: calc.overtimeAmount,
              payBreakdown: calc.payBreakdown
            }, user.companyId);
          }
        }
        showNotification(`${t('payWb.msg.attendanceRecalc')} (${existingSheets.length})`);
      } else {
        showNotification(t('payWb.msg.attendanceSaved'));
      }

      syncPayrollFromCache('attendance');
      syncPayrollFromCache('salary_sheets');
    } catch (err) {
      console.error('Error saving attendance register:', err);
      showNotification(t('payWb.msg.loadError'), 'error');
    } finally {
      setLoading(false);
    }
  };

  // --- CLEAN DUPLICATES & ROW ACTIONS ---
  const handleCleanDuplicates = async () => {
    if (!user?.companyId) return;
    setCleaningDuplicates(true);
    try {
      const res = await erpService.cleanDuplicateSalarySheets(user.companyId, selectedMonth);
      if (res.deletedCount > 0) {
        showNotification(`${t('payWb.msg.cleanedDuplicates')} (${res.deletedCount})`);
      } else {
        showNotification(t('payWb.msg.noDuplicates'), 'info');
      }
      syncPayrollFromCache('salary_sheets');
    } catch (err) {
      console.error('Error cleaning duplicates:', err);
      showNotification(t('payWb.msg.loadError'), 'error');
    } finally {
      setCleaningDuplicates(false);
    }
  };

  const handleDeleteSalarySheetRow = (sheetId: string, empName: string) => {
    if (!user?.companyId) return;
    const targetSheet = salarySheets.find(s => s.id === sheetId);
    if (targetSheet && (targetSheet.paymentStatus === 'Paid' || targetSheet.journalVoucherId)) {
      showNotification(
        language === 'bn'
          ? 'পরিশোধিত (Paid) বা জার্নাল পোস্টকৃত বেতন সারি মুছে ফেলা যাবে না।'
          : 'Cannot delete a salary sheet that is already Paid or posted to a Journal Voucher.',
        'warning'
      );
      return;
    }
    setConfirmDialog({
      title: t('payWb.confirmTitle'),
      subtitle: empName,
      message: `${t('payWb.confirmDeleteSalaryRow')} "${empName}"?`,
      onConfirm: async () => {
        if (!user?.companyId) return;
        try {
          await erpService.deleteSalarySheet(sheetId, user.companyId);
          setSalarySheets(prev => prev.filter(s => s.id !== sheetId));
          showNotification(`${t('payWb.msg.rowRemoved')} ${empName}`);
        } catch (err: any) {
          showNotification(err?.message || t('payWb.msg.loadError'), 'error');
        }
      }
    });
  };

  // --- ADVANCES & LOANS MANAGEMENT ACTIONS ---
  const handleToggleAdvanceStatus = async (advance: any) => {
    if (!user?.companyId) return;
    const nextStatus = advance.status === 'Pending' ? 'Settled' : 'Pending';
    try {
      await erpService.updateAdvance(advance.id, { status: nextStatus }, user.companyId);
      setAdvances(prev => prev.map(a => a.id === advance.id ? { ...a, status: nextStatus } : a));
      showNotification(`${t('payWb.msg.advanceUpdated')} ${nextStatus === 'Settled' ? t('payWb.settled') : t('payWb.statusPending')}`);
    } catch (err) {
      showNotification(t('payWb.msg.loadError'), 'error');
    }
  };

  const handleDeleteAdvance = (advanceId: string, empName?: string) => {
    if (!user?.companyId) return;
    setConfirmDialog({
      title: t('payWb.confirmTitle'),
      subtitle: empName,
      message: t('payWb.confirmDeleteAdvance'),
      onConfirm: async () => {
        if (!user?.companyId) return;
        await erpService.deleteAdvance(advanceId, user.companyId);
        setAdvances(prev => prev.filter(a => a.id !== advanceId));
        showNotification(t('payWb.msg.advanceDeleted'));
      }
    });
  };

  const handleDeleteLoan = (loanId: string, empName?: string) => {
    if (!user?.companyId) return;
    setConfirmDialog({
      title: t('payWb.confirmTitle'),
      subtitle: empName,
      message: t('payWb.confirmDeleteLoan'),
      onConfirm: async () => {
        if (!user?.companyId) return;
        await erpService.deleteLoan(loanId, user.companyId);
        setLoans(prev => prev.filter(l => l.id !== loanId));
        showNotification(t('payWb.msg.loanDeleted'));
      }
    });
  };

  // --- EMPLOYEE INCREMENTS & SERVICE STATUS ACTIONS ---
  const handleOpenIncrementModal = (emp: any) => {
    setSelectedEmployeeForService(emp);
    setIncrementForm({
      effectiveDate: format(new Date(), 'yyyy-MM-dd'),
      incrementType: 'Fixed',
      amount: '',
      notes: ''
    });
    setIsIncrementModalOpen(true);
  };

  const handleOpenServiceHistoryModal = (emp: any) => {
    setSelectedEmployeeForService(emp);
    setServiceStatusForm({
      status: emp.status || 'Active',
      joining_date: emp.joining_date || emp.joiningDate || format(new Date(), 'yyyy-MM-dd'),
      resignation_date: emp.resignation_date || ''
    });
    setIsServiceHistoryModalOpen(true);
  };

  const handleSaveIncrement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user?.companyId || !selectedEmployeeForService) return;
    const oldSalary = Number(selectedEmployeeForService.salary || selectedEmployeeForService.basicSalary || 0);
    const amountVal = parseFloat(incrementForm.amount) || 0;
    if (amountVal <= 0) {
      showNotification('Please enter a valid increment amount', 'warning');
      return;
    }
    const newSalary = incrementForm.incrementType === 'Percentage' 
      ? oldSalary + (oldSalary * amountVal) / 100 
      : oldSalary + amountVal;

    setLoading(true);
    try {
      await erpService.addEmployeeSalaryIncrement(user.companyId, selectedEmployeeForService.id, {
        effectiveDate: incrementForm.effectiveDate,
        previousSalary: oldSalary,
        newSalary,
        incrementAmount: amountVal,
        incrementType: incrementForm.incrementType,
        notes: incrementForm.notes
      });
      showNotification(`Salary increment recorded! New basic: ${formatCurrency(newSalary, baseCurrencySymbol)}`);
      setIsIncrementModalOpen(false);
      setIncrementForm({
        effectiveDate: format(new Date(), 'yyyy-MM-dd'),
        incrementType: 'Fixed',
        amount: '',
        notes: ''
      });
      syncPayrollFromCache('employees');
    } catch (err) {
      showNotification('Failed to save salary increment', 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleSaveServiceStatus = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user?.companyId || !selectedEmployeeForService) return;
    setLoading(true);
    try {
      await erpService.updateEmployeeServiceStatus(user.companyId, selectedEmployeeForService.id, {
        status: serviceStatusForm.status,
        joining_date: serviceStatusForm.joining_date,
        resignation_date: serviceStatusForm.resignation_date || ''
      });
      showNotification('Employee service details updated successfully');
      setIsServiceHistoryModalOpen(false);
      syncPayrollFromCache('employees');
    } catch (err) {
      showNotification('Failed to update service details', 'error');
    } finally {
      setLoading(false);
    }
  };

  // --- CALCULATION ENGINE ---
  const calculateEmployeeSalary = (emp: any, month: string) => {
    const monthStart = startOfMonth(new Date(month + '-01'));
    const monthEnd = endOfMonth(monthStart);
    const totalMonthDays = monthEnd.getDate();

    const att = monthlyAttendanceMap[emp.id] || { presentDays: 0, lwpDays: 0, overtimeHours: 0 };
    const paidDays = att.presentDays;

    const monthStartStr = format(monthStart, 'yyyy-MM-dd');
    const monthEndStr = format(monthEnd, 'yyyy-MM-dd');
    const isInactiveOrOutOfPeriod =
      ((emp.status === 'Resigned' || emp.status === 'Inactive') && paidDays === 0) ||
      (paidDays === 0 && ((emp.resignation_date && emp.resignation_date < monthStartStr) || (emp.joining_date && emp.joining_date > monthEndStr)));

    if (isInactiveOrOutOfPeriod) {
      return {
        basicSalary: 0,
        allowances: 0,
        deductions: 0,
        advanceDeduction: 0,
        loanDeduction: 0,
        overtimeHours: 0,
        overtimeAmount: 0,
        presentDays: 0,
        totalDays: totalMonthDays,
        netSalary: 0,
        payBreakdown: []
      };
    }

    let structures = salaryStructures.filter(s => s.targetType === 'Employee' && s.employeeId === emp.id);
    if (structures.length === 0 && emp.groupId) {
      structures = salaryStructures.filter(s => s.targetType === 'Group' && s.groupId === emp.groupId);
    }
    if (structures.length === 0) {
      structures = salaryStructures.filter(s => s.employeeId === emp.id);
    }

    const baseSalaryNum = parseFloat(emp.salary || emp.basicSalary || '0');
    let calculatedBasic = baseSalaryNum;
    
    if (totalMonthDays > 0 && paidDays < totalMonthDays) {
      calculatedBasic = (baseSalaryNum / totalMonthDays) * paidDays;
    }

    let allowancesTotal = 0;
    let deductionsTotal = 0;
    const breakdown: any[] = [];

    structures.forEach(st => {
      const ph = payHeads.find(p => p.id === st.payHeadId);
      if (!ph) return;

      let val = Number(st.amount) || 0;
      if (ph.calculationType === 'Percentage' && (st.percentage || ph.percentage)) {
        const pct = Number(st.percentage || ph.percentage) || 0;
        val = (baseSalaryNum * pct) / 100;
      } else if (ph.calculationType === 'On Attendance' && totalMonthDays > 0) {
        val = (val / totalMonthDays) * paidDays;
      }

      if (ph.type === 'Earning') {
        allowancesTotal += val;
      } else {
        deductionsTotal += val;
      }

      breakdown.push({
        payHeadId: ph.id,
        payHeadName: ph.name,
        type: ph.type,
        amount: parseFloat(val.toFixed(2))
      });
    });

    let overtimeAmount = 0;
    if (att.overtimeHours > 0) {
      const otPayHead = payHeads.find(p => p.calculationType === 'On Overtime');
      const ratePerHour = otPayHead?.ratePerHour || (baseSalaryNum > 0 ? (baseSalaryNum / (26 * 8)) * 1.5 : 100);
      overtimeAmount = att.overtimeHours * ratePerHour;
      allowancesTotal += overtimeAmount;
      breakdown.push({
        payHeadId: otPayHead?.id || 'ot_comp',
        payHeadName: 'Overtime Compensation',
        type: 'Earning',
        amount: parseFloat(overtimeAmount.toFixed(2))
      });
    }

    const empPendingAdvances = advances.filter(a => a.employeeId === emp.id && a.status === 'Pending');
    const advanceDeduction = empPendingAdvances.reduce((sum, a) => sum + (Number(a.amount) || 0), 0);

    const empActiveLoans = loans.filter(
      l => l.employeeId === emp.id && l.status === 'Active' && Number(l.remainingBalance ?? l.totalRepayable ?? l.amount ?? 0) > 0
    );
    const loanDeduction = Number(
      empActiveLoans.reduce((sum, l) => {
        const rem = Number(l.remainingBalance ?? l.totalRepayable ?? l.amount ?? 0);
        const emi = Math.min(Number(l.monthlyEMI) || 0, Math.max(0, rem));
        return sum + emi;
      }, 0).toFixed(2)
    );

    const netSalary = Math.max(0, calculatedBasic + allowancesTotal - deductionsTotal - advanceDeduction - loanDeduction);

    return {
      basicSalary: parseFloat(calculatedBasic.toFixed(2)),
      allowances: parseFloat(allowancesTotal.toFixed(2)),
      deductions: parseFloat(deductionsTotal.toFixed(2)),
      advanceDeduction,
      loanDeduction,
      overtimeHours: att.overtimeHours,
      overtimeAmount: parseFloat(overtimeAmount.toFixed(2)),
      presentDays: paidDays,
      totalDays: totalMonthDays,
      netSalary: parseFloat(netSalary.toFixed(2)),
      payBreakdown: breakdown
    };
  };

  // --- BATCH PROCESS MONTHLY SALARY (WITH ZERO-DUPLICATE GUARANTEE) ---
  const handleProcessMonthlySalary = async () => {
    if (!user?.companyId) return;
    setLoading(true);
    try {
      const selectedGroupObj = derivedEmployeeGroups.find(g => g.id === selectedGroupFilter);
      const targetEmployees = selectedGroupFilter === 'all'
        ? employees
        : employees.filter(e =>
            e.groupId === selectedGroupFilter ||
            e.department === selectedGroupFilter ||
            (selectedGroupObj && e.department && e.department.toLowerCase() === selectedGroupObj.name.toLowerCase())
          );

      if (targetEmployees.length === 0) {
        showNotification(t('payWb.msg.noEmployeesGroup'), 'warning');
        setLoading(false);
        return;
      }

      // Skip Bonus sheets so regular payroll runs never overwrite/delete festival bonuses
      const existingSheets = salarySheets.filter(s => s.month === selectedMonth && s.type !== 'Bonus');
      const batchToCreate: any[] = [];
      const sheetsToUpdate: any[] = [];
      const redundantDuplicatesToDelete: string[] = [];

      const lockedRank = (s: any) => (s.paymentStatus === 'Paid' ? 2 : 0) + (s.journalVoucherId ? 1 : 0);

      for (const emp of targetEmployees) {
        const matchingExisting = existingSheets
          .filter(s => s.employeeId === emp.id)
          .sort((a, b) => lockedRank(b) - lockedRank(a));
        const primaryExisting = matchingExisting[0];

        if (matchingExisting.length > 1) {
          for (let i = 1; i < matchingExisting.length; i++) {
            const dup = matchingExisting[i];
            if (dup.paymentStatus !== 'Paid' && !dup.journalVoucherId) {
              redundantDuplicatesToDelete.push(dup.id);
            }
          }
        }

        if (primaryExisting && (primaryExisting.paymentStatus === 'Paid' || primaryExisting.journalVoucherId)) {
          continue;
        }

        const calc = calculateEmployeeSalary(emp, selectedMonth);
        if (!primaryExisting && (emp.status === 'Resigned' || emp.status === 'Inactive') && calc.presentDays === 0 && calc.netSalary === 0) {
          continue;
        }

        const sheetPayload = {
          companyId: user.companyId,
          employeeId: emp.id,
          employeeName: emp.name,
          month: selectedMonth,
          basicSalary: calc.basicSalary,
          allowances: calc.allowances,
          deductions: calc.deductions,
          advanceDeduction: calc.advanceDeduction,
          loanDeduction: calc.loanDeduction,
          netSalary: calc.netSalary,
          paymentStatus: primaryExisting?.paymentStatus || 'Pending',
          paymentDate: primaryExisting?.paymentDate || '',
          journalVoucherId: primaryExisting?.journalVoucherId || '',
          journalVoucherNo: primaryExisting?.journalVoucherNo || '',
          presentDays: calc.presentDays,
          totalDays: calc.totalDays,
          overtimeHours: calc.overtimeHours,
          overtimeAmount: calc.overtimeAmount,
          payBreakdown: calc.payBreakdown,
          type: 'Salary'
        };

        if (primaryExisting) {
          sheetsToUpdate.push({ id: primaryExisting.id, data: sheetPayload });
        } else {
          batchToCreate.push(sheetPayload);
        }
      }

      for (const dupId of redundantDuplicatesToDelete) {
        await erpService.deleteSalarySheet(dupId, user.companyId);
      }
      for (const item of batchToCreate) {
        await erpService.createSalarySheet(user.companyId, item);
      }
      for (const item of sheetsToUpdate) {
        await erpService.updateSalarySheet(item.id, item.data, user.companyId);
      }

      showNotification(`${t('payWb.msg.processed')} (${targetEmployees.length})`);
      syncPayrollFromCache('salary_sheets');
    } catch (err) {
      console.error('Error processing monthly payroll:', err);
      showNotification(t('payWb.msg.loadError'), 'error');
    } finally {
      setLoading(false);
    }
  };

  // --- POST ACCOUNTING JOURNAL VOUCHER ---
  const handlePostJournalVoucher = async () => {
    if (!user?.companyId) return;
    const currentMonthSheets = salarySheets.filter(s => s.month === selectedMonth);
    if (currentMonthSheets.length === 0) {
      showNotification(t('payWb.msg.calcFirst'), 'warning');
      return;
    }

    const unpostedSheets = currentMonthSheets.filter(s => !s.journalVoucherId);
    if (unpostedSheets.length === 0) {
      showNotification(t('payWb.msg.alreadyPosted'), 'info');
      return;
    }

    setLoading(true);
    try {
      const totalGross = unpostedSheets.reduce(
        (sum, s) => sum + (s.type === 'Bonus' ? Number(s.netSalary || s.allowances || 0) : (Number(s.basicSalary || 0) + Number(s.allowances || 0))),
        0
      );
      const totalNet = unpostedSheets.reduce((sum, s) => sum + (Number(s.netSalary) || 0), 0);
      const totalAdvance = unpostedSheets.reduce((sum, s) => sum + (Number(s.advanceDeduction) || 0), 0);
      const totalLoan = unpostedSheets.reduce((sum, s) => sum + (Number(s.loanDeduction) || 0), 0);
      const totalDeductions = unpostedSheets.reduce((sum, s) => sum + (Number(s.deductions) || 0), 0);

      const result = await erpService.postPayrollJournalVoucher(
        user.companyId,
        {
          month: selectedMonth,
          date: format(endOfMonth(new Date(`${selectedMonth}-01`)), 'yyyy-MM-dd'),
          totalGross,
          totalNet,
          totalAdvanceDeduction: totalAdvance,
          totalLoanDeduction: totalLoan,
          totalOtherDeductions: totalDeductions,
          employeeCount: unpostedSheets.length,
          sheetIds: unpostedSheets.map(s => s.id)
        },
        user.uid
      );

      showNotification(`${t('payWb.msg.journalPosted')} #${(result as any)?.v_no || result?.serial_no || 'JV'}`);
      syncPayrollFromCache('salary_sheets');
      syncPayrollFromCache('ledgers');
    } catch (err) {
      console.error('Error posting journal voucher:', err);
      showNotification(t('payWb.msg.journalError'), 'error');
    } finally {
      setLoading(false);
    }
  };

  // --- DISBURSEMENT PAYMENT ---
  const handleDisbursementSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user?.companyId || !disbursementForm.paymentLedgerId) return;

    const currentMonthSheets = salarySheets.filter(s => s.month === selectedMonth && s.paymentStatus !== 'Paid');
    if (currentMonthSheets.length === 0) {
      showNotification(t('payWb.msg.noPendingDisbursement'), 'warning');
      setIsDisbursementModalOpen(false);
      return;
    }

    setLoading(true);
    try {
      const selectedLedger = ledgers.find(l => l.id === disbursementForm.paymentLedgerId);
      const totalAmount = currentMonthSheets.reduce((sum, s) => sum + (Number(s.netSalary) || 0), 0);

      const salaryEmpIds = new Set(
        currentMonthSheets.filter(s => s.type !== 'Bonus' && s.employeeId).map(s => s.employeeId)
      );
      const advanceIdsToSettle =
        salaryEmpIds.size > 0
          ? advances
              .filter(a => a.status === 'Pending' && salaryEmpIds.has(a.employeeId))
              .map(a => a.id)
          : [];
      const loanDeductionsToApply =
        salaryEmpIds.size > 0
          ? loans
              .filter(l => {
                const rem = Number(l.remainingBalance ?? l.totalRepayable ?? l.amount ?? 0);
                return l.status === 'Active' && salaryEmpIds.has(l.employeeId) && rem > 0;
              })
              .map(l => {
                const rem = Number(l.remainingBalance ?? l.totalRepayable ?? l.amount ?? 0);
                const deduction = Math.min(Number(l.monthlyEMI) || 0, Math.max(0, rem));
                return {
                  loanId: l.id,
                  deductionAmount: deduction,
                  currentRemaining: rem
                };
              })
              .filter(d => d.deductionAmount > 0)
          : [];

      await erpService.disbursePayrollPayment(
        user.companyId,
        {
          month: selectedMonth,
          paymentDate: disbursementForm.paymentDate,
          bankOrCashLedgerId: selectedLedger?.id || '',
          bankOrCashLedgerName: selectedLedger?.name || 'Cash/Bank',
          totalAmount,
          sheetIds: currentMonthSheets.map(s => s.id),
          advanceIds: advanceIdsToSettle,
          loanDeductions: loanDeductionsToApply
        },
        user.uid
      );

      showNotification(`${t('payWb.msg.disbursed')} ${selectedLedger?.name || ''} (${formatCurrency(totalAmount, baseCurrencySymbol)})`);
      setIsDisbursementModalOpen(false);
      syncPayrollFromCache('salary_sheets');
      syncPayrollFromCache('advances');
      syncPayrollFromCache('loans');
      syncPayrollFromCache('ledgers');
    } catch (err) {
      console.error('Error disbursing payroll:', err);
      showNotification(t('payWb.msg.disburseError'), 'error');
    } finally {
      setLoading(false);
    }
  };

  // --- CRUD: PAY COMPONENTS ---
  const handleSavePayComponent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user?.companyId || !componentForm.name) return;

    setLoading(true);
    try {
      const payload = {
        name: componentForm.name,
        type: componentForm.type,
        calculationType: componentForm.calculationType,
        basePayHeadId: componentForm.basePayHeadId || null,
        percentage: componentForm.percentage ? parseFloat(componentForm.percentage) : 0,
        ratePerHour: componentForm.ratePerHour ? parseFloat(componentForm.ratePerHour) : 0,
        expenseLedgerId: componentForm.expenseLedgerId || null,
        description: componentForm.description
      };

      if (editingPayHead) {
        await erpService.updatePayHead(editingPayHead.id, payload, user.companyId);
        showNotification('Pay Component updated');
      } else {
        await erpService.createPayHead(user.companyId, payload);
        showNotification('Pay Component created');
      }

      setIsPayComponentModalOpen(false);
      setEditingPayHead(null);
      setComponentForm({
        name: '',
        type: 'Earning',
        calculationType: 'Fixed',
        basePayHeadId: '',
        percentage: '',
        ratePerHour: '',
        expenseLedgerId: '',
        description: ''
      });
      syncPayrollFromCache('pay_heads');
    } catch (err) {
      showNotification('Failed to save pay component', 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleDeletePayHead = (id: string, name?: string) => {
    setConfirmDialog({
      title: t('payWb.confirmTitle'),
      subtitle: name,
      message: t('payWb.confirmDeletePayHead'),
      onConfirm: async () => {
        setLoading(true);
        try {
          await erpService.deletePayHead(id, user?.companyId);
          showNotification(t('payWb.msg.payHeadDeleted'));
          syncPayrollFromCache('pay_heads');
        } finally {
          setLoading(false);
        }
      }
    });
  };

  // --- CRUD: EMPLOYEE GROUPS ---
  const handleSaveGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user?.companyId || !groupForm.name) return;

    setLoading(true);
    try {
      await erpService.createEmployeeGroup(user.companyId, {
        name: groupForm.name,
        description: groupForm.description
      });
      showNotification('Employee Group created');
      setIsGroupModalOpen(false);
      setGroupForm({ name: '', description: '' });
      syncPayrollFromCache('employee_groups');
    } catch (err: any) {
      showNotification(err.message || 'Failed to create group', 'error');
    } finally {
      setLoading(false);
    }
  };

  // --- CRUD: SALARY STRUCTURES ---
  const handleOpenStructureModal = (targetType: 'Group' | 'Employee', targetId: string) => {
    setStructureTargetType(targetType);
    setStructureTargetId(targetId);
    
    const existing = salaryStructures.filter(s => 
      targetType === 'Group' 
        ? s.targetType === 'Group' && s.groupId === targetId 
        : (s.targetType === 'Employee' && s.employeeId === targetId) || (s.employeeId === targetId)
    );

    if (existing.length > 0) {
      setStructureEntries(existing.map(s => ({
        payHeadId: s.payHeadId,
        amount: s.amount || 0,
        percentage: s.percentage || 0
      })));
    } else {
      setStructureEntries([]);
    }
    setIsStructureModalOpen(true);
  };

  const handleSaveStructure = async () => {
    if (!user?.companyId || !structureTargetId) return;

    const oldEntries = salaryStructures.filter(s =>
      structureTargetType === 'Group'
        ? s.targetType === 'Group' && s.groupId === structureTargetId
        : (s.targetType === 'Employee' && s.employeeId === structureTargetId) || (s.employeeId === structureTargetId)
    );
    const oldIds = oldEntries.map(old => old.id).filter(Boolean);

    const newPayloads = structureEntries
      .filter(entry => entry.payHeadId)
      .map(entry => {
        const ph = payHeads.find(p => p.id === entry.payHeadId);
        return {
          targetType: structureTargetType,
          groupId: structureTargetType === 'Group' ? structureTargetId : null,
          employeeId: structureTargetType === 'Employee' ? structureTargetId : null,
          payHeadId: entry.payHeadId,
          payHeadName: ph?.name || 'Component',
          amount: Number(entry.amount) || 0,
          percentage: Number(entry.percentage) || 0,
          effectiveFrom: format(new Date(), 'yyyy-MM-dd')
        };
      });

    if (oldIds.length === 0 && newPayloads.length === 0) {
      showNotification(t('payWb.msg.structureEmpty'), 'warning');
      return;
    }

    setLoading(true);
    try {
      await erpService.replaceSalaryStructures(user.companyId, oldIds, newPayloads);
      syncPayrollFromCache('salary_structures');
      showNotification(t('payWb.msg.structureSaved'));
      setIsStructureModalOpen(false);
    } catch (err: any) {
      showNotification(err?.message || t('payWb.msg.structureSaveError'), 'error');
    } finally {
      setLoading(false);
    }
  };

  // --- CRUD: ADVANCES & LOANS ---
  const handleSaveAdvance = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user?.companyId || !advanceForm.employeeId || !advanceForm.amount) return;

    setLoading(true);
    try {
      const emp = employees.find(e => e.id === advanceForm.employeeId);
      await erpService.createAdvance(user.companyId, {
        employeeId: advanceForm.employeeId,
        employeeName: emp?.name || 'Staff',
        amount: parseFloat(advanceForm.amount),
        date: advanceForm.date,
        reason: advanceForm.reason,
        status: 'Pending'
      });
      showNotification('Staff Advance recorded');
      setIsAdvanceModalOpen(false);
      setAdvanceForm({ employeeId: '', amount: '', date: format(new Date(), 'yyyy-MM-dd'), reason: '' });
      syncPayrollFromCache('advances');
    } catch (err) {
      showNotification('Failed to record advance', 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleSaveLoan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user?.companyId || !loanForm.employeeId || !loanForm.amount) return;

    setLoading(true);
    try {
      const emp = employees.find(e => e.id === loanForm.employeeId);
      const amt = parseFloat(loanForm.amount) || 0;
      const interestRate = parseFloat(loanForm.interestRate || '0') || 0;
      const durationMonths = parseInt(loanForm.emiDuration || '12') || 12;
      const monthlyEMI = parseFloat(loanForm.monthlyEMI || '0') || 0;
      const totalRepayable =
        interestRate > 0 && monthlyEMI > 0
          ? Number((monthlyEMI * durationMonths).toFixed(2))
          : amt;

      await erpService.createLoan(user.companyId, {
        employeeId: loanForm.employeeId,
        employeeName: emp?.name || 'Staff',
        amount: amt,
        date: loanForm.date,
        interestRate,
        emiDuration: durationMonths,
        totalRepayable,
        monthlyEMI,
        remainingBalance: totalRepayable,
        status: 'Active'
      });
      showNotification('Employee Loan recorded');
      setIsLoanModalOpen(false);
      setLoanForm({ employeeId: '', amount: '', date: format(new Date(), 'yyyy-MM-dd'), interestRate: '0', emiDuration: '12', monthlyEMI: '' });
      syncPayrollFromCache('loans');
    } catch (err) {
      showNotification('Failed to record loan', 'error');
    } finally {
      setLoading(false);
    }
  };

  // --- GENERATE FESTIVAL BONUSES ---
  const handleGenerateBonuses = async () => {
    if (!user?.companyId) return;
    const targetDate = bonusDate ? new Date(bonusDate) : null;
    if (!targetDate || Number.isNaN(targetDate.getTime())) {
      showNotification(t('payWb.msg.bonusInvalidDate'), 'error');
      return;
    }

    const targetMonth = format(targetDate, 'yyyy-MM');
    const existingBonusEmpIds = new Set(
      salarySheets
        .filter(
          s =>
            s.type === 'Bonus' &&
            s.month === targetMonth &&
            String(s.bonusType || '') === String(bonusType || '') &&
            s.employeeId
        )
        .map(s => String(s.employeeId))
    );

    let skippedDuplicates = 0;
    let skippedMissingJoining = 0;

    setLoading(true);
    try {
      const batch: any[] = [];
      for (const emp of employees) {
        const empId = String(emp.id || '');
        if (!empId) continue;
        if (existingBonusEmpIds.has(empId)) {
          skippedDuplicates++;
          continue;
        }

        const salary = Number(emp.salary ?? emp.basicSalary ?? 0);
        if (!Number.isFinite(salary) || salary <= 0) continue;

        let baseBonus = salary;
        if (bonusBasis === 'Half') {
          baseBonus = salary / 2;
        } else if (bonusBasis === 'Pro-rata') {
          if (!emp.joining_date) {
            skippedMissingJoining++;
            continue;
          }
          const joiningDate = new Date(emp.joining_date);
          if (Number.isNaN(joiningDate.getTime())) {
            skippedMissingJoining++;
            continue;
          }
          const daysServed = Math.max(0, differenceInDays(targetDate, joiningDate));
          baseBonus = daysServed >= 365 ? salary : (salary * (daysServed / 365));
        }

        if (!Number.isFinite(baseBonus) || baseBonus <= 0) continue;

        existingBonusEmpIds.add(empId);
        const roundedBonus = parseFloat(baseBonus.toFixed(2));
        batch.push({
          companyId: user.companyId,
          employeeId: emp.id,
          employeeName: emp.name,
          month: targetMonth,
          basicSalary: salary,
          allowances: roundedBonus,
          deductions: 0,
          advanceDeduction: 0,
          loanDeduction: 0,
          netSalary: roundedBonus,
          paymentStatus: 'Pending',
          type: 'Bonus',
          bonusType: bonusType,
          paymentDate: bonusDate
        });
      }

      if (batch.length === 0) {
        if (skippedDuplicates > 0 && skippedMissingJoining === 0) {
          showNotification(t('payWb.msg.bonusDuplicateAll'), 'info');
        } else {
          showNotification(
            t('payWb.msg.bonusNoEligible', {
              duplicates: skippedDuplicates,
              missingJoining: skippedMissingJoining
            }),
            'warning'
          );
        }
        return;
      }

      for (const b of batch) {
        await erpService.createSalarySheet(user.companyId, b);
      }

      syncPayrollFromCache('salary_sheets');
      if (skippedDuplicates > 0 || skippedMissingJoining > 0) {
        showNotification(
          t('payWb.msg.bonusGeneratedWithSkips', {
            count: batch.length,
            duplicates: skippedDuplicates,
            missingJoining: skippedMissingJoining
          }),
          'success'
        );
      } else {
        showNotification(t('payWb.msg.bonusGenerated', { count: batch.length }));
      }
      setActiveTab('processing');
    } catch (err: any) {
      showNotification(err?.message || t('payWb.msg.bonusGenerateError'), 'error');
    } finally {
      setLoading(false);
    }
  };

  // --- DERIVED & AGGREGATED EMPLOYEE GROUPS / DEPARTMENTS ---
  const derivedEmployeeGroups = useMemo(() => {
    const list: any[] = [...employeeGroups];
    const groupNames = new Set(list.map(g => (g.name || '').trim().toLowerCase()));

    // Collect departments and roles from employees
    employees.forEach(emp => {
      const dept = (emp.department || '').trim();
      if (dept && !groupNames.has(dept.toLowerCase())) {
        groupNames.add(dept.toLowerCase());
        list.push({
          id: `dept_${dept.toLowerCase().replace(/[^a-z0-9]/g, '_')}`,
          name: dept,
          description: `Department assigned in Employee records`,
          isDepartment: true
        });
      }
    });

    if (list.length === 0) {
      list.push({
        id: 'general_dept',
        name: 'General Staff',
        description: 'Standard staff group',
        isDepartment: true
      });
    }

    return list;
  }, [employeeGroups, employees]);

  // --- FILTERED SALARY SHEETS FOR PROCESSING VIEW ---
  const filteredSheets = useMemo(() => {
    return salarySheets.filter(s => {
      const matchMonth = s.month === selectedMonth;
      const matchStatus = statusFilter === 'all' || s.paymentStatus === statusFilter;
      const emp = employees.find(e => e.id === s.employeeId);
      
      let matchGroup = selectedGroupFilter === 'all';
      if (!matchGroup && emp) {
        if (emp.groupId === selectedGroupFilter || emp.department === selectedGroupFilter) {
          matchGroup = true;
        } else {
          const selectedGroupObj = derivedEmployeeGroups.find(g => g.id === selectedGroupFilter);
          if (selectedGroupObj && emp.department && emp.department.toLowerCase() === selectedGroupObj.name.toLowerCase()) {
            matchGroup = true;
          }
        }
      }

      const matchSearch = !searchEmployeeQuery || 
        s.employeeName?.toLowerCase().includes(searchEmployeeQuery.toLowerCase()) || 
        emp?.designation?.toLowerCase().includes(searchEmployeeQuery.toLowerCase());
      return matchMonth && matchStatus && matchGroup && matchSearch;
    });
  }, [salarySheets, selectedMonth, statusFilter, selectedGroupFilter, searchEmployeeQuery, employees, derivedEmployeeGroups]);

  // Processing summary metrics (Bonus sheets contribute only net/bonus amount, not basic+bonus)
  const totalGross = useMemo(
    () =>
      filteredSheets.reduce(
        (sum, s) =>
          sum + (s.type === 'Bonus' ? Number(s.netSalary || s.allowances || 0) : (Number(s.basicSalary || 0) + Number(s.allowances || 0))),
        0
      ),
    [filteredSheets]
  );
  const totalDeductions = useMemo(
    () => filteredSheets.reduce((sum, s) => sum + (Number(s.deductions || 0) + Number(s.advanceDeduction || 0) + Number(s.loanDeduction || 0)), 0),
    [filteredSheets]
  );
  const totalNet = useMemo(() => filteredSheets.reduce((sum, s) => sum + (Number(s.netSalary) || 0), 0), [filteredSheets]);
  const isVoucherPosted = useMemo(() => filteredSheets.length > 0 && filteredSheets.every(s => s.journalVoucherId), [filteredSheets]);

  const formatCount = (n: any) => {
    const v = Number(n) || 0;
    return Number.isInteger(v) ? String(v) : String(Number(v.toFixed(2)));
  };

  // Payroll Export Helpers (Print, PDF, Excel, WhatsApp, Email)
  const payrollSubtitle = `${t('payWb.reportSubtitle')}: ${selectedMonth} · ${filteredSheets.length} ${t('payWb.staffSuffix')}`;

  const buildPayrollPrintHtml = () => {
    const totalBasic = filteredSheets.reduce(
      (sum, s) => sum + (s.type === 'Bonus' ? 0 : Number(s.basicSalary) || 0),
      0
    );
    const totalAllowances = filteredSheets.reduce(
      (sum, s) => sum + (Number(s.allowances) || 0),
      0
    );
    const rows: ReportPrintRow[] = filteredSheets.map((s, i) => ({
      cells: [
        String(i + 1),
        s.type === 'Bonus' ? `${s.employeeName} (${s.bonusType || t('payWb.bonusTag')})` : s.employeeName,
        s.type === 'Bonus'
          ? '—'
          : `${formatCount(s.presentDays ?? Math.min(26, totalMonthDays))}/${formatCount(s.totalDays ?? totalMonthDays)}`,
        s.type === 'Bonus' ? '—' : formatNumber(s.basicSalary),
        formatNumber(s.allowances),
        formatNumber((Number(s.deductions) || 0) + (Number(s.advanceDeduction) || 0) + (Number(s.loanDeduction) || 0)),
        formatNumber(s.netSalary),
      ],
    }));
    if (filteredSheets.length > 0) {
      rows.push({
        cells: [
          '',
          'GRAND TOTAL',
          '',
          formatNumber(totalBasic),
          formatNumber(totalAllowances),
          formatNumber(totalDeductions),
          formatNumber(totalNet),
        ],
        isTotal: true,
      });
    }
    return buildReportPrintHtml({
      title: t('payWb.reportTitle'),
      subtitle: payrollSubtitle,
      settings,
      company,
      orientation: 'landscape',
      summaryCards: [
        { label: t('payWb.kpi.employeesProcessed'), value: `${filteredSheets.length} / ${employees.length}` },
        { label: t('payWb.kpi.grossComp'), value: formatCurrency(totalGross, baseCurrencySymbol) },
        { label: t('payWb.kpi.totalDeductions'), value: formatCurrency(totalDeductions, baseCurrencySymbol) },
        { label: t('payWb.kpi.netPayable'), value: formatCurrency(totalNet, baseCurrencySymbol) },
      ],
      sections: [
        {
          columns: [
            { label: '#', align: 'center', width: '6%' },
            { label: t('payWb.col.staff'), align: 'left', width: '24%' },
            { label: t('payWb.col.daysWorked'), align: 'center', width: '12%' },
            { label: t('payWb.col.basicPay'), align: 'right', width: '14%' },
            { label: t('payWb.col.allowancesOt'), align: 'right', width: '14%' },
            { label: t('payWb.col.deductions'), align: 'right', width: '14%' },
            { label: t('payWb.col.netPayable'), align: 'right', width: '16%' },
          ],
          rows,
        },
      ],
    });
  };

  const handlePrintSinglePayslip = () => {
    if (!payslipData) return;
    const breakdown = Array.isArray(payslipData.payBreakdown) ? payslipData.payBreakdown : [];
    const earningBreakdown = breakdown.filter((b: any) => b.type === 'Earning');
    const deductionBreakdown = breakdown.filter((b: any) => b.type === 'Deduction');
    const earnings =
      payslipData.type === 'Bonus'
        ? [{ label: payslipData.bonusType || 'Bonus', amount: Number(payslipData.netSalary || payslipData.allowances || 0) }]
        : [
            { label: 'Basic Pay', amount: Number(payslipData.basicSalary) || 0 },
            ...(earningBreakdown.length > 0
              ? earningBreakdown.map((b: any) => ({
                  label: b.payHeadName || 'Allowance',
                  amount: Number(b.amount) || 0,
                }))
              : Number(payslipData.allowances) > 0
                ? [{ label: 'Allowances & OT', amount: Number(payslipData.allowances) || 0 }]
                : []),
          ];
    const deductions = [
      ...(Number(payslipData.advanceDeduction) > 0
        ? [{ label: 'Staff Advance Recovery', amount: Number(payslipData.advanceDeduction) }]
        : []),
      ...(Number(payslipData.loanDeduction) > 0
        ? [{ label: 'Loan EMI Recovery', amount: Number(payslipData.loanDeduction) }]
        : []),
      ...(deductionBreakdown.length > 0
        ? deductionBreakdown.map((b: any) => ({
            label: b.payHeadName || 'Deduction',
            amount: Number(b.amount) || 0,
          }))
        : Number(payslipData.deductions) > 0
          ? [{ label: 'Deductions', amount: Number(payslipData.deductions) || 0 }]
          : []),
    ];
    executePrint(
      buildPayslipsPrintHtml({
        slips: [
          {
            employeeName: payslipData.employeeName || payslipData.employee?.name || '—',
            employeeId: payslipData.employee?.employeeId || payslipData.employeeId || '—',
            designation: payslipData.employee?.designation || 'Staff',
            department: payslipData.employee?.department || '—',
            periodLabel: `Pay Period: ${payslipData.month || selectedMonth}`,
            title:
              payslipData.type === 'Bonus'
                ? `${payslipData.bonusType || 'BONUS'} PAYSLIP`
                : 'MONTHLY SALARY & COMPENSATION STATEMENT',
            status: payslipData.paymentStatus || 'Pending',
            daysWorkedLabel:
              payslipData.type !== 'Bonus'
                ? `${formatCount(payslipData.presentDays ?? 0)} / ${formatCount(payslipData.totalDays ?? totalMonthDays)} Days`
                : undefined,
            overtimeLabel:
              Number(payslipData.overtimeHours) > 0
                ? `${formatCount(payslipData.overtimeHours)} Hours`
                : undefined,
            earnings,
            deductions,
            netSalary: Number(payslipData.netSalary) || 0,
          },
        ],
        settings,
        company,
        currency: baseCurrencySymbol,
        documentTitle: `Payslip - ${payslipData.employeeName || 'Employee'} (${payslipData.month || selectedMonth})`,
      })
    );
  };

  const handlePrintPayroll = () => executePrint(buildPayrollPrintHtml());

  const handleDownloadPayrollPDF = () => {
    printToPDF({
      title: t('payWb.reportTitle'),
      subtitle: payrollSubtitle,
      fileName: `Payroll_Register_${selectedMonth}`,
      htmlContent: buildPayrollPrintHtml(),
      settings,
      company,
      orientation: 'landscape',
    });
  };

  const handleDownloadPayrollExcel = () => {
    const colStaff = t('payWb.col.staff');
    const colDays = t('payWb.col.daysWorked');
    const colBasic = t('payWb.col.basicPay');
    const colAllow = t('payWb.col.allowancesOt');
    const colDed = t('payWb.col.deductions');
    const colNet = t('payWb.col.netPayable');
    const colStatus = t('payWb.col.status');
    const headers = ['#', colStaff, colDays, colBasic, colAllow, colDed, colNet, colStatus];
    const rows = filteredSheets.map((s, i) => ({
      '#': i + 1,
      [colStaff]: s.type === 'Bonus' ? `${s.employeeName} (${s.bonusType || t('payWb.bonusTag')})` : s.employeeName,
      [colDays]: s.type === 'Bonus' ? '—' : `${s.presentDays ?? Math.min(26, totalMonthDays)}/${s.totalDays ?? totalMonthDays}`,
      [colBasic]: s.type === 'Bonus' ? 0 : Number(s.basicSalary || 0),
      [colAllow]: Number(s.allowances || 0),
      [colDed]: Number((Number(s.deductions) || 0) + (Number(s.advanceDeduction) || 0) + (Number(s.loanDeduction) || 0)),
      [colNet]: Number(s.netSalary || 0),
      [colStatus]: s.paymentStatus || 'Pending',
    }));
    exportStructuredExcel({
      fileName: `Payroll_Register_${selectedMonth}`,
      sheetName: 'Payroll Register',
      title: t('payWb.reportTitle'),
      subtitle: payrollSubtitle,
      headers,
      rows,
      settings,
      company,
    });
  };

  const handleSharePayrollWhatsapp = () => {
    const msg = [
      `*${t('payWb.reportTitle')}*`,
      payrollSubtitle,
      `${t('payWb.kpi.grossComp')}: ${formatCurrency(totalGross, baseCurrencySymbol)}`,
      `${t('payWb.kpi.totalDeductions')}: ${formatCurrency(totalDeductions, baseCurrencySymbol)}`,
      `${t('payWb.kpi.netPayable')}: ${formatCurrency(totalNet, baseCurrencySymbol)}`,
    ].join('\n');
    const link = document.createElement('a');
    link.href = `https://wa.me/?text=${encodeURIComponent(msg)}`;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.click();
  };

  const handleEmailPayrollReport = () => {
    shareReportViaEmail({
      title: t('payWb.reportTitle'),
      subtitle: payrollSubtitle,
      settings,
      company,
      summaryLines: [
        `${t('payWb.kpi.employeesProcessed')}: ${filteredSheets.length} / ${employees.length}`,
        `${t('payWb.kpi.grossComp')}: ${formatCurrency(totalGross, baseCurrencySymbol)}`,
        `${t('payWb.kpi.totalDeductions')}: ${formatCurrency(totalDeductions, baseCurrencySymbol)}`,
        `${t('payWb.kpi.netPayable')}: ${formatCurrency(totalNet, baseCurrencySymbol)}`,
      ],
    });
  };

  // Bank & Cash ledgers for payment disbursement
  const bankAndCashLedgers = useMemo(() => {
    return ledgers.filter(l => 
      l.group_name?.includes('Bank') || 
      l.group_name?.includes('Cash') ||
      (l.nature === 'Asset' && (l.name.toLowerCase().includes('bank') || l.name.toLowerCase().includes('cash')))
    );
  }, [ledgers]);

  // =========================================================================
  // --- ANALYTICS DASHBOARD DATA COMPUTATION (GENUINE HISTORICAL DATA) ---
  // =========================================================================
  const analyticsMonths = useMemo(() => {
    const list: string[] = [];
    const base = new Date();
    for (let i = analyticsMonthsCount - 1; i >= 0; i--) {
      list.push(format(subMonths(base, i), 'yyyy-MM'));
    }
    return list;
  }, [analyticsMonthsCount]);

  const monthlyAnalyticsData = useMemo(() => {
    return analyticsMonths.map(mStr => {
      const monthSheets = salarySheets.filter(s => s.month === mStr);
      const gross = monthSheets.reduce(
        (sum, s) =>
          sum + (s.type === 'Bonus' ? Number(s.netSalary || s.allowances || 0) : (Number(s.basicSalary || 0) + Number(s.allowances || 0))),
        0
      );
      const deductions = monthSheets.reduce((sum, s) => sum + (Number(s.deductions || 0) + Number(s.advanceDeduction || 0) + Number(s.loanDeduction || 0)), 0);
      const net = monthSheets.reduce((sum, s) => sum + Number(s.netSalary || 0), 0);
      const bonus = monthSheets.filter(s => s.type === 'Bonus').reduce((sum, s) => sum + Number(s.netSalary || 0), 0);
      const headcount = new Set(monthSheets.map(s => s.employeeId)).size;

      return {
        month: mStr,
        label: format(new Date(mStr + '-01'), 'MMM yy'),
        gross,
        deductions,
        net,
        bonus,
        headcount
      };
    });
  }, [analyticsMonths, salarySheets]);

  // Analytics KPI aggregates across selected period
  const analyticsKPIs = useMemo(() => {
    const totalGrossAll = monthlyAnalyticsData.reduce((sum, m) => sum + m.gross, 0);
    const totalDeductionsAll = monthlyAnalyticsData.reduce((sum, m) => sum + m.deductions, 0);
    const totalBonusAll = monthlyAnalyticsData.reduce((sum, m) => sum + m.bonus, 0);
    const totalNetAll = monthlyAnalyticsData.reduce((sum, m) => sum + m.net, 0);
    const monthsWithData = monthlyAnalyticsData.filter(m => m.headcount > 0);
    const avgMonthlyCost = monthsWithData.length > 0 ? (totalGrossAll / monthsWithData.length) : 0;
    const avgPerStaff = employees.length > 0 ? (totalNetAll / (employees.length * (monthsWithData.length || 1))) : 0;

    return {
      totalGrossAll,
      totalDeductionsAll,
      totalBonusAll,
      totalNetAll,
      avgMonthlyCost,
      avgPerStaff
    };
  }, [monthlyAnalyticsData, employees]);

  // Department cost breakdown across the analytics window
  const departmentBreakdown = useMemo(() => {
    const periodMonthsSet = new Set(analyticsMonths);
    const filteredPeriodSheets = salarySheets.filter(s => periodMonthsSet.has(s.month));
    const totalCost = filteredPeriodSheets.reduce((sum, s) => sum + Number(s.netSalary || 0), 0);

    const map = new Map<string, { name: string; amount: number; staffCount: Set<string> }>();
    
    // Initialize groups
    employeeGroups.forEach(g => {
      map.set(g.id, { name: g.name, amount: 0, staffCount: new Set() });
    });

    filteredPeriodSheets.forEach(s => {
      const emp = employees.find(e => e.id === s.employeeId);
      const gId = emp?.groupId || 'unassigned';
      const gName = employeeGroups.find(g => g.id === gId)?.name || emp?.department || 'General Staff';
      
      if (!map.has(gId)) {
        map.set(gId, { name: gName, amount: 0, staffCount: new Set() });
      }
      const entry = map.get(gId)!;
      entry.amount += Number(s.netSalary || 0);
      if (s.employeeId) entry.staffCount.add(s.employeeId);
    });

    return Array.from(map.values())
      .filter(item => item.amount > 0 || item.staffCount.size > 0)
      .map(item => ({
        ...item,
        percentage: totalCost > 0 ? ((item.amount / totalCost) * 100) : 0,
        staffSize: item.staffCount.size
      }))
      .sort((a, b) => b.amount - a.amount);
  }, [analyticsMonths, salarySheets, employeeGroups, employees]);

  // Max value for bar chart height scaling
  const maxChartValue = useMemo(() => {
    const maxVal = Math.max(...monthlyAnalyticsData.map(m => Math.max(m.gross, m.net, m.deductions, m.bonus, 1000)));
    return maxVal * 1.15; // 15% headroom
  }, [monthlyAnalyticsData]);

  const renderSecondaryTabViews = () => (
    <>
      {/* ========================================================================= */}
      {/* VIEW 0: PAYROLL ANALYTICS & DATA DASHBOARD */}
      {/* ========================================================================= */}
      {activeTab === 'analytics' && (
          <div className="space-y-6">
            {/* Top Executive KPI Metric Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="bg-card border border-border rounded-xl p-4 shadow-xs">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Total Gross Cost</span>
                  <div className="w-7 h-7 rounded-lg bg-indigo-500/10 text-indigo-500 flex items-center justify-center">
                    <TrendingUp className="w-4 h-4" />
                  </div>
                </div>
                <div className="text-2xl font-bold tabular-nums text-foreground mt-2">
                  {formatCurrency(analyticsKPIs.totalGrossAll, baseCurrencySymbol)}
                </div>
                <span className="text-[11px] text-muted-foreground mt-1 block">
                  Last {analyticsMonthsCount} months total gross salary
                </span>
              </div>

              <div className="bg-card border border-border rounded-xl p-4 shadow-xs">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Total Deductions</span>
                  <div className="w-7 h-7 rounded-lg bg-rose-500/10 text-rose-500 flex items-center justify-center">
                    <TrendingDown className="w-4 h-4" />
                  </div>
                </div>
                <div className="text-2xl font-bold tabular-nums text-rose-600 dark:text-rose-400 mt-2">
                  {formatCurrency(analyticsKPIs.totalDeductionsAll, baseCurrencySymbol)}
                </div>
                <span className="text-[11px] text-muted-foreground mt-1 block">
                  Advances, loans & statutory deductions
                </span>
              </div>

              <div className="bg-card border border-border rounded-xl p-4 shadow-xs">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Festival Bonuses</span>
                  <div className="w-7 h-7 rounded-lg bg-amber-500/10 text-amber-500 flex items-center justify-center">
                    <Gift className="w-4 h-4" />
                  </div>
                </div>
                <div className="text-2xl font-bold tabular-nums text-amber-600 dark:text-amber-400 mt-2">
                  {formatCurrency(analyticsKPIs.totalBonusAll, baseCurrencySymbol)}
                </div>
                <span className="text-[11px] text-muted-foreground mt-1 block">
                  Festival & special compensation
                </span>
              </div>

              <div className="bg-card border border-border rounded-xl p-4 shadow-xs">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Net Disbursed</span>
                  <div className="w-7 h-7 rounded-lg bg-emerald-500/10 text-emerald-500 flex items-center justify-center">
                    <CreditCard className="w-4 h-4" />
                  </div>
                </div>
                <div className="text-2xl font-bold tabular-nums text-emerald-600 dark:text-emerald-400 mt-2">
                  {formatCurrency(analyticsKPIs.totalNetAll, baseCurrencySymbol)}
                </div>
                <span className="text-[11px] text-muted-foreground mt-1 block">
                  Avg: {formatCurrency(analyticsKPIs.avgMonthlyCost, baseCurrencySymbol)}/month
                </span>
              </div>
            </div>

            {/* Main Visuals Grid: Multi-Metric Bar Chart + Department Cost Breakdown */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              {/* Left 2 Cols: Monthly Multi-Metric Bar Chart */}
              <div className="lg:col-span-2 bg-card border border-border rounded-xl p-5 shadow-xs flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between pb-3 border-b border-border">
                    <div>
                      <h3 className="font-bold text-sm text-foreground">Monthly Payroll Expense & Deduction Trends</h3>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        Comparative analysis of Gross Salary, Total Deductions, and Festival Bonuses
                      </p>
                    </div>

                    {/* Legend */}
                    <div className="flex items-center gap-3 text-xs">
                      <div className="flex items-center gap-1.5">
                        <div className="w-2.5 h-2.5 rounded-xs bg-indigo-500" />
                        <span className="text-muted-foreground text-[11px]">Gross Salary</span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <div className="w-2.5 h-2.5 rounded-xs bg-rose-500" />
                        <span className="text-muted-foreground text-[11px]">Deductions</span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <div className="w-2.5 h-2.5 rounded-xs bg-amber-500" />
                        <span className="text-muted-foreground text-[11px]">Bonus</span>
                      </div>
                    </div>
                  </div>

                  {/* SVG Multi-Metric Bar Chart */}
                  <div className="relative mt-6 h-64 select-none">
                    <div className="absolute inset-0 flex items-end justify-between gap-2 px-2 pt-6">
                      {monthlyAnalyticsData.map((item, idx) => {
                        const grossHeight = maxChartValue > 0 ? (item.gross / maxChartValue) * 100 : 0;
                        const deductHeight = maxChartValue > 0 ? (item.deductions / maxChartValue) * 100 : 0;
                        const bonusHeight = maxChartValue > 0 ? (item.bonus / maxChartValue) * 100 : 0;

                        return (
                          <div 
                            key={idx} 
                            className="flex-1 flex flex-col items-center h-full justify-end group relative cursor-pointer"
                            onMouseEnter={() => setHoveredChartMonth(item)}
                            onMouseLeave={() => setHoveredChartMonth(null)}
                          >
                            {/* Bar Columns Container */}
                            <div className="w-full flex items-end justify-center gap-1 h-48 pb-1">
                              {/* Gross Salary Bar */}
                              <div 
                                style={{ height: `${Math.max(grossHeight, 3)}%` }} 
                                className="w-2.5 sm:w-3.5 bg-indigo-500 rounded-t-xs transition-all duration-300 group-hover:bg-indigo-400 group-hover:brightness-110" 
                              />
                              {/* Deductions Bar */}
                              <div 
                                style={{ height: `${Math.max(deductHeight, item.deductions > 0 ? 3 : 0)}%` }} 
                                className="w-2.5 sm:w-3.5 bg-rose-500 rounded-t-xs transition-all duration-300 group-hover:bg-rose-400" 
                              />
                              {/* Bonus Bar */}
                              <div 
                                style={{ height: `${Math.max(bonusHeight, item.bonus > 0 ? 3 : 0)}%` }} 
                                className="w-2.5 sm:w-3.5 bg-amber-500 rounded-t-xs transition-all duration-300 group-hover:bg-amber-400" 
                              />
                            </div>

                            {/* Month Label */}
                            <span className="text-[11px] font-semibold text-muted-foreground mt-2 block tracking-tight">
                              {item.label}
                            </span>
                          </div>
                        );
                      })}
                    </div>

                    {/* Smooth Tooltip on Hover */}
                    {hoveredChartMonth && (
                      <div className="absolute top-2 right-4 bg-popover/95 border border-border p-3 rounded-lg shadow-lg text-xs z-30 pointer-events-none backdrop-blur-xs min-w-[180px]">
                        <div className="font-bold text-foreground border-b border-border pb-1 mb-1.5 flex justify-between">
                          <span>{hoveredChartMonth.label}</span>
                          <span className="text-[11px] text-muted-foreground">{hoveredChartMonth.headcount} Staff</span>
                        </div>
                        <div className="space-y-1">
                          <div className="flex justify-between text-indigo-400">
                            <span>Gross Salary:</span>
                            <span className="font-semibold tabular-nums">{formatCurrency(hoveredChartMonth.gross, baseCurrencySymbol)}</span>
                          </div>
                          <div className="flex justify-between text-rose-400">
                            <span>Deductions:</span>
                            <span className="font-semibold tabular-nums">-{formatCurrency(hoveredChartMonth.deductions, baseCurrencySymbol)}</span>
                          </div>
                          {hoveredChartMonth.bonus > 0 && (
                            <div className="flex justify-between text-amber-400">
                              <span>Festival Bonus:</span>
                              <span className="font-semibold tabular-nums">{formatCurrency(hoveredChartMonth.bonus, baseCurrencySymbol)}</span>
                            </div>
                          )}
                          <div className="flex justify-between font-bold text-emerald-400 pt-1 border-t border-border/80">
                            <span>Net Disbursed:</span>
                            <span className="tabular-nums">{formatCurrency(hoveredChartMonth.net, baseCurrencySymbol)}</span>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                <div className="pt-3 border-t border-border/60 flex items-center justify-between text-xs text-muted-foreground">
                  <span className="flex items-center gap-1.5">
                    <Info className="w-3.5 h-3.5 text-muted-foreground" />
                    Hover over bars to view detailed monthly breakdown
                  </span>
                  <span className="font-mono text-[11px]">Real Payroll Ledger Data</span>
                </div>
              </div>

              {/* Right Col: Department Cost Distribution */}
              <div className="bg-card border border-border rounded-xl p-5 shadow-xs flex flex-col justify-between">
                <div>
                  <h3 className="font-bold text-sm text-foreground pb-2 border-b border-border">
                    Department Cost Distribution
                  </h3>
                  <p className="text-xs text-muted-foreground mt-1 mb-4">
                    Expense allocation by employee group over the selected window
                  </p>

                  <div className="space-y-3 max-h-64 overflow-y-auto pr-1">
                    {departmentBreakdown.length === 0 ? (
                      <div className="text-xs text-muted-foreground text-center py-10 italic">
                        No department expense records available
                      </div>
                    ) : (
                      departmentBreakdown.map((dept, idx) => (
                        <div key={idx} className="space-y-1">
                          <div className="flex justify-between text-xs">
                            <span className="font-semibold text-foreground truncate max-w-[140px]">{dept.name}</span>
                            <span className="tabular-nums font-bold text-foreground">
                              {formatCurrency(dept.amount, baseCurrencySymbol)}
                            </span>
                          </div>
                          <div className="w-full bg-muted rounded-full h-2 overflow-hidden flex">
                            <div 
                              style={{ width: `${Math.min(100, Math.max(dept.percentage, 4))}%` }} 
                              className={cn(
                                "h-full rounded-full transition-all duration-500",
                                idx === 0 ? "bg-indigo-500" : idx === 1 ? "bg-emerald-500" : idx === 2 ? "bg-amber-500" : "bg-primary"
                              )}
                            />
                          </div>
                          <div className="flex justify-between text-[10px] text-muted-foreground">
                            <span>{dept.staffSize} Staff Members</span>
                            <span className="font-semibold">{dept.percentage.toFixed(1)}% of total</span>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>

                <div className="pt-3 border-t border-border/60 text-xs text-muted-foreground flex justify-between">
                  <span>Groups Evaluated:</span>
                  <span className="font-bold text-foreground">{departmentBreakdown.length} Active Departments</span>
                </div>
              </div>
            </div>

            {/* Historical Month-by-Month Summary Table */}
            <div className="bg-card border border-border rounded-xl shadow-xs overflow-hidden">
              <div className="p-4 border-b border-border bg-muted/20 flex items-center justify-between">
                <div>
                  <h3 className="font-bold text-sm">Monthly Historical Payroll Summary Register</h3>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Aggregated executive record of compensation disbursements across the last {analyticsMonthsCount} months
                  </p>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead className="sticky top-0 bg-muted/80 backdrop-blur-xs text-muted-foreground font-semibold uppercase tracking-wider text-[11px] border-b border-border">
                    <tr>
                      <th className="py-2.5 px-4" style={{ verticalAlign: 'middle' }}>Month</th>
                      <th className="py-2.5 px-4 text-center" style={{ verticalAlign: 'middle' }}>Active Headcount</th>
                      <th className="py-2.5 px-4 text-right" style={{ verticalAlign: 'middle' }}>Gross Salary</th>
                      <th className="py-2.5 px-4 text-right" style={{ verticalAlign: 'middle' }}>Total Deductions</th>
                      <th className="py-2.5 px-4 text-right" style={{ verticalAlign: 'middle' }}>Festival Bonus</th>
                      <th className="py-2.5 px-4 text-right font-bold" style={{ verticalAlign: 'middle' }}>Net Disbursed</th>
                      <th className="py-2.5 px-4 text-center" style={{ verticalAlign: 'middle' }}>Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/60">
                    {monthlyAnalyticsData.map((m, idx) => (
                      <tr key={idx} className="hover:bg-muted/30 transition-colors">
                        <td className="py-2.5 px-4 font-bold text-foreground" style={{ verticalAlign: 'middle' }}>
                          {format(new Date(m.month + '-01'), 'MMMM yyyy')}
                        </td>
                        <td className="py-2.5 px-4 text-center tabular-nums" style={{ verticalAlign: 'middle' }}>
                          <span className="font-semibold text-foreground">{m.headcount}</span> staff
                        </td>
                        <td className="py-2.5 px-4 text-right tabular-nums text-foreground font-medium" style={{ verticalAlign: 'middle' }}>
                          {formatCurrency(m.gross, baseCurrencySymbol)}
                        </td>
                        <td className="py-2.5 px-4 text-right tabular-nums text-rose-500" style={{ verticalAlign: 'middle' }}>
                          {m.deductions > 0 ? `-${formatCurrency(m.deductions, baseCurrencySymbol)}` : '—'}
                        </td>
                        <td className="py-2.5 px-4 text-right tabular-nums text-amber-500" style={{ verticalAlign: 'middle' }}>
                          {m.bonus > 0 ? formatCurrency(m.bonus, baseCurrencySymbol) : '—'}
                        </td>
                        <td className="py-2.5 px-4 text-right tabular-nums font-bold text-emerald-600 dark:text-emerald-400 text-sm" style={{ verticalAlign: 'middle' }}>
                          {formatCurrency(m.net, baseCurrencySymbol)}
                        </td>
                        <td className="py-2.5 px-4 text-center" style={{ verticalAlign: 'middle' }}>
                          <button
                            onClick={() => {
                              setSelectedMonth(m.month);
                              setActiveTab('processing');
                            }}
                            className="text-xs text-primary font-semibold hover:underline cursor-pointer"
                          >
                            View Sheets →
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* ========================================================================= */}
        {/* VIEW 2: ATTENDANCE & OVERTIME REGISTER MATRIX */}
        {/* ========================================================================= */}
        {activeTab === 'attendance' && (
          <div className="bg-card border border-border rounded-xl shadow-xs overflow-hidden">
            <div className="p-4 border-b border-border bg-muted/20 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="font-bold text-sm">Monthly Attendance & Production Overtime Matrix</h3>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Record paid attendance, leave without pay (LWP), and overtime production hours for {selectedMonth}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => handleAutoFillAttendance(Math.min(26, totalMonthDays))}
                  className="px-2.5 py-1.5 bg-muted hover:bg-muted/80 text-foreground text-xs font-semibold rounded-lg transition-colors border border-border cursor-pointer"
                >
                  Auto-Fill {Math.min(26, totalMonthDays)} Days
                </button>
                <button
                  onClick={() => handleAutoFillAttendance(totalMonthDays)}
                  className="px-2.5 py-1.5 bg-muted hover:bg-muted/80 text-foreground text-xs font-semibold rounded-lg transition-colors border border-border cursor-pointer"
                >
                  Auto-Fill {totalMonthDays} Days
                </button>
                <button
                  onClick={handleSaveAttendanceMatrix}
                  disabled={loading}
                  className="px-3 py-1.5 bg-primary text-primary-foreground text-xs font-bold rounded-lg transition-colors flex items-center gap-1.5 shadow-xs cursor-pointer"
                >
                  <Check className="w-3.5 h-3.5" />
                  Save & Recalculate Payroll
                </button>
              </div>
            </div>

            <div className="overflow-x-auto max-h-[calc(100vh-320px)]">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="sticky top-0 bg-muted/90 backdrop-blur-xs text-muted-foreground font-semibold uppercase tracking-wider text-[11px] border-b border-border z-10">
                  <tr>
                    <th className="py-3 px-4 text-center w-12" style={{ verticalAlign: 'middle' }}>#</th>
                    <th className="py-3 px-4" style={{ verticalAlign: 'middle' }}>Staff / Employee</th>
                    <th className="py-3 px-4" style={{ verticalAlign: 'middle' }}>Department</th>
                    <th className="py-3 px-4 text-center w-36" style={{ verticalAlign: 'middle' }}>Present (Days)</th>
                    <th className="py-3 px-4 text-center w-36" style={{ verticalAlign: 'middle' }}>Leave / LWP (Days)</th>
                    <th className="py-3 px-4 text-center w-36" style={{ verticalAlign: 'middle' }}>Overtime (Hours)</th>
                    <th className="py-3 px-4 text-right" style={{ verticalAlign: 'middle' }}>Effective Paid Ratio</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {employees.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-12 text-center text-muted-foreground">
                        No employees found. Please add employees in Master first.
                      </td>
                    </tr>
                  ) : (
                    employees.map((emp, index) => {
                      const att = monthlyAttendanceMap[emp.id] || { presentDays: 0, lwpDays: 0, overtimeHours: 0 };
                      const group = employeeGroups.find(g => g.id === emp.groupId);
                      return (
                        <tr key={emp.id} className="hover:bg-muted/30 transition-colors">
                          <td className="py-2.5 px-4 text-center text-muted-foreground tabular-nums" style={{ verticalAlign: 'middle' }}>
                            {index + 1}
                          </td>
                          <td className="py-2.5 px-4 font-semibold text-foreground" style={{ verticalAlign: 'middle' }}>
                            <div>{emp.name}</div>
                            <div className="text-[11px] text-muted-foreground font-normal">{emp.designation || 'Staff'}</div>
                          </td>
                          <td className="py-2.5 px-4 text-muted-foreground" style={{ verticalAlign: 'middle' }}>
                            {group?.name || emp.department || '—'}
                          </td>
                          <td className="py-2.5 px-4 text-center" style={{ verticalAlign: 'middle' }}>
                            <input
                              type="number"
                              min="0"
                              max={totalMonthDays}
                              value={att.presentDays}
                              onChange={e => handleAttendanceChange(emp.id, 'presentDays', parseInt(e.target.value) || 0)}
                              className="w-20 px-2 py-1 text-center bg-muted/60 border border-border rounded font-bold tabular-nums text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
                            />
                          </td>
                          <td className="py-2.5 px-4 text-center" style={{ verticalAlign: 'middle' }}>
                            <input
                              type="number"
                              min="0"
                              max={totalMonthDays}
                              value={att.lwpDays}
                              onChange={e => handleAttendanceChange(emp.id, 'lwpDays', parseInt(e.target.value) || 0)}
                              className="w-20 px-2 py-1 text-center bg-muted/60 border border-border rounded font-bold tabular-nums text-rose-500 focus:outline-none focus:ring-1 focus:ring-rose-500"
                            />
                          </td>
                          <td className="py-2.5 px-4 text-center" style={{ verticalAlign: 'middle' }}>
                            <input
                              type="number"
                              min="0"
                              step="0.5"
                              value={att.overtimeHours}
                              onChange={e => handleAttendanceChange(emp.id, 'overtimeHours', parseFloat(e.target.value) || 0)}
                              className="w-20 px-2 py-1 text-center bg-muted/60 border border-border rounded font-bold tabular-nums text-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                            />
                          </td>
                          <td className="py-2.5 px-4 text-right tabular-nums text-muted-foreground" style={{ verticalAlign: 'middle' }}>
                            <span className="font-semibold text-foreground">{att.presentDays}</span> / {totalMonthDays} Days (
                            {totalMonthDays > 0 ? ((att.presentDays / totalMonthDays) * 100).toFixed(0) : '0'}%)
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* ========================================================================= */}
        {/* VIEW 3: SALARY STRUCTURES & SCALES */}
        {/* ========================================================================= */}
        {activeTab === 'structures' && (
          <div className="space-y-6">
            {/* Group-Level Salary Structures */}
            <div className="bg-card border border-border rounded-xl shadow-xs p-5">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h3 className="font-bold text-sm">Department & Employee Group Default Pay Structures</h3>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Define baseline earning packages and deduction formulas inherited by all members of the group
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {derivedEmployeeGroups.length === 0 ? (
                  <div className="col-span-full py-8 text-center text-muted-foreground text-xs">
                    No Employee Groups created yet. Please create groups in the "Employee Groups" tab.
                  </div>
                ) : (
                  derivedEmployeeGroups.map(group => {
                    const groupStructures = salaryStructures.filter(s => s.targetType === 'Group' && s.groupId === group.id);
                    const memberCount = employees.filter(e =>
                      e.groupId === group.id ||
                      (e.department && e.department.toLowerCase() === group.name?.toLowerCase()) ||
                      (!e.department && !e.groupId && group.name?.toLowerCase().includes('general'))
                    ).length;
                    return (
                      <div key={group.id} className="border border-border rounded-lg p-4 bg-muted/20 flex flex-col justify-between">
                        <div>
                          <div className="flex items-center justify-between">
                            <h4 className="font-bold text-sm text-foreground">{group.name}</h4>
                            <span className="text-[11px] text-muted-foreground">{memberCount} staff</span>
                          </div>
                          <p className="text-xs text-muted-foreground mt-1 line-clamp-1">{group.description || 'Standard department pay scale'}</p>

                          <div className="mt-3 pt-3 border-t border-border/60 space-y-1.5">
                            {groupStructures.length === 0 ? (
                              <div className="text-xs text-muted-foreground italic">No pay components assigned yet</div>
                            ) : (
                              groupStructures.map((st, idx) => (
                                <div key={idx} className="flex items-center justify-between text-xs">
                                  <span className="text-muted-foreground truncate">{st.payHeadName}</span>
                                  <span className="font-semibold tabular-nums text-foreground">
                                    {st.percentage ? `${st.percentage}% of Basic` : formatCurrency(st.amount, baseCurrencySymbol)}
                                  </span>
                                </div>
                              ))
                            )}
                          </div>
                        </div>

                        <button
                          onClick={() => handleOpenStructureModal('Group', group.id)}
                          className="mt-4 w-full py-1.5 bg-muted hover:bg-muted/80 text-foreground text-xs font-semibold rounded-md border border-border transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <Edit2 className="w-3 h-3" />
                          Configure Group Structure
                        </button>
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            {/* Individual Employee Structure Overrides */}
            <div className="bg-card border border-border rounded-xl shadow-xs p-5">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h3 className="font-bold text-sm">Individual Employee Custom Pay Scales</h3>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Override standard department structures for individual staff members with special packages
                  </p>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead className="bg-muted/60 text-muted-foreground font-semibold uppercase tracking-wider text-[11px] border-b border-border">
                    <tr>
                      <th className="py-2.5 px-4" style={{ verticalAlign: 'middle' }}>Employee</th>
                      <th className="py-2.5 px-4" style={{ verticalAlign: 'middle' }}>Department</th>
                      <th className="py-2.5 px-4 text-right" style={{ verticalAlign: 'middle' }}>Base Salary</th>
                      <th className="py-2.5 px-4" style={{ verticalAlign: 'middle' }}>Configured Components</th>
                      <th className="py-2.5 px-4 text-center w-28" style={{ verticalAlign: 'middle' }}>Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/60">
                    {employees.map(emp => {
                      const empStructures = salaryStructures.filter(s => (s.targetType === 'Employee' && s.employeeId === emp.id) || (s.employeeId === emp.id));
                      const group = employeeGroups.find(g => g.id === emp.groupId);
                      return (
                        <tr key={emp.id} className="hover:bg-muted/30">
                          <td className="py-2.5 px-4 font-semibold text-foreground" style={{ verticalAlign: 'middle' }}>
                            <div>{emp.name}</div>
                            <div className="text-[11px] text-muted-foreground font-normal">{emp.designation || 'Staff'}</div>
                          </td>
                          <td className="py-2.5 px-4 text-muted-foreground" style={{ verticalAlign: 'middle' }}>
                            {group?.name || emp.department || '—'}
                          </td>
                          <td className="py-2.5 px-4 text-right font-bold tabular-nums text-foreground" style={{ verticalAlign: 'middle' }}>
                            {formatCurrency(Number(emp.salary || emp.basicSalary || 0), baseCurrencySymbol)}
                          </td>
                          <td className="py-2.5 px-4" style={{ verticalAlign: 'middle' }}>
                            {empStructures.length > 0 ? (
                              <div className="flex flex-wrap gap-1.5">
                                {empStructures.map((st, i) => (
                                  <span key={i} className="text-[11px] bg-muted px-2 py-0.5 rounded border border-border">
                                    {st.payHeadName}: {st.percentage ? `${st.percentage}%` : formatCurrency(st.amount, baseCurrencySymbol)}
                                  </span>
                                ))}
                              </div>
                            ) : (
                              <span className="text-muted-foreground italic">Inherits from Group</span>
                            )}
                          </td>
                          <td className="py-2.5 px-4 text-center" style={{ verticalAlign: 'middle' }}>
                            <button
                              onClick={() => handleOpenStructureModal('Employee', emp.id)}
                              className="px-2.5 py-1 text-xs font-medium text-primary hover:bg-primary/10 rounded transition-colors cursor-pointer"
                            >
                              Edit Scale
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* ========================================================================= */}
        {/* VIEW 4: PAY COMPONENTS MASTER */}
        {/* ========================================================================= */}
        {activeTab === 'components' && (
          <div className="bg-card border border-border rounded-xl shadow-xs overflow-hidden">
            <div className="p-4 border-b border-border bg-muted/20 flex items-center justify-between">
              <div>
                <h3 className="font-bold text-sm">Pay Components (Earnings & Deductions Master)</h3>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Configure compensation heads, calculation basis (Fixed, Attendance Pro-rata, Percentage, Overtime), and General Ledger linkage
                </p>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="bg-muted/60 text-muted-foreground font-semibold uppercase tracking-wider text-[11px] border-b border-border">
                  <tr>
                    <th className="py-3 px-4 text-center w-12" style={{ verticalAlign: 'middle' }}>#</th>
                    <th className="py-3 px-4" style={{ verticalAlign: 'middle' }}>Component Name</th>
                    <th className="py-3 px-4" style={{ verticalAlign: 'middle' }}>Type</th>
                    <th className="py-3 px-4" style={{ verticalAlign: 'middle' }}>Calculation Method</th>
                    <th className="py-3 px-4" style={{ verticalAlign: 'middle' }}>Calculation Detail</th>
                    <th className="py-3 px-4" style={{ verticalAlign: 'middle' }}>Mapped Expense Ledger</th>
                    <th className="py-3 px-4 text-center w-24" style={{ verticalAlign: 'middle' }}>Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {payHeads.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-12 text-center text-muted-foreground">
                        No pay components created. Click "Add Pay Component" to configure earnings and deductions.
                      </td>
                    </tr>
                  ) : (
                    payHeads.map((ph, index) => {
                      const linkedLedger = ledgers.find(l => l.id === ph.expenseLedgerId);
                      return (
                        <tr key={ph.id} className="hover:bg-muted/30 transition-colors">
                          <td className="py-2.5 px-4 text-center text-muted-foreground tabular-nums" style={{ verticalAlign: 'middle' }}>
                            {index + 1}
                          </td>
                          <td className="py-2.5 px-4 font-bold text-foreground" style={{ verticalAlign: 'middle' }}>
                            {ph.name}
                            {ph.description && <div className="text-[11px] text-muted-foreground font-normal">{ph.description}</div>}
                          </td>
                          <td className="py-2.5 px-4" style={{ verticalAlign: 'middle' }}>
                            <span className={cn(
                              "text-[11px] font-semibold px-2 py-0.5 rounded",
                              ph.type === 'Earning' 
                                ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400" 
                                : "bg-rose-500/10 text-rose-600 dark:text-rose-400"
                            )}>
                              {ph.type}
                            </span>
                          </td>
                          <td className="py-2.5 px-4 font-medium text-foreground" style={{ verticalAlign: 'middle' }}>
                            {ph.calculationType}
                          </td>
                          <td className="py-2.5 px-4 text-muted-foreground" style={{ verticalAlign: 'middle' }}>
                            {ph.calculationType === 'Percentage' && ph.percentage ? (
                              `${ph.percentage}% of Base`
                            ) : ph.calculationType === 'On Overtime' ? (
                              ph.ratePerHour ? `${formatCurrency(ph.ratePerHour, baseCurrencySymbol)}/hr` : 'Formula standard'
                            ) : (
                              'Fixed / Attendance proportional'
                            )}
                          </td>
                          <td className="py-2.5 px-4 text-muted-foreground" style={{ verticalAlign: 'middle' }}>
                            {linkedLedger?.name || 'Salaries & Wages (Default)'}
                          </td>
                          <td className="py-2.5 px-4 text-center" style={{ verticalAlign: 'middle' }}>
                            <div className="flex items-center justify-center gap-1.5">
                              <button
                                onClick={() => {
                                  setEditingPayHead(ph);
                                  setComponentForm({
                                    name: ph.name || '',
                                    type: ph.type || 'Earning',
                                    calculationType: ph.calculationType || 'Fixed',
                                    basePayHeadId: ph.basePayHeadId || '',
                                    percentage: ph.percentage?.toString() || '',
                                    ratePerHour: ph.ratePerHour?.toString() || '',
                                    expenseLedgerId: ph.expenseLedgerId || '',
                                    description: ph.description || ''
                                  });
                                  setIsPayComponentModalOpen(true);
                                }}
                                className="p-1 text-muted-foreground hover:text-foreground hover:bg-muted rounded cursor-pointer"
                              >
                                <Edit2 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                onClick={() => handleDeletePayHead(ph.id, ph.name)}
                                className="p-1 text-muted-foreground hover:text-rose-600 hover:bg-rose-500/10 rounded cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* ========================================================================= */}
        {/* VIEW 5: EMPLOYEE GROUPS & DEPARTMENTS */}
        {/* ========================================================================= */}
        {activeTab === 'groups' && (
          <div className="bg-card border border-border rounded-xl shadow-xs overflow-hidden">
            <div className="p-4 border-b border-border bg-muted/20 flex items-center justify-between">
              <div>
                <h3 className="font-bold text-sm">Employee Groups & Departments</h3>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Organize your organization's workforce into functional departments to streamline compensation assignment
                </p>
              </div>
              <button
                onClick={() => setIsGroupModalOpen(true)}
                className="px-3 py-1.5 bg-primary text-primary-foreground text-xs font-bold rounded-lg transition-colors flex items-center gap-1.5 shadow-xs cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Create New Group
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 p-5">
              {derivedEmployeeGroups.map(group => {
                const members = employees.filter(e => 
                  e.groupId === group.id || 
                  (e.department && e.department.toLowerCase() === group.name.toLowerCase()) ||
                  (!e.department && !e.groupId && group.name.toLowerCase().includes('general'))
                );

                return (
                  <div key={group.id} className="border border-border rounded-lg p-4 bg-muted/20 flex flex-col justify-between">
                    <div>
                      <div className="flex items-center justify-between">
                        <h4 className="font-bold text-sm text-foreground">{group.name}</h4>
                        <span className="text-xs font-semibold bg-primary/10 text-primary px-2 py-0.5 rounded">
                          {members.length} Staff
                        </span>
                      </div>
                      <p className="text-xs text-muted-foreground mt-1.5">{group.description || 'Department unit from Employee records'}</p>
                      
                      {/* Member Names Tags */}
                      {members.length > 0 && (
                        <div className="mt-3 flex flex-wrap gap-1">
                          {members.slice(0, 4).map(m => (
                            <span key={m.id} className="text-[10px] bg-background border border-border px-2 py-0.5 rounded text-muted-foreground font-medium">
                              {m.name}
                            </span>
                          ))}
                          {members.length > 4 && (
                            <span className="text-[10px] bg-muted px-1.5 py-0.5 rounded text-muted-foreground font-semibold">
                              +{members.length - 4} more
                            </span>
                          )}
                        </div>
                      )}
                    </div>

                    <div className="mt-4 pt-3 border-t border-border/60 flex items-center justify-between">
                      <span className="text-[11px] text-muted-foreground">Department Unit</span>
                      <button
                        onClick={() => handleOpenStructureModal('Group', group.id)}
                        className="text-xs text-primary font-semibold hover:underline cursor-pointer"
                      >
                        Set Pay Scale →
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* ========================================================================= */}
        {/* VIEW 6: ADVANCES & LOANS */}
        {/* ========================================================================= */}
        {activeTab === 'advances' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Advances Column */}
            <div className="bg-card border border-border rounded-xl shadow-xs overflow-hidden">
              <div className="p-4 border-b border-border bg-muted/20 flex items-center justify-between">
                <div>
                  <h3 className="font-bold text-sm">Staff Salary Advances</h3>
                  <p className="text-xs text-muted-foreground">Temporary salary advances to be deducted in monthly payroll</p>
                </div>
                <button
                  onClick={() => setIsAdvanceModalOpen(true)}
                  className="px-2.5 py-1 bg-primary text-primary-foreground text-xs font-semibold rounded-md flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3 h-3" />
                  New Advance
                </button>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-muted/60 text-muted-foreground font-semibold text-[11px] uppercase border-b border-border">
                    <tr>
                      <th className="py-2.5 px-4" style={{ verticalAlign: 'middle' }}>Staff</th>
                      <th className="py-2.5 px-4" style={{ verticalAlign: 'middle' }}>Date</th>
                      <th className="py-2.5 px-4 text-right" style={{ verticalAlign: 'middle' }}>Amount</th>
                      <th className="py-2.5 px-4 text-center" style={{ verticalAlign: 'middle' }}>Status</th>
                      <th className="py-2.5 px-4 text-center w-20" style={{ verticalAlign: 'middle' }}>Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/60">
                    {advances.length === 0 ? (
                      <tr><td colSpan={5} className="py-8 text-center text-muted-foreground">No active advances</td></tr>
                    ) : (
                      advances.map(a => (
                        <tr key={a.id} className="hover:bg-muted/30">
                          <td className="py-2 px-4 font-semibold text-foreground" style={{ verticalAlign: 'middle' }}>{a.employeeName}</td>
                          <td className="py-2 px-4 text-muted-foreground" style={{ verticalAlign: 'middle' }}>{a.date}</td>
                          <td className="py-2 px-4 text-right font-bold tabular-nums text-foreground" style={{ verticalAlign: 'middle' }}>
                            {formatCurrency(a.amount, baseCurrencySymbol)}
                          </td>
                          <td className="py-2 px-4 text-center" style={{ verticalAlign: 'middle' }}>
                            <span className={cn(
                              "text-[10px] font-semibold px-2 py-0.5 rounded",
                              a.status === 'Pending' ? "bg-amber-500/10 text-amber-600" : "bg-emerald-500/10 text-emerald-600"
                            )}>
                              {a.status}
                            </span>
                          </td>
                          <td className="py-2 px-4 text-center" style={{ verticalAlign: 'middle' }}>
                            <div className="flex items-center justify-center gap-1.5">
                              <button
                                onClick={() => handleToggleAdvanceStatus(a)}
                                title={a.status === 'Pending' ? 'Mark as Settled / Recovered' : 'Mark as Pending'}
                                className={cn(
                                  "p-1 rounded cursor-pointer transition-colors",
                                  a.status === 'Pending' 
                                    ? "text-emerald-600 hover:bg-emerald-500/10" 
                                    : "text-amber-600 hover:bg-amber-500/10"
                                )}
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                onClick={() => handleDeleteAdvance(a.id, a.employeeName)}
                                title="Delete advance record"
                                className="p-1 text-rose-500 hover:text-rose-600 hover:bg-rose-500/10 rounded cursor-pointer transition-colors"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Loans Column */}
            <div className="bg-card border border-border rounded-xl shadow-xs overflow-hidden">
              <div className="p-4 border-b border-border bg-muted/20 flex items-center justify-between">
                <div>
                  <h3 className="font-bold text-sm">Long-term Staff Loans & EMI</h3>
                  <p className="text-xs text-muted-foreground">Structured loans automatically amortized across monthly payroll runs</p>
                </div>
                <button
                  onClick={() => setIsLoanModalOpen(true)}
                  className="px-2.5 py-1 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-md flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3 h-3" />
                  New Loan
                </button>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-muted/60 text-muted-foreground font-semibold text-[11px] uppercase border-b border-border">
                    <tr>
                      <th className="py-2.5 px-4" style={{ verticalAlign: 'middle' }}>Staff</th>
                      <th className="py-2.5 px-4 text-right" style={{ verticalAlign: 'middle' }}>Total Loan</th>
                      <th className="py-2.5 px-4 text-right" style={{ verticalAlign: 'middle' }}>Monthly EMI</th>
                      <th className="py-2.5 px-4 text-center" style={{ verticalAlign: 'middle' }}>Status</th>
                      <th className="py-2.5 px-4 text-center w-16" style={{ verticalAlign: 'middle' }}>Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/60">
                    {loans.length === 0 ? (
                      <tr><td colSpan={5} className="py-8 text-center text-muted-foreground">No active employee loans</td></tr>
                    ) : (
                      loans.map(l => (
                        <tr key={l.id} className="hover:bg-muted/30">
                          <td className="py-2 px-4 font-semibold text-foreground" style={{ verticalAlign: 'middle' }}>
                            <div>{l.employeeName}</div>
                            {typeof l.remainingBalance === 'number' && (
                              <div className="text-[10px] text-muted-foreground font-normal tabular-nums">
                                Bal: {formatCurrency(l.remainingBalance, baseCurrencySymbol)}
                              </div>
                            )}
                          </td>
                          <td className="py-2 px-4 text-right font-bold tabular-nums text-foreground" style={{ verticalAlign: 'middle' }}>
                            {formatCurrency(l.totalRepayable ?? l.amount, baseCurrencySymbol)}
                          </td>
                          <td className="py-2 px-4 text-right tabular-nums text-rose-500 font-semibold" style={{ verticalAlign: 'middle' }}>
                            {formatCurrency(l.monthlyEMI, baseCurrencySymbol)}/mo
                          </td>
                          <td className="py-2 px-4 text-center" style={{ verticalAlign: 'middle' }}>
                            <span className={cn(
                              "text-[10px] font-semibold px-2 py-0.5 rounded",
                              l.status === 'Settled' ? "bg-emerald-500/10 text-emerald-600" : "bg-indigo-500/10 text-indigo-500"
                            )}>
                              {l.status}
                            </span>
                          </td>
                          <td className="py-2 px-4 text-center" style={{ verticalAlign: 'middle' }}>
                            <button
                              onClick={() => handleDeleteLoan(l.id, l.employeeName)}
                              title="Delete loan record"
                              className="p-1 text-rose-500 hover:text-rose-600 hover:bg-rose-500/10 rounded cursor-pointer transition-colors"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* ========================================================================= */}
        {/* VIEW 7: FESTIVAL BONUS */}
        {/* ========================================================================= */}
        {activeTab === 'bonus' && (
          <div className="max-w-2xl mx-auto bg-card border border-border rounded-xl shadow-xs p-6">
            <h3 className="font-bold text-base text-foreground">Festival Bonus Generation Engine</h3>
            <p className="text-xs text-muted-foreground mt-1">
              Automated disbursement for religious and corporate festivals (e.g. Eid, Puja, New Year) with tenure-based pro-rata computation
            </p>

            <div className="space-y-4 mt-6">
              <div>
                <label className="text-xs font-semibold text-muted-foreground block mb-1">Festival / Occasion Name</label>
                <input
                  type="text"
                  value={bonusType}
                  onChange={e => setBonusType(e.target.value)}
                  className="w-full px-3 py-2 bg-muted/60 border border-border rounded-lg text-xs font-semibold focus:outline-none"
                  placeholder="e.g. Eid-ul-Fitr, Eid-ul-Adha, Durga Puja"
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="text-xs font-semibold text-muted-foreground block mb-1">Calculation Basis</label>
                  <select
                    value={bonusBasis}
                    onChange={e => setBonusBasis(e.target.value as any)}
                    className="w-full px-3 py-2 bg-muted/60 border border-border rounded-lg text-xs font-semibold focus:outline-none"
                  >
                    <option value="Full">100% of Basic Salary</option>
                    <option value="Half">50% of Basic Salary</option>
                    <option value="Pro-rata">Pro-rata (Tenure proportional for &lt; 1 yr)</option>
                  </select>
                </div>
                <div>
                  <label className="text-xs font-semibold text-muted-foreground block mb-1">Effective Application Date</label>
                  <DateInput
                    value={bonusDate}
                    onChange={setBonusDate}
                    ariaLabel="Effective Application Date"
                    fieldSize="semi-compact"
                    inputClassName="w-full px-3 py-2 bg-muted/60 border border-border rounded-lg text-xs font-semibold h-9"
                  />
                </div>
              </div>

              <div className="pt-4 border-t border-border flex justify-end">
                <button
                  onClick={handleGenerateBonuses}
                  disabled={loading}
                  className="px-4 py-2 bg-primary text-primary-foreground font-bold text-xs rounded-lg transition-colors flex items-center gap-2 shadow-xs cursor-pointer"
                >
                  <Gift className="w-4 h-4" />
                  Generate Festival Bonus Batch
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ========================================================================= */}
        {/* VIEW 8: EMPLOYEE SERVICE, SALARY INCREMENTS & HISTORY */}
        {/* ========================================================================= */}
        {activeTab === 'service' && (
          <div className="bg-card border border-border rounded-xl shadow-xs overflow-hidden">
            <div className="p-4 border-b border-border bg-muted/20 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="font-bold text-sm">Employee Service Profiles & Salary Increment Logs</h3>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Manage employee joining dates, resignation status, and record salary increments with full audit trail
                </p>
              </div>
            </div>

            <div className="overflow-x-auto max-h-[calc(100vh-320px)]">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="sticky top-0 bg-muted/90 backdrop-blur-xs text-muted-foreground font-semibold uppercase tracking-wider text-[11px] border-b border-border z-10">
                  <tr>
                    <th className="py-3 px-4 text-center w-12" style={{ verticalAlign: 'middle' }}>#</th>
                    <th className="py-3 px-4" style={{ verticalAlign: 'middle' }}>Staff / Employee</th>
                    <th className="py-3 px-4" style={{ verticalAlign: 'middle' }}>Department</th>
                    <th className="py-3 px-4 text-center" style={{ verticalAlign: 'middle' }}>Joining Date</th>
                    <th className="py-3 px-4 text-center" style={{ verticalAlign: 'middle' }}>Resignation Date</th>
                    <th className="py-3 px-4 text-center" style={{ verticalAlign: 'middle' }}>Status</th>
                    <th className="py-3 px-4 text-right" style={{ verticalAlign: 'middle' }}>Current Basic Pay</th>
                    <th className="py-3 px-4 text-center" style={{ verticalAlign: 'middle' }}>Increments</th>
                    <th className="py-3 px-4 text-center w-48" style={{ verticalAlign: 'middle' }}>Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {employees.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="py-12 text-center text-muted-foreground">
                        No active employees found.
                      </td>
                    </tr>
                  ) : (
                    employees
                      .filter(emp => {
                        const matchGroup = selectedGroupFilter === 'all' || 
                          emp.groupId === selectedGroupFilter || 
                          emp.department === selectedGroupFilter ||
                          (derivedEmployeeGroups.find(g => g.id === selectedGroupFilter)?.name?.toLowerCase() === emp.department?.toLowerCase());
                        const matchSearch = !searchEmployeeQuery || 
                          emp.name?.toLowerCase().includes(searchEmployeeQuery.toLowerCase()) || 
                          emp.designation?.toLowerCase().includes(searchEmployeeQuery.toLowerCase());
                        return matchGroup && matchSearch;
                      })
                      .map((emp, idx) => {
                        const increments = Array.isArray(emp.salaryIncrements) ? emp.salaryIncrements : [];
                        const group = derivedEmployeeGroups.find(g => g.id === emp.groupId || g.name?.toLowerCase() === emp.department?.toLowerCase());
                        const basicSalaryVal = Number(emp.salary || emp.basicSalary || 0);

                        return (
                          <tr key={emp.id || idx} className="hover:bg-muted/30 transition-colors">
                            <td className="py-2.5 px-4 text-center text-muted-foreground tabular-nums" style={{ verticalAlign: 'middle' }}>
                              {idx + 1}
                            </td>
                            <td className="py-2.5 px-4 font-semibold text-foreground" style={{ verticalAlign: 'middle' }}>
                              <div>{emp.name}</div>
                              <div className="text-[11px] text-muted-foreground font-normal">{emp.designation || 'Staff'}</div>
                            </td>
                            <td className="py-2.5 px-4 text-muted-foreground" style={{ verticalAlign: 'middle' }}>
                              {group?.name || emp.department || '—'}
                            </td>
                            <td className="py-2.5 px-4 text-center tabular-nums text-muted-foreground" style={{ verticalAlign: 'middle' }}>
                              {emp.joining_date || emp.joiningDate || '—'}
                            </td>
                            <td className="py-2.5 px-4 text-center tabular-nums text-muted-foreground" style={{ verticalAlign: 'middle' }}>
                              {emp.resignation_date ? (
                                <span className="text-rose-500 font-semibold">{emp.resignation_date}</span>
                              ) : (
                                <span className="text-muted-foreground/60">—</span>
                              )}
                            </td>
                            <td className="py-2.5 px-4 text-center" style={{ verticalAlign: 'middle' }}>
                              <span className={cn(
                                "text-[10px] font-semibold px-2 py-0.5 rounded",
                                emp.status === 'Resigned' ? "bg-rose-500/10 text-rose-500" :
                                emp.status === 'On Leave' ? "bg-amber-500/10 text-amber-500" :
                                "bg-emerald-500/10 text-emerald-600"
                              )}>
                                {emp.status || 'Active'}
                              </span>
                            </td>
                            <td className="py-2.5 px-4 text-right font-bold tabular-nums text-foreground" style={{ verticalAlign: 'middle' }}>
                              {formatCurrency(basicSalaryVal, baseCurrencySymbol)}
                            </td>
                            <td className="py-2.5 px-4 text-center" style={{ verticalAlign: 'middle' }}>
                              <span className="text-[11px] font-semibold bg-muted px-2 py-0.5 rounded text-foreground">
                                {increments.length} logged
                              </span>
                            </td>
                            <td className="py-2.5 px-4 text-center" style={{ verticalAlign: 'middle' }}>
                              <div className="flex items-center justify-center gap-1.5">
                                <button
                                  onClick={() => handleOpenIncrementModal(emp)}
                                  className="px-2 py-1 bg-primary/10 hover:bg-primary/20 text-primary text-[11px] font-bold rounded flex items-center gap-1 cursor-pointer transition-colors"
                                  title="Add Salary Increment"
                                >
                                  <TrendingUp className="w-3 h-3" />
                                  <span>Increment</span>
                                </button>
                                <button
                                  onClick={() => handleOpenServiceHistoryModal(emp)}
                                  className="px-2 py-1 bg-muted hover:bg-muted/80 text-foreground text-[11px] font-semibold rounded flex items-center gap-1 cursor-pointer transition-colors border border-border"
                                  title="View Service Profile & Increment Timeline"
                                >
                                  <History className="w-3 h-3" />
                                  <span>History</span>
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
    </>
  );

  return (
    <>
      {payrollPageUiStyle === 'workbench' ? (
        <PayrollWorkbench
          activeTab={activeTab}
          onTabChange={(tab) => setActiveTab(tab)}
          loading={loading}
          cleaningDuplicates={cleaningDuplicates}
          baseCurrencySymbol={baseCurrencySymbol}
          selectedMonth={selectedMonth}
          onSelectedMonthChange={setSelectedMonth}
          analyticsMonthsCount={analyticsMonthsCount}
          onAnalyticsMonthsCountChange={setAnalyticsMonthsCount}
          selectedGroupFilter={selectedGroupFilter}
          onGroupFilterChange={setSelectedGroupFilter}
          searchEmployeeQuery={searchEmployeeQuery}
          onSearchEmployeeChange={setSearchEmployeeQuery}
          statusFilter={statusFilter}
          onStatusFilterChange={setStatusFilter}
          derivedEmployeeGroups={derivedEmployeeGroups}
          employees={employees}
          employeeGroups={employeeGroups}
          filteredSheets={filteredSheets}
          totalGross={totalGross}
          totalDeductions={totalDeductions}
          totalNet={totalNet}
          isVoucherPosted={isVoucherPosted}
          totalMonthDays={totalMonthDays}
          uiConfig={payrollUiConfig}
          onOpenConfig={() => setIsConfigOpen(true)}
          onRefresh={() => loadInitialData(true)}
          onProcessMonthlySalary={handleProcessMonthlySalary}
          onCleanDuplicates={handleCleanDuplicates}
          onPostJournalVoucher={handlePostJournalVoucher}
          onOpenDisbursementModal={() => setIsDisbursementModalOpen(true)}
          onAutoFillAttendance={handleAutoFillAttendance}
          onSaveAttendanceMatrix={handleSaveAttendanceMatrix}
          onOpenNewComponent={() => {
            setEditingPayHead(null);
            setComponentForm({
              name: '',
              type: 'Earning',
              calculationType: 'Fixed',
              basePayHeadId: '',
              percentage: '',
              ratePerHour: '',
              expenseLedgerId: '',
              description: ''
            });
            setIsPayComponentModalOpen(true);
          }}
          onOpenNewGroup={() => setIsGroupModalOpen(true)}
          onOpenNewAdvance={() => setIsAdvanceModalOpen(true)}
          onOpenNewLoan={() => setIsLoanModalOpen(true)}
          onOpenUserGuide={() => navigate('/instructions?section=pay-employees')}
          onViewPayslip={(sheet, emp) => {
            setPayslipData({ ...sheet, employee: emp });
            setIsPayslipModalOpen(true);
          }}
          onRequestDeleteSalaryRow={(sheet) => handleDeleteSalarySheetRow(sheet.id, sheet.employeeName)}
          onPrint={handlePrintPayroll}
          onDownloadPDF={handleDownloadPayrollPDF}
          onDownloadExcel={handleDownloadPayrollExcel}
          onShareWhatsapp={handleSharePayrollWhatsapp}
          onEmailReport={handleEmailPayrollReport}
          renderTabContent={renderSecondaryTabViews}
        />
      ) : (
        <div className="flex flex-col h-full bg-background text-foreground">
          {/* 1. PERMANENT / FIXED PAGE HEADER (Cleaned up, no verbose subtitles, no redundant title) */}
          <div className="shrink-0 bg-card border-b border-border px-6 py-3.5 z-20">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
              {/* High-Contrast, Highlighted, Executive Menu Tabs */}
              <div className="flex items-center gap-1 p-1 bg-muted/80 dark:bg-muted/40 rounded-xl border border-border shadow-xs overflow-x-auto scrollbar-none flex-1 max-w-full">
                <button
                  onClick={() => setActiveTab('analytics')}
                  className={cn(
                    "px-3 py-1.5 text-xs font-semibold rounded-lg transition-all flex items-center gap-1.5 whitespace-nowrap cursor-pointer",
                    activeTab === 'analytics' 
                      ? "bg-primary text-primary-foreground font-bold shadow-sm" 
                      : "text-muted-foreground hover:text-foreground hover:bg-muted/80"
                  )}
                >
                  <BarChart3 className="w-3.5 h-3.5 shrink-0" />
                  <span>Analytics Dashboard</span>
                </button>

                <button
                  onClick={() => setActiveTab('processing')}
                  className={cn(
                    "px-3 py-1.5 text-xs font-semibold rounded-lg transition-all flex items-center gap-1.5 whitespace-nowrap cursor-pointer",
                    activeTab === 'processing' 
                      ? "bg-primary text-primary-foreground font-bold shadow-sm" 
                      : "text-muted-foreground hover:text-foreground hover:bg-muted/80"
                  )}
                >
                  <Calculator className="w-3.5 h-3.5 shrink-0" />
                  <span>Salary Processing</span>
                </button>

                <button
                  onClick={() => setActiveTab('attendance')}
                  className={cn(
                    "px-3 py-1.5 text-xs font-semibold rounded-lg transition-all flex items-center gap-1.5 whitespace-nowrap cursor-pointer",
                    activeTab === 'attendance' 
                      ? "bg-primary text-primary-foreground font-bold shadow-sm" 
                      : "text-muted-foreground hover:text-foreground hover:bg-muted/80"
                  )}
                >
                  <CalendarCheck className="w-3.5 h-3.5 shrink-0" />
                  <span>Attendance Register</span>
                </button>

                <button
                  onClick={() => setActiveTab('structures')}
                  className={cn(
                    "px-3 py-1.5 text-xs font-semibold rounded-lg transition-all flex items-center gap-1.5 whitespace-nowrap cursor-pointer",
                    activeTab === 'structures' 
                      ? "bg-primary text-primary-foreground font-bold shadow-sm" 
                      : "text-muted-foreground hover:text-foreground hover:bg-muted/80"
                  )}
                >
                  <Layers className="w-3.5 h-3.5 shrink-0" />
                  <span>Salary Structures</span>
                </button>

                <button
                  onClick={() => setActiveTab('components')}
                  className={cn(
                    "px-3 py-1.5 text-xs font-semibold rounded-lg transition-all flex items-center gap-1.5 whitespace-nowrap cursor-pointer",
                    activeTab === 'components' 
                      ? "bg-primary text-primary-foreground font-bold shadow-sm" 
                      : "text-muted-foreground hover:text-foreground hover:bg-muted/80"
                  )}
                >
                  <Coins className="w-3.5 h-3.5 shrink-0" />
                  <span>Pay Components</span>
                </button>

                <button
                  onClick={() => setActiveTab('groups')}
                  className={cn(
                    "px-3 py-1.5 text-xs font-semibold rounded-lg transition-all flex items-center gap-1.5 whitespace-nowrap cursor-pointer",
                    activeTab === 'groups' 
                      ? "bg-primary text-primary-foreground font-bold shadow-sm" 
                      : "text-muted-foreground hover:text-foreground hover:bg-muted/80"
                  )}
                >
                  <Users className="w-3.5 h-3.5 shrink-0" />
                  <span>Employee Groups</span>
                </button>

                <button
                  onClick={() => setActiveTab('advances')}
                  className={cn(
                    "px-3 py-1.5 text-xs font-semibold rounded-lg transition-all flex items-center gap-1.5 whitespace-nowrap cursor-pointer",
                    activeTab === 'advances' 
                      ? "bg-primary text-primary-foreground font-bold shadow-sm" 
                      : "text-muted-foreground hover:text-foreground hover:bg-muted/80"
                  )}
                >
                  <HandCoins className="w-3.5 h-3.5 shrink-0" />
                  <span>Advances & Loans</span>
                </button>

                <button
                  onClick={() => setActiveTab('bonus')}
                  className={cn(
                    "px-3 py-1.5 text-xs font-semibold rounded-lg transition-all flex items-center gap-1.5 whitespace-nowrap cursor-pointer",
                    activeTab === 'bonus' 
                      ? "bg-primary text-primary-foreground font-bold shadow-sm" 
                      : "text-muted-foreground hover:text-foreground hover:bg-muted/80"
                  )}
                >
                  <Gift className="w-3.5 h-3.5 shrink-0" />
                  <span>Festival Bonus</span>
                </button>

                <button
                  onClick={() => setActiveTab('service')}
                  className={cn(
                    "px-3 py-1.5 text-xs font-semibold rounded-lg transition-all flex items-center gap-1.5 whitespace-nowrap cursor-pointer",
                    activeTab === 'service' 
                      ? "bg-primary text-primary-foreground font-bold shadow-sm" 
                      : "text-muted-foreground hover:text-foreground hover:bg-muted/80"
                  )}
                >
                  <UserCheck className="w-3.5 h-3.5 shrink-0" />
                  <span>Service & Increments</span>
                </button>
              </div>

              {/* Quick Guide & Docs Action Button */}
              <button
                onClick={() => navigate('/instructions?section=pay-employees')}
                className="px-3 py-1.5 bg-muted/80 hover:bg-muted text-foreground text-xs font-semibold rounded-lg transition-colors border border-border flex items-center gap-1.5 cursor-pointer shrink-0"
                title="Open TallyFlow Docs & Beginner Payroll Guide"
              >
                <BookOpen className="w-3.5 h-3.5 text-primary" />
                <span>📖 User Guide & Help</span>
              </button>
            </div>

            {/* Global Filter Bar (Month / Period Selector) */}
            <div className="flex flex-wrap items-center justify-between gap-3 mt-3 pt-3 border-t border-border/60">
              <div className="flex flex-wrap items-center gap-2">
                {activeTab === 'analytics' ? (
                  <div className="flex items-center gap-1 bg-muted/60 p-1 rounded-lg border border-border">
                    <button
                      onClick={() => setAnalyticsMonthsCount(6)}
                      className={cn(
                        "px-2.5 py-1 text-xs font-semibold rounded-md transition-colors",
                        analyticsMonthsCount === 6 ? "bg-card text-foreground shadow-xs font-bold" : "text-muted-foreground hover:text-foreground"
                      )}
                    >
                      Last 6 Months
                    </button>
                    <button
                      onClick={() => setAnalyticsMonthsCount(12)}
                      className={cn(
                        "px-2.5 py-1 text-xs font-semibold rounded-md transition-colors",
                        analyticsMonthsCount === 12 ? "bg-card text-foreground shadow-xs font-bold" : "text-muted-foreground hover:text-foreground"
                      )}
                    >
                      Last 12 Months
                    </button>
                  </div>
                ) : (
                  <div className="flex items-center gap-1.5 bg-muted/60 px-2.5 py-1.5 rounded-lg border border-border">
                    <Calendar className="w-3.5 h-3.5 text-muted-foreground" />
                    <span className="text-xs font-medium text-muted-foreground">Month:</span>
                    <input
                      type="month"
                      value={selectedMonth}
                      onChange={e => setSelectedMonth(e.target.value)}
                      className="bg-transparent text-xs font-semibold focus:outline-none cursor-pointer"
                    />
                  </div>
                )}

                {(activeTab === 'processing' || activeTab === 'attendance' || activeTab === 'service') && (
                  <div className="flex items-center gap-1.5 bg-muted/60 px-2.5 py-1.5 rounded-lg border border-border">
                    <Users className="w-3.5 h-3.5 text-muted-foreground" />
                    <select
                      value={selectedGroupFilter}
                      onChange={e => setSelectedGroupFilter(e.target.value)}
                      className="bg-transparent text-xs font-medium focus:outline-none cursor-pointer"
                    >
                      <option value="all">All Groups / Departments</option>
                      {derivedEmployeeGroups.map(g => (
                        <option key={g.id} value={g.id}>{g.name}</option>
                      ))}
                    </select>
                  </div>
                )}

                {(activeTab === 'processing' || activeTab === 'service') && (
                  <div className="flex items-center gap-1.5 bg-muted/60 px-2.5 py-1.5 rounded-lg border border-border">
                    <Search className="w-3.5 h-3.5 text-muted-foreground" />
                    <input
                      type="text"
                      placeholder="Search staff / role..."
                      value={searchEmployeeQuery}
                      onChange={e => setSearchEmployeeQuery(e.target.value)}
                      className="bg-transparent text-xs focus:outline-none w-36"
                    />
                  </div>
                )}
              </div>

              {/* Action Buttons */}
              <div className="flex items-center gap-2">
                {activeTab === 'analytics' && (
                  <button
                    onClick={() => loadInitialData(true)}
                    disabled={loading}
                    className="px-3 py-1.5 bg-muted hover:bg-muted/80 text-foreground text-xs font-semibold rounded-lg transition-colors border border-border flex items-center gap-1.5 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Refresh Data
                  </button>
                )}

                {activeTab === 'processing' && (
                  <>
                    <button
                      onClick={handleCleanDuplicates}
                      disabled={loading || cleaningDuplicates}
                      className="px-3 py-1.5 bg-amber-500/10 hover:bg-amber-500/20 text-amber-600 dark:text-amber-400 border border-amber-500/30 text-xs font-bold rounded-lg transition-colors flex items-center gap-1.5 shadow-xs cursor-pointer"
                      title="Remove duplicate employee rows for this month"
                    >
                      <Filter className="w-3.5 h-3.5" />
                      {cleaningDuplicates ? 'Cleaning...' : 'Clean Duplicates'}
                    </button>

                    <button
                      onClick={handleProcessMonthlySalary}
                      disabled={loading}
                      className="px-3 py-1.5 bg-primary text-primary-foreground hover:bg-primary/90 text-xs font-bold rounded-lg transition-colors flex items-center gap-1.5 shadow-xs cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      Auto-Calculate Monthly Payroll
                    </button>

                    <button
                      onClick={handlePostJournalVoucher}
                      disabled={loading || filteredSheets.length === 0 || isVoucherPosted}
                      className={cn(
                        "px-3 py-1.5 text-xs font-bold rounded-lg transition-colors flex items-center gap-1.5 shadow-xs cursor-pointer",
                        isVoucherPosted 
                          ? "bg-emerald-600/20 text-emerald-600 border border-emerald-500/30 cursor-default"
                          : "bg-indigo-600 hover:bg-indigo-700 text-white"
                      )}
                    >
                      <ShieldCheck className="w-3.5 h-3.5" />
                      {isVoucherPosted ? 'Journal Voucher Posted' : 'Post Accounting Journal'}
                    </button>

                    <button
                      onClick={() => setIsDisbursementModalOpen(true)}
                      disabled={loading || filteredSheets.length === 0}
                      className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-lg transition-colors flex items-center gap-1.5 shadow-xs cursor-pointer"
                    >
                      <CreditCard className="w-3.5 h-3.5" />
                      Disburse Payment
                    </button>
                  </>
                )}

                {activeTab === 'attendance' && (
                  <>
                    <button
                      onClick={() => handleAutoFillAttendance(Math.min(26, totalMonthDays))}
                      className="px-3 py-1.5 bg-muted hover:bg-muted/80 text-foreground text-xs font-semibold rounded-lg transition-colors border border-border cursor-pointer"
                    >
                      Auto-Fill {Math.min(26, totalMonthDays)} Days
                    </button>
                    <button
                      onClick={() => handleAutoFillAttendance(totalMonthDays)}
                      className="px-3 py-1.5 bg-muted hover:bg-muted/80 text-foreground text-xs font-semibold rounded-lg transition-colors border border-border cursor-pointer"
                    >
                      Auto-Fill {totalMonthDays} Days
                    </button>
                    <button
                      onClick={handleSaveAttendanceMatrix}
                      disabled={loading}
                      className="px-3 py-1.5 bg-primary text-primary-foreground text-xs font-bold rounded-lg transition-colors flex items-center gap-1.5 shadow-xs cursor-pointer"
                    >
                      <Check className="w-3.5 h-3.5" />
                      Save & Recalculate Payroll
                    </button>
                  </>
                )}

                {activeTab === 'components' && (
                  <button
                    onClick={() => {
                      setEditingPayHead(null);
                      setComponentForm({
                        name: '',
                        type: 'Earning',
                        calculationType: 'Fixed',
                        basePayHeadId: '',
                        percentage: '',
                        ratePerHour: '',
                        expenseLedgerId: '',
                        description: ''
                      });
                      setIsPayComponentModalOpen(true);
                    }}
                    className="px-3 py-1.5 bg-primary text-primary-foreground text-xs font-bold rounded-lg transition-colors flex items-center gap-1.5 shadow-xs"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add Pay Component
                  </button>
                )}

                {activeTab === 'groups' && (
                  <button
                    onClick={() => setIsGroupModalOpen(true)}
                    className="px-3 py-1.5 bg-primary text-primary-foreground text-xs font-bold rounded-lg transition-colors flex items-center gap-1.5 shadow-xs"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Create Employee Group
                  </button>
                )}

                {activeTab === 'advances' && (
                  <>
                    <button
                      onClick={() => setIsAdvanceModalOpen(true)}
                      className="px-3 py-1.5 bg-primary text-primary-foreground text-xs font-bold rounded-lg transition-colors flex items-center gap-1.5 shadow-xs"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Issue Staff Advance
                    </button>
                    <button
                      onClick={() => setIsLoanModalOpen(true)}
                      className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold rounded-lg transition-colors flex items-center gap-1.5 shadow-xs"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Issue Employee Loan
                    </button>
                  </>
                )}
              </div>
            </div>

            {/* Processing Tab Financial KPI Summary */}
            {activeTab === 'processing' && (
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mt-3 pt-3 border-t border-border/40">
                <div className="bg-muted/40 p-2.5 rounded-lg border border-border/60">
                  <span className="text-[11px] text-muted-foreground uppercase font-semibold">Employees Processed</span>
                  <div className="text-lg font-bold tabular-nums mt-0.5">{filteredSheets.length} / {employees.length}</div>
                </div>
                <div className="bg-muted/40 p-2.5 rounded-lg border border-border/60">
                  <span className="text-[11px] text-muted-foreground uppercase font-semibold">Gross Compensation</span>
                  <div className="text-lg font-bold tabular-nums text-foreground mt-0.5">{formatCurrency(totalGross, baseCurrencySymbol)}</div>
                </div>
                <div className="bg-muted/40 p-2.5 rounded-lg border border-border/60">
                  <span className="text-[11px] text-muted-foreground uppercase font-semibold">Total Deductions</span>
                  <div className="text-lg font-bold tabular-nums text-rose-600 dark:text-rose-400 mt-0.5">{formatCurrency(totalDeductions, baseCurrencySymbol)}</div>
                </div>
                <div className="bg-muted/40 p-2.5 rounded-lg border border-border/60">
                  <span className="text-[11px] text-muted-foreground uppercase font-semibold">Net Salary Payable</span>
                  <div className="text-lg font-bold tabular-nums text-emerald-600 dark:text-emerald-400 mt-0.5">{formatCurrency(totalNet, baseCurrencySymbol)}</div>
                </div>
              </div>
            )}
          </div>

          {/* 2. SCROLLABLE DATA SECTION WITH STICKY HEADERS */}
          <div className="flex-1 overflow-y-auto p-6 space-y-6">
            {activeTab === 'processing' && (
              <div className="bg-card border border-border rounded-xl shadow-xs overflow-hidden">
                <div className="overflow-x-auto max-h-[calc(100vh-320px)]">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead className="sticky top-0 bg-muted/90 backdrop-blur-xs text-muted-foreground font-semibold uppercase tracking-wider text-[11px] border-b border-border z-10">
                      <tr>
                        <th className="py-3 px-4 text-center w-12" style={{ verticalAlign: 'middle' }}>#</th>
                        <th className="py-3 px-4" style={{ verticalAlign: 'middle' }}>Staff / Employee</th>
                        <th className="py-3 px-4" style={{ verticalAlign: 'middle' }}>Group / Role</th>
                        <th className="py-3 px-4 text-center" style={{ verticalAlign: 'middle' }}>Days Worked</th>
                        <th className="py-3 px-4 text-right" style={{ verticalAlign: 'middle' }}>Basic Pay</th>
                        <th className="py-3 px-4 text-right" style={{ verticalAlign: 'middle' }}>Allowances & OT</th>
                        <th className="py-3 px-4 text-right" style={{ verticalAlign: 'middle' }}>Deductions</th>
                        <th className="py-3 px-4 text-right" style={{ verticalAlign: 'middle' }}>Adv / Loan</th>
                        <th className="py-3 px-4 text-right font-bold" style={{ verticalAlign: 'middle' }}>Net Payable</th>
                        <th className="py-3 px-4 text-center" style={{ verticalAlign: 'middle' }}>Status</th>
                        <th className="py-3 px-4 text-center" style={{ verticalAlign: 'middle' }}>Journal Link</th>
                        <th className="py-3 px-4 text-center w-28" style={{ verticalAlign: 'middle' }}>Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/60">
                      {filteredSheets.length === 0 ? (
                        <tr>
                          <td colSpan={12} className="py-12 text-center text-muted-foreground">
                            <FileText className="w-8 h-8 mx-auto mb-2 opacity-40" />
                            <p className="font-semibold text-sm">No salary records generated for {selectedMonth}</p>
                            <p className="text-xs text-muted-foreground mt-1">Click "Auto-Calculate Monthly Payroll" to compute compensation for active staff.</p>
                          </td>
                        </tr>
                      ) : (
                        filteredSheets.map((sheet, index) => {
                          const emp = employees.find(e => e.id === sheet.employeeId);
                          const group = employeeGroups.find(g => g.id === emp?.groupId);
                          return (
                            <tr key={sheet.id || index} className="hover:bg-muted/30 transition-colors">
                              <td className="py-2.5 px-4 text-center text-muted-foreground tabular-nums" style={{ verticalAlign: 'middle' }}>
                                {index + 1}
                              </td>
                              <td className="py-2.5 px-4 font-semibold text-foreground" style={{ verticalAlign: 'middle' }}>
                                <div>{sheet.employeeName}</div>
                                <div className="text-[11px] text-muted-foreground font-normal">{emp?.employee_id || emp?.id?.substring(0, 8)}</div>
                              </td>
                              <td className="py-2.5 px-4 text-muted-foreground" style={{ verticalAlign: 'middle' }}>
                                <div>{group?.name || emp?.department || '—'}</div>
                                <div className="text-[11px] text-muted-foreground">{emp?.designation || 'Staff'}</div>
                              </td>
                              <td className="py-2.5 px-4 text-center tabular-nums" style={{ verticalAlign: 'middle' }}>
                                <span className="font-semibold">{sheet.presentDays ?? 0}</span>
                                <span className="text-muted-foreground"> / {sheet.totalDays ?? totalMonthDays}</span>
                                {sheet.overtimeHours > 0 && (
                                  <div className="text-[10px] text-indigo-500 font-medium">+{sheet.overtimeHours}h OT</div>
                                )}
                              </td>
                              <td className="py-2.5 px-4 text-right tabular-nums" style={{ verticalAlign: 'middle' }}>
                                {formatCurrency(sheet.basicSalary, baseCurrencySymbol)}
                              </td>
                              <td className="py-2.5 px-4 text-right tabular-nums text-foreground font-medium" style={{ verticalAlign: 'middle' }}>
                                {formatCurrency(sheet.allowances, baseCurrencySymbol)}
                              </td>
                              <td className="py-2.5 px-4 text-right tabular-nums text-rose-500" style={{ verticalAlign: 'middle' }}>
                                {sheet.deductions > 0 ? `-${formatCurrency(sheet.deductions, baseCurrencySymbol)}` : '—'}
                              </td>
                              <td className="py-2.5 px-4 text-right tabular-nums text-rose-500" style={{ verticalAlign: 'middle' }}>
                                {(sheet.advanceDeduction + sheet.loanDeduction) > 0 ? (
                                  `-${formatCurrency(sheet.advanceDeduction + sheet.loanDeduction, baseCurrencySymbol)}`
                                ) : '—'}
                              </td>
                              <td className="py-2.5 px-4 text-right tabular-nums font-bold text-foreground text-sm" style={{ verticalAlign: 'middle' }}>
                                {formatCurrency(sheet.netSalary, baseCurrencySymbol)}
                              </td>
                              <td className="py-2.5 px-4 text-center" style={{ verticalAlign: 'middle' }}>
                                <span className={cn(
                                  "text-[11px] font-semibold px-2 py-0.5 rounded-md inline-block",
                                  sheet.paymentStatus === 'Paid' 
                                    ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                                    : "bg-amber-500/10 text-amber-600 dark:text-amber-400"
                                )}>
                                  {sheet.paymentStatus || 'Pending'}
                                </span>
                              </td>
                              <td className="py-2.5 px-4 text-center tabular-nums" style={{ verticalAlign: 'middle' }}>
                                {sheet.journalVoucherId ? (
                                  <span className="text-[11px] font-mono text-indigo-500 font-semibold">
                                    #{sheet.journalVoucherNo || sheet.journalVoucherId.substring(0, 6)}
                                  </span>
                                ) : (
                                  <span className="text-[11px] text-muted-foreground">Unposted</span>
                                )}
                              </td>
                              <td className="py-2.5 px-4 text-center" style={{ verticalAlign: 'middle' }}>
                                <div className="flex items-center justify-center gap-1.5">
                                  <button
                                    onClick={() => {
                                      setPayslipData({ ...sheet, employee: emp });
                                      setIsPayslipModalOpen(true);
                                    }}
                                    title="Print / View Payslip"
                                    className="p-1 text-muted-foreground hover:text-foreground transition-colors hover:bg-muted rounded cursor-pointer"
                                  >
                                    <Printer className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    onClick={() => handleDeleteSalarySheetRow(sheet.id, sheet.employeeName)}
                                    title={sheet.paymentStatus === 'Paid' || sheet.journalVoucherId ? (language === 'bn' ? 'পরিশোধিত বা জার্নাল পোস্টকৃত সারি লক করা আছে' : 'Locked: Paid or Journal-posted row') : 'Delete this employee salary row'}
                                    className={cn(
                                      "p-1 transition-colors rounded cursor-pointer",
                                      sheet.paymentStatus === 'Paid' || sheet.journalVoucherId
                                        ? "text-muted-foreground/50 hover:bg-muted/60"
                                        : "text-rose-500 hover:text-rose-600 hover:bg-rose-500/10"
                                    )}
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
            {renderSecondaryTabViews()}
          </div>
        </div>
      )}

      {/* 3. MODALS */}

      {/* MODAL A: PAY COMPONENT CONFIGURATION */}
      <EnterpriseModal
        isOpen={isPayComponentModalOpen}
        onClose={() => setIsPayComponentModalOpen(false)}
        title={editingPayHead ? 'Edit Pay Component' : 'Add Pay Component'}
        icon={<Coins className="w-4 h-4" />}
        size="md"
        footer={
          <div className="flex justify-end gap-2 w-full">
            <button
              type="button"
              onClick={() => setIsPayComponentModalOpen(false)}
              className="px-4 py-2 rounded-lg border border-border text-xs font-semibold text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="payroll-component-form"
              disabled={loading}
              className="px-5 py-2 bg-primary text-primary-foreground font-bold text-xs rounded-lg hover:bg-primary/90 transition-colors cursor-pointer disabled:opacity-50"
            >
              Save Component
            </button>
          </div>
        }
      >
        <form id="payroll-component-form" onSubmit={handleSavePayComponent} className="space-y-4">
          <div>
            <label className="text-xs font-semibold text-muted-foreground block mb-1">Component Name</label>
            <input
              type="text"
              required
              value={componentForm.name}
              onChange={e => setComponentForm({ ...componentForm, name: e.target.value })}
              placeholder="e.g. House Rent, Medical Allowance, Provident Fund"
              className="w-full px-3 py-2 bg-background border border-border rounded-lg text-xs focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/15 font-medium"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-semibold text-muted-foreground block mb-1">Component Type</label>
              <select
                value={componentForm.type}
                onChange={e => setComponentForm({ ...componentForm, type: e.target.value as any })}
                className="w-full px-3 py-2 bg-background border border-border rounded-lg text-xs font-medium focus:outline-none focus:border-primary"
              >
                <option value="Earning">Earning (আয়)</option>
                <option value="Deduction">Deduction (কর্তন)</option>
              </select>
            </div>

            <div>
              <label className="text-xs font-semibold text-muted-foreground block mb-1">Calculation Method</label>
              <select
                value={componentForm.calculationType}
                onChange={e => setComponentForm({ ...componentForm, calculationType: e.target.value as any })}
                className="w-full px-3 py-2 bg-background border border-border rounded-lg text-xs font-medium focus:outline-none focus:border-primary"
              >
                <option value="Fixed">Fixed / Flat Amount</option>
                <option value="On Attendance">On Attendance (Pro-rata)</option>
                <option value="Percentage">Percentage (% of Basic)</option>
                <option value="On Overtime">On Overtime (Hourly)</option>
              </select>
            </div>
          </div>

          {componentForm.calculationType === 'Percentage' && (
            <div>
              <label className="text-xs font-semibold text-muted-foreground block mb-1">Percentage Rate (%)</label>
              <div className="relative">
                <input
                  type="number"
                  step="0.01"
                  required
                  value={componentForm.percentage}
                  onChange={e => setComponentForm({ ...componentForm, percentage: e.target.value })}
                  placeholder="e.g. 50 (for 50% of Basic)"
                  className="w-full px-3 py-2 bg-background border border-border rounded-lg text-xs focus:outline-none focus:border-primary font-bold tabular-nums"
                />
                <Percent className="w-3.5 h-3.5 text-muted-foreground absolute right-3 top-2.5" />
              </div>
            </div>
          )}

          {componentForm.calculationType === 'On Overtime' && (
            <div>
              <label className="text-xs font-semibold text-muted-foreground block mb-1">Hourly Overtime Rate</label>
              <div className="relative">
                <input
                  type="number"
                  step="0.01"
                  value={componentForm.ratePerHour}
                  onChange={e => setComponentForm({ ...componentForm, ratePerHour: e.target.value })}
                  placeholder="Leave blank for automatic 1.5x basic"
                  className="w-full px-3 py-2 bg-background border border-border rounded-lg text-xs focus:outline-none focus:border-primary font-bold tabular-nums"
                />
                <Timer className="w-3.5 h-3.5 text-muted-foreground absolute right-3 top-2.5" />
              </div>
            </div>
          )}

          <div>
            <label className="text-xs font-semibold text-muted-foreground block mb-1">Mapped Accounting Ledger</label>
            <select
              value={componentForm.expenseLedgerId}
              onChange={e => setComponentForm({ ...componentForm, expenseLedgerId: e.target.value })}
              className="w-full px-3 py-2 bg-background border border-border rounded-lg text-xs font-medium focus:outline-none focus:border-primary"
            >
              <option value="">Salaries & Wages (Default Expense)</option>
              {ledgers.map(l => (
                <option key={l.id} value={l.id}>{l.name} ({l.group_name})</option>
              ))}
            </select>
          </div>
        </form>
      </EnterpriseModal>

      {/* MODAL B: EMPLOYEE GROUP MODAL */}
      <EnterpriseModal
        isOpen={isGroupModalOpen}
        onClose={() => setIsGroupModalOpen(false)}
        title="Create Employee Group"
        icon={<Users className="w-4 h-4" />}
        size="md"
        footer={
          <div className="flex justify-end gap-2 w-full">
            <button
              type="button"
              onClick={() => setIsGroupModalOpen(false)}
              className="px-4 py-2 rounded-lg border border-border text-xs font-semibold text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="payroll-group-form"
              disabled={loading}
              className="px-5 py-2 bg-primary text-primary-foreground font-bold text-xs rounded-lg hover:bg-primary/90 transition-colors cursor-pointer disabled:opacity-50"
            >
              Create Group
            </button>
          </div>
        }
      >
        <form id="payroll-group-form" onSubmit={handleSaveGroup} className="space-y-4">
          <div>
            <label className="text-xs font-semibold text-muted-foreground block mb-1">Group / Department Name</label>
            <input
              type="text"
              required
              value={groupForm.name}
              onChange={e => setGroupForm({ ...groupForm, name: e.target.value })}
              placeholder="e.g. Sales, Production, Accounts"
              className="w-full px-3 py-2 bg-background border border-border rounded-lg text-xs focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/15 font-medium"
            />
          </div>

          <div>
            <label className="text-xs font-semibold text-muted-foreground block mb-1">Description</label>
            <textarea
              rows={2}
              value={groupForm.description}
              onChange={e => setGroupForm({ ...groupForm, description: e.target.value })}
              placeholder="Optional notes or department roles"
              className="w-full px-3 py-2 bg-background border border-border rounded-lg text-xs focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/15"
            />
          </div>
        </form>
      </EnterpriseModal>

      {/* MODAL C: CONFIGURE SALARY STRUCTURE */}
      <EnterpriseModal
        isOpen={isStructureModalOpen}
        onClose={() => setIsStructureModalOpen(false)}
        title={`Configure Salary Structure (${structureTargetType})`}
        subtitle={`Assign pay components and rate formulas to this ${structureTargetType.toLowerCase()}`}
        icon={<Layers className="w-4 h-4" />}
        size="lg"
        footer={
          <div className="flex justify-end gap-2 w-full">
            <button
              type="button"
              onClick={() => setIsStructureModalOpen(false)}
              className="px-4 py-2 rounded-lg border border-border text-xs font-semibold text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleSaveStructure}
              disabled={loading}
              className="px-5 py-2 bg-primary text-primary-foreground font-bold text-xs rounded-lg hover:bg-primary/90 transition-colors cursor-pointer disabled:opacity-50"
            >
              Save Structure
            </button>
          </div>
        }
      >
        <div className="space-y-3">
          {payHeads.length === 0 ? (
            <div className="text-center py-8 text-xs text-muted-foreground">
              No pay components configured. Please add components in the "Pay Components" tab first.
            </div>
          ) : (
            payHeads.map(ph => {
              const existingEntry = structureEntries.find(e => e.payHeadId === ph.id);
              const isChecked = Boolean(existingEntry);

              return (
                <div key={ph.id} className="p-3 border border-border rounded-xl bg-muted/20 flex items-center justify-between gap-4">
                  <div className="flex items-center gap-3">
                    <input
                      type="checkbox"
                      checked={isChecked}
                      onChange={e => {
                        if (e.target.checked) {
                          setStructureEntries([...structureEntries, { payHeadId: ph.id, amount: 0, percentage: ph.percentage || 0 }]);
                        } else {
                          setStructureEntries(structureEntries.filter(entry => entry.payHeadId !== ph.id));
                        }
                      }}
                      className="w-4 h-4 rounded text-primary focus:ring-primary cursor-pointer"
                    />
                    <div>
                      <span className="font-semibold text-xs text-foreground block">{ph.name}</span>
                      <span className="text-[10px] text-muted-foreground">
                        {ph.type} · {ph.calculationType}
                      </span>
                    </div>
                  </div>

                  {isChecked && (
                    <div className="flex items-center gap-2">
                      {ph.calculationType === 'Percentage' ? (
                        <div className="flex items-center gap-1">
                          <input
                            type="number"
                            step="0.01"
                            value={existingEntry?.percentage ?? ph.percentage ?? 0}
                            onChange={e => {
                              const val = parseFloat(e.target.value) || 0;
                              setStructureEntries(structureEntries.map(entry => 
                                entry.payHeadId === ph.id ? { ...entry, percentage: val } : entry
                              ));
                            }}
                            className="w-20 px-2 py-1 text-right bg-background border border-border rounded text-xs font-bold tabular-nums"
                          />
                          <span className="text-xs text-muted-foreground">%</span>
                        </div>
                      ) : (
                        <div className="flex items-center gap-1">
                          <span className="text-xs text-muted-foreground">{baseCurrencySymbol}</span>
                          <input
                            type="number"
                            step="0.01"
                            value={existingEntry?.amount ?? 0}
                            onChange={e => {
                              const val = parseFloat(e.target.value) || 0;
                              setStructureEntries(structureEntries.map(entry => 
                                entry.payHeadId === ph.id ? { ...entry, amount: val } : entry
                              ));
                            }}
                            placeholder="Amount"
                            className="w-24 px-2 py-1 text-right bg-background border border-border rounded text-xs font-bold tabular-nums"
                          />
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </EnterpriseModal>

      {/* MODAL D: DISBURSEMENT PAYMENT */}
      <EnterpriseModal
        isOpen={isDisbursementModalOpen}
        onClose={() => setIsDisbursementModalOpen(false)}
        title="Disburse Salary Payment"
        icon={<CreditCard className="w-4 h-4" />}
        size="md"
        footer={
          <div className="flex justify-end gap-2 w-full">
            <button
              type="button"
              onClick={() => setIsDisbursementModalOpen(false)}
              className="px-4 py-2 rounded-lg border border-border text-xs font-semibold text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="payroll-disbursement-form"
              disabled={loading}
              className="px-5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-lg transition-colors cursor-pointer disabled:opacity-50"
            >
              Confirm & Post Payment
            </button>
          </div>
        }
      >
        <form id="payroll-disbursement-form" onSubmit={handleDisbursementSubmit} className="space-y-4">
          <div>
            <label className="text-xs font-semibold text-muted-foreground block mb-1">Disbursement Date</label>
            <DateInput
              required
              value={disbursementForm.paymentDate}
              onChange={(val) => setDisbursementForm({ ...disbursementForm, paymentDate: val })}
              ariaLabel="Disbursement Date"
              fieldSize="semi-compact"
              inputClassName="w-full px-3 py-2 bg-background border border-border rounded-lg text-xs font-semibold focus:border-primary tabular-nums h-9"
            />
          </div>

          <div>
            <label className="text-xs font-semibold text-muted-foreground block mb-1">Pay From (Bank / Cash Account)</label>
            <select
              required
              value={disbursementForm.paymentLedgerId}
              onChange={e => setDisbursementForm({ ...disbursementForm, paymentLedgerId: e.target.value })}
              className="w-full px-3 py-2 bg-background border border-border rounded-lg text-xs font-semibold focus:outline-none focus:border-primary"
            >
              <option value="">Select Cash or Bank Account</option>
              {bankAndCashLedgers.map(l => (
                <option key={l.id} value={l.id}>{l.name} ({l.group_name})</option>
              ))}
            </select>
          </div>

          <div className="p-3 bg-muted/40 rounded-xl border border-border text-xs">
            <div className="flex justify-between text-muted-foreground">
              <span>Total Net Disbursement:</span>
              <span className="font-bold text-foreground tabular-nums">{formatCurrency(totalNet, baseCurrencySymbol)}</span>
            </div>
          </div>
        </form>
      </EnterpriseModal>

      {/* MODAL E: PAYSLIP PREVIEW & PRINT */}
      <EnterpriseModal
        isOpen={Boolean(isPayslipModalOpen && payslipData)}
        onClose={() => setIsPayslipModalOpen(false)}
        title="Employee Payslip"
        subtitle={payslipData ? `Pay Period: ${payslipData.month}` : undefined}
        icon={<Printer className="w-4 h-4" />}
        size="xl"
        headerExtra={
          <button
            type="button"
            onClick={handlePrintSinglePayslip}
            className="px-3.5 py-1.5 bg-primary text-primary-foreground text-xs font-bold rounded-lg flex items-center gap-1.5 hover:bg-primary/90 transition-colors cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            Print Payslip
          </button>
        }
      >
        {payslipData && (
          <div id="formal-payslip-print" className="p-6 border border-border rounded-xl bg-card text-foreground space-y-6 print:bg-white print:text-black print:border-black">
            <div className="text-center pb-4 border-b border-border">
              <h2 className="text-lg font-bold tracking-tight uppercase">Monthly Salary & Compensation Statement</h2>
              <p className="text-xs text-muted-foreground mt-0.5">Pay Period: {payslipData.month}</p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs bg-muted/20 p-4 rounded-lg border border-border">
              <div>
                <div className="text-muted-foreground">Employee Name: <span className="font-bold text-foreground">{payslipData.employeeName}</span></div>
                <div className="text-muted-foreground mt-1">Designation: <span className="font-semibold text-foreground">{payslipData.employee?.designation || 'Staff'}</span></div>
                <div className="text-muted-foreground mt-1">Department: <span className="font-semibold text-foreground">{payslipData.employee?.department || '—'}</span></div>
              </div>
              <div>
                <div className="text-muted-foreground">Days Worked: <span className="font-bold text-foreground tabular-nums">{formatCount(payslipData.presentDays ?? 0)} / {formatCount(payslipData.totalDays ?? totalMonthDays)} Days</span></div>
                {payslipData.overtimeHours > 0 && (
                  <div className="text-muted-foreground mt-1">Overtime: <span className="font-semibold text-foreground tabular-nums">{formatCount(payslipData.overtimeHours)} Hours</span></div>
                )}
                <div className="text-muted-foreground mt-1">Payment Status: <span className="font-bold text-emerald-600">{payslipData.paymentStatus || 'Pending'}</span></div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="border border-border rounded-lg overflow-hidden">
                <div className="bg-muted px-3 py-2 font-bold text-xs uppercase text-emerald-600 dark:text-emerald-400">
                  Earnings
                </div>
                <div className="p-3 space-y-2 text-xs">
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Basic Pay</span>
                    <span className="font-semibold tabular-nums">{formatCurrency(payslipData.basicSalary, baseCurrencySymbol)}</span>
                  </div>
                  {payslipData.payBreakdown?.filter((b: any) => b.type === 'Earning').map((b: any, i: number) => (
                    <div key={i} className="flex justify-between">
                      <span className="text-muted-foreground">{b.payHeadName}</span>
                      <span className="font-semibold tabular-nums">{formatCurrency(b.amount, baseCurrencySymbol)}</span>
                    </div>
                  ))}
                  <div className="pt-2 border-t border-border flex justify-between font-bold">
                    <span>Total Gross</span>
                    <span className="tabular-nums">
                      {formatCurrency(
                        payslipData.type === 'Bonus'
                          ? Number(payslipData.netSalary || payslipData.allowances || 0)
                          : (Number(payslipData.basicSalary || 0) + Number(payslipData.allowances || 0)),
                        baseCurrencySymbol
                      )}
                    </span>
                  </div>
                </div>
              </div>

              <div className="border border-border rounded-lg overflow-hidden">
                <div className="bg-muted px-3 py-2 font-bold text-xs uppercase text-rose-600 dark:text-rose-400">
                  Deductions
                </div>
                <div className="p-3 space-y-2 text-xs">
                  {payslipData.advanceDeduction > 0 && (
                    <div className="flex justify-between text-rose-500">
                      <span>Staff Advance Recovery</span>
                      <span className="tabular-nums">-{formatCurrency(payslipData.advanceDeduction, baseCurrencySymbol)}</span>
                    </div>
                  )}
                  {payslipData.loanDeduction > 0 && (
                    <div className="flex justify-between text-rose-500">
                      <span>Loan EMI Recovery</span>
                      <span className="tabular-nums">-{formatCurrency(payslipData.loanDeduction, baseCurrencySymbol)}</span>
                    </div>
                  )}
                  {payslipData.payBreakdown?.filter((b: any) => b.type === 'Deduction').map((b: any, i: number) => (
                    <div key={i} className="flex justify-between text-rose-500">
                      <span>{b.payHeadName}</span>
                      <span className="tabular-nums">-{formatCurrency(b.amount, baseCurrencySymbol)}</span>
                    </div>
                  ))}
                  <div className="pt-2 border-t border-border flex justify-between font-bold text-rose-600">
                    <span>Total Deductions</span>
                    <span className="tabular-nums">
                      -{formatCurrency(payslipData.deductions + (payslipData.advanceDeduction || 0) + (payslipData.loanDeduction || 0), baseCurrencySymbol)}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            <div className="p-4 bg-muted/30 border border-border rounded-lg flex items-center justify-between">
              <div>
                <span className="text-xs uppercase text-muted-foreground font-semibold">Net Salary Payable</span>
                <div className="text-xs text-muted-foreground mt-0.5">Payable in official currency</div>
              </div>
              <div className="text-xl font-bold text-foreground tabular-nums">
                {formatCurrency(payslipData.netSalary, baseCurrencySymbol)}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-8 pt-8">
              <div className="text-center">
                <div className="border-t border-border/80 pt-2 text-xs text-muted-foreground">Employee Signature</div>
              </div>
              <div className="text-center">
                <div className="border-t border-border/80 pt-2 text-xs text-muted-foreground">Authorized Signature & Seal</div>
              </div>
            </div>
          </div>
        )}
      </EnterpriseModal>

      {/* MODAL F: STAFF ADVANCE */}
      <EnterpriseModal
        isOpen={isAdvanceModalOpen}
        onClose={() => setIsAdvanceModalOpen(false)}
        title="Issue Staff Advance"
        icon={<HandCoins className="w-4 h-4" />}
        size="md"
        footer={
          <div className="flex justify-end gap-2 w-full">
            <button
              type="button"
              onClick={() => setIsAdvanceModalOpen(false)}
              className="px-4 py-2 rounded-lg border border-border text-xs font-semibold text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="payroll-advance-form"
              disabled={loading}
              className="px-5 py-2 bg-primary text-primary-foreground font-bold text-xs rounded-lg hover:bg-primary/90 transition-colors cursor-pointer disabled:opacity-50"
            >
              Save Advance
            </button>
          </div>
        }
      >
        <form id="payroll-advance-form" onSubmit={handleSaveAdvance} className="space-y-4">
          <div>
            <label className="text-xs font-semibold text-muted-foreground block mb-1">Select Employee</label>
            <select
              required
              value={advanceForm.employeeId}
              onChange={e => setAdvanceForm({ ...advanceForm, employeeId: e.target.value })}
              className="w-full px-3 py-2 bg-background border border-border rounded-lg text-xs font-semibold focus:outline-none focus:border-primary"
            >
              <option value="">Choose Staff Member</option>
              {employees.map(e => (
                <option key={e.id} value={e.id}>{e.name} ({e.designation || 'Staff'})</option>
              ))}
            </select>
          </div>

          <div>
            <label className="text-xs font-semibold text-muted-foreground block mb-1">Advance Amount</label>
            <input
              type="number"
              step="0.01"
              required
              value={advanceForm.amount}
              onChange={e => setAdvanceForm({ ...advanceForm, amount: e.target.value })}
              className="w-full px-3 py-2 bg-background border border-border rounded-lg text-xs font-bold tabular-nums focus:outline-none focus:border-primary"
            />
          </div>

          <div>
            <label className="text-xs font-semibold text-muted-foreground block mb-1">Date</label>
            <DateInput
              required
              value={advanceForm.date}
              onChange={(val) => setAdvanceForm({ ...advanceForm, date: val })}
              ariaLabel="Advance Date"
              fieldSize="semi-compact"
              inputClassName="w-full px-3 py-2 bg-background border border-border rounded-lg text-xs font-semibold focus:border-primary tabular-nums h-9"
            />
          </div>

          <div>
            <label className="text-xs font-semibold text-muted-foreground block mb-1">Reason / Purpose</label>
            <input
              type="text"
              value={advanceForm.reason}
              onChange={e => setAdvanceForm({ ...advanceForm, reason: e.target.value })}
              placeholder="e.g. Medical emergency, urgent travel"
              className="w-full px-3 py-2 bg-background border border-border rounded-lg text-xs focus:outline-none focus:border-primary"
            />
          </div>
        </form>
      </EnterpriseModal>

      {/* MODAL G: EMPLOYEE LOAN */}
      <EnterpriseModal
        isOpen={isLoanModalOpen}
        onClose={() => setIsLoanModalOpen(false)}
        title="Issue Employee Loan"
        icon={<CreditCard className="w-4 h-4" />}
        size="md"
        footer={
          <div className="flex justify-end gap-2 w-full">
            <button
              type="button"
              onClick={() => setIsLoanModalOpen(false)}
              className="px-4 py-2 rounded-lg border border-border text-xs font-semibold text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="payroll-loan-form"
              disabled={loading}
              className="px-5 py-2 bg-primary text-primary-foreground font-bold text-xs rounded-lg hover:bg-primary/90 transition-colors cursor-pointer disabled:opacity-50"
            >
              Save Loan
            </button>
          </div>
        }
      >
        <form id="payroll-loan-form" onSubmit={handleSaveLoan} className="space-y-4">
          <div>
            <label className="text-xs font-semibold text-muted-foreground block mb-1">Select Employee</label>
            <select
              required
              value={loanForm.employeeId}
              onChange={e => setLoanForm({ ...loanForm, employeeId: e.target.value })}
              className="w-full px-3 py-2 bg-background border border-border rounded-lg text-xs font-semibold focus:outline-none focus:border-primary"
            >
              <option value="">Choose Staff Member</option>
              {employees.map(e => (
                <option key={e.id} value={e.id}>{e.name} ({e.designation || 'Staff'})</option>
              ))}
            </select>
          </div>

          <div>
            <label className="text-xs font-semibold text-muted-foreground block mb-1">Principal Loan Amount</label>
            <input
              type="number"
              step="0.01"
              required
              value={loanForm.amount}
              onChange={e => setLoanForm({ ...loanForm, amount: e.target.value })}
              className="w-full px-3 py-2 bg-background border border-border rounded-lg text-xs font-bold tabular-nums focus:outline-none focus:border-primary"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-semibold text-muted-foreground block mb-1">Duration (Months)</label>
              <input
                type="number"
                min="1"
                required
                value={loanForm.emiDuration}
                onChange={e => setLoanForm({ ...loanForm, emiDuration: e.target.value })}
                className="w-full px-3 py-2 bg-background border border-border rounded-lg text-xs font-semibold focus:outline-none focus:border-primary tabular-nums"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-muted-foreground block mb-1">Interest Rate (%)</label>
              <input
                type="number"
                step="0.1"
                value={loanForm.interestRate}
                onChange={e => setLoanForm({ ...loanForm, interestRate: e.target.value })}
                className="w-full px-3 py-2 bg-background border border-border rounded-lg text-xs font-semibold focus:outline-none focus:border-primary tabular-nums"
              />
            </div>
          </div>

          <div className="p-3 bg-muted/40 rounded-xl border border-border">
            <span className="text-xs text-muted-foreground block">Calculated Monthly EMI:</span>
            <span className="text-sm font-bold text-foreground tabular-nums">
              {loanForm.monthlyEMI ? formatCurrency(parseFloat(loanForm.monthlyEMI), baseCurrencySymbol) : '—'}
            </span>
          </div>
        </form>
      </EnterpriseModal>

      {/* MODAL H: EMPLOYEE SALARY INCREMENT */}
      <EnterpriseModal
        isOpen={Boolean(isIncrementModalOpen && selectedEmployeeForService)}
        onClose={() => setIsIncrementModalOpen(false)}
        title="Record Salary Increment"
        subtitle="Adjust pay scale and maintain revision history"
        icon={<TrendingUp className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />}
        size="lg"
        footer={
          <div className="flex justify-end gap-2 w-full">
            <button
              type="button"
              onClick={() => setIsIncrementModalOpen(false)}
              className="px-4 py-2 rounded-lg border border-border text-xs font-semibold text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="payroll-increment-form"
              disabled={loading}
              className="px-5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-lg transition-colors cursor-pointer disabled:opacity-50"
            >
              Confirm & Update Salary
            </button>
          </div>
        }
      >
        {selectedEmployeeForService && (
          <div className="space-y-4">
            {/* Staff info card */}
            <div className="p-3.5 bg-muted/40 rounded-xl border border-border flex items-center justify-between">
              <div>
                <p className="font-bold text-sm text-foreground">{selectedEmployeeForService.name}</p>
                <p className="text-xs text-muted-foreground">
                  {selectedEmployeeForService.designation || 'Staff'} • {selectedEmployeeForService.department || 'General'}
                </p>
              </div>
              <div className="text-right">
                <span className="text-[11px] text-muted-foreground block">Current Basic</span>
                <span className="text-sm font-bold text-foreground tabular-nums">
                  {formatCurrency(Number(selectedEmployeeForService.salary || selectedEmployeeForService.basicSalary || 0), baseCurrencySymbol)}
                </span>
              </div>
            </div>

            <form id="payroll-increment-form" onSubmit={handleSaveIncrement} className="space-y-4">
              <div>
                <label className="text-xs font-semibold text-muted-foreground block mb-1">Effective Date</label>
                <DateInput
                  required
                  value={incrementForm.effectiveDate}
                  onChange={(val) => setIncrementForm({ ...incrementForm, effectiveDate: val })}
                  ariaLabel="Effective Date"
                  fieldSize="semi-compact"
                  inputClassName="w-full px-3 py-2 bg-background border border-border rounded-lg text-xs font-semibold focus:border-primary tabular-nums h-9"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-semibold text-muted-foreground block mb-1">Increment Type</label>
                  <select
                    value={incrementForm.incrementType}
                    onChange={e => setIncrementForm({ ...incrementForm, incrementType: e.target.value as 'Fixed' | 'Percentage' })}
                    className="w-full px-3 py-2 bg-background border border-border rounded-lg text-xs font-semibold focus:outline-none focus:border-primary"
                  >
                    <option value="Fixed">Fixed Amount ({baseCurrencySymbol})</option>
                    <option value="Percentage">Percentage (%)</option>
                  </select>
                </div>

                <div>
                  <label className="text-xs font-semibold text-muted-foreground block mb-1">
                    {incrementForm.incrementType === 'Percentage' ? 'Percentage (%)' : `Amount (${baseCurrencySymbol})`}
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    placeholder={incrementForm.incrementType === 'Percentage' ? 'e.g. 10' : 'e.g. 2000'}
                    value={incrementForm.amount}
                    onChange={e => setIncrementForm({ ...incrementForm, amount: e.target.value })}
                    className="w-full px-3 py-2 bg-background border border-border rounded-lg text-xs font-bold tabular-nums focus:outline-none focus:border-primary"
                  />
                </div>
              </div>

              {/* Real-time Calculation Preview */}
              {parseFloat(incrementForm.amount) > 0 && (
                <div className="p-3.5 bg-emerald-500/10 border border-emerald-500/20 rounded-xl flex items-center justify-between text-xs">
                  <div>
                    <span className="text-muted-foreground block text-[11px]">Revised Basic Salary:</span>
                    <span className="font-bold text-emerald-600 dark:text-emerald-400 text-sm tabular-nums">
                      {formatCurrency(
                        incrementForm.incrementType === 'Percentage'
                          ? Number(selectedEmployeeForService.salary || selectedEmployeeForService.basicSalary || 0) * (1 + parseFloat(incrementForm.amount) / 100)
                          : Number(selectedEmployeeForService.salary || selectedEmployeeForService.basicSalary || 0) + parseFloat(incrementForm.amount),
                        baseCurrencySymbol
                      )}
                    </span>
                  </div>
                  <div className="text-right text-[11px] text-muted-foreground tabular-nums">
                    <span>Increase: </span>
                    <span className="font-semibold text-foreground">
                      {incrementForm.incrementType === 'Percentage'
                        ? `+${incrementForm.amount}%`
                        : `+${formatCurrency(parseFloat(incrementForm.amount), baseCurrencySymbol)}`}
                    </span>
                  </div>
                </div>
              )}

              <div>
                <label className="text-xs font-semibold text-muted-foreground block mb-1">Appraisal Notes / Reason</label>
                <input
                  type="text"
                  placeholder="e.g. Annual appraisal, promotion, merit bonus"
                  value={incrementForm.notes}
                  onChange={e => setIncrementForm({ ...incrementForm, notes: e.target.value })}
                  className="w-full px-3 py-2 bg-background border border-border rounded-lg text-xs focus:outline-none focus:border-primary"
                />
              </div>
            </form>
          </div>
        )}
      </EnterpriseModal>

      {/* MODAL I: EMPLOYEE SERVICE RECORD & INCREMENT AUDIT TIMELINE */}
      <EnterpriseModal
        isOpen={Boolean(isServiceHistoryModalOpen && selectedEmployeeForService)}
        onClose={() => setIsServiceHistoryModalOpen(false)}
        title="Employee Service & Increment Record"
        subtitle="Joining, resignation, employment status and salary history"
        icon={<UserCheck className="w-4 h-4" />}
        size="xl"
        footer={
          <div className="flex justify-end w-full">
            <button
              type="button"
              onClick={() => setIsServiceHistoryModalOpen(false)}
              className="px-5 py-2 bg-muted text-foreground hover:bg-muted/80 border border-border font-bold text-xs rounded-lg cursor-pointer"
            >
              Close
            </button>
          </div>
        }
      >
        {selectedEmployeeForService && (
          <div className="space-y-6">
            {/* Employee Summary Banner */}
            <div className="p-4 bg-muted/40 rounded-xl border border-border flex items-center justify-between">
              <div>
                <h4 className="font-bold text-sm text-foreground">{selectedEmployeeForService.name}</h4>
                <p className="text-xs text-muted-foreground mt-0.5">
                  {selectedEmployeeForService.designation || 'Staff'} • {selectedEmployeeForService.department || 'General'}
                </p>
              </div>
              <div className="text-right">
                <span className="text-[11px] text-muted-foreground block">Current Basic Salary</span>
                <span className="text-base font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
                  {formatCurrency(Number(selectedEmployeeForService.salary || selectedEmployeeForService.basicSalary || 0), baseCurrencySymbol)}
                </span>
              </div>
            </div>

            {/* Service Details Form */}
            <div className="bg-card border border-border rounded-xl p-4 shadow-2xs">
              <h5 className="font-bold text-xs uppercase tracking-wider text-muted-foreground mb-3 flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-primary" /> Service Dates & Employment Status
              </h5>
              <form onSubmit={handleSaveServiceStatus} className="space-y-3">
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  <div>
                    <label className="text-xs font-semibold text-muted-foreground block mb-1">Joining Date</label>
                    <DateInput
                      required
                      value={serviceStatusForm.joining_date}
                      onChange={(val) => setServiceStatusForm({ ...serviceStatusForm, joining_date: val })}
                      ariaLabel="Joining Date"
                      fieldSize="semi-compact"
                      inputClassName="w-full px-3 py-2 bg-background border border-border rounded-lg text-xs font-semibold focus:border-primary tabular-nums h-9"
                    />
                  </div>

                  <div>
                    <label className="text-xs font-semibold text-muted-foreground block mb-1">Employment Status</label>
                    <select
                      value={serviceStatusForm.status}
                      onChange={e => setServiceStatusForm({ ...serviceStatusForm, status: e.target.value })}
                      className="w-full px-3 py-2 bg-background border border-border rounded-lg text-xs font-semibold focus:outline-none focus:border-primary"
                    >
                      <option value="Active">Active</option>
                      <option value="Resigned">Resigned</option>
                      <option value="On Leave">On Leave</option>
                      <option value="Suspended">Suspended</option>
                    </select>
                  </div>

                  <div>
                    <label className="text-xs font-semibold text-muted-foreground block mb-1">Resignation / Exit Date</label>
                    <DateInput
                      value={serviceStatusForm.resignation_date}
                      onChange={(val) => setServiceStatusForm({ ...serviceStatusForm, resignation_date: val })}
                      ariaLabel="Resignation / Exit Date"
                      fieldSize="semi-compact"
                      inputClassName="w-full px-3 py-2 bg-background border border-border rounded-lg text-xs font-semibold focus:border-primary tabular-nums h-9"
                    />
                  </div>
                </div>

                <div className="flex justify-end pt-2">
                  <button
                    type="submit"
                    disabled={loading}
                    className="px-4 py-1.5 bg-primary text-primary-foreground font-bold text-xs rounded-lg hover:bg-primary/90 transition-colors cursor-pointer disabled:opacity-50"
                  >
                    Update Service Record
                  </button>
                </div>
              </form>
            </div>

            {/* Increment History Log Table */}
            <div className="bg-card border border-border rounded-xl shadow-2xs overflow-hidden">
              <div className="p-3 bg-muted/30 border-b border-border flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <History className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  <h5 className="font-bold text-xs">Salary Increment History Audit Log</h5>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setIsServiceHistoryModalOpen(false);
                    handleOpenIncrementModal(selectedEmployeeForService);
                  }}
                  className="inline-flex items-center gap-1 text-xs text-primary font-bold hover:underline cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" /> New Increment
                </button>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead className="bg-muted/70 text-muted-foreground font-semibold uppercase tracking-wider text-[10px] border-b border-border">
                    <tr>
                      <th className="py-2 px-3 align-middle">Effective Date</th>
                      <th className="py-2 px-3 align-middle">Type</th>
                      <th className="py-2 px-3 text-right align-middle">Previous Salary</th>
                      <th className="py-2 px-3 text-right align-middle">Increment</th>
                      <th className="py-2 px-3 text-right font-bold align-middle">New Salary</th>
                      <th className="py-2 px-3 align-middle">Reason / Notes</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/60">
                    {(!selectedEmployeeForService.salaryIncrements || selectedEmployeeForService.salaryIncrements.length === 0) ? (
                      <tr>
                        <td colSpan={6} className="py-8 text-center text-muted-foreground italic align-middle">
                          No salary increments recorded yet. Initial base salary: {formatCurrency(Number(selectedEmployeeForService.salary || selectedEmployeeForService.basicSalary || 0), baseCurrencySymbol)}
                        </td>
                      </tr>
                    ) : (
                      [...selectedEmployeeForService.salaryIncrements]
                        .sort((a, b) => new Date(b.effectiveDate).getTime() - new Date(a.effectiveDate).getTime())
                        .map((inc, idx) => (
                          <tr key={inc.id || idx} className="hover:bg-muted/20">
                            <td className="py-2.5 px-3 font-semibold text-foreground whitespace-nowrap tabular-nums align-middle">
                              {format(new Date(inc.effectiveDate), 'dd MMM yyyy')}
                            </td>
                            <td className="py-2.5 px-3 whitespace-nowrap align-middle">
                              <span className={cn(
                                "px-2 py-0.5 rounded text-[10px] font-bold",
                                inc.incrementType === 'Percentage' ? "bg-purple-500/10 text-purple-600 dark:text-purple-400" : "bg-blue-500/10 text-blue-600 dark:text-blue-400"
                              )}>
                                {inc.incrementType}
                              </span>
                            </td>
                            <td className="py-2.5 px-3 text-right tabular-nums text-muted-foreground align-middle">
                              {formatCurrency(inc.previousSalary, baseCurrencySymbol)}
                            </td>
                            <td className="py-2.5 px-3 text-right tabular-nums font-bold text-emerald-600 dark:text-emerald-400 align-middle">
                              +{inc.incrementType === 'Percentage' ? `${inc.incrementAmount}%` : formatCurrency(inc.incrementAmount, baseCurrencySymbol)}
                            </td>
                            <td className="py-2.5 px-3 text-right tabular-nums font-bold text-foreground align-middle">
                              {formatCurrency(inc.newSalary, baseCurrencySymbol)}
                            </td>
                            <td className="py-2.5 px-3 text-muted-foreground max-w-[180px] truncate align-middle">
                              {inc.notes || '—'}
                            </td>
                          </tr>
                        ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
      </EnterpriseModal>

      <PayrollConfigModal
        isOpen={isConfigOpen}
        onClose={() => setIsConfigOpen(false)}
        config={payrollUiConfig}
        onSave={handleSavePayrollConfig}
      />

      <EnterpriseModal
        isOpen={Boolean(confirmDialog)}
        onClose={() => !confirming && setConfirmDialog(null)}
        title={confirmDialog?.title || t('payWb.confirmTitle')}
        subtitle={confirmDialog?.subtitle}
        icon={<AlertTriangle className="w-4 h-4 text-rose-500" />}
        size="md"
        className="max-w-md"
        footer={
          <div className="flex items-center justify-between gap-2 w-full">
            <span className="text-[11px] text-muted-foreground hidden sm:inline">{t('payWb.enterHint')}</span>
            <div className="flex items-center gap-2 ml-auto">
              <button
                type="button"
                data-confirm-cancel="true"
                disabled={confirming}
                onClick={() => setConfirmDialog(null)}
                className="px-4 py-2 rounded-lg border border-border text-xs font-semibold text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer disabled:opacity-50"
              >
                {t('common.cancel')}
              </button>
              <button
                ref={confirmBtnRef}
                type="button"
                disabled={confirming}
                onClick={async () => {
                  if (!confirmDialog) return;
                  setConfirming(true);
                  try {
                    await confirmDialog.onConfirm();
                    setConfirmDialog(null);
                  } finally {
                    setConfirming(false);
                  }
                }}
                className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer disabled:opacity-50"
              >
                {confirming && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>{t('payWb.confirmButton')}</span>
              </button>
            </div>
          </div>
        }
      >
        <p className="text-xs sm:text-sm text-foreground leading-relaxed">
          {confirmDialog?.message}
        </p>
      </EnterpriseModal>
    </>
  );
}
