import type { ElectronAPI, IpcResult } from '@/types/timetable';

export function getElectronAPI(): ElectronAPI {
  if (typeof window === 'undefined' || !window.electronAPI) {
    throw new Error('กรุณาเปิดใช้งานโปรแกรมผ่านแอปพลิเคชัน Teacher Timetable Desktop');
  }
  return window.electronAPI;
}

export async function unwrap<T>(promise: Promise<IpcResult<T>>): Promise<T> {
  const res = await promise;
  if (!res.success) {
    throw new Error(res.error || 'ดำเนินการไม่สำเร็จ');
  }
  return res.data as T;
}
