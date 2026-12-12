import {
  Clock,
  FileText,
  FolderTree,
  Layers,
  MapPin,
  Package,
  Scale,
  Tags,
  UserCheck,
  Users,
  UserPlus,
  Wallet,
} from 'lucide-react';

export type CoaMasterId =
  | 'groups'
  | 'ledgers'
  | 'voucher_types'
  | 'stock_groups'
  | 'stock_items'
  | 'stock_categories'
  | 'units'
  | 'godowns'
  | 'employee_categories'
  | 'employee_groups'
  | 'employees'
  | 'attendance_types'
  | 'pay_heads';

export type CoaSectionId = 'accounting' | 'inventory' | 'payroll';

export interface CoaMasterTypeDef {
  id: CoaMasterId;
  section: CoaSectionId;
  labelKey: string;
  listTitleKey: string;
  descKey: string;
  collection: string;
  icon: any;
}

export const COA_SECTIONS: ReadonlyArray<{ id: CoaSectionId; labelKey: string }> = [
  { id: 'accounting', labelKey: 'coa.sec.accounting' },
  { id: 'inventory', labelKey: 'coa.sec.inventory' },
  { id: 'payroll', labelKey: 'coa.sec.payroll' },
];

export const COA_MASTER_TYPES: ReadonlyArray<CoaMasterTypeDef> = [
  // Accounting Masters
  {
    id: 'groups',
    section: 'accounting',
    labelKey: 'coa.master.groups',
    listTitleKey: 'coa.listOf.groups',
    descKey: 'coa.desc.groups',
    collection: 'ledger_groups',
    icon: Layers,
  },
  {
    id: 'ledgers',
    section: 'accounting',
    labelKey: 'coa.master.ledgers',
    listTitleKey: 'coa.listOf.ledgers',
    descKey: 'coa.desc.ledgers',
    collection: 'ledgers',
    icon: UserPlus,
  },
  {
    id: 'voucher_types',
    section: 'accounting',
    labelKey: 'coa.master.voucher_types',
    listTitleKey: 'coa.listOf.voucher_types',
    descKey: 'coa.desc.voucher_types',
    collection: 'voucher_types',
    icon: FileText,
  },
  // Inventory Masters
  {
    id: 'stock_groups',
    section: 'inventory',
    labelKey: 'coa.master.stock_groups',
    listTitleKey: 'coa.listOf.stock_groups',
    descKey: 'coa.desc.stock_groups',
    collection: 'stock_groups',
    icon: FolderTree,
  },
  {
    id: 'stock_items',
    section: 'inventory',
    labelKey: 'coa.master.stock_items',
    listTitleKey: 'coa.listOf.stock_items',
    descKey: 'coa.desc.stock_items',
    collection: 'items',
    icon: Package,
  },
  {
    id: 'stock_categories',
    section: 'inventory',
    labelKey: 'coa.master.stock_categories',
    listTitleKey: 'coa.listOf.stock_categories',
    descKey: 'coa.desc.stock_categories',
    collection: 'stock_categories',
    icon: Tags,
  },
  {
    id: 'units',
    section: 'inventory',
    labelKey: 'coa.master.units',
    listTitleKey: 'coa.listOf.units',
    descKey: 'coa.desc.units',
    collection: 'units',
    icon: Scale,
  },
  {
    id: 'godowns',
    section: 'inventory',
    labelKey: 'coa.master.godowns',
    listTitleKey: 'coa.listOf.godowns',
    descKey: 'coa.desc.godowns',
    collection: 'godowns',
    icon: MapPin,
  },
  // Payroll Masters
  {
    id: 'employee_categories',
    section: 'payroll',
    labelKey: 'coa.master.employee_categories',
    listTitleKey: 'coa.listOf.employee_categories',
    descKey: 'coa.desc.employee_categories',
    collection: 'employee_categories',
    icon: Tags,
  },
  {
    id: 'employee_groups',
    section: 'payroll',
    labelKey: 'coa.master.employee_groups',
    listTitleKey: 'coa.listOf.employee_groups',
    descKey: 'coa.desc.employee_groups',
    collection: 'employee_groups',
    icon: Users,
  },
  {
    id: 'employees',
    section: 'payroll',
    labelKey: 'coa.master.employees',
    listTitleKey: 'coa.listOf.employees',
    descKey: 'coa.desc.employees',
    collection: 'employees',
    icon: UserCheck,
  },
  {
    id: 'attendance_types',
    section: 'payroll',
    labelKey: 'coa.master.attendance_types',
    listTitleKey: 'coa.listOf.attendance_types',
    descKey: 'coa.desc.attendance_types',
    collection: 'attendance_types',
    icon: Clock,
  },
  {
    id: 'pay_heads',
    section: 'payroll',
    labelKey: 'coa.master.pay_heads',
    listTitleKey: 'coa.listOf.pay_heads',
    descKey: 'coa.desc.pay_heads',
    collection: 'pay_heads',
    icon: Wallet,
  },
];

export const getCoaMasterDef = (id?: string | null): CoaMasterTypeDef | null =>
  COA_MASTER_TYPES.find((m) => m.id === id) || null;
