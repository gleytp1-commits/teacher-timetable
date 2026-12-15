'use client';

import React, { useState, useEffect, useCallback } from 'react';
import {
  DatabaseBackup,
  FolderOpen,
  RotateCcw,
  Download,
  Trash2,
  ShieldCheck,
  HardDrive,
} from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { getElectronAPI, unwrap } from '@/lib/api';
import { formatBytes, formatThaiDateTime } from '@/lib/utils';
import type { BackupFileInfo } from '@/types/timetable';

interface BackupRestoreModuleProps {
  dbPath: string;
  onRefreshAll: () => Promise<void>;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

export function BackupRestoreModule({ dbPath, onRefreshAll, onNotify }: BackupRestoreModuleProps) {
  const [backups, setBackups] = useState<BackupFileInfo[]>([]);
  const [busy, setBusy] = useState(false);

  const loadBackups = useCallback(async () => {
    try {
      const list = await unwrap(getElectronAPI().listBackups());
      setBackups(list);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    loadBackups();
  }, [loadBackups]);

  async function handleCreateBackup(customLocation = false) {
    setBusy(true);
    try {
      const created = await unwrap(
        getElectronAPI().createBackup({ customLocation, reason: customLocation ? 'custom' : 'manual' })
      );
      onNotify(`สำรองฐานข้อมูลสำเร็จ: ${created.fileName}`, 'success');
      await loadBackups();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'สำรองข้อมูลไม่สำเร็จ';
      if (!msg.includes('ยกเลิก')) onNotify(msg, 'error');
    } finally {
      setBusy(false);
    }
  }

  async function handleRestore(filePath?: string) {
    const confirmed = window.confirm(
      'ยืนยันการกู้คืนฐานข้อมูล?\nระบบจะสำรองฐานข้อมูลปัจจุบันไว้ให้อัตโนมัติก่อนทำการกู้คืน'
    );
    if (!confirmed) return;

    setBusy(true);
    try {
      await unwrap(getElectronAPI().restoreBackup(filePath));
      onNotify('กู้คืนฐานข้อมูลเรียบร้อยแล้ว ข้อมูลทั้งหมดถูกโหลดใหม่แล้ว', 'success');
      await loadBackups();
      await onRefreshAll();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'กู้คืนข้อมูลไม่สำเร็จ';
      if (!msg.includes('ยกเลิก')) onNotify(msg, 'error');
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteBackup(b: BackupFileInfo) {
    if (!window.confirm(`ยืนยันการลบไฟล์สำรอง ${b.fileName}?`)) return;
    try {
      await unwrap(getElectronAPI().deleteBackup(b.filePath));
      onNotify('ลบไฟล์สำรองเรียบร้อยแล้ว', 'success');
      await loadBackups();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'ลบไฟล์ไม่สำเร็จ', 'error');
    }
  }

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <HardDrive className="h-5 w-5 text-blue-600" />
            ตำแหน่งจัดเก็บฐานข้อมูล (SQLite Offline Database)
          </CardTitle>
          <CardDescription>
            ฐานข้อมูลถูกแยกออกจากโฟลเดอร์ติดตั้งโปรแกรม ข้อมูลจะไม่สูญหายเมื่อปิดเครื่องหรืออัปเดตเวอร์ชันใหม่
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-slate-50 p-3">
            <code className="break-all text-xs text-slate-700">{dbPath || 'กำลังโหลดตำแหน่งไฟล์...'}</code>
            <Button
              variant="outline"
              size="sm"
              onClick={() => getElectronAPI().openDataFolder()}
            >
              <FolderOpen className="h-4 w-4" />
              เปิดโฟลเดอร์ข้อมูล
            </Button>
          </div>

          <div className="flex flex-wrap gap-2">
            <Button onClick={() => handleCreateBackup(false)} disabled={busy}>
              <DatabaseBackup className="h-4 w-4" />
              สำรองข้อมูลทันที
            </Button>
            <Button variant="outline" onClick={() => handleCreateBackup(true)} disabled={busy}>
              <Download className="h-4 w-4" />
              ส่งออกไฟล์สำรอง (.db) ไปยังไดรฟ์อื่น / USB
            </Button>
            <Button variant="secondary" onClick={() => handleRestore(undefined)} disabled={busy}>
              <RotateCcw className="h-4 w-4" />
              กู้คืนจากไฟล์ (.db)...
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-emerald-600" />
            ประวัติไฟล์สำรองข้อมูล ({backups.length} ไฟล์)
          </CardTitle>
          <CardDescription>
            รวมไฟล์สำรองอัตโนมัติก่อนอัปเดตโปรแกรม (pre-update) และก่อนกู้คืนข้อมูล (pre-restore)
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b bg-slate-50 text-left text-xs font-semibold text-slate-600">
                  <th className="px-3 py-2.5">ชื่อไฟล์</th>
                  <th className="px-3 py-2.5">ประเภท</th>
                  <th className="px-3 py-2.5">ขนาด</th>
                  <th className="px-3 py-2.5">วันที่สร้าง</th>
                  <th className="px-3 py-2.5 text-right">จัดการ</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {backups.map((b) => (
                  <tr key={b.filePath} className="hover:bg-slate-50/70">
                    <td className="px-3 py-2.5 font-mono text-xs">{b.fileName}</td>
                    <td className="px-3 py-2.5">
                      <Badge
                        variant={
                          b.reason === 'pre-update'
                            ? 'warning'
                            : b.reason === 'pre-restore'
                              ? 'secondary'
                              : 'success'
                        }
                      >
                        {b.reason}
                      </Badge>
                    </td>
                    <td className="px-3 py-2.5 text-xs">{formatBytes(b.sizeBytes)}</td>
                    <td className="px-3 py-2.5 text-xs text-slate-600">{formatThaiDateTime(b.createdAt)}</td>
                    <td className="px-3 py-2.5 text-right">
                      <div className="inline-flex gap-1">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => handleRestore(b.filePath)}
                          disabled={busy}
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          กู้คืน
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="text-destructive hover:text-destructive"
                          onClick={() => handleDeleteBackup(b)}
                          disabled={busy}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
                {backups.length === 0 && (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-muted-foreground">
                      ยังไม่มีไฟล์สำรองข้อมูล กดปุ่ม &quot;สำรองข้อมูลทันที&quot; เพื่อสร้างจุดสำรองแรก
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
