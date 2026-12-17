import React, { useState, useEffect, useMemo } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  Calendar,
  FileText,
  DollarSign,
  Printer,
  Download,
  Users,
  UserCheck,
  UserMinus,
  FileSpreadsheet,
  Mail,
  Search,
} from 'lucide-react';
import { erpService } from '../services/erpService';
import { SkeletonLoader } from './SkeletonLoader';
import { useAuth } from '../contexts/AuthContext';
import { useLanguage } from '../contexts/LanguageContext';
import { useSettings } from '../contexts/SettingsContext';
import { formatCurrency, formatNumber, cn } from '../lib/utils';
import { format } from 'date-fns';
import { ResilientImage } from './ImageNotFoundFrame';
import { EmptyState } from './EmptyState';
import { formatDate as formatReportDate } from '../utils/dateUtils';
import { resolveCompanyLegalIdentity } from '../constants/appIdentity';
import { buildPayslipsPrintHtml, buildReportPrintHtml, executePrint, type ReportPrintRow } from '../utils/printUtils';
import { printToPDF } from '../utils/pdfExportService';
import { exportStructuredExcel, shareReportViaEmail } from '../utils/exportUtils';
import {
  formatStatementDate,
  resolveReportCurrency,
  sanitizeFileSegment,
} from '../utils/reports/financialStatementReports';
import { PayrollReportsWorkbench } from './reports/PayrollReportsWorkbench';

type PayrollReportType =
  | 'payslip'
  | 'paysheet'
  | 'attendance_sheet'
  | 'payment_advice'
  | 'payroll_statement'
  | 'payroll_register'
  | 'attendance_register'
  | 'employee_profile'
  | 'headcount';

interface PayrollReportsProps {
  type?: PayrollReportType;
}

export function PayrollReports({ type: propType }: PayrollReportsProps) {
  const { user, company } = useAuth();
  const navigate = useNavigate();
  const { t } = useLanguage();
  const settings = useSettings();
  const baseCurrencySymbol = resolveReportCurrency(settings, company);
  const [searchParams] = useSearchParams();
  const isWorkbenchMode =
    settings.reportsPageUiStyle !== 'classic' &&
    settings.reportsPageUiStyle !== 'modern' &&
    settings.reportsPageUiStyle !== 'grid';

  const reportType = propType || (searchParams.get('type') as PayrollReportType) || 'paysheet';
  const [loading, setLoading] = useState(true);
  const [employees, setEmployees] = useState<any[]>([]);
  const [salarySheets, setSalarySheets] = useState<any[]>([]);
  const [attendanceRecords, setAttendanceRecords] = useState<any[]>([]);
  const [selectedMonth, setSelectedMonth] = useState(() => format(new Date(), 'yyyy-MM'));
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedEmployeeId, setSelectedEmployeeId] = useState('');
  const [stripeView, setStripeView] = useState(false);

  useEffect(() => {
    if (user?.companyId) {
      fetchData(false);
    }
  }, [user?.companyId]);

  async function fetchData(forceRefresh = false) {
    if (!user?.companyId) return;
    setLoading(true);
    try {
      const [empData, salaryData, attData] = await Promise.all([
        erpService.getEmployees(user.companyId, forceRefresh),
        erpService.getSalarySheets(user.companyId, forceRefresh),
        erpService.getAttendance(user.companyId, undefined, undefined, forceRefresh),
      ]);
      setEmployees(empData || []);
      setSalarySheets(salaryData || []);
      setAttendanceRecords(attData || []);
    } catch (err) {
      console.error('Error fetching payroll reports data:', err);
    } finally {
      setLoading(false);
    }
  }

  const daysInMonth = useMemo(() => {
    const [y, m] = String(selectedMonth || '').split('-').map(Number);
    if (!y || !m) return 30;
    return new Date(y, m, 0).getDate();
  }, [selectedMonth]);

  const getEmployeeBaseSalary = (emp: any) =>
    Number(emp?.basicSalary ?? emp?.salary ?? 0);

  const employeeMap = useMemo(() => {
    const map = new Map<string, any>();
    employees.forEach((emp) => {
      if (emp?.id) map.set(emp.id, emp);
    });
    return map;
  }, [employees]);

  const filteredEmployees = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return employees;
    return employees.filter((emp) => {
      const name = String(emp.name || '').toLowerCase();
      const designation = String(emp.designation || '').toLowerCase();
      const idStr = String(emp.id || emp.employeeId || '').toLowerCase();
      const dept = String(emp.department || '').toLowerCase();
      return name.includes(q) || designation.includes(q) || idStr.includes(q) || dept.includes(q);
    });
  }, [employees, searchTerm]);

  const monthSheets = useMemo(
    () => salarySheets.filter((s) => s.month === selectedMonth),
    [salarySheets, selectedMonth]
  );

  const filteredMonthSheets = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return monthSheets;
    return monthSheets.filter((s) => {
      const emp = employeeMap.get(s.employeeId);
      const name = String(s.employeeName || emp?.name || '').toLowerCase();
      const idStr = String(s.employeeId || '').toLowerCase();
      const designation = String(emp?.designation || '').toLowerCase();
      const bank = String(emp?.bankName || '').toLowerCase();
      const acc = String(emp?.bankAccountNumber || '').toLowerCase();
      return (
        name.includes(q) ||
        idStr.includes(q) ||
        designation.includes(q) ||
        bank.includes(q) ||
        acc.includes(q)
      );
    });
  }, [monthSheets, searchTerm, employeeMap]);

  const totalSalary = useMemo(
    () => filteredEmployees.reduce((sum, emp) => sum + getEmployeeBaseSalary(emp), 0),
    [filteredEmployees]
  );

  const selectedEmployee = useMemo(
    () => employees.find((e) => e.id === selectedEmployeeId),
    [employees, selectedEmployeeId]
  );

  // Real attendance calculation per employee for selectedMonth (no fake P array)
  const attendanceByEmployee = useMemo(() => {
    const result: Record<
      string,
      {
        dayCodes: Record<number, string>;
        presentDays: number;
        lwpDays: number;
        overtimeHours: number;
      }
    > = {};

    employees.forEach((emp) => {
      const empRecords = attendanceRecords.filter(
        (a) =>
          a.employeeId === emp.id &&
          (a.month === selectedMonth || String(a.date || '').startsWith(selectedMonth))
      );

      const dayCodes: Record<number, string> = {};
      let presentDays = 0;
      let lwpDays = 0;
      let overtimeHours = 0;

      const numericDocs = empRecords.filter((a) => typeof a.presentDays === 'number');
      if (numericDocs.length > 0) {
        const detDoc =
          numericDocs.find((a) => String(a.id || '').startsWith('att_')) ||
          numericDocs[numericDocs.length - 1];
        presentDays = Number(detDoc.presentDays) || 0;
        lwpDays = Number(detDoc.lwpDays) || 0;
        overtimeHours = Number(detDoc.overtimeHours) || 0;
        if (detDoc.dailyStatus && typeof detDoc.dailyStatus === 'object') {
          Object.entries(detDoc.dailyStatus).forEach(([k, v]) => {
            const dNum = Number(k);
            if (!Number.isNaN(dNum) && v) dayCodes[dNum] = String(v);
          });
        }
      } else if (empRecords.length > 0) {
        empRecords.forEach((a) => {
          const dateStr = String(a.date || '');
          const dayPart = dateStr.startsWith(selectedMonth) ? Number(dateStr.split('-')[2]) : NaN;
          const st = String(a.status || '').toLowerCase();
          if (st === 'present') {
            presentDays += 1;
            if (!Number.isNaN(dayPart)) dayCodes[dayPart] = 'P';
          } else if (st === 'half day') {
            presentDays += 0.5;
            if (!Number.isNaN(dayPart)) dayCodes[dayPart] = 'H';
          } else if (st === 'absent') {
            lwpDays += 1;
            if (!Number.isNaN(dayPart)) dayCodes[dayPart] = 'A';
          } else if (st === 'leave') {
            if (!Number.isNaN(dayPart)) dayCodes[dayPart] = 'L';
          }
          overtimeHours += Number(a.overtimeHours) || 0;
        });
      }

      result[emp.id] = { dayCodes, presentDays, lwpDays, overtimeHours };
    });

    return result;
  }, [employees, attendanceRecords, selectedMonth]);

  const getReportLabel = () => {
    switch (reportType) {
      case 'payslip':
        return t('payRepWb.typePayslip');
      case 'paysheet':
        return t('payRepWb.typePaysheet');
      case 'attendance_sheet':
        return t('payRepWb.typeAttendanceSheet');
      case 'payment_advice':
        return t('payRepWb.typePaymentAdvice');
      case 'payroll_statement':
        return t('payRepWb.typePayrollStatement');
      case 'payroll_register':
        return t('payRepWb.typePayrollRegister');
      case 'attendance_register':
        return t('payRepWb.typeAttendanceRegister');
      case 'employee_profile':
        return t('payRepWb.typeEmployeeProfile');
      case 'headcount':
        return t('payRepWb.typeHeadcount');
      default:
        return String(reportType).replace(/_/g, ' ');
    }
  };

  const monthSubtitle = useMemo(() => {
    if (reportType === 'employee_profile' || reportType === 'headcount' || !selectedMonth) {
      return t('payRepWb.subtitle');
    }
    if (/^\d{4}-\d{2}$/.test(selectedMonth)) {
      const [y, m] = selectedMonth.split('-').map(Number);
      const parsed = new Date(y, m - 1, 1);
      if (!Number.isNaN(parsed.getTime())) {
        return format(parsed, 'MMMM yyyy');
      }
    }
    const fallbackDate = new Date(`${selectedMonth}-01`);
    if (!Number.isNaN(fallbackDate.getTime())) {
      return format(fallbackDate, 'MMMM yyyy');
    }
    return selectedMonth || t('payRepWb.subtitle');
  }, [reportType, selectedMonth, t]);

  const formatCount = (n: any) => {
    const v = Number(n) || 0;
    return Number.isInteger(v) ? String(v) : String(Number(v.toFixed(2)));
  };

  const reportOrientation: 'portrait' | 'landscape' = [
    'payment_advice',
    'paysheet',
    'payroll_register',
    'payroll_statement',
  ].includes(reportType)
    ? 'landscape'
    : 'portrait';

  const withSearchSubtitle = (base: string) =>
    [base, searchTerm.trim() ? `Search: ${searchTerm.trim()}` : ''].filter(Boolean).join(' | ');

  const buildPayrollPrintHtml = () => {
    const title = getReportLabel();

    if (reportType === 'headcount') {
      const headcountRows: ReportPrintRow[] = filteredEmployees.map((emp, idx) => ({
        cells: [
          String(idx + 1),
          emp.name || '—',
          emp.designation || '—',
          formatCurrency(getEmployeeBaseSalary(emp), baseCurrencySymbol),
          emp.joining_date ? formatStatementDate(emp.joining_date, settings.dateFormat) : '—',
          emp.status || 'Active',
        ],
      }));
      if (filteredEmployees.length > 0) {
        headcountRows.push({
          isTotal: true,
          cells: [
            '',
            t('common.total'),
            String(filteredEmployees.length),
            formatCurrency(totalSalary, baseCurrencySymbol),
            '',
            '',
          ],
        });
      }

      return buildReportPrintHtml({
        title,
        subtitle: withSearchSubtitle(t('payRepWb.subtitle')),
        settings,
        company,
        orientation: 'portrait',
        summaryCards: [
          { label: t('payRepWb.totalEmployees'), value: String(filteredEmployees.length) },
          { label: t('payRepWb.grandTotalLiability'), value: formatCurrency(totalSalary, baseCurrencySymbol) },
        ],
        sections: [
          {
            columns: [
              { label: '#', align: 'center', width: '6%' },
              { label: t('payRepWb.employee'), width: '30%' },
              { label: t('payRepWb.designation'), width: '22%' },
              { label: `${t('payRepWb.basicSalary')} (${baseCurrencySymbol})`, align: 'right', width: '18%' },
              { label: t('payRepWb.joined'), width: '12%' },
              { label: t('payRepWb.status'), width: '12%' },
            ],
            rows: headcountRows,
            emptyMessage: t('payRepWb.noRecordsTitle'),
          },
        ],
      });
    }

    if (reportType === 'payment_advice') {
      const totalDisbursement = filteredMonthSheets.reduce(
        (sum, s) => sum + (Number(s.netSalary) || 0),
        0
      );
      const adviceRows: ReportPrintRow[] = filteredMonthSheets.map((s, idx) => {
        const emp = employeeMap.get(s.employeeId);
        return {
          cells: [
            String(idx + 1),
            s.employeeName || emp?.name || '—',
            emp?.bankName || '—',
            emp?.bankBranch || '—',
            emp?.bankAccountNumber || '—',
            formatCurrency(Number(s.netSalary) || 0, baseCurrencySymbol),
          ],
        };
      });
      if (filteredMonthSheets.length > 0) {
        adviceRows.push({
          isTotal: true,
          cells: [
            '',
            t('common.total'),
            String(filteredMonthSheets.length),
            '',
            '',
            formatCurrency(totalDisbursement, baseCurrencySymbol),
          ],
        });
      }

      return buildReportPrintHtml({
        title: t('payRepWb.paymentAdviceTitle'),
        subtitle: withSearchSubtitle(monthSubtitle),
        settings,
        company,
        orientation: reportOrientation,
        summaryCards: [
          { label: t('payRepWb.totalEmployees'), value: String(filteredMonthSheets.length) },
          {
            label: t('payRepWb.totalDisbursement'),
            value: formatCurrency(totalDisbursement, baseCurrencySymbol),
          },
        ],
        sections: [
          {
            columns: [
              { label: '#', align: 'center', width: '6%' },
              { label: t('payRepWb.employee'), width: '22%' },
              { label: t('payRepWb.bankName'), width: '18%' },
              { label: t('payRepWb.branchName'), width: '14%' },
              { label: t('payRepWb.accountNumber'), width: '20%' },
              { label: `${t('payRepWb.netPayable')} (${baseCurrencySymbol})`, align: 'right', width: '20%' },
            ],
            rows: adviceRows,
            emptyMessage: t('payRepWb.noRecordsTitle'),
          },
        ],
      });
    }

    if (reportType.includes('attendance')) {
      return buildReportPrintHtml({
        title,
        subtitle: withSearchSubtitle(monthSubtitle),
        settings,
        company,
        orientation: 'portrait',
        summaryCards: [
          { label: t('payRepWb.totalEmployees'), value: String(filteredEmployees.length) },
        ],
        sections: [
          {
            columns: [
              { label: '#', align: 'center', width: '7%' },
              { label: t('payRepWb.employee'), width: '43%' },
              { label: t('payRepWb.presentCol'), align: 'right', width: '16%' },
              { label: t('payRepWb.absentCol'), align: 'right', width: '17%' },
              { label: t('payRepWb.overtimeCol'), align: 'right', width: '17%' },
            ],
            rows: filteredEmployees.map((emp, idx) => {
              const att = attendanceByEmployee[emp.id] || {
                presentDays: 0,
                lwpDays: 0,
                overtimeHours: 0,
              };
              return {
                cells: [
                  String(idx + 1),
                  emp.name || '—',
                  formatCount(att.presentDays),
                  formatCount(att.lwpDays),
                  formatCount(att.overtimeHours),
                ],
              };
            }),
            emptyMessage: t('payRepWb.noRecordsTitle'),
          },
        ],
      });
    }

    if (reportType === 'employee_profile') {
      if (!selectedEmployee) {
        return buildReportPrintHtml({
          title,
          subtitle: t('payRepWb.subtitle'),
          settings,
          company,
          orientation: 'portrait',
          sections: [
            {
              columns: [
                { label: t('statWb.metricLabel'), width: '40%' },
                { label: t('common.particulars'), width: '60%' },
              ],
              rows: [],
              emptyMessage: t('payRepWb.selectEmployeePrompt'),
            },
          ],
        });
      }
      return buildReportPrintHtml({
        title: `${title} — ${selectedEmployee.name || '—'}`,
        subtitle: selectedEmployee.designation || t('payRepWb.subtitle'),
        settings,
        company,
        orientation: 'portrait',
        sections: [
          {
            columns: [
              { label: t('statWb.metricLabel'), width: '40%' },
              { label: t('common.particulars'), width: '60%' },
            ],
            rows: [
              { cells: ['ID', String(selectedEmployee.id || '—')] },
              { cells: [t('payRepWb.designation'), String(selectedEmployee.designation || '—')] },
              {
                cells: [
                  t('payRepWb.basicSalary'),
                  formatCurrency(getEmployeeBaseSalary(selectedEmployee), baseCurrencySymbol),
                ],
              },
              {
                cells: [
                  t('payRepWb.joined'),
                  selectedEmployee.joining_date
                    ? formatStatementDate(selectedEmployee.joining_date, settings.dateFormat)
                    : '—',
                ],
              },
              { cells: [t('payRepWb.bankName'), String(selectedEmployee.bankName || '—')] },
              { cells: [t('payRepWb.accountNumber'), String(selectedEmployee.bankAccountNumber || '—')] },
            ],
          },
        ],
      });
    }

    if (reportType === 'payslip') {
      const slips = filteredMonthSheets.map((s) => {
        const emp = employeeMap.get(s.employeeId);
        const breakdown = Array.isArray(s.payBreakdown) ? s.payBreakdown : [];
        const earningBreakdown = breakdown.filter((b: any) => b.type === 'Earning');
        const deductionBreakdown = breakdown.filter((b: any) => b.type === 'Deduction');
        const earnings =
          s.type === 'Bonus'
            ? [{ label: s.bonusType || 'Bonus', amount: Number(s.netSalary || s.allowances || 0) }]
            : [
                { label: t('payRepWb.basicSalary'), amount: Number(s.basicSalary) || 0 },
                ...(earningBreakdown.length > 0
                  ? earningBreakdown.map((b: any) => ({
                      label: b.payHeadName || t('payRepWb.allowances'),
                      amount: Number(b.amount) || 0,
                    }))
                  : Number(s.allowances) > 0
                    ? [{ label: t('payRepWb.allowances'), amount: Number(s.allowances) || 0 }]
                    : []),
              ];
        const deductions = [
          ...(deductionBreakdown.length > 0
            ? deductionBreakdown.map((b: any) => ({
                label: b.payHeadName || t('payRepWb.deductions'),
                amount: Number(b.amount) || 0,
              }))
            : Number(s.deductions) > 0
              ? [{ label: t('payRepWb.deductions'), amount: Number(s.deductions) || 0 }]
              : []),
          ...(Number(s.advanceDeduction) > 0
            ? [{ label: 'Advance Recovery', amount: Number(s.advanceDeduction) }]
            : []),
          ...(Number(s.loanDeduction) > 0
            ? [{ label: 'Loan EMI Recovery', amount: Number(s.loanDeduction) }]
            : []),
        ];
        return {
          employeeName: s.employeeName || emp?.name || '-',
          employeeId: emp?.employeeId || s.employeeId || '-',
          designation: emp?.designation || '-',
          department: emp?.department || '-',
          periodLabel: monthSubtitle,
          title:
            s.type === 'Bonus'
              ? `${s.bonusType || 'BONUS'} PAYSLIP`
              : t('payRepWb.paySlipPrefix') || 'SALARY PAYSLIP',
          status: s.paymentStatus || 'Pending',
          daysWorkedLabel:
            s.type !== 'Bonus' && (s.presentDays !== undefined || s.totalDays !== undefined)
              ? `${formatCount(s.presentDays ?? 0)} / ${formatCount(s.totalDays ?? 0)}`
              : undefined,
          overtimeLabel: Number(s.overtimeHours) > 0 ? `${formatCount(s.overtimeHours)} hrs` : undefined,
          earnings,
          deductions,
          netSalary: Number(s.netSalary) || 0,
        };
      });
      return buildPayslipsPrintHtml({
        slips,
        settings,
        company,
        currency: baseCurrencySymbol,
        documentTitle: `${title} - ${monthSubtitle}`,
      });
    }

    const totalBasic = filteredMonthSheets.reduce((sum, s) => sum + (Number(s.basicSalary) || 0), 0);
    const totalAllowances = filteredMonthSheets.reduce((sum, s) => sum + (Number(s.allowances) || 0), 0);
    const totalDeductions = filteredMonthSheets.reduce((sum, s) => sum + (Number(s.deductions) || 0), 0);
    const totalAdvLoan = filteredMonthSheets.reduce(
      (sum, s) => sum + (Number(s.advanceDeduction) || 0) + (Number(s.loanDeduction) || 0),
      0
    );
    const totalNet = filteredMonthSheets.reduce((sum, s) => sum + (Number(s.netSalary) || 0), 0);
    const sheetRows: ReportPrintRow[] = filteredMonthSheets.map((s) => ({
      cells: [
        s.employeeName || '-',
        formatCurrency(Number(s.basicSalary) || 0, baseCurrencySymbol),
        formatCurrency(Number(s.allowances) || 0, baseCurrencySymbol),
        formatCurrency(Number(s.deductions) || 0, baseCurrencySymbol),
        formatCurrency((Number(s.advanceDeduction) || 0) + (Number(s.loanDeduction) || 0), baseCurrencySymbol),
        formatCurrency(Number(s.netSalary) || 0, baseCurrencySymbol),
        s.paymentStatus || 'Pending',
      ],
    }));
    if (filteredMonthSheets.length > 0) {
      sheetRows.push({
        cells: [
          'GRAND TOTAL',
          formatCurrency(totalBasic, baseCurrencySymbol),
          formatCurrency(totalAllowances, baseCurrencySymbol),
          formatCurrency(totalDeductions, baseCurrencySymbol),
          formatCurrency(totalAdvLoan, baseCurrencySymbol),
          formatCurrency(totalNet, baseCurrencySymbol),
          '',
        ],
        isTotal: true,
      });
    }
    return buildReportPrintHtml({
      title,
      subtitle: withSearchSubtitle(monthSubtitle),
      settings,
      company,
      orientation: reportOrientation,
      summaryCards: [
        { label: t('payRepWb.totalEmployees'), value: String(filteredMonthSheets.length) },
        { label: t('payRepWb.netPayable'), value: formatCurrency(totalNet, baseCurrencySymbol) },
      ],
      sections: [
        {
          columns: [
            { label: t('payRepWb.employee'), width: '24%' },
            { label: t('payRepWb.basic'), align: 'right', width: '13%' },
            { label: t('payRepWb.allowances'), align: 'right', width: '13%' },
            { label: t('payRepWb.deductions'), align: 'right', width: '12%' },
            { label: t('payRepWb.advLoan'), align: 'right', width: '12%' },
            { label: t('payRepWb.netPayable'), align: 'right', width: '15%' },
            { label: t('payRepWb.status'), width: '11%' },
          ],
          rows: sheetRows,
          emptyMessage: t('payRepWb.noRecordsTitle'),
        },
      ],
    });
  };

  const handlePrint = () => {
    executePrint(buildPayrollPrintHtml());
  };

  const handleDownloadPDF = () => {
    printToPDF({
      title: getReportLabel(),
      subtitle: withSearchSubtitle(
        reportType === 'headcount' || reportType === 'employee_profile'
          ? t('payRepWb.subtitle')
          : monthSubtitle
      ),
      fileName: `Payroll_${sanitizeFileSegment(reportType, 'Report')}_${sanitizeFileSegment(selectedMonth)}`,
      htmlContent: buildPayrollPrintHtml(),
      settings,
      company,
      orientation: reportOrientation,
      fitToOnePageIfClose: true,
    });
  };

  const handleDownloadExcel = () => {
    if (reportType === 'headcount') {
      exportStructuredExcel({
        fileName: `Payroll_Headcount_${selectedMonth}`,
        sheetName: 'Headcount',
        title: getReportLabel(),
        subtitle: t('payRepWb.subtitle'),
        headers: ['#', t('payRepWb.employee'), t('payRepWb.designation'), t('payRepWb.basicSalary'), t('payRepWb.joined'), t('payRepWb.status')],
        rows: filteredEmployees.map((emp, idx) => [
          idx + 1,
          emp.name || '',
          emp.designation || '-',
          getEmployeeBaseSalary(emp),
          emp.joining_date ? formatReportDate(emp.joining_date, settings.dateFormat) : '-',
          emp.status || 'Active',
        ]),
        settings,
        company,
      });
      return;
    }

    if (reportType === 'payment_advice') {
      exportStructuredExcel({
        fileName: `Payment_Advice_${selectedMonth}`,
        sheetName: 'Payment Advice',
        title: t('payRepWb.paymentAdviceTitle'),
        subtitle: monthSubtitle,
        headers: ['#', t('payRepWb.employee'), t('payRepWb.bankName'), t('payRepWb.branchName'), t('payRepWb.accountNumber'), t('payRepWb.routingNumber'), t('payRepWb.netPayable'), t('payRepWb.status')],
        rows: filteredMonthSheets.map((s, idx) => {
          const emp = employeeMap.get(s.employeeId);
          return [
            idx + 1,
            s.employeeName || emp?.name || '-',
            emp?.bankName || '-',
            emp?.bankBranch || '-',
            emp?.bankAccountNumber || '-',
            emp?.bankRoutingNumber || '-',
            Number(s.netSalary) || 0,
            s.paymentStatus || 'Pending',
          ];
        }),
        settings,
        company,
      });
      return;
    }

    if (reportType.includes('attendance')) {
      exportStructuredExcel({
        fileName: `Attendance_${selectedMonth}`,
        sheetName: 'Attendance',
        title: getReportLabel(),
        subtitle: monthSubtitle,
        headers: [t('payRepWb.employee'), t('payRepWb.presentCol'), t('payRepWb.absentCol'), t('payRepWb.overtimeCol')],
        rows: filteredEmployees.map((emp) => {
          const att = attendanceByEmployee[emp.id] || { presentDays: 0, lwpDays: 0, overtimeHours: 0 };
          return [emp.name || '', att.presentDays, att.lwpDays, att.overtimeHours];
        }),
        settings,
        company,
      });
      return;
    }

    if (reportType === 'employee_profile') {
      if (!selectedEmployee) return;
      exportStructuredExcel({
        fileName: `Employee_Profile_${String(selectedEmployee.name || selectedEmployee.id || 'Employee').replace(/\s+/g, '_')}`,
        sheetName: 'Employee Profile',
        title: `${getReportLabel()} — ${selectedEmployee.name || '-'}`,
        subtitle: selectedEmployee.designation || t('payRepWb.subtitle'),
        headers: [t('statWb.metricLabel'), t('common.particulars')],
        rows: [
          ['ID', String(selectedEmployee.id || '-')],
          [t('payRepWb.designation'), String(selectedEmployee.designation || '-')],
          [t('payRepWb.basicSalary'), formatCurrency(getEmployeeBaseSalary(selectedEmployee), baseCurrencySymbol)],
          [t('payRepWb.joined'), String(selectedEmployee.joining_date || '-')],
          [t('payRepWb.bankName'), String(selectedEmployee.bankName || '-')],
          [t('payRepWb.accountNumber'), String(selectedEmployee.bankAccountNumber || '-')],
        ],
        settings,
        company,
      });
      return;
    }

    exportStructuredExcel({
      fileName: `Payroll_${reportType}_${selectedMonth}`,
      sheetName: 'Payroll',
      title: getReportLabel(),
      subtitle: monthSubtitle,
      headers: [t('payRepWb.employee'), t('payRepWb.basicSalary'), t('payRepWb.allowances'), t('payRepWb.deductions'), t('payRepWb.advLoan'), t('payRepWb.netPayable'), t('payRepWb.status')],
      rows: filteredMonthSheets.map((s) => [
        s.employeeName || '-',
        Number(s.basicSalary) || 0,
        Number(s.allowances) || 0,
        Number(s.deductions) || 0,
        (Number(s.advanceDeduction) || 0) + (Number(s.loanDeduction) || 0),
        Number(s.netSalary) || 0,
        s.paymentStatus || 'Pending',
      ]),
      settings,
      company,
    });
  };

  const handleEmailReport = () => {
    const summaryLines =
      reportType === 'employee_profile'
        ? [
            selectedEmployee
              ? `${t('payRepWb.employee')}: ${selectedEmployee.name || '-'}`
              : t('payRepWb.selectEmployeePrompt'),
          ]
        : [
            `${t('payRepWb.totalEmployees')}: ${reportType === 'headcount' || reportType.includes('attendance') ? filteredEmployees.length : filteredMonthSheets.length}`,
          ];

    shareReportViaEmail({
      title: getReportLabel(),
      subtitle: monthSubtitle,
      settings,
      company,
      summaryLines,
    });
  };

  const renderReportHeader = () => (
    <div className="flex-none bg-background border-b border-border shadow-sm no-print px-4 lg:px-6 py-4 z-40">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div className="flex items-center gap-4">
          <button onClick={() => navigate(-1)} className="p-2 hover:bg-muted rounded-full transition-all cursor-pointer">
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div>
            <h1 className="text-xl font-bold uppercase tracking-tighter text-foreground">
              {getReportLabel()}
            </h1>
            <p className="text-[10px] text-muted-foreground uppercase tracking-widest mt-1">
              {t('payRepWb.subtitle')}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3 w-full md:w-auto">
          {reportType !== 'employee_profile' && reportType !== 'headcount' && (
            <div className="flex items-center gap-2 bg-card border border-border p-1 pl-3 rounded shadow-sm flex-1 md:flex-initial">
              <Calendar className="w-3 h-3 text-muted-foreground" />
              <input
                type="month"
                value={selectedMonth}
                onChange={(e) => setSelectedMonth(e.target.value)}
                className="bg-transparent border-none text-xs outline-none text-foreground uppercase font-bold pr-2"
              />
            </div>
          )}

          {reportType !== 'employee_profile' && (
            <div className="relative flex-1 md:w-52">
              <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder={t('payRepWb.searchPlaceholder')}
                className="w-full bg-card border border-border text-foreground pl-8 pr-3 py-1.5 rounded text-xs outline-none focus:border-primary"
              />
            </div>
          )}

          {reportType === 'employee_profile' && (
            <div className="flex-1 md:w-64">
              <select
                value={selectedEmployeeId}
                onChange={(e) => setSelectedEmployeeId(e.target.value)}
                className="w-full bg-card border border-border text-foreground p-2 text-xs outline-none focus:border-foreground rounded"
              >
                <option value="">{t('payRepWb.selectEmployee')}</option>
                {employees.map((emp) => (
                  <option key={emp.id} value={emp.id}>
                    {emp.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="flex gap-2 w-full md:w-auto border-l border-border md:pl-3">
            <button
              onClick={handleDownloadExcel}
              className="p-2.5 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 hover:bg-emerald-600 hover:text-white rounded transition-all shadow-sm cursor-pointer"
              title={t('wb.exportExcel')}
            >
              <FileSpreadsheet className="w-4 h-4" />
            </button>
            <button
              onClick={handlePrint}
              className="p-2.5 bg-foreground text-background hover:opacity-90 rounded transition-all shadow-sm cursor-pointer"
              title={t('wb.print')}
            >
              <Printer className="w-4 h-4" />
            </button>
            <button
              onClick={handleDownloadPDF}
              className="p-2.5 bg-card border border-border text-foreground hover:bg-muted rounded transition-all shadow-sm cursor-pointer"
              title={t('wb.printPdf')}
            >
              <Download className="w-4 h-4" />
            </button>
            <button
              onClick={handleEmailReport}
              className="p-2.5 bg-card border border-border text-foreground hover:bg-muted rounded transition-all shadow-sm cursor-pointer"
              title={t('wb.emailReport')}
            >
              <Mail className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );

  const renderOfficialHeader = () => {
    const legal = resolveCompanyLegalIdentity(settings, company);
    return (
      <div className="hidden print:block text-center mb-8 border-b-2 border-black pb-4 bg-white text-black">
        <h1 className="text-2xl font-bold uppercase tracking-tight">{legal.companyName || settings?.companyName || ''}</h1>
        {legal.companyAddress && <p className="text-[10px] uppercase tracking-widest mt-1">{legal.companyAddress}</p>}
        {(legal.printPhone || legal.printEmail) && (
          <div className="flex justify-center gap-4 mt-2 text-[10px] uppercase font-bold">
            {legal.printPhone && <span>{t('vdWb.phoneLabel')} {legal.printPhone}</span>}
            {legal.printEmail && <span>{t('vdWb.emailLabel')} {legal.printEmail}</span>}
          </div>
        )}
        <h2 className="text-lg font-bold uppercase mt-6 tracking-[0.2em] border border-black bg-white text-black inline-block px-6 py-1">
          {getReportLabel()}
        </h2>
        <p className="text-xs mt-2 uppercase tracking-widest font-bold">{monthSubtitle}</p>
      </div>
    );
  };

  const renderContent = () => {
    switch (reportType) {
      case 'payslip':
        return (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 p-4 sm:p-6">
            {filteredMonthSheets.length > 0 ? (
              filteredMonthSheets.map((s) => (
                <div
                  key={s.id}
                  className="bg-card border border-border rounded-xl p-6 sm:p-8 space-y-6 shadow-sm print:shadow-none print:m-0 print:border-2 print:border-black print:bg-white print:text-black print:break-inside-avoid"
                >
                  <div className="border-b border-border pb-4 flex justify-between items-start">
                    <div>
                      <h3 className="text-sm font-bold uppercase tracking-tighter">
                        {t('payRepWb.paySlipPrefix')} {s.month}
                      </h3>
                      <p className="text-[10px] text-muted-foreground uppercase mt-1">
                        {t('payRepWb.electronicCopy')}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-xs font-bold uppercase">{s.employeeName}</p>
                      <p className="text-[9px] text-muted-foreground uppercase">ID: {s.employeeId}</p>
                    </div>
                  </div>

                  <table className="w-full text-xs font-mono">
                    <tbody className="divide-y divide-border/50">
                      <tr>
                        <td className="py-3 text-muted-foreground uppercase tracking-widest text-[10px] align-middle">
                          {t('payRepWb.basicSalary')}
                        </td>
                        <td className="text-right font-bold align-middle">
                          {formatCurrency(Number(s.basicSalary) || 0, baseCurrencySymbol)}
                        </td>
                      </tr>
                      <tr>
                        <td className="py-3 text-muted-foreground uppercase tracking-widest text-[10px] align-middle">
                          {t('payRepWb.allowances')}
                        </td>
                        <td className="text-right align-middle">
                          {formatCurrency(Number(s.allowances) || 0, baseCurrencySymbol)}
                        </td>
                      </tr>
                      <tr>
                        <td className="py-3 text-rose-500 uppercase tracking-widest text-[10px] align-middle">
                          {t('payRepWb.deductions')}
                        </td>
                        <td className="text-right text-rose-500 align-middle">
                          -{formatCurrency(Number(s.deductions) || 0, baseCurrencySymbol)}
                        </td>
                      </tr>
                      <tr>
                        <td className="py-3 text-rose-500 uppercase tracking-widest text-[10px] align-middle">
                          {t('payRepWb.advanceRecovery')}
                        </td>
                        <td className="text-right text-rose-500 align-middle">
                          -{formatCurrency(Number(s.advanceDeduction) || 0, baseCurrencySymbol)}
                        </td>
                      </tr>
                      <tr>
                        <td className="py-3 text-rose-500 uppercase tracking-widest text-[10px] align-middle">
                          {t('payRepWb.loanEmi')}
                        </td>
                        <td className="text-right text-rose-500 align-middle">
                          -{formatCurrency(Number(s.loanDeduction) || 0, baseCurrencySymbol)}
                        </td>
                      </tr>
                      <tr className="bg-muted/40 font-bold">
                        <td className="py-4 px-2 uppercase tracking-widest align-middle">
                          {t('payRepWb.netPayable')}
                        </td>
                        <td className="text-right py-4 px-2 text-emerald-600 dark:text-emerald-400 text-sm align-middle">
                          {formatCurrency(Number(s.netSalary) || 0, baseCurrencySymbol)}
                        </td>
                      </tr>
                    </tbody>
                  </table>

                  <div className="pt-10 flex justify-between text-[10px] uppercase font-bold tracking-widest text-muted-foreground">
                    <div className="border-t border-border w-32 text-center pt-2">
                      {t('payRepWb.authorizedSign')}
                    </div>
                    <div className="border-t border-border w-32 text-center pt-2">
                      {t('payRepWb.receiverSign')}
                    </div>
                  </div>
                </div>
              ))
            ) : (
              <div className="col-span-full py-20 text-center border border-dashed border-border rounded-xl uppercase text-[10px] tracking-widest text-muted-foreground">
                {t('payRepWb.noSheets')} {selectedMonth}
              </div>
            )}
          </div>
        );

      case 'payment_advice': {
        const totalDisbursement = filteredMonthSheets.reduce(
          (sum, s) => sum + (Number(s.netSalary) || 0),
          0
        );
        return (
          <div className="overflow-auto max-h-[calc(100vh-13.5rem)] print:max-h-none print:overflow-visible">
            <table className="w-full text-left border-separate border-spacing-0 min-w-[900px]">
              <thead className="sticky top-0 z-20 bg-muted">
                <tr className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                  <th className="px-4 py-3 border-b border-border w-12 text-center align-middle">#</th>
                  <th className="px-4 py-3 border-b border-border align-middle">{t('payRepWb.employee')}</th>
                  <th className="px-4 py-3 border-b border-border align-middle">{t('payRepWb.bankName')}</th>
                  <th className="px-4 py-3 border-b border-border align-middle">{t('payRepWb.branchName')}</th>
                  <th className="px-4 py-3 border-b border-border align-middle">{t('payRepWb.accountNumber')}</th>
                  <th className="px-4 py-3 border-b border-border align-middle">{t('payRepWb.routingNumber')}</th>
                  <th className="px-4 py-3 border-b border-border text-right align-middle">{t('payRepWb.netPayable')}</th>
                  <th className="px-4 py-3 border-b border-border text-center align-middle">{t('payRepWb.status')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/50 text-xs">
                {filteredMonthSheets.length > 0 ? (
                  filteredMonthSheets.map((s, idx) => {
                    const emp = employeeMap.get(s.employeeId);
                    const isStripe = stripeView && idx % 2 !== 0;
                    return (
                      <tr
                        key={s.id || idx}
                        className={cn(
                          'transition-colors',
                          isStripe ? 'bg-foreground/[0.04] hover:bg-foreground/[0.08]' : 'hover:bg-muted/40'
                        )}
                      >
                        <td className="px-4 py-3 text-center font-mono text-muted-foreground align-middle">
                          {idx + 1}
                        </td>
                        <td className="px-4 py-3 align-middle">
                          <div className="font-bold text-foreground">{s.employeeName || emp?.name || '-'}</div>
                          <div className="text-[10px] text-muted-foreground font-mono">{s.employeeId}</div>
                        </td>
                        <td className="px-4 py-3 text-foreground align-middle">{emp?.bankName || '-'}</td>
                        <td className="px-4 py-3 text-muted-foreground align-middle">{emp?.bankBranch || '-'}</td>
                        <td className="px-4 py-3 font-mono font-semibold text-foreground align-middle">
                          {emp?.bankAccountNumber || '-'}
                        </td>
                        <td className="px-4 py-3 font-mono text-muted-foreground align-middle">
                          {emp?.bankRoutingNumber || '-'}
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-bold text-emerald-600 dark:text-emerald-400 align-middle">
                          {formatCurrency(Number(s.netSalary) || 0, baseCurrencySymbol)}
                        </td>
                        <td className="px-4 py-3 text-center align-middle">
                          <span
                            className={cn(
                              'inline-block text-[10px] font-bold uppercase px-2 py-0.5 rounded',
                              s.paymentStatus === 'Paid'
                                ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                                : 'bg-amber-500/10 text-amber-600 dark:text-amber-400'
                            )}
                          >
                            {s.paymentStatus || 'Pending'}
                          </span>
                        </td>
                      </tr>
                    );
                  })
                ) : (
                  <EmptyState
                    variant="payroll"
                    colSpan={8}
                    title={t('payRepWb.noRecordsTitle')}
                    description={t('payRepWb.noRecordsDesc')}
                  />
                )}
              </tbody>
              {filteredMonthSheets.length > 0 && (
                <tfoot className="sticky bottom-0 z-20 bg-muted font-bold border-t-2 border-border text-xs">
                  <tr>
                    <td colSpan={6} className="px-4 py-3 uppercase tracking-wider text-[11px] align-middle">
                      {t('payRepWb.totalDisbursement')}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-emerald-600 dark:text-emerald-400 text-sm align-middle">
                      {formatCurrency(totalDisbursement, baseCurrencySymbol)}
                    </td>
                    <td className="align-middle" />
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        );
      }

      case 'paysheet':
      case 'payroll_register':
      case 'payroll_statement':
      case 'attendance_sheet':
      case 'attendance_register': {
        const isAttendance = reportType.includes('attendance');
        const rowsData = isAttendance ? filteredEmployees : filteredMonthSheets;
        return (
          <div className="overflow-auto max-h-[calc(100vh-13.5rem)] shadow-sm print:max-h-none print:overflow-visible print:border-2 print:border-foreground">
            <table className="w-full text-left border-separate border-spacing-0 min-w-[1040px]">
              <thead className="sticky top-0 z-30 bg-muted">
                <tr className="shadow-sm text-[10px] font-bold uppercase tracking-widest text-muted-foreground">
                  <th className="p-4 border-b border-border align-middle">{t('payRepWb.employee')}</th>
                  {isAttendance ? (
                    <>
                      {Array.from({ length: daysInMonth }, (_, i) => (
                        <th
                          key={i}
                          className="p-1 text-[9px] font-bold text-center border-l border-border/50 w-6 border-b border-border align-middle"
                        >
                          {i + 1}
                        </th>
                      ))}
                      <th className="p-3 text-right border-l border-border border-b align-middle">
                        {t('payRepWb.presentCol')}
                      </th>
                      <th className="p-3 text-right border-b border-border align-middle">
                        {t('payRepWb.absentCol')}
                      </th>
                      <th className="p-3 text-right border-b border-border align-middle">
                        {t('payRepWb.overtimeCol')}
                      </th>
                    </>
                  ) : (
                    <>
                      <th className="p-4 text-right border-b border-border align-middle">{t('payRepWb.basic')}</th>
                      <th className="p-4 text-right border-b border-border align-middle">{t('payRepWb.allowances')}</th>
                      <th className="p-4 text-right border-b border-border align-middle">{t('payRepWb.deductions')}</th>
                      <th className="p-4 text-right border-b border-border align-middle">{t('payRepWb.advLoan')}</th>
                      <th className="p-4 text-right border-b border-border align-middle">{t('payRepWb.netPayable')}</th>
                      <th className="p-4 border-b border-border align-middle">{t('payRepWb.status')}</th>
                    </>
                  )}
                  <th className="p-4 print:hidden text-right border-b border-border align-middle">
                    {t('payRepWb.signature')}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border text-xs">
                {rowsData.length > 0 ? (
                  rowsData.map((item, idx) => {
                    const s = isAttendance ? null : item;
                    const emp = isAttendance ? item : null;
                    const isStripe = stripeView && idx % 2 !== 0;
                    const attSummary = emp
                      ? attendanceByEmployee[emp.id] || {
                          dayCodes: {},
                          presentDays: 0,
                          lwpDays: 0,
                          overtimeHours: 0,
                        }
                      : null;

                    return (
                      <tr
                        key={item.id || idx}
                        className={cn(
                          'transition-colors',
                          isStripe ? 'bg-foreground/[0.04] hover:bg-foreground/[0.08]' : 'hover:bg-muted/40'
                        )}
                      >
                        <td className="p-4 align-middle">
                          <p className="font-bold uppercase tracking-tight text-foreground">
                            {isAttendance ? emp?.name || '-' : s?.employeeName || '-'}
                          </p>
                          <p className="text-[10px] text-muted-foreground mt-0.5 font-mono">
                            {isAttendance ? emp?.id : s?.employeeId}
                          </p>
                        </td>
                        {isAttendance && attSummary ? (
                          <>
                            {Array.from({ length: daysInMonth }, (_, i) => {
                              const code = attSummary.dayCodes[i + 1] || '-';
                              return (
                                <td
                                  key={i}
                                  className={cn(
                                    'p-1 border-l border-border/30 text-center font-bold align-middle',
                                    code === 'P'
                                      ? 'text-emerald-600 dark:text-emerald-400'
                                      : code === 'A'
                                      ? 'text-rose-600 dark:text-rose-400'
                                      : code === 'H' || code === 'L'
                                      ? 'text-amber-600 dark:text-amber-400'
                                      : 'text-muted-foreground/50'
                                  )}
                                >
                                  {code}
                                </td>
                              );
                            })}
                            <td className="p-3 text-right font-mono font-bold text-emerald-600 dark:text-emerald-400 border-l border-border align-middle">
                              {formatCount(attSummary.presentDays)}
                            </td>
                            <td className="p-3 text-right font-mono font-bold text-rose-600 dark:text-rose-400 align-middle">
                              {formatCount(attSummary.lwpDays)}
                            </td>
                            <td className="p-3 text-right font-mono text-muted-foreground align-middle">
                              {formatCount(attSummary.overtimeHours)}
                            </td>
                          </>
                        ) : (
                          <>
                            <td className="p-4 text-right font-mono align-middle">
                              {formatCurrency(Number(s?.basicSalary) || 0, baseCurrencySymbol)}
                            </td>
                            <td className="p-4 text-right font-mono align-middle">
                              {formatCurrency(Number(s?.allowances) || 0, baseCurrencySymbol)}
                            </td>
                            <td className="p-4 text-right font-mono text-rose-500 align-middle">
                              {formatCurrency(Number(s?.deductions) || 0, baseCurrencySymbol)}
                            </td>
                            <td className="p-4 text-right font-mono text-rose-500 align-middle">
                              {formatCurrency(
                                (Number(s?.advanceDeduction) || 0) + (Number(s?.loanDeduction) || 0),
                                baseCurrencySymbol
                              )}
                            </td>
                            <td className="p-4 text-right font-mono font-bold text-emerald-600 dark:text-emerald-400 align-middle">
                              {formatCurrency(Number(s?.netSalary) || 0, baseCurrencySymbol)}
                            </td>
                            <td className="p-4 align-middle">
                              <span
                                className={cn(
                                  'inline-block text-[10px] font-bold uppercase px-2 py-0.5 rounded',
                                  s?.paymentStatus === 'Paid'
                                    ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                                    : 'bg-amber-500/10 text-amber-600 dark:text-amber-400'
                                )}
                              >
                                {s?.paymentStatus || 'Pending'}
                              </span>
                            </td>
                          </>
                        )}
                        <td className="p-4 font-bold text-muted-foreground/60 print:hidden text-[9px] uppercase tracking-widest text-right align-middle">
                          ________________
                        </td>
                      </tr>
                    );
                  })
                ) : (
                  <EmptyState
                    variant="payroll"
                    colSpan={isAttendance ? daysInMonth + 5 : 8}
                    title={t('payRepWb.noRecordsTitle')}
                    description={t('payRepWb.noRecordsDesc')}
                  />
                )}
              </tbody>
              {!isAttendance && filteredMonthSheets.length > 0 && (
                <tfoot className="sticky bottom-0 z-20 bg-muted font-bold border-t border-border">
                  <tr>
                    <td className="p-4 uppercase tracking-widest text-[10px] align-middle">
                      {t('common.total')}
                    </td>
                    <td className="p-4 text-right font-mono align-middle">
                      {formatCurrency(
                        filteredMonthSheets.reduce((sum, s) => sum + (Number(s.basicSalary) || 0), 0),
                        baseCurrencySymbol
                      )}
                    </td>
                    <td className="p-4 text-right font-mono align-middle">
                      {formatCurrency(
                        filteredMonthSheets.reduce((sum, s) => sum + (Number(s.allowances) || 0), 0),
                        baseCurrencySymbol
                      )}
                    </td>
                    <td className="p-4 text-right font-mono text-rose-500 align-middle">
                      {formatCurrency(
                        filteredMonthSheets.reduce((sum, s) => sum + (Number(s.deductions) || 0), 0),
                        baseCurrencySymbol
                      )}
                    </td>
                    <td className="p-4 text-right font-mono text-rose-500 align-middle">
                      {formatCurrency(
                        filteredMonthSheets.reduce(
                          (sum, s) => sum + (Number(s.advanceDeduction) || 0) + (Number(s.loanDeduction) || 0),
                          0
                        ),
                        baseCurrencySymbol
                      )}
                    </td>
                    <td className="p-4 text-right font-mono text-emerald-600 dark:text-emerald-400 text-sm align-middle">
                      {formatCurrency(
                        filteredMonthSheets.reduce((sum, s) => sum + (Number(s.netSalary) || 0), 0),
                        baseCurrencySymbol
                      )}
                    </td>
                    <td colSpan={2} className="align-middle" />
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        );
      }

      case 'employee_profile': {
        if (!selectedEmployee) {
          return (
            <div className="py-20 text-center uppercase text-[10px] tracking-widest text-muted-foreground">
              {t('payRepWb.selectEmployeePrompt')}
            </div>
          );
        }

        const renderInfoField = (label: string, value: any, icon?: React.ReactNode) => (
          <div className="flex flex-col gap-1 p-3 bg-card border border-border/50 rounded-lg shadow-sm">
            <div className="flex items-center gap-2">
              {icon && <div className="text-primary">{icon}</div>}
              <p className="text-[9px] text-muted-foreground uppercase tracking-widest font-bold">{label}</p>
            </div>
            <p className="text-xs font-bold uppercase text-foreground truncate">
              {value !== undefined && value !== null && value.toString().trim() !== '' ? value : 'N/A'}
            </p>
          </div>
        );

        const empSalary = getEmployeeBaseSalary(selectedEmployee);

        return (
          <div className="bg-background print:bg-white">
            <div className="relative h-48 lg:h-64 bg-gradient-to-r from-slate-900 via-slate-800 to-slate-900 overflow-hidden print:hidden">
              <div className="absolute bottom-0 left-0 right-0 p-8 flex flex-col md:flex-row items-center md:items-end gap-6 translate-y-12">
                <div className="w-32 h-32 lg:w-40 lg:h-40 bg-card rounded-full border-4 border-background overflow-hidden shadow-2xl relative z-10 shrink-0">
                  <ResilientImage
                    src={selectedEmployee.photo}
                    alt={selectedEmployee.name}
                    className="w-full h-full object-cover"
                    fallbackClassName="w-full h-full border-0 rounded-full"
                    compact
                  />
                </div>
                <div className="flex-1 text-center md:text-left mb-4 z-10">
                  <h2 className="text-3xl lg:text-4xl font-black text-white uppercase tracking-tighter drop-shadow-lg">
                    {selectedEmployee.name || 'N/A'}
                  </h2>
                  <p className="text-[10px] lg:text-xs font-bold text-white/80 uppercase tracking-[0.3em] mt-1">
                    {selectedEmployee.designation || 'N/A'}
                  </p>
                </div>
                <div className="mb-4 z-10 flex gap-2">
                  <div
                    className={cn(
                      'px-4 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-widest shadow-lg',
                      selectedEmployee.status === 'Active'
                        ? 'bg-emerald-500 text-white'
                        : 'bg-amber-500 text-white'
                    )}
                  >
                    {selectedEmployee.status || 'Active'}
                  </div>
                </div>
              </div>
            </div>

            <div className="pt-20 lg:pt-24 px-4 lg:px-8 pb-12 grid grid-cols-1 lg:grid-cols-3 gap-8">
              <div className="space-y-8">
                <section className="space-y-4">
                  <h3 className="text-[10px] font-black uppercase tracking-[0.2em] text-primary border-l-4 border-primary pl-3">
                    Personnel Summary
                  </h3>
                  <div className="grid grid-cols-1 gap-3">
                    {renderInfoField('Employee ID', selectedEmployee.id, <FileText className="w-3 h-3" />)}
                    {renderInfoField(t('payRepWb.joined'), selectedEmployee.joining_date, <Calendar className="w-3 h-3" />)}
                    {renderInfoField('Department', selectedEmployee.department, <Users className="w-3 h-3" />)}
                    {renderInfoField(
                      t('payRepWb.basicSalary'),
                      empSalary > 0 ? formatCurrency(empSalary, baseCurrencySymbol) : 'N/A',
                      <DollarSign className="w-3 h-3" />
                    )}
                  </div>
                </section>

                <section className="space-y-4">
                  <h3 className="text-[10px] font-black uppercase tracking-[0.2em] text-primary border-l-4 border-primary pl-3">
                    Identifiers
                  </h3>
                  <div className="grid grid-cols-1 gap-3">
                    {renderInfoField('NID Number', selectedEmployee.nidNumber)}
                    {renderInfoField('Blood Group', selectedEmployee.bloodGroup)}
                    {renderInfoField('Driving License', selectedEmployee.drivingLicense)}
                    {renderInfoField('Passport Number', selectedEmployee.passportNo)}
                  </div>
                </section>
              </div>

              <div className="lg:col-span-2 space-y-8">
                <section className="space-y-4">
                  <h3 className="text-[10px] font-black uppercase tracking-[0.2em] text-primary border-l-4 border-primary pl-3">
                    Contact Information
                  </h3>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {renderInfoField('Primary Phone', selectedEmployee.phone)}
                    {renderInfoField('Email Address', selectedEmployee.email)}
                    <div className="md:col-span-2">
                      {renderInfoField('Present Address', selectedEmployee.presentAddress)}
                    </div>
                    <div className="md:col-span-2">
                      {renderInfoField('Permanent Address', selectedEmployee.permanentAddress)}
                    </div>
                  </div>
                </section>

                <section className="space-y-4">
                  <h3 className="text-[10px] font-black uppercase tracking-[0.2em] text-primary border-l-4 border-primary pl-3">
                    Banking Details
                  </h3>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 bg-muted/30 p-6 border border-border/50 rounded-2xl">
                    {renderInfoField(t('payRepWb.bankName'), selectedEmployee.bankName)}
                    {renderInfoField(t('payRepWb.branchName'), selectedEmployee.bankBranch)}
                    {renderInfoField(t('payRepWb.accountNumber'), selectedEmployee.bankAccountNumber)}
                    {renderInfoField(t('payRepWb.routingNumber'), selectedEmployee.bankRoutingNumber)}
                  </div>
                </section>
              </div>
            </div>
          </div>
        );
      }

      case 'headcount': {
        const activeCount = filteredEmployees.filter((e) => e.status === 'Active').length;
        const leaveCount = filteredEmployees.filter((e) => e.status === 'On Leave').length;

        return (
          <div className="space-y-6 p-4 sm:p-6">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {[
                { label: t('payRepWb.totalEmployees'), value: filteredEmployees.length, icon: Users, color: 'text-blue-500' },
                { label: t('payRepWb.activeStaff'), value: activeCount, icon: UserCheck, color: 'text-emerald-500' },
                { label: t('payRepWb.onLeave'), value: leaveCount, icon: UserMinus, color: 'text-amber-500' },
              ].map((stat, i) => (
                <div
                  key={i}
                  className="bg-card border border-border rounded-xl p-5 flex items-center justify-between shadow-sm"
                >
                  <div>
                    <p className="text-[10px] text-muted-foreground uppercase tracking-widest font-bold mb-1">
                      {stat.label}
                    </p>
                    <p className="text-3xl font-bold tracking-tighter">{stat.value}</p>
                  </div>
                  <div className={cn('p-3.5 bg-muted/50 rounded-xl', stat.color)}>
                    <stat.icon className="w-6 h-6" />
                  </div>
                </div>
              ))}
            </div>

            <div className="bg-card border border-border rounded-xl shadow-sm overflow-auto max-h-[calc(100vh-21rem)] print:max-h-none print:overflow-visible">
              <table className="w-full text-left border-separate border-spacing-0 min-w-[900px]">
                <thead className="sticky top-0 z-20 bg-muted">
                  <tr className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground">
                    <th className="p-4 border-b border-border align-middle">#</th>
                    <th className="p-4 border-b border-border align-middle">{t('payRepWb.employee')}</th>
                    <th className="p-4 border-b border-border align-middle">{t('payRepWb.designation')}</th>
                    <th className="p-4 border-b border-border text-right align-middle">{t('payRepWb.basicSalary')}</th>
                    <th className="p-4 border-b border-border align-middle">{t('payRepWb.joined')}</th>
                    <th className="p-4 border-b border-border align-middle">{t('payRepWb.status')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border text-xs">
                  {filteredEmployees.map((emp, idx) => {
                    const isStripe = stripeView && idx % 2 !== 0;
                    return (
                      <tr
                        key={emp.id}
                        className={cn(
                          'transition-colors',
                          isStripe ? 'bg-foreground/[0.04] hover:bg-foreground/[0.08]' : 'hover:bg-muted/40'
                        )}
                      >
                        <td className="p-4 text-muted-foreground align-middle">{idx + 1}</td>
                        <td className="p-4 uppercase font-bold tracking-tight align-middle">{emp.name || '-'}</td>
                        <td className="p-4 uppercase text-[10px] text-muted-foreground font-bold align-middle">
                          {emp.designation || '-'}
                        </td>
                        <td className="p-4 text-right font-mono align-middle">
                          {formatCurrency(getEmployeeBaseSalary(emp), baseCurrencySymbol)}
                        </td>
                        <td className="p-4 font-mono text-[10px] align-middle">{emp.joining_date || '-'}</td>
                        <td className="p-4 align-middle">
                          <span
                            className={cn(
                              'inline-block text-[10px] font-bold uppercase px-2 py-0.5 rounded',
                              emp.status === 'Active'
                                ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                                : 'bg-amber-500/10 text-amber-600 dark:text-amber-400'
                            )}
                          >
                            {emp.status || 'Active'}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot className="sticky bottom-0 z-20 bg-muted font-bold border-t border-border">
                  <tr>
                    <td colSpan={3} className="p-4 uppercase tracking-widest text-[10px] align-middle">
                      {t('payRepWb.grandTotalLiability')}
                    </td>
                    <td className="p-4 text-right font-mono text-sm align-middle">
                      {formatCurrency(totalSalary, baseCurrencySymbol)}
                    </td>
                    <td colSpan={2} className="align-middle" />
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>
        );
      }

      default:
        return (
          <div className="p-6">
            <EmptyState
              variant="payroll"
              title={t('payRepWb.noRecordsTitle')}
              description={t('payRepWb.noRecordsDesc')}
            />
          </div>
        );
    }
  };

  if (isWorkbenchMode) {
    return (
      <PayrollReportsWorkbench
        reportType={reportType}
        loading={loading}
        selectedMonth={selectedMonth}
        onSelectedMonthChange={setSelectedMonth}
        searchTerm={searchTerm}
        onSearchTermChange={setSearchTerm}
        employees={employees}
        selectedEmployeeId={selectedEmployeeId}
        onSelectedEmployeeIdChange={setSelectedEmployeeId}
        stripeView={stripeView}
        onToggleStripeView={() => setStripeView((p) => !p)}
        onRefresh={() => fetchData(true)}
        onResetFilters={() => {
          setSearchTerm('');
          setSelectedMonth(format(new Date(), 'yyyy-MM'));
        }}
        onPrint={handlePrint}
        onDownloadPDF={handleDownloadPDF}
        onDownloadExcel={handleDownloadExcel}
        onEmailReport={handleEmailReport}
      >
        {renderContent()}
      </PayrollReportsWorkbench>
    );
  }

  if (loading) return <SkeletonLoader type="table" />;

  return (
    <div className="flex flex-col h-full bg-background font-mono transition-colors overflow-hidden">
      {renderReportHeader()}

      <div className="flex-1 min-h-0 overflow-y-auto no-print">
        <div className="px-4 lg:px-6 py-4 lg:py-6">
          <div className="space-y-6">
            {renderOfficialHeader()}
            <div id="payroll-report" className="bg-card border border-border rounded-xl overflow-hidden">
              {renderContent()}
            </div>
          </div>
        </div>
      </div>

      <div className="hidden print:block h-full overflow-visible">
        <div className="p-8">
          {renderOfficialHeader()}
          {renderContent()}
        </div>
      </div>
    </div>
  );
}
