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
  ArrowUp,

  Server,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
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
  const { state, availableVersion } = status;
  const ready = state === 'downloaded';
  const offer = state === 'available';
  const busy = isDownloading || isPaused || isVerifying;
  const failed = state === 'offline' || state === 'error';
  const progress = Math.min(100, Math.max(0, status.progressPercent ?? 0));
  const total = status.total || status.fileSizeBytes;
  const labels = {
    idle: 'ตรวจสอบเวอร์ชันใหม่', checking: 'กำลังตรวจสอบเวอร์ชัน',
    available: 'มีเวอร์ชันใหม่', 'not-available': 'คุณใช้เวอร์ชันล่าสุดแล้ว',
    downloading: 'กำลังดาวน์โหลด', paused: 'หยุดดาวน์โหลดชั่วคราว',
    verifying: 'กำลังตรวจสอบไฟล์', downloaded: 'พร้อมติดตั้งแล้ว',
    error: 'อัปเดตไม่สำเร็จ', offline: 'ไม่มีการเชื่อมต่อ',
  };
  const Glyph = state === 'offline' ? WifiOff : failed ? AlertCircle :
    isChecking ? RefreshCw : isPaused ? Pause : isVerifying ? ShieldCheck :
    ready || state === 'not-available' ? CheckCircle2 : isDownloading ? Download : ArrowUp;
  const current = changelog.find(log => log.version === currentVer);
  const notes = (offer || ready || busy) && status.releaseNotes;
  const source = status.source === 'custom-server' ? 'เซิร์ฟเวอร์ที่กำหนดเอง' : 'GitHub Releases';
  return (
    <div className="update-center mx-auto max-w-6xl space-y-5">
      <section className="update-hero" data-state={state}>
        <div className="update-emblem" aria-hidden="true">
          <div key={state}><Glyph className={isChecking ? 'animate-spin' : ''} strokeWidth={1.8} /></div>
        </div>
        <div className="relative min-w-0 space-y-4">
          <div className="flex items-center gap-2 text-sm font-semibold">
            {schoolLogo && <img alt="" src={schoolLogo} className="h-7 w-7 rounded-lg bg-white object-contain" />}
            {about?.appName || 'Teacher Timetable'}
            <span className="rounded-full bg-white/15 px-3 py-1 font-mono text-xs">v{currentVer}</span>
          </div>
          <h1 role="status" className="break-words text-[clamp(22px,2.3vw,34px)] font-bold leading-snug">
            {labels[state]}{(offer || ready || busy) && availableVersion && ' v' + availableVersion}
          </h1>
          {failed && <p className="break-words text-sm">{status.message || 'ตรวจสอบอินเทอร์เน็ตแล้วลองอีกครั้ง'}</p>}
          {ready && <p className="text-sm">บันทึกงานก่อนติดตั้ง โปรแกรมจะปิดและเปิดใหม่อีกครั้ง</p>}
          {offer && <p className="text-sm">{[status.mandatory && 'จำเป็นต้องอัปเดต', status.availableBuild && 'Build ' + status.availableBuild,
            total && formatBytes(total), status.releaseDate].filter(Boolean).join(' • ')}</p>}
          {busy && !isVerifying && (
            <div role="progressbar" aria-label="ดาวน์โหลด" aria-valuenow={progress} className="space-y-2">
              <Progress value={progress} className="h-2 bg-white/20" indicatorClassName="bg-white" />
              <div className="flex flex-wrap justify-between gap-2 text-xs tabular-nums">
                <span>{Math.round(progress)}% · {formatBytes(status.transferred ?? 0)} / {total ? formatBytes(total) : '—'}</span>
                {isDownloading && !!status.bytesPerSecond && <span>{formatBytes(status.bytesPerSecond)}/s</span>}
              </div>
            </div>
          )}
          <div className="flex flex-wrap items-center gap-3">
            {offer || ready ? (
              dismissedUpdateCard ? <Button onClick={() => setDismissedUpdateCard(false)}>แสดงตัวเลือกอัปเดต</Button> :
              <>
                <Button onClick={ready ? handleInstall : handleDownload}>
                  {ready ? <RotateCw size={16}/> : <Download size={16}/>}
                  {ready ? 'ติดตั้งและเปิดใหม่' : 'ดาวน์โหลดอัปเดต'}
                </Button>
                {!status.mandatory && <button className="text-sm hover:underline" onClick={() => setDismissedUpdateCard(true)}>ไว้ทีหลัง</button>}
              </>
            ) : busy ? (
              status.canPauseResume && !isVerifying && <Button onClick={isPaused ? handleResume : handlePause}>
                {isPaused ? <Play size={16}/> : <Pause size={16}/>}{isPaused ? 'ดาวน์โหลดต่อ' : 'พักดาวน์โหลด'}
              </Button>
            ) : <Button disabled={isChecking} onClick={handleCheck}>
              <RefreshCw size={16}/>{isChecking ? 'กำลังตรวจสอบ…' : failed ? 'ลองอีกครั้ง' : 'ตรวจสอบอัปเดต'}
            </Button>}
          </div>
        </div>
      </section>
      <div className="update-details grid gap-5">
        <Card className="p-5">
          <h2 className="flex items-center gap-2 text-lg"><Sparkles size={19} className="text-[var(--ios-blue)]"/>
            มีอะไรใหม่ใน v{notes ? availableVersion : currentVer}
          </h2>
          {notes ? <p className="my-4 whitespace-pre-wrap break-words text-sm">{notes}</p> :
            <ul className="my-3 divide-y text-sm">
              {current?.changes.map((change,i) => <li className="flex items-start gap-3 py-3" key={i}>
                <CheckCircle2 size={16} className="mt-0.5 shrink-0 text-[var(--ios-blue)]"/>{change}
              </li>)}
              {!current && <li className="py-3">ยังไม่มีรายละเอียดเวอร์ชันนี้</li>}
            </ul>}
          <Button variant="secondary" onClick={() => setChangelogOpen(true)}><FileClock size={16}/>ประวัติทุกเวอร์ชัน</Button>
        </Card>
        <Card className="p-5">
          <h2 className="flex items-center gap-2 text-lg"><Server size={18} className="text-[var(--ios-blue)]"/>ข้อมูลโปรแกรม</h2>
          <dl className="mt-3 divide-y text-sm">
            {[['เวอร์ชันที่ใช้','v' + currentVer],['หมายเลขบิลด์',about?.buildNumber],['วันที่เผยแพร่',current?.release_date || about?.releaseDate],
              ['อัปเดตครั้งล่าสุด',about?.lastUpdateAt ? formatThaiDateTime(about.lastUpdateAt) : 'ติดตั้งครั้งแรก'],['แหล่งอัปเดต',source]
            ].map(([label,value]) => <div key={label} className="flex flex-wrap justify-between gap-2 py-3">
              <dt className="text-[var(--ios-label-2)]">{label}</dt><dd className="font-semibold">{value || '—'}</dd>
            </div>)}
          </dl>
        </Card>
      </div>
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
