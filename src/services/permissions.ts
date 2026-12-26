import { ModuleKey, UserAccount, UserRole } from '../types/erp';

export interface ModulePermission {
  module: ModuleKey;
  label: string;
  viewRoles: UserRole[];
  editRoles: UserRole[];
}

export const ALL_ROLES: UserRole[] = ['Admin', 'Planner', 'Store', 'Production', 'QC'];

export const MODULE_PERMISSIONS: Record<ModuleKey, ModulePermission> = {
  dashboard: {
    module: 'dashboard',
    label: 'Dashboard',
    viewRoles: ALL_ROLES,
    editRoles: ALL_ROLES,
  },
  orders: {
    module: 'orders',
    label: 'Orders',
    viewRoles: ALL_ROLES,
    editRoles: ['Admin', 'Planner'],
  },
  kitting: {
    module: 'kitting',
    label: 'Kitting',
    viewRoles: ALL_ROLES,
    editRoles: ['Admin', 'Store'],
  },
  jobCards: {
    module: 'jobCards',
    label: 'Job Cards',
    viewRoles: ALL_ROLES,
    editRoles: ['Admin', 'Production'],
  },
  sfgProduction: {
    module: 'sfgProduction',
    label: 'SFG Production',
    viewRoles: ALL_ROLES,
    editRoles: ['Admin', 'Production'],
  },
  actualSfg: {
    module: 'actualSfg',
    label: 'Actual SFG',
    viewRoles: ALL_ROLES,
    editRoles: ['Admin', 'Production'],
  },
  jobWork: {
    module: 'jobWork',
    label: 'Job Work',
    viewRoles: ALL_ROLES,
    editRoles: ['Admin', 'Store'],
  },
  fgReceipt: {
    module: 'fgReceipt',
    label: 'FG Receipt',
    viewRoles: ALL_ROLES,
    editRoles: ['Admin', 'Store'],
  },
  labTest: {
    module: 'labTest',
    label: 'Lab Test',
    viewRoles: ALL_ROLES,
    editRoles: ['Admin', 'QC'],
  },
  fgStock: {
    module: 'fgStock',
    label: 'FG Stock',
    viewRoles: ALL_ROLES,
    editRoles: ['Admin', 'Store'],
  },
  rmStock: {
    module: 'rmStock',
    label: 'RM Stock',
    viewRoles: ALL_ROLES,
    editRoles: ['Admin', 'Store'],
  },
  bomMaster: {
    module: 'bomMaster',
    label: 'BOM Master',
    viewRoles: ALL_ROLES,
    editRoles: ['Admin', 'Planner'],
  },
  itemMaster: {
    module: 'itemMaster',
    label: 'Item Master',
    viewRoles: ALL_ROLES,
    editRoles: ['Admin', 'Planner'],
  },
  vendorMaster: {
    module: 'vendorMaster',
    label: 'Vendor Master',
    viewRoles: ALL_ROLES,
    editRoles: ['Admin', 'Planner'],
  },
  master: {
    module: 'master',
    label: 'Master',
    viewRoles: ALL_ROLES,
    editRoles: ['Admin', 'Planner'],
  },
  costing: {
    module: 'costing',
    label: 'Costing',
    viewRoles: ALL_ROLES,
    editRoles: ['Admin', 'Planner'],
  },
  reports: {
    module: 'reports',
    label: 'Reports',
    viewRoles: ALL_ROLES,
    editRoles: ALL_ROLES,
  },
  auditTrail: {
    module: 'auditTrail',
    label: 'Audit Trail',
    viewRoles: ALL_ROLES,
    editRoles: ['Admin'],
  },
  usersRoles: {
    module: 'usersRoles',
    label: 'Users & Roles',
    viewRoles: ALL_ROLES,
    editRoles: ['Admin'],
  },
};

export function canViewModule(role: UserRole, module: ModuleKey): boolean {
  return MODULE_PERMISSIONS[module].viewRoles.includes(role);
}

export function canEditModule(role: UserRole, module: ModuleKey): boolean {
  return MODULE_PERMISSIONS[module].editRoles.includes(role);
}

export function canApprovePartialKit(role: UserRole): boolean {
  return role === 'Admin';
}

export function assertCanEditModule(user: UserAccount, module: ModuleKey): void {
  if (!canEditModule(user.role, module)) {
    const allowed = MODULE_PERMISSIONS[module].editRoles.join(', ');
    throw new Error(
      `Permission denied: Role "${user.role}" cannot create or edit ${MODULE_PERMISSIONS[module].label}. Allowed roles: ${allowed}.`
    );
  }
}
