import React, { useEffect, useMemo, useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import {
  Check,
  ChevronDown,
  Factory,
  Menu,
  Moon,
  Palette,
  PanelLeftClose,
  PanelLeftOpen,
  RotateCcw,
  Sun,
  UserCheck,
} from 'lucide-react';
import { erpService, useErpStore } from '../../store/useErpStore';
import { THEME_PALETTES, applyThemeToDocument } from '../../styles/themes';
import { ThemeName } from '../../types/erp';
import { Modal } from '../ui/Modal';
import { StatusBadge } from '../ui/StatusBadge';
import { ToastContainer } from '../ui/ToastContainer';
import { SIDEBAR_GROUPS, Sidebar } from './Sidebar';

const THEME_LIST: ThemeName[] = ['Teal', 'Indigo', 'Plum', 'Forest', 'Graphite'];

export const AppLayout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [themeMenuOpen, setThemeMenuOpen] = useState(false);
  const [resetModalOpen, setResetModalOpen] = useState(false);
  const location = useLocation();

  const theme = useErpStore((s) => s.theme);
  const colorMode = useErpStore((s) => s.colorMode);
  const sidebarCollapsed = useErpStore((s) => s.sidebarCollapsed);
  const setTheme = useErpStore((s) => s.setTheme);
  const toggleColorMode = useErpStore((s) => s.toggleColorMode);
  const setSidebarCollapsed = useErpStore((s) => s.setSidebarCollapsed);
  const resetDemoData = useErpStore((s) => s.resetDemoData);
  const users = useErpStore((s) => s.data.users);
  const currentUser = useErpStore((s) => s.getCurrentUser());
  const execute = useErpStore((s) => s.execute);

  useEffect(() => {
    applyThemeToDocument(theme, colorMode);
  }, [theme, colorMode]);

  const navItems = useMemo(() => SIDEBAR_GROUPS.flatMap((g) => g.items), []);

  const activeNav = useMemo(
    () =>
      navItems.find((item) =>
        item.to === '/' ? location.pathname === '/' : location.pathname.startsWith(item.to)
      ) ?? navItems[0],
    [location.pathname, navItems]
  );

  const handleUserSwitch = (userId: string) => {
    execute(
      (state) => erpService.switchUser(state, userId),
      'Session Role Switched',
      `Active user updated.`
    );
  };

  return (
    <div className="min-h-screen bg-surface-canvas text-slate-900 transition-colors duration-150 dark:text-slate-100">
      <Sidebar
        mobileOpen={mobileOpen}
        onCloseMobile={() => setMobileOpen(false)}
        collapsed={sidebarCollapsed}
        onToggleCollapse={() => setSidebarCollapsed(!sidebarCollapsed)}
      />

      <div
        className={`flex min-h-screen flex-col transition-[padding] duration-200 ease-out md:pl-16 ${
          sidebarCollapsed ? 'lg:pl-16' : 'lg:pl-60'
        }`}
      >
        {/* Sticky Topbar */}
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-2 border-b border-surface-border bg-surface-panel/95 px-3 backdrop-blur-md sm:px-5 lg:px-6">
          <div className="flex min-w-0 items-center gap-2 sm:gap-2.5">
            {/* Mobile Menu Drawer Button (< 768px) */}
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="rounded-lg border border-surface-border bg-surface-panel p-1.5 text-slate-600 transition hover:bg-surface-subtle md:hidden dark:text-slate-300"
              aria-label="Open navigation menu"
            >
              <Menu className="h-4 w-4" />
            </button>

            {/* Desktop Icon-Rail Expand / Collapse Toggle (lg+) */}
            <button
              type="button"
              onClick={() => setSidebarCollapsed(!sidebarCollapsed)}
              className="hidden items-center gap-1.5 rounded-lg border border-surface-border bg-surface-panel px-2.5 py-1.5 text-xs font-medium text-slate-600 transition hover:border-accent-400 hover:bg-surface-subtle hover:text-slate-900 lg:inline-flex dark:text-slate-300 dark:hover:text-white"
              title={sidebarCollapsed ? 'Expand sidebar labels' : 'Collapse sidebar to icons'}
              aria-label={sidebarCollapsed ? 'Expand sidebar labels' : 'Collapse sidebar to icons'}
            >
              {sidebarCollapsed ? (
                <>
                  <PanelLeftOpen className="h-4 w-4 text-accent-600 dark:text-accent-300" />
                  <span className="hidden xl:inline">Expand</span>
                </>
              ) : (
                <PanelLeftClose className="h-4 w-4" />
              )}
            </button>

            <div className="flex min-w-0 items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 sm:gap-2">
              <span className="hidden items-center gap-1.5 font-semibold text-slate-800 sm:inline-flex dark:text-slate-100">
                <Factory className="h-3.5 w-3.5 text-accent-600 dark:text-accent-400" />
                Pune-Unit-01
              </span>
              <span className="hidden text-slate-300 sm:inline dark:text-slate-700">/</span>
              <span className="truncate rounded-md bg-surface-subtle px-2 py-0.5 font-semibold text-slate-800 dark:text-slate-100">
                {activeNav?.label ?? 'Dashboard'}
              </span>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2.5">
            {/* Active User / Role Switcher */}
            <div className="flex items-center gap-1.5 rounded-lg border border-surface-border bg-surface-subtle px-2 py-1 shadow-sm transition focus-within:border-accent-500 focus-within:ring-2 focus-within:ring-accent-500/15 sm:px-2.5">
              <UserCheck className="h-3.5 w-3.5 shrink-0 text-accent-600 dark:text-accent-400" />
              <select
                aria-label="Switch Active User Role"
                value={currentUser.id}
                onChange={(e) => handleUserSwitch(e.target.value)}
                className="max-w-[115px] bg-transparent text-xs font-medium text-slate-800 focus:outline-none sm:max-w-none dark:text-slate-100"
              >
                {users
                  .filter((u) => u.active)
                  .map((u) => (
                    <option
                      key={u.id}
                      value={u.id}
                      className="bg-white text-slate-900 dark:bg-slate-900 dark:text-slate-100"
                    >
                      {u.name} ({u.role})
                    </option>
                  ))}
              </select>
              <span className="hidden lg:inline-flex">
                <StatusBadge value={currentUser.role} />
              </span>
            </div>

            {/* Theme Studio Switcher */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setThemeMenuOpen((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-surface-border bg-surface-panel px-2 py-1.5 text-xs font-medium text-slate-700 shadow-sm transition hover:border-accent-400 hover:bg-surface-subtle sm:px-2.5 dark:text-slate-200"
                title="Customize ERP Theme & Appearance"
              >
                <span
                  className="h-3 w-3 rounded-full ring-1 ring-inset ring-black/15"
                  style={{ backgroundColor: THEME_PALETTES[theme].swatchHex }}
                />
                <Palette className="hidden h-3.5 w-3.5 text-slate-400 sm:inline" />
                <span className="hidden md:inline">{theme}</span>
                <ChevronDown className="h-3 w-3 text-slate-400" />
              </button>

              {themeMenuOpen && (
                <>
                  <div
                    className="fixed inset-0 z-40"
                    onClick={() => setThemeMenuOpen(false)}
                  />
                  <div className="erp-popover absolute right-0 z-50 mt-2 w-64 rounded-xl border border-surface-border bg-surface-panel p-2">
                    {/* Appearance Mode Toggle */}
                    <div className="mb-2 border-b border-surface-border pb-2">
                      <p className="mb-1.5 px-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                        Appearance
                      </p>
                      <div className="grid grid-cols-2 gap-1 rounded-lg bg-surface-subtle p-1">
                        <button
                          type="button"
                          onClick={() => {
                            if (colorMode !== 'light') toggleColorMode();
                          }}
                          className={`flex items-center justify-center gap-1.5 rounded-md py-1.5 text-xs font-medium transition ${
                            colorMode === 'light'
                              ? 'bg-surface-panel text-slate-900 shadow-sm dark:text-slate-100'
                              : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
                          }`}
                        >
                          <Sun className="h-3.5 w-3.5 text-amber-500" />
                          Light
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (colorMode !== 'dark') toggleColorMode();
                          }}
                          className={`flex items-center justify-center gap-1.5 rounded-md py-1.5 text-xs font-medium transition ${
                            colorMode === 'dark'
                              ? 'bg-surface-panel text-slate-900 shadow-sm dark:text-slate-100'
                              : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
                          }`}
                        >
                          <Moon className="h-3.5 w-3.5 text-accent-500 dark:text-accent-300" />
                          Dark
                        </button>
                      </div>
                    </div>

                    {/* Theme Palettes */}
                    <p className="mb-1 px-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                      Workspace Palette
                    </p>
                    <div className="space-y-1">
                      {THEME_LIST.map((t) => {
                        const p = THEME_PALETTES[t];
                        const isSelected = theme === t;
                        return (
                          <button
                            key={t}
                            type="button"
                            onClick={() => {
                              setTheme(t);
                              setThemeMenuOpen(false);
                            }}
                            className={`flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left transition ${
                              isSelected
                                ? 'bg-accent-600 text-white shadow-sm'
                                : 'text-slate-700 hover:bg-surface-subtle dark:text-slate-200'
                            }`}
                          >
                            <span className="flex items-center gap-2.5">
                              <span
                                className={`h-4 w-4 rounded-full ring-2 ${
                                  isSelected ? 'ring-white/80' : 'ring-black/10'
                                }`}
                                style={{
                                  background: `linear-gradient(135deg, ${p.swatchHex} 60%, ${p.chart.secondary} 100%)`,
                                }}
                              />
                              <span className="leading-tight">
                                <span className="block text-xs font-semibold">{p.label}</span>
                                <span
                                  className={`block text-[10px] ${
                                    isSelected
                                      ? 'text-white/80'
                                      : 'text-slate-400 dark:text-slate-400'
                                  }`}
                                >
                                  {p.subtitle}
                                </span>
                              </span>
                            </span>
                            {isSelected && <Check className="h-3.5 w-3.5 text-white" />}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </>
              )}
            </div>

            {/* Quick Light / Dark Toggle */}
            <button
              type="button"
              onClick={toggleColorMode}
              className="rounded-lg border border-surface-border bg-surface-panel p-1.5 text-slate-600 transition hover:bg-surface-subtle hover:text-slate-900 dark:text-slate-300 dark:hover:text-slate-100"
              title={`Switch to ${colorMode === 'light' ? 'dark' : 'light'} mode`}
              aria-label="Toggle color mode"
            >
              {colorMode === 'light' ? (
                <Moon className="h-4 w-4" />
              ) : (
                <Sun className="h-4 w-4 text-amber-400" />
              )}
            </button>

            {/* Reset Seed Data */}
            <button
              type="button"
              onClick={() => setResetModalOpen(true)}
              className="rounded-lg border border-surface-border bg-surface-panel p-1.5 text-slate-500 transition hover:border-rose-200 hover:bg-rose-50/70 hover:text-rose-600 dark:text-slate-400 dark:hover:border-rose-800 dark:hover:bg-rose-950/40 dark:hover:text-rose-400"
              title="Reset demo data"
              aria-label="Reset demo data"
            >
              <RotateCcw className="h-4 w-4" />
            </button>
          </div>
        </header>

        {/* Mobile Quick Page Icon Strip (< 768px) */}
        <nav
          aria-label="Quick mobile navigation"
          className="flex items-center gap-1.5 overflow-x-auto border-b border-surface-border bg-surface-panel px-3 py-2 md:hidden"
        >
          {navItems.map((item) => (
            <NavLink
              key={item.key}
              to={item.to}
              end={item.to === '/'}
              className={({ isActive }) =>
                `inline-flex shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition ${
                  isActive
                    ? 'bg-accent-600 text-white shadow-sm'
                    : 'bg-surface-subtle text-slate-600 hover:text-slate-900 dark:text-slate-300'
                }`
              }
            >
              {item.icon}
              <span>{item.label}</span>
            </NavLink>
          ))}
        </nav>

        {/* Main Workspace */}
        <main className="mx-auto w-full max-w-[1600px] flex-1 p-3 sm:p-5 lg:p-6">
          {children}
        </main>
      </div>

      <Modal
        open={resetModalOpen}
        onClose={() => setResetModalOpen(false)}
        title="Reset ERP Seed Data"
        subtitle="Restore all orders, inventory balances, job cards, lab tests, and ledgers to initial factory state."
        size="sm"
      >
        <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
          This will overwrite current changes saved in <code className="font-mono">localStorage</code>{' '}
          with the built-in manufacturing dataset.
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={() => setResetModalOpen(false)}
            className="rounded-lg border border-surface-border px-3.5 py-2 text-xs font-medium text-slate-700 transition hover:bg-surface-subtle dark:text-slate-200"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => {
              resetDemoData();
              setResetModalOpen(false);
            }}
            className="rounded-lg bg-rose-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-rose-700"
          >
            Reset All Data
          </button>
        </div>
      </Modal>

      <ToastContainer />
    </div>
  );
};
