import { ErpDataState } from '../types/erp';

/**
 * Abstract storage adapter so localStorage can be cleanly swapped
 * for a REST API + relational database backend in production.
 */
export interface ErpStorageAdapter {
  loadState(): Promise<ErpDataState | null>;
  saveState(state: ErpDataState): Promise<void>;
  clearState(): Promise<void>;
}

const STORAGE_KEY = 'varyaa_erp_data_v1';

export class LocalStorageErpAdapter implements ErpStorageAdapter {
  async loadState(): Promise<ErpDataState | null> {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      return JSON.parse(raw) as ErpDataState;
    } catch {
      return null;
    }
  }

  async saveState(state: ErpDataState): Promise<void> {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  }

  async clearState(): Promise<void> {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.removeItem(STORAGE_KEY);
  }
}

/**
 * Placeholder REST API adapter illustrating drop-in replacement for localStorage.
 */
export class RestApiErpAdapter implements ErpStorageAdapter {
  constructor(private readonly baseUrl: string) {}

  async loadState(): Promise<ErpDataState | null> {
    const res = await fetch(`${this.baseUrl}/erp/state`);
    if (!res.ok) throw new Error(`Failed to fetch ERP state: ${res.status}`);
    return (await res.json()) as ErpDataState;
  }

  async saveState(state: ErpDataState): Promise<void> {
    const res = await fetch(`${this.baseUrl}/erp/state`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(state),
    });
    if (!res.ok) throw new Error(`Failed to persist ERP state: ${res.status}`);
  }

  async clearState(): Promise<void> {
    await fetch(`${this.baseUrl}/erp/state`, { method: 'DELETE' });
  }
}

export const defaultStorageAdapter: ErpStorageAdapter = new LocalStorageErpAdapter();
