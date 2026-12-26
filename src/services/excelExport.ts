import * as XLSX from 'xlsx';

export interface ExcelColumn<T> {
  header: string;
  accessor: (row: T) => string | number;
}

export function exportReportToExcel<T>(
  filename: string,
  sheetName: string,
  rows: T[],
  columns: ExcelColumn<T>[]
): void {
  const data = rows.map((row) => {
    const obj: Record<string, string | number> = {};
    for (const col of columns) {
      obj[col.header] = col.accessor(row);
    }
    return obj;
  });

  const worksheet = XLSX.utils.json_to_sheet(data);
  const workbook = XLSX.utils.book_new();
  const safeSheetName = sheetName.slice(0, 31).replace(/[\\/*?:[\]]/g, '-');
  XLSX.utils.book_append_sheet(workbook, worksheet, safeSheetName || 'Report');

  // Auto-size columns reasonably
  const colWidths = columns.map((col) => {
    const maxLen = Math.max(
      col.header.length,
      ...rows.slice(0, 100).map((r) => String(col.accessor(r) ?? '').length)
    );
    return { wch: Math.min(Math.max(maxLen + 3, 12), 42) };
  });
  worksheet['!cols'] = colWidths;

  const cleanFile = filename.endsWith('.xlsx') ? filename : `${filename}.xlsx`;
  XLSX.writeFile(workbook, cleanFile);
}
