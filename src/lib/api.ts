import type { ConflictDetail, DesktopAPI, IpcResult } from '@/types/timetable';

export class ApiError extends Error {
  public readonly conflicts?: ConflictDetail[];

  constructor(message: string, conflicts?: ConflictDetail[]) {
    super(message);
    this.name = 'ApiError';
    this.conflicts = conflicts;
  }
}

export function getDesktopAPI(): DesktopAPI {
  if (typeof window === 'undefined' || !window.desktopAPI) {
    throw new Error('กรุณาเปิดใช้งานโปรแกรมผ่านแอปพลิเคชัน Teacher Timetable Desktop');
  }
  return window.desktopAPI;
}

export async function unwrap<T>(promise: Promise<IpcResult<T>>): Promise<T> {
  const res = await promise;
  if (!res.success) {
    throw new ApiError(res.error || 'ดำเนินการไม่สำเร็จ', res.conflicts);
  }
  return res.data as T;
}
