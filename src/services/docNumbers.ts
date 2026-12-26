import { ErpDataState } from '../types/erp';

export type DocPrefix =
  | 'ORD'
  | 'KIT'
  | 'JC'
  | 'SFGP'
  | 'ACT'
  | 'JW'
  | 'CH'
  | 'FGR'
  | 'LAB'
  | 'DSP'
  | 'LED'
  | 'BOM'
  | 'ITM'
  | 'VND'
  | 'CUS'
  | 'TRN';

export function nextDocNumber(
  sequences: Record<string, number>,
  prefix: DocPrefix,
  year = new Date().getFullYear()
): { docNo: string; nextSequences: Record<string, number> } {
  const key = `${prefix}-${year}`;
  const current = sequences[key] ?? 0;
  const next = current + 1;
  return {
    docNo: `${prefix}-${year}-${String(next).padStart(4, '0')}`,
    nextSequences: {
      ...sequences,
      [key]: next,
    },
  };
}

export function isDuplicateOutwardChallan(
  state: ErpDataState,
  challan: string,
  excludeJobWorkId?: string
): boolean {
  const normalized = challan.trim().toLowerCase();
  if (!normalized) return false;
  return state.jobWorks.some(
    (jw) => jw.id !== excludeJobWorkId && jw.challan.trim().toLowerCase() === normalized
  );
}

export function isDuplicateVendorChallan(
  state: ErpDataState,
  vendorChallan: string,
  excludeReceiptId?: string
): boolean {
  const normalized = vendorChallan.trim().toLowerCase();
  if (!normalized) return false;
  return state.fgReceipts.some(
    (r) => r.id !== excludeReceiptId && r.vendorChallan.trim().toLowerCase() === normalized
  );
}
