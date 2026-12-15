'use client';

import React from 'react';
import {
  RefreshCw,
  Download,
  RotateCw,
  CheckCircle2,
  WifiOff,
  AlertCircle,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Progress } from '@/components/ui/progress';
import { getElectronAPI, unwrap } from '@/lib/api';
import { formatBytes } from '@/lib/utils';
import type { UpdateStatus } from '@/types/timetable';

interface UpdateModuleProps {
  status: UpdateStatus;
  appVersion: string;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

export function UpdateModule({ status, appVersion, onNotify }: UpdateModuleProps) {
  async function handleCheck() {
    try {
      await unwrap(getElectronAPI().checkForUpdates());
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'ไม่สามารถตรวจสอบอัปเดตได้', 'error');
    }
  }

  async function handleDownload() {
    try {
      await unwrap(getElectronAPI().downloadUpdate());
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'ไม่สามารถดาวน์โหลดอัปเดตได้', 'error');
    }
  }

  async function handleInstall() {
    try {
      await unwrap(getElectronAPI().installUpdateAndRestart());
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'ไม่สามารถติดตั้งอัปเดตได้', 'error');
    }
  }

  const isChecking = status.state === 'checking';
  const isDownloading = status.state === 'downloading';

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-4">
          <div>
            <CardTitle className="flex items-center gap-2">
              ตรวจสอบเวอร์ชันและอัปเดตออนไลน์
              <Badge variant="outline" className="font-mono">
                v{appVersion || status.currentVersion}
              </Badge>
            </CardTitle>
            <CardDescription>
              เชื่อมต่อ GitHub Releases ผ่าน electron-updater พร้อมระบบสำรองฐานข้อมูลอัตโนมัติก่อนติดตั้ง
            </CardDescription>
          </div>
          <Button onClick={handleCheck} disabled={isChecking || isDownloading}>
            <RefreshCw className={`h-4 w-4 ${isChecking ? 'animate-spin' : ''}`} />
            {isChecking ? 'กำลังตรวจสอบ...' : 'ตรวจสอบอัปเดต'}
          </Button>
        </CardHeader>
        <CardContent className="space-y-4">
          {/* Status Banner */}
          {status.state === 'offline' && (
            <div className="flex items-start gap-3 rounded-lg border border-amber-200 bg-amber-50 p-4 text-amber-900">
              <WifiOff className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
              <div className="text-sm">
                <p className="font-semibold">ไม่สามารถตรวจสอบอัปเดตได้ (โหมดออฟไลน์)</p>
                <p className="mt-0.5 text-xs text-amber-800">{status.message}</p>
              </div>
            </div>
          )}

          {status.state === 'error' && (
            <div className="flex items-start gap-3 rounded-lg border border-rose-200 bg-rose-50 p-4 text-rose-900">
              <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" />
              <div className="text-sm">
                <p className="font-semibold">เกิดข้อผิดพลาดในการตรวจสอบอัปเดต</p>
                <p className="mt-0.5 text-xs text-rose-800">{status.message}</p>
              </div>
            </div>
          )}

          {(status.state === 'not-available' || status.state === 'idle') && (
            <div className="flex items-start gap-3 rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-emerald-900">
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
              <div className="text-sm">
                <p className="font-semibold">เวอร์ชันปัจจุบัน: v{appVersion || status.currentVersion}</p>
                <p className="mt-0.5 text-xs text-emerald-800">
                  {status.message || 'กดปุ่ม "ตรวจสอบอัปเดต" เพื่อตรวจสอบเวอร์ชันใหม่จาก GitHub Releases'}
                </p>
              </div>
            </div>
          )}

          {status.state === 'available' && (
            <div className="space-y-4 rounded-xl border border-blue-200 bg-blue-50/60 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Sparkles className="h-5 w-5 text-blue-600" />
                  <h3 className="font-bold text-blue-950">พบเวอร์ชันใหม่ v{status.availableVersion}</h3>
                </div>
                <Button onClick={handleDownload}>
                  <Download className="h-4 w-4" />
                  ดาวน์โหลดอัปเดต
                </Button>
              </div>
              {status.releaseNotes && (
                <div className="rounded-lg border bg-white p-3 text-xs text-slate-700 whitespace-pre-wrap">
                  <p className="mb-1 font-semibold text-slate-900">รายละเอียดการอัปเดต:</p>
                  {status.releaseNotes}
                </div>
              )}
            </div>
          )}

          {status.state === 'downloading' && (
            <div className="space-y-3 rounded-xl border border-blue-200 bg-blue-50/40 p-4">
              <div className="flex items-center justify-between text-sm font-medium">
                <span>กำลังดาวน์โหลดเวอร์ชัน v{status.availableVersion}...</span>
                <span>{status.progressPercent ?? 0}%</span>
              </div>
              <Progress value={status.progressPercent ?? 0} />
              <div className="flex justify-between text-xs text-muted-foreground">
                <span>
                  {status.transferred ? formatBytes(status.transferred) : '0 B'} /{' '}
                  {status.total ? formatBytes(status.total) : '-'}
                </span>
                <span>{status.bytesPerSecond ? `${formatBytes(status.bytesPerSecond)}/s` : ''}</span>
              </div>
            </div>
          )}

          {status.state === 'downloaded' && (
            <div className="space-y-3 rounded-xl border border-emerald-300 bg-emerald-50 p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="font-bold text-emerald-950">
                    ดาวน์โหลดเวอร์ชัน v{status.availableVersion} เสร็จสมบูรณ์!
                  </h3>
                  <p className="text-xs text-emerald-800">
                    ระบบจะสำรองฐานข้อมูล SQLite อัตโนมัติก่อนเริ่มติดตั้ง ข้อมูลผู้ใช้ทั้งหมดจะไม่ถูกลบ
                  </p>
                </div>
                <Button onClick={handleInstall} className="bg-emerald-600 hover:bg-emerald-700">
                  <RotateCw className="h-4 w-4" />
                  Install and Restart
                </Button>
              </div>
            </div>
          )}

          {/* Safety guarantee box */}
          <div className="flex items-start gap-3 rounded-lg border bg-slate-50 p-3 text-xs text-slate-600">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-blue-600" />
            <ul className="list-disc space-y-1 pl-4">
              <li>ตรวจสอบความถูกต้องของไฟล์อัปเดต (SHA-512 Verification) โดย electron-updater</li>
              <li>สำรองฐานข้อมูล SQLite ในโฟลเดอร์ userData/backups อัตโนมัติทุกครั้งก่อนติดตั้งอัปเดต</li>
              <li>เมื่อไม่มีอินเทอร์เน็ต โปรแกรมจะทำงานได้ครบทุกฟังก์ชันหลักโดยไม่ค้างหรือหยุดทำงาน</li>
            </ul>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
