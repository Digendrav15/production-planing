export interface UploadedFilePayload {
  fileName: string;
  dataUrl?: string;
}

export function readUploadFile(file: File, maxBytes = 512 * 1024): Promise<UploadedFilePayload> {
  return new Promise((resolve) => {
    if (file.size > maxBytes) {
      resolve({ fileName: file.name });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      resolve({
        fileName: file.name,
        dataUrl: typeof reader.result === 'string' ? reader.result : undefined,
      });
    };
    reader.onerror = () => resolve({ fileName: file.name });
    reader.readAsDataURL(file);
  });
}
