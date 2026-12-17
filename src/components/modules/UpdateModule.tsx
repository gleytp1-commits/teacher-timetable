'use client';

import React, { useEffect, useState, useCallback } from 'react';
import {
  RefreshCw,
  Download,
  RotateCw,
  CheckCircle2,
  WifiOff,
  AlertCircle,
  ShieldCheck,
  Sparkles,
  Pause,
  Play,
  FileClock,
  GraduationCap,
  Clock,
  Server,
} from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Progress } from '@/components/ui/progress';
import { Dialog } from '@/components/ui/dialog';
import { getElectronAPI, unwrap } from '@/lib/api';
import { formatBytes, formatThaiDateTime } from '@/lib/utils';
import type { AboutProgramInfo, ChangelogEntry, UpdateStatus } from '@/types/timetable';

interface UpdateModuleProps {
  status: UpdateStatus;
  appVersion: string;
  schoolLogo?: string;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

export function UpdateModule({ status, appVersion, schoolLogo, onNotify }: UpdateModuleProps) {
  const [about, setAbout] = useState<AboutProgramInfo | null>(null);
  const [changelog, setChangelog] = useState<ChangelogEntry[]>([]);
  const [changelogOpen, setChangelogOpen] = useState(false);
  const [dismissedUpdateCard, setDismissedUpdateCard] = useState(false);

  const loadMeta = useCallback(async () => {
    try {
      const api = getElectronAPI();
      const [info, log] = await Promise.all([unwrap(api.getAboutInfo()), unwrap(api.getChangelog())]);
      setAbout(info);
      setChangelog(log);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    loadMeta();
  }, [loadMeta, status.state, status.availableVersion]);

  useEffect(() => {
    if (status.state === 'available' || status.state === 'downloading' || status.state === 'downloaded') {
      setDismissedUpdateCard(false);
    }
  }, [status.state]);

  async function handleCheck() {
    setDismissedUpdateCard(false);
    try {
      await unwrap(getElectronAPI().checkForUpdates());
      await loadMeta();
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

  async function handlePause() {
    try {
      await unwrap(getElectronAPI().pauseUpdateDownload());
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'ไม่สามารถหยุดชั่วคราวได้', 'error');
    }
  }

  async function handleResume() {
    try {
      await unwrap(getElectronAPI().resumeUpdateDownload());
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'ไม่สามารถดาวน์โหลดต่อได้', 'error');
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
  const isPaused = status.state === 'paused';
  const isVerifying = status.state === 'verifying';
  const currentVer = appVersion || about?.currentVersion || status.currentVersion;
  const latestVer = status.availableVersion || about?.latestVersion || currentVer;

  return (
    <div className="space-y-4">
      {/* ABOUT PROGRAM & VERSION MANAGEMENT */}
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            {schoolLogo ? (
              <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-2xl border bg-white p-1.5 shadow-xs">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={schoolLogo} alt="App Logo" className="h-full w-full object-contain" />
              </div>
            ) : (
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-blue-600 text-white shadow-sm">
                <GraduationCap className="h-7 w-7" />
              </div>
            )}
            <div>
              <CardTitle className="flex flex-wrap items-center gap-2 text-lg">
                {about?.appName || 'Teacher Timetable'}
                <Badge variant="outline" className="font-mono">
                  v{currentVer}
                </Badge>
                {about?.buildNumber && (
                  <Badge variant="secondary" className="font-mono text-[11px]">
                    Build {about.buildNumber}
                  </Badge>
                )}
              </CardTitle>
              <CardDescription className="mt-0.5">
                ระบบอัปเดตอัตโนมัติแบบ In-place (ไม่ต้องถอนการติดตั้ง ไม่ต้องเรียก Setup ใหม่ ข้อมูลเดิมไม่สูญหาย)
              </CardDescription>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" onClick={() => setChangelogOpen(true)}>
              <FileClock className="h-4 w-4" />
              View Changelog
            </Button>
            <Button onClick={handleCheck} disabled={isChecking || isDownloading || isVerifying}>
              <RefreshCw className={`h-4 w-4 ${isChecking ? 'animate-spin' : ''}`} />
              {isChecking ? 'กำลังตรวจสอบ...' : 'Check for Updates'}
            </Button>
          </div>
        </CardHeader>

        <CardContent className="space-y-4">
          {/* Version Info Grid (Section 5: About Program) */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            <div className="rounded-xl border bg-slate-50/70 p-3">
              <p className="text-[11px] text-muted-foreground">Application Name</p>
              <p className="mt-0.5 truncate text-xs font-bold text-slate-900">
                {about?.appName || 'Teacher Timetable'}
              </p>
            </div>
            <div className="rounded-xl border bg-slate-50/70 p-3">
              <p className="text-[11px] text-muted-foreground">Current Version</p>
              <p className="mt-0.5 font-mono text-xs font-bold text-blue-700">v{currentVer}</p>
            </div>
            <div className="rounded-xl border bg-slate-50/70 p-3">
              <p className="text-[11px] text-muted-foreground">Latest Version</p>
              <p className="mt-0.5 font-mono text-xs font-bold text-emerald-700">v{latestVer}</p>
            </div>
            <div className="rounded-xl border bg-slate-50/70 p-3">
              <p className="text-[11px] text-muted-foreground">Build Number</p>
              <p className="mt-0.5 font-mono text-xs font-bold text-slate-900">
                #{about?.buildNumber || 105}
              </p>
            </div>
            <div className="rounded-xl border bg-slate-50/70 p-3">
              <p className="text-[11px] text-muted-foreground">Release Date</p>
              <p className="mt-0.5 text-xs font-semibold text-slate-800">{about?.releaseDate || '2026-12-17'}</p>
            </div>
            <div className="rounded-xl border bg-slate-50/70 p-3">
              <p className="text-[11px] text-muted-foreground">Last Update</p>
              <p className="mt-0.5 truncate text-xs font-semibold text-slate-800">
                {about?.lastUpdateAt ? formatThaiDateTime(about.lastUpdateAt) : 'ติดตั้งเริ่มต้น'}
              </p>
            </div>
          </div>

          {/* Update Source Indicator */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-white px-3.5 py-2 text-xs text-slate-600">
            <span className="flex items-center gap-1.5">
              <Server className="h-3.5 w-3.5 text-blue-600" />
              แหล่งอัปเดต:{' '}
              <strong>
                {about?.updateServerUrl ? `Custom HTTPS Server (${about.updateServerUrl})` : 'GitHub Releases (HTTPS)'}
              </strong>
            </span>
            <span className="flex items-center gap-1.5">
              <Clock className="h-3.5 w-3.5 text-slate-400" />
              สถานะ: <strong>{status.message || 'พร้อมตรวจสอบอัปเดต'}</strong>
            </span>
          </div>

          {/* Status Banners */}
          {status.state === 'offline' && (
            <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-amber-900">
              <WifiOff className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
              <div className="text-sm">
                <p className="font-semibold">ไม่สามารถตรวจสอบอัปเดตได้ (โหมดออฟไลน์)</p>
                <p className="mt-0.5 text-xs text-amber-800">{status.message}</p>
              </div>
            </div>
          )}

          {status.state === 'error' && (
            <div className="flex items-start gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 text-rose-900">
              <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" />
              <div className="text-sm">
                <p className="font-semibold">เกิดข้อผิดพลาดในการอัปเดต</p>
                <p className="mt-0.5 text-xs text-rose-800">{status.message}</p>
              </div>
            </div>
          )}

          {(status.state === 'not-available' || status.state === 'idle') && (
            <div className="flex items-start gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-emerald-900">
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
              <div className="text-sm">
                <p className="font-semibold">เวอร์ชันปัจจุบัน: v{currentVer}</p>
                <p className="mt-0.5 text-xs text-emerald-800">
                  {status.message || 'กดปุ่ม "Check for Updates" เพื่อตรวจสอบเวอร์ชันใหม่'}
                </p>
              </div>
            </div>
          )}

          {/* Modern Update Available Panel (Update Now / Later) */}
          {status.state === 'available' && !dismissedUpdateCard && (
            <div className="space-y-4 rounded-2xl border border-blue-200 bg-gradient-to-br from-blue-50/90 to-indigo-50/50 p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-600 text-white shadow-sm">
                    <Sparkles className="h-5 w-5" />
                  </div>
                  <div>
                    <h3 className="text-base font-bold text-blue-950">
                      พบเวอร์ชันใหม่ v{status.availableVersion}
                      {status.availableBuild ? ` (Build ${status.availableBuild})` : ''}
                    </h3>
                    <p className="text-xs text-blue-800">
                      เวอร์ชันปัจจุบัน v{currentVer} → เวอร์ชันใหม่ v{status.availableVersion}
                      {status.fileSizeBytes ? ` • ขนาดไฟล์ ${formatBytes(status.fileSizeBytes)}` : ''}
                      {status.releaseDate ? ` • เผยแพร่ ${status.releaseDate}` : ''}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  {!status.mandatory && (
                    <Button variant="outline" size="sm" onClick={() => setDismissedUpdateCard(true)}>
                      Later
                    </Button>
                  )}
                  <Button size="sm" onClick={handleDownload} className="bg-blue-600 hover:bg-blue-700">
                    <Download className="h-4 w-4" />
                    Update Now
                  </Button>
                </div>
              </div>

              {status.releaseNotes && (
                <div className="rounded-xl border bg-white p-3.5 text-xs text-slate-700 whitespace-pre-wrap">
                  <p className="mb-1.5 font-semibold text-slate-900">รายละเอียดการเปลี่ยนแปลง (Changelog):</p>
                  {status.releaseNotes}
                </div>
              )}
            </div>
          )}

          {/* Downloading / Paused / Verifying Panel */}
          {(isDownloading || isPaused || isVerifying) && (
            <div className="space-y-3 rounded-2xl border border-blue-200 bg-blue-50/50 p-5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-sm font-semibold">
                <span>
                  {isVerifying
                    ? 'กำลังตรวจสอบความสมบูรณ์ของไฟล์ (SHA-256 & Digital Signature)...'
                    : isPaused
                      ? `หยุดดาวน์โหลดชั่วคราว (v${status.availableVersion})`
                      : `กำลังดาวน์โหลดเวอร์ชัน v${status.availableVersion}...`}
                </span>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-blue-700">{status.progressPercent ?? 0}%</span>
                  {status.canPauseResume && isDownloading && (
                    <Button variant="outline" size="sm" className="h-7 text-xs" onClick={handlePause}>
                      <Pause className="h-3.5 w-3.5" />
                      Pause
                    </Button>
                  )}
                  {status.canPauseResume && isPaused && (
                    <Button size="sm" className="h-7 bg-blue-600 text-xs hover:bg-blue-700" onClick={handleResume}>
                      <Play className="h-3.5 w-3.5" />
                      Resume
                    </Button>
                  )}
                </div>
              </div>
              <Progress value={status.progressPercent ?? 0} className="h-2.5" />
              <div className="flex justify-between text-xs text-muted-foreground">
                <span>
                  {status.transferred ? formatBytes(status.transferred) : '0 B'} /{' '}
                  {status.total ? formatBytes(status.total) : status.fileSizeBytes ? formatBytes(status.fileSizeBytes) : '-'}
                </span>
                <span>{status.bytesPerSecond && isDownloading ? `${formatBytes(status.bytesPerSecond)}/s` : ''}</span>
              </div>
            </div>
          )}

          {/* Downloaded & Ready for In-Place Install */}
          {status.state === 'downloaded' && (
            <div className="space-y-3 rounded-2xl border border-emerald-300 bg-emerald-50 p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-base font-bold text-emerald-950">
                    ดาวน์โหลดและตรวจสอบความถูกต้องของ v{status.availableVersion} เสร็จสมบูรณ์!
                  </h3>
                  <p className="mt-0.5 text-xs text-emerald-800">
                    ระบบจะสำรองฐานข้อมูล SQLite อัตโนมัติ, อัปเดตไฟล์แบบ In-place (มี Rollback หากล้มเหลว) และเปิดโปรแกรมใหม่ทันที
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Button variant="outline" size="sm" onClick={() => setDismissedUpdateCard(true)}>
                    Later
                  </Button>
                  <Button onClick={handleInstall} className="bg-emerald-600 hover:bg-emerald-700">
                    <RotateCw className="h-4 w-4" />
                    Update Now &amp; Restart
                  </Button>
                </div>
              </div>
            </div>
          )}

          {/* Security & Reliability Guarantees */}
          <div className="flex items-start gap-3 rounded-xl border bg-slate-50 p-3.5 text-xs text-slate-600">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-blue-600" />
            <ul className="list-disc space-y-1 pl-4">
              <li>เชื่อมต่อผ่าน HTTPS และตรวจสอบความสมบูรณ์ด้วย SHA-256 / Digital Signature ทุกครั้งก่อนติดตั้ง</li>
              <li>ไม่เขียนทับไฟล์ขณะโปรแกรมทำงาน ปิดโปรแกรมอย่างปลอดภัยก่อนอัปเดตเฉพาะไฟล์ที่เปลี่ยนแปลง</li>
              <li>สำรองฐานข้อมูลและไฟล์ระบบอัตโนมัติ พร้อมระบบ Rollback กลับเวอร์ชันเดิมทันทีหากอัปเดตล้มเหลว</li>
              <li>แยกไฟล์โปรแกรม ฐานข้อมูล (data/) และไฟล์ตั้งค่า (config/) ออกจากกัน ข้อมูลผู้ใช้ไม่สูญหาย</li>
            </ul>
          </div>
        </CardContent>
      </Card>

      {/* Changelog Modal */}
      <Dialog open={changelogOpen} onOpenChange={setChangelogOpen} title="ประวัติการอัปเดต (Changelog)">
        <div className="max-h-[420px] space-y-4 overflow-y-auto pr-1">
          {changelog.map((entry) => (
            <div key={entry.version} className="rounded-xl border bg-slate-50/70 p-3.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Badge variant="default" className="font-mono">
                    v{entry.version}
                  </Badge>
                  {entry.build && (
                    <span className="font-mono text-[11px] text-muted-foreground">Build {entry.build}</span>
                  )}
                </div>
                <span className="text-xs text-muted-foreground">{entry.release_date}</span>
              </div>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-xs text-slate-700">
                {entry.changes.map((c, idx) => (
                  <li key={idx}>{c}</li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </Dialog>
    </div>
  );
}
