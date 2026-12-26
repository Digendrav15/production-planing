import React from 'react';
import { NavLink } from 'react-router-dom';
import {
  Activity,
  CheckSquare,
  ClipboardCheck,
  ClipboardList,
  Database,
  FlaskConical,
  Hammer,
  LayoutDashboard,
  PackageCheck,
  PackageOpen,
  PanelLeftClose,
  PanelLeftOpen,
  Truck,
  X,
} from 'lucide-react';
import { ModuleKey } from '../../types/erp';

export interface NavItem {
  key: ModuleKey;
  label: string;
  to: string;
  icon: React.ReactNode;
}

export interface NavGroup {
  title: string;
  items: NavItem[];
}

export const SIDEBAR_GROUPS: NavGroup[] = [
  {
    title: 'Production',
    items: [
      { key: 'dashboard', label: 'Dashboard', to: '/', icon: <LayoutDashboard className="h-5 w-5" /> },
      { key: 'orders', label: 'Orders', to: '/orders', icon: <ClipboardList className="h-5 w-5" /> },
      { key: 'kitting', label: 'Kitting', to: '/kitting', icon: <PackageOpen className="h-5 w-5" /> },
      { key: 'jobCards', label: 'Job Cards', to: '/job-cards', icon: <Hammer className="h-5 w-5" /> },
      { key: 'actualSfg', label: 'Actual SFG', to: '/actual-sfg', icon: <CheckSquare className="h-5 w-5" /> },
      { key: 'jobWork', label: 'Job Work', to: '/job-work', icon: <Truck className="h-5 w-5" /> },
      { key: 'fgReceipt', label: 'FG Receipt', to: '/fg-receipt', icon: <ClipboardCheck className="h-5 w-5" /> },
      { key: 'labTest', label: 'Lab Test', to: '/lab-test', icon: <FlaskConical className="h-5 w-5" /> },
      { key: 'fgStock', label: 'FG Stock', to: '/fg-stock', icon: <PackageCheck className="h-5 w-5" /> },
      { key: 'master', label: 'Master', to: '/master', icon: <Database className="h-5 w-5" /> },
    ],
  },
];

interface SidebarProps {
  mobileOpen: boolean;
  onCloseMobile: () => void;
  collapsed?: boolean;
  onToggleCollapse?: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  mobileOpen,
  onCloseMobile,
  collapsed = false,
  onToggleCollapse,
}) => {
  const renderSidebarBody = (iconOnly: boolean) => (
    <div className="erp-sidebar flex h-full w-full flex-col overflow-hidden border-r border-slate-800">
      {/* Brand Header */}
      <div
        className={`flex h-14 shrink-0 items-center border-b border-slate-800 ${
          iconOnly ? 'justify-center px-2' : 'justify-between px-4'
        }`}
      >
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-accent-600 text-white shadow-sm">
            <Activity className="h-4 w-4" />
          </div>
          {!iconOnly && (
            <div className="leading-tight">
              <div className="text-sm font-bold tracking-tight text-white">Varyaa</div>
              <div className="text-[10px] font-medium uppercase tracking-wider text-slate-400">
                Production Planning
              </div>
            </div>
          )}
        </div>
        {!iconOnly && (
          <div className="flex items-center gap-1">
            {onToggleCollapse && (
              <button
                type="button"
                onClick={onToggleCollapse}
                className="hidden rounded-md p-1.5 text-slate-400 transition hover:bg-slate-800 hover:text-white lg:inline-flex"
                title="Collapse sidebar to icons"
                aria-label="Collapse sidebar to icons"
              >
                <PanelLeftClose className="h-4 w-4" />
              </button>
            )}
            <button
              type="button"
              onClick={onCloseMobile}
              className="rounded-md p-1 text-slate-400 hover:bg-slate-800 hover:text-white md:hidden"
              aria-label="Close navigation menu"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}
      </div>

      {/* Grouped Navigation — strictly overflow-x-hidden so icons never scroll sideways */}
      <nav
        className={`flex-1 overflow-y-auto overflow-x-hidden py-3 ${
          iconOnly ? 'px-2' : 'px-3'
        }`}
      >
        {SIDEBAR_GROUPS.map((group) => (
          <div key={group.title}>
            {!iconOnly && (
              <div className="mb-2 flex items-center justify-between px-2.5">
                <p className="text-[10px] font-semibold uppercase tracking-widest text-slate-400">
                  {group.title}
                </p>
                <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-300">
                  {group.items.length}
                </span>
              </div>
            )}

            <div className={iconOnly ? 'flex flex-col items-center gap-1.5' : 'space-y-1'}>
              {group.items.map((item) => (
                <NavLink
                  key={item.key}
                  to={item.to}
                  end={item.to === '/'}
                  onClick={onCloseMobile}
                  title={item.label}
                  aria-label={item.label}
                  className={({ isActive }) =>
                    `group flex items-center transition-colors ${
                      iconOnly
                        ? 'h-10 w-10 shrink-0 justify-center rounded-xl'
                        : 'gap-2.5 rounded-lg px-3 py-2 text-xs'
                    } ${
                      isActive
                        ? 'bg-accent-600 font-semibold text-white shadow-sm'
                        : 'font-medium text-slate-300 hover:bg-slate-800 hover:text-white'
                    }`
                  }
                >
                  {({ isActive }) => (
                    <>
                      <span
                        className={`shrink-0 ${
                          isActive ? 'text-white' : 'text-slate-300 group-hover:text-white'
                        }`}
                      >
                        {item.icon}
                      </span>
                      {!iconOnly && <span className="truncate">{item.label}</span>}
                    </>
                  )}
                </NavLink>
              ))}
            </div>
          </div>
        ))}
      </nav>

      {/* Footer Expand / Status */}
      <div className="shrink-0 border-t border-slate-800 p-3">
        {iconOnly ? (
          <div className="flex flex-col items-center gap-2">
            {onToggleCollapse && (
              <button
                type="button"
                onClick={onToggleCollapse}
                className="hidden h-9 w-9 items-center justify-center rounded-lg border border-slate-700 bg-slate-800/80 text-slate-200 transition hover:border-accent-500 hover:bg-slate-800 hover:text-white lg:inline-flex"
                title="Expand sidebar"
                aria-label="Expand sidebar"
              >
                <PanelLeftOpen className="h-4 w-4" />
              </button>
            )}
            <span
              title="Plant Flow Active"
              className="h-2 w-2 rounded-full bg-emerald-400"
            />
          </div>
        ) : (
          <div className="rounded-lg border border-slate-800 bg-slate-800/60 px-3 py-2.5">
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-semibold text-slate-200">Process Flow</span>
              <span className="inline-flex items-center gap-1 text-[10px] font-medium text-emerald-400">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                Live
              </span>
            </div>
            <div className="mt-1 text-[10px] leading-relaxed text-slate-400">
              RM &rarr; SFG &rarr; Vendor JW &rarr; QC &rarr; FG Stock
            </div>
          </div>
        )}
      </div>
    </div>
  );

  return (
    <>
      {/* Tablet (md) Icon Rail + Desktop/Laptop (lg) Expanded OR Collapsed Icon Rail */}
      <aside
        className={`hidden md:fixed md:inset-y-0 md:left-0 md:z-30 md:block md:w-16 transition-[width] duration-200 ease-out ${
          collapsed ? 'lg:w-16' : 'lg:w-60'
        }`}
      >
        <div className="h-full w-full lg:hidden">{renderSidebarBody(true)}</div>
        <div className="hidden h-full w-full lg:block">
          {renderSidebarBody(collapsed)}
        </div>
      </aside>

      {/* Mobile Drawer (< 768px) */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 md:hidden">
          <div
            className="fixed inset-0 bg-slate-950/65"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="fixed inset-y-0 left-0 z-50 w-64 shadow-2xl">
            {renderSidebarBody(false)}
          </aside>
        </div>
      )}
    </>
  );
};
