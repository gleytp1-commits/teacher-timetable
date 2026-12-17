import crypto from 'crypto';
import fs from 'fs';
import http from 'http';
import https from 'https';
import path from 'path';
import JSZip from 'jszip';

export interface ServerVersionMetadata {
  version: string;
  build: number;
  download_url: string;
  patch_url?: string;
  mandatory?: boolean;
  release_date: string;
  size_bytes?: number;
  sha256?: string;
  signature?: string;
  public_key_pem?: string;
  changelog?: string;
}

export interface ChangelogEntry {
  version: string;
  build?: number;
  release_date: string;
  changes: string[];
}

export interface UpdateManifest {
  version: string;
  files: Record<string, string>; // relativePath -> sha256
}

export interface DownloadProgress {
  transferred: number;
  total: number;
  percent: number;
  bytesPerSecond: number;
}

export function compareSemver(a: string, b: string): number {
  const pa = a.replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  const pb = b.replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length, 3); i++) {
    const va = pa[i] || 0;
    const vb = pb[i] || 0;
    if (va > vb) return 1;
    if (va < vb) return -1;
  }
  return 0;
}

export function validateTrustedUpdateUrl(rawUrl: string, allowLocalhost = false): URL {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error('URL ของ Update Server ไม่ถูกต้อง');
  }
  const isLocal = parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost';
  if (parsed.protocol === 'https:') {
    return parsed;
  }
  if (allowLocalhost && isLocal && parsed.protocol === 'http:') {
    return parsed;
  }
  throw new Error('เพื่อความปลอดภัย Update Server ต้องใช้โปรโตคอล HTTPS เท่านั้น');
}

export function computeBufferSha256(buf: Buffer): string {
  return crypto.createHash('sha256').update(buf).digest('hex').toLowerCase();
}

export function computeFileSha256(filePath: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256');
    const stream = fs.createReadStream(filePath);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('end', () => resolve(hash.digest('hex').toLowerCase()));
    stream.on('error', reject);
  });
}

export function verifyFileDigitalSignature(
  filePath: string,
  signatureBase64: string,
  publicKeyPem: string
): boolean {
  try {
    const data = fs.readFileSync(filePath);
    const sigBuf = Buffer.from(signatureBase64.trim(), 'base64');
    // Try RSA-SHA256 first, then Ed25519 (null algorithm)
    try {
      if (crypto.verify('sha256', data, publicKeyPem, sigBuf)) return true;
    } catch {
      // fall through
    }
    return crypto.verify(null, data, publicKeyPem, sigBuf);
  } catch {
    return false;
  }
}

export function fetchJsonFromUrl<T>(rawUrl: string, allowLocalhost = false): Promise<T> {
  const url = validateTrustedUpdateUrl(rawUrl, allowLocalhost);
  const client = url.protocol === 'https:' ? https : http;
  return new Promise((resolve, reject) => {
    const req = client.get(
      url,
      {
        timeout: 15000,
        headers: { 'User-Agent': 'TeacherTimetable-Updater/1.0' },
      },
      (res) => {
        if (res.statusCode && res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
          fetchJsonFromUrl<T>(res.headers.location, allowLocalhost).then(resolve, reject);
          return;
        }
        if (res.statusCode !== 200) {
          reject(new Error(`เซิร์ฟเวอร์ตอบกลับสถานะ HTTP ${res.statusCode}`));
          res.resume();
          return;
        }
        let body = '';
        res.setEncoding('utf8');
        res.on('data', (chunk) => (body += chunk));
        res.on('end', () => {
          try {
            resolve(JSON.parse(body) as T);
          } catch (err) {
            reject(new Error(`ไม่สามารถอ่านข้อมูล JSON จาก Update Server ได้: ${(err as Error).message}`));
          }
        });
      }
    );
    req.on('timeout', () => {
      req.destroy(new Error('หมดเวลาเชื่อมต่อ Update Server'));
    });
    req.on('error', reject);
  });
}

export async function fetchUpdateServerBundle(
  serverBaseUrl: string,
  allowLocalhost = false
): Promise<{
  versionInfo: ServerVersionMetadata;
  changelog: ChangelogEntry[];
  manifest: UpdateManifest | null;
}> {
  const base = serverBaseUrl.replace(/\/+$/, '');
  validateTrustedUpdateUrl(base, allowLocalhost);

  const versionInfo = await fetchJsonFromUrl<ServerVersionMetadata>(`${base}/version.json`, allowLocalhost);
  if (!versionInfo.version || !versionInfo.download_url) {
    throw new Error('ไฟล์ version.json จาก Update Server ไม่ครบถ้วน');
  }
  validateTrustedUpdateUrl(versionInfo.download_url, allowLocalhost);

  let changelog: ChangelogEntry[] = [];
  try {
    const rawLog = await fetchJsonFromUrl<ChangelogEntry[] | { releases?: ChangelogEntry[] }>(
      `${base}/changelog.json`,
      allowLocalhost
    );
    changelog = Array.isArray(rawLog) ? rawLog : Array.isArray(rawLog?.releases) ? rawLog.releases : [];
  } catch {
    changelog = [];
  }

  let manifest: UpdateManifest | null = null;
  try {
    manifest = await fetchJsonFromUrl<UpdateManifest>(`${base}/manifest.json`, allowLocalhost);
  } catch {
    manifest = null;
  }

  return { versionInfo, changelog, manifest };
}

/**
 * Resumable HTTPS downloader supporting Pause / Resume via HTTP Range headers.
 */
export class ResumableFileDownloader {
  private req: http.ClientRequest | null = null;
  private outStream: fs.WriteStream | null = null;
  private paused = false;
  private cancelled = false;

  public pause(): void {
    this.paused = true;
    try {
      this.req?.destroy();
    } catch {
      // ignore
    }
    try {
      this.outStream?.end();
    } catch {
      // ignore
    }
  }

  public cancel(): void {
    this.cancelled = true;
    this.pause();
  }

  public download(
    rawUrl: string,
    destPath: string,
    onProgress: (p: DownloadProgress) => void,
    allowLocalhost = false
  ): Promise<{ filePath: string; status: 'completed' | 'paused' | 'cancelled' }> {
    this.paused = false;
    this.cancelled = false;
    const url = validateTrustedUpdateUrl(rawUrl, allowLocalhost);
    const client = url.protocol === 'https:' ? https : http;
    fs.mkdirSync(path.dirname(destPath), { recursive: true });

    const existingBytes = fs.existsSync(destPath) ? fs.statSync(destPath).size : 0;

    return new Promise((resolve, reject) => {
      const headers: Record<string, string> = {
        'User-Agent': 'TeacherTimetable-Updater/1.0',
      };
      if (existingBytes > 0) {
        headers.Range = `bytes=${existingBytes}-`;
      }

      const req = client.get(url, { headers, timeout: 30000 }, (res) => {
        if (res.statusCode && res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
          this.download(res.headers.location, destPath, onProgress, allowLocalhost).then(resolve, reject);
          return;
        }

        const isResume = res.statusCode === 206;
        if (res.statusCode !== 200 && res.statusCode !== 206) {
          reject(new Error(`ดาวน์โหลดไม่สำเร็จ (HTTP ${res.statusCode})`));
          res.resume();
          return;
        }

        const startOffset = isResume ? existingBytes : 0;
        const contentLen = Number(res.headers['content-length'] || 0);
        const total = contentLen > 0 ? startOffset + contentLen : 0;
        let transferred = startOffset;
        const startedAt = Date.now();
        let lastEmit = 0;

        const outStream = fs.createWriteStream(destPath, { flags: isResume ? 'a' : 'w' });
        this.outStream = outStream;

        res.on('data', (chunk: Buffer) => {
          transferred += chunk.length;
          const now = Date.now();
          if (now - lastEmit >= 120 || (total > 0 && transferred >= total)) {
            lastEmit = now;
            const elapsedSec = Math.max(0.1, (now - startedAt) / 1000);
            onProgress({
              transferred,
              total,
              percent: total > 0 ? Math.min(100, Math.round((transferred / total) * 100)) : 0,
              bytesPerSecond: Math.round((transferred - startOffset) / elapsedSec),
            });
          }
        });

        res.pipe(outStream);

        outStream.on('finish', () => {
          this.req = null;
          this.outStream = null;
          if (this.cancelled) {
            resolve({ filePath: destPath, status: 'cancelled' });
          } else if (this.paused) {
            resolve({ filePath: destPath, status: 'paused' });
          } else {
            resolve({ filePath: destPath, status: 'completed' });
          }
        });

        outStream.on('error', (err) => {
          if (this.paused || this.cancelled) {
            resolve({ filePath: destPath, status: this.cancelled ? 'cancelled' : 'paused' });
            return;
          }
          reject(err);
        });
      });

      this.req = req;
      req.on('error', (err) => {
        if (this.paused || this.cancelled) {
          resolve({ filePath: destPath, status: this.cancelled ? 'cancelled' : 'paused' });
          return;
        }
        reject(err);
      });
    });
  }
}

export interface InPlaceApplyResult {
  updatedFiles: string[];
  skippedUnchangedFiles: string[];
  backupDir: string;
  rolledBack: boolean;
  error?: string;
}

/**
 * Applies an in-place ZIP update to targetDir:
 * 1. Verifies SHA-256 (and optional digital signature) of the ZIP package.
 * 2. Extracts only changed files (diffing SHA-256 against existing files).
 * 3. Backs up every existing file before overwriting.
 * 4. If ANY error occurs (disk/permission/integrity), automatically rolls back all changes!
 */
export async function applyInPlaceZipUpdate(params: {
  zipPath: string;
  targetDir: string;
  backupDir: string;
  expectedSha256?: string;
  signatureBase64?: string;
  publicKeyPem?: string;
  simulateFailureAfterFiles?: number; // for automated rollback testing
}): Promise<InPlaceApplyResult> {
  const { zipPath, targetDir, backupDir, expectedSha256, signatureBase64, publicKeyPem } = params;

  if (!fs.existsSync(zipPath)) {
    throw new Error('ไม่พบไฟล์แพ็กเกจอัปเดต');
  }

  // 1. Verify SHA-256 hash
  if (expectedSha256) {
    const actualHash = await computeFileSha256(zipPath);
    if (actualHash !== expectedSha256.trim().toLowerCase()) {
      throw new Error(`ไฟล์อัปเดตเสียหายหรือไม่สมบูรณ์ (SHA-256 ไม่ตรงกัน: คาดหวัง ${expectedSha256.slice(0, 12)}... แต่ได้ ${actualHash.slice(0, 12)}...)`);
    }
  }

  // 2. Verify Digital Signature if provided
  if (signatureBase64 && publicKeyPem) {
    const ok = verifyFileDigitalSignature(zipPath, signatureBase64, publicKeyPem);
    if (!ok) {
      throw new Error('ลายเซ็นดิจิทัล (Digital Signature) ของไฟล์อัปเดตไม่ถูกต้อง ปฏิเสธการติดตั้ง');
    }
  }

  const zipBuf = fs.readFileSync(zipPath);
  const zip = await JSZip.loadAsync(zipBuf);

  fs.mkdirSync(targetDir, { recursive: true });
  fs.mkdirSync(backupDir, { recursive: true });

  const backedUpFiles: { relPath: string; existed: boolean }[] = [];
  const updatedFiles: string[] = [];
  const skippedUnchangedFiles: string[] = [];

  try {
    const entries = Object.values(zip.files).filter((f) => !f.dir);
    let writtenCount = 0;

    for (const entry of entries) {
      // Prevent zip-slip path traversal
      const safeRel = path.normalize(entry.name).replace(/^(\.\.[/\\])+/, '');
      const destPath = path.resolve(targetDir, safeRel);
      if (!destPath.startsWith(path.resolve(targetDir))) {
        throw new Error(`พบเส้นทางไฟล์ไม่ปลอดภัยในแพ็กเกจอัปเดต: ${entry.name}`);
      }

      const newContent = await entry.async('nodebuffer');
      const newHash = computeBufferSha256(newContent);

      // Delta check: skip unchanged files!
      if (fs.existsSync(destPath)) {
        const existingHash = computeBufferSha256(fs.readFileSync(destPath));
        if (existingHash === newHash) {
          skippedUnchangedFiles.push(safeRel);
          continue;
        }
      }

      // Backup existing file before overwriting
      const existed = fs.existsSync(destPath);
      if (existed) {
        const bkpDest = path.join(backupDir, safeRel);
        fs.mkdirSync(path.dirname(bkpDest), { recursive: true });
        fs.copyFileSync(destPath, bkpDest);
      }
      backedUpFiles.push({ relPath: safeRel, existed });

      // Simulate failure if requested (for rollback verification tests)
      if (
        typeof params.simulateFailureAfterFiles === 'number' &&
        writtenCount >= params.simulateFailureAfterFiles
      ) {
        throw new Error('Simulated write failure during in-place update (rollback test)');
      }

      // Atomic write via tmp + rename
      fs.mkdirSync(path.dirname(destPath), { recursive: true });
      const tmpDest = `${destPath}.updating`;
      fs.writeFileSync(tmpDest, newContent);
      // Verify written file matches hash
      if (computeBufferSha256(fs.readFileSync(tmpDest)) !== newHash) {
        throw new Error(`ตรวจสอบความสมบูรณ์หลังเขียนไฟล์ไม่ผ่าน: ${safeRel}`);
      }
      fs.renameSync(tmpDest, destPath);
      updatedFiles.push(safeRel);
      writtenCount += 1;
    }

    return {
      updatedFiles,
      skippedUnchangedFiles,
      backupDir,
      rolledBack: false,
    };
  } catch (err) {
    // AUTOMATIC ROLLBACK: restore every backed-up file and remove newly created files
    for (const item of backedUpFiles.reverse()) {
      const destPath = path.resolve(targetDir, item.relPath);
      const tmpDest = `${destPath}.updating`;
      try {
        if (fs.existsSync(tmpDest)) fs.unlinkSync(tmpDest);
      } catch {
        // ignore
      }
      if (item.existed) {
        const bkpSrc = path.join(backupDir, item.relPath);
        if (fs.existsSync(bkpSrc)) {
          fs.mkdirSync(path.dirname(destPath), { recursive: true });
          fs.copyFileSync(bkpSrc, destPath);
        }
      } else {
        try {
          if (fs.existsSync(destPath)) fs.unlinkSync(destPath);
        } catch {
          // ignore
        }
      }
    }

    return {
      updatedFiles: [],
      skippedUnchangedFiles,
      backupDir,
      rolledBack: true,
      error: err instanceof Error ? err.message : 'อัปเดตล้มเหลวและย้อนกลับเวอร์ชันเดิมแล้ว',
    };
  }
}

/**
 * Generates a Windows PowerShell detached updater script that waits for the running app PID
 * to exit cleanly, backs up target files, copies staged changed files, rolls back on error,
 * and relaunches the app automatically.
 */
export function writeWindowsDetachedUpdaterScript(params: {
  scriptPath: string;
  mainPid: number;
  stagedDir: string;
  targetAppDir: string;
  rollbackDir: string;
  relaunchExe: string;
  configPath: string;
  newVersion: string;
}): string {
  const esc = (s: string) => s.replace(/'/g, "''");
  const script = `
$ErrorActionPreference = 'Stop'
$mainPid = ${params.mainPid}
$stagedDir = '${esc(params.stagedDir)}'
$targetDir = '${esc(params.targetAppDir)}'
$rollbackDir = '${esc(params.rollbackDir)}'
$relaunchExe = '${esc(params.relaunchExe)}'
$configPath = '${esc(params.configPath)}'
$newVersion = '${esc(params.newVersion)}'

# 1. Wait safely for main Electron process to exit (never overwrite running files)
for ($i = 0; $i -lt 60; $i++) {
  if (-not (Get-Process -Id $mainPid -ErrorAction SilentlyContinue)) { break }
  Start-Sleep -Milliseconds 500
}
Start-Sleep -Milliseconds 500

New-Item -ItemType Directory -Force -Path $rollbackDir | Out-Null
$copied = @()

try {
  $files = Get-ChildItem -Path $stagedDir -Recurse -File
  foreach ($f in $files) {
    $rel = $f.FullName.Substring($stagedDir.Length).TrimStart('\\', '/')
    $dest = Join-Path $targetDir $rel
    $bkp = Join-Path $rollbackDir $rel
    $existed = Test-Path $dest
    if ($existed) {
      New-Item -ItemType Directory -Force -Path (Split-Path $bkp -Parent) | Out-Null
      Copy-Item -Path $dest -Destination $bkp -Force
    }
    $copied += [PSCustomObject]@{ Rel = $rel; Existed = $existed }
    New-Item -ItemType Directory -Force -Path (Split-Path $dest -Parent) | Out-Null
    Copy-Item -Path $f.FullName -Destination $dest -Force
  }

  # Mark update success in separated app-config.json
  if (Test-Path $configPath) {
    $cfg = Get-Content $configPath -Raw | ConvertFrom-Json
    $cfg.lastUpdateVersion = $newVersion
    $cfg.lastUpdateAt = (Get-Date).ToString('o')
    $cfg.pendingUpdateSuccessVersion = $newVersion
    $cfg.lastRollbackMessage = ''
    $cfg | ConvertTo-Json -Depth 5 | Set-Content -Path $configPath -Encoding UTF8
  }
} catch {
  # Automatic Rollback on failure
  $errMsg = $_.Exception.Message
  for ($j = $copied.Count - 1; $j -ge 0; $j--) {
    $item = $copied[$j]
    $dest = Join-Path $targetDir $item.Rel
    $bkp = Join-Path $rollbackDir $item.Rel
    try {
      if ($item.Existed -and (Test-Path $bkp)) {
        Copy-Item -Path $bkp -Destination $dest -Force
      } elseif (-not $item.Existed -and (Test-Path $dest)) {
        Remove-Item -Path $dest -Force
      }
    } catch {}
  }
  if (Test-Path $configPath) {
    try {
      $cfg = Get-Content $configPath -Raw | ConvertFrom-Json
      $cfg.lastRollbackMessage = "อัปเดตไม่สำเร็จและระบบได้ย้อนกลับเป็นเวอร์ชันเดิมโดยอัตโนมัติ: $errMsg"
      $cfg | ConvertTo-Json -Depth 5 | Set-Content -Path $configPath -Encoding UTF8
    } catch {}
  }
}

# Relaunch application
if (Test-Path $relaunchExe) {
  Start-Process -FilePath $relaunchExe
}
`.trim();

  fs.mkdirSync(path.dirname(params.scriptPath), { recursive: true });
  fs.writeFileSync(params.scriptPath, script, 'utf8');
  return params.scriptPath;
}
