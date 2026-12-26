import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { createSeedData } from '../data/seedData';
import { erpService, getActiveUser } from '../services/erpService';
import { defaultStorageAdapter } from '../services/storageAdapter';
import { applyThemeToDocument } from '../styles/themes';
import {
  ColorMode,
  ErpDataState,
  ThemeName,
  ToastMessage,
  UserAccount,
} from '../types/erp';

export interface MutationResult {
  ok: boolean;
  error?: string;
}

interface ErpStoreState {
  data: ErpDataState;
  theme: ThemeName;
  colorMode: ColorMode;
  sidebarCollapsed: boolean;
  toasts: ToastMessage[];

  // UI Actions
  setTheme: (theme: ThemeName) => void;
  setColorMode: (mode: ColorMode) => void;
  toggleColorMode: () => void;
  setSidebarCollapsed: (collapsed: boolean) => void;
  addToast: (toast: Omit<ToastMessage, 'id'>) => void;
  dismissToast: (id: string) => void;
  resetDemoData: () => void;

  // Helpers
  getCurrentUser: () => UserAccount;
  execute: (
    fn: (state: ErpDataState) => ErpDataState,
    successTitle?: string,
    successMessage?: string
  ) => MutationResult;
}

const LEGACY_ITEM_NAMES: Record<string, string> = {
  'SS 316L Round Bar (40mm)': 'Steel Bar',
  'EN24 Alloy Forging Billet (65mm)': 'Alloy Billet',
  'Aluminium 6061-T6 Extruded Block': 'Aluminium Block',
  'Free Cutting Brass Rod C36000': 'Brass Rod',
  'Viton Fluoroelastomer O-Ring Kit': 'O-Ring Seal',
  'PTFE Bearing Liner Sleeve': 'PTFE Sleeve',
  'Hydraulic Rotor Shaft (Rough Machined)': 'Rotor Shaft SFG',
  'Planetary Carrier Hub (Hobbed Blank)': 'Gear Hub SFG',
  'Precision Manifold Valve Body (Milled)': 'Valve Body SFG',
  'High-Pressure Coupling Flange (Forged/Turned)': 'Flange SFG',
  'Hydraulic Rotor Shaft (Hard Chromed & Ground)': 'Rotor Shaft FG',
  'Planetary Carrier Hub (Case Hardened & Lapped)': 'Gear Hub FG',
  'Precision Manifold Valve Block (Hard Anodized)': 'Valve Block FG',
  'High-Pressure Coupling Flange (ENP Coated)': 'Flange FG',
};

const shorten = (v: string) => LEGACY_ITEM_NAMES[v] ?? v;

function normalizeLegacyItemNames(data: ErpDataState): void {
  if (!data.items?.some((i) => i.name in LEGACY_ITEM_NAMES)) return;
  data.items.forEach((i) => {
    i.name = shorten(i.name);
  });
  data.boms.forEach((b) => {
    b.fgName = shorten(b.fgName);
    b.sfgName = shorten(b.sfgName);
    b.lines.forEach((l) => {
      l.rmName = shorten(l.rmName);
    });
  });
  data.orders.forEach((o) => {
    o.product = shorten(o.product);
  });
  data.rmStock.forEach((r) => {
    r.name = shorten(r.name);
  });
  data.kitting.forEach((k) => {
    k.materialName = shorten(k.materialName);
  });
  data.jobCards.forEach((jc) => {
    jc.sfgName = shorten(jc.sfgName);
  });
  data.sfgProduction.forEach((p) => {
    p.sfgName = shorten(p.sfgName);
    p.consumptionLines.forEach((c) => {
      c.rmName = shorten(c.rmName);
    });
  });
  data.actualSfg.forEach((a) => {
    a.sfgName = shorten(a.sfgName);
    a.rmLines.forEach((r) => {
      r.rmName = shorten(r.rmName);
    });
  });
  data.sfgStock.forEach((s) => {
    s.name = shorten(s.name);
  });
  data.jobWorks.forEach((jw) => {
    jw.fgName = shorten(jw.fgName);
  });
  data.fgReceipts.forEach((r) => {
    if (r.sfgName) r.sfgName = shorten(r.sfgName);
    r.fgName = shorten(r.fgName);
  });
  data.labTests.forEach((t) => {
    t.product = shorten(t.product);
  });
  data.fgStock.forEach((f) => {
    f.name = shorten(f.name);
  });
  data.salesDispatches.forEach((d) => {
    d.fgName = shorten(d.fgName);
  });
  data.stockLedger.forEach((l) => {
    l.itemName = shorten(l.itemName);
  });
}

export const useErpStore = create<ErpStoreState>()(
  persist(
    (set, get) => ({
      data: createSeedData(),
      theme: 'Teal',
      colorMode: 'light',
      sidebarCollapsed: false,
      toasts: [],

      setTheme: (theme) => {
        applyThemeToDocument(theme, get().colorMode);
        set({ theme });
      },

      setColorMode: (colorMode) => {
        applyThemeToDocument(get().theme, colorMode);
        set({ colorMode });
      },

      toggleColorMode: () => {
        const next: ColorMode = get().colorMode === 'light' ? 'dark' : 'light';
        applyThemeToDocument(get().theme, next);
        set({ colorMode: next });
      },

      setSidebarCollapsed: (sidebarCollapsed) => set({ sidebarCollapsed }),

      addToast: (toast) => {
        const id = `tst_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
        set((s) => ({ toasts: [...s.toasts, { ...toast, id }] }));
        if (typeof window !== 'undefined') {
          window.setTimeout(() => {
            get().dismissToast(id);
          }, 4200);
        }
      },

      dismissToast: (id) => {
        set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
      },

      resetDemoData: () => {
        const fresh = createSeedData();
        void defaultStorageAdapter.saveState(fresh);
        set({ data: fresh });
        get().addToast({
          type: 'info',
          title: 'Demo Data Reset',
          message: 'All manufacturing records restored to initial seed state.',
        });
      },

      getCurrentUser: () => getActiveUser(get().data),

      execute: (fn, successTitle, successMessage) => {
        try {
          const nextData = fn(get().data);
          void defaultStorageAdapter.saveState(nextData);
          set({ data: nextData });
          if (successTitle) {
            get().addToast({
              type: 'success',
              title: successTitle,
              message: successMessage,
            });
          }
          return { ok: true };
        } catch (err) {
          const error = err instanceof Error ? err.message : 'Unexpected ERP error.';
          get().addToast({
            type: 'error',
            title: 'Action Blocked',
            message: error,
          });
          return { ok: false, error };
        }
      },
    }),
    {
      name: 'varyaa_erp_store_v1',
      storage: createJSONStorage(() => localStorage),
      partialize: (state) => ({
        data: state.data,
        theme: state.theme,
        colorMode: state.colorMode,
        sidebarCollapsed: state.sidebarCollapsed,
      }),
      onRehydrateStorage: () => (state) => {
        if (state) {
          const seed = createSeedData();
          if (state.data && !Array.isArray(state.data.actualSfg)) {
            state.data.actualSfg = [];
          }
          if (state.data && !Array.isArray(state.data.customers)) {
            state.data.customers = seed.customers;
          }
          if (state.data && !Array.isArray(state.data.transporters)) {
            state.data.transporters = seed.transporters;
          }
          if (state.data) {
            normalizeLegacyItemNames(state.data);
          }
          applyThemeToDocument(state.theme, state.colorMode);
        }
      },
    }
  )
);

export { erpService };
