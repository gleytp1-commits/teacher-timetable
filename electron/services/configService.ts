import fs from 'fs';
import path from 'path';

export interface AppConfigFile {
  updateServerUrl: string;
  autoCheckUpdate: boolean;
  maxBackups: number;
  lastUpdateAt: string;
  lastUpdateVersion: string;
  pendingUpdateSuccessVersion: string;
  lastRollbackMessage: string;
}

export const APP_BUILD_INFO = {
  appName: 'Teacher Timetable',
  buildNumber: 108,
  releaseDate: '2026-12-17',
};

export const DEFAULT_APP_CONFIG: AppConfigFile = {
  updateServerUrl: '',
  autoCheckUpdate: true,
  maxBackups: 10,
  lastUpdateAt: '',
  lastUpdateVersion: '',
  pendingUpdateSuccessVersion: '',
  lastRollbackMessage: '',
};

let configFilePath = '';

export function initConfigStore(userDataPath: string): string {
  const configDir = path.join(userDataPath, 'config');
  fs.mkdirSync(configDir, { recursive: true });
  configFilePath = path.join(configDir, 'app-config.json');
  if (!fs.existsSync(configFilePath)) {
    fs.writeFileSync(configFilePath, JSON.stringify(DEFAULT_APP_CONFIG, null, 2), 'utf8');
  }
  return configFilePath;
}

export function getConfigFilePath(): string {
  return configFilePath;
}

export function readAppConfig(): AppConfigFile {
  if (!configFilePath || !fs.existsSync(configFilePath)) {
    return { ...DEFAULT_APP_CONFIG };
  }
  try {
    const raw = JSON.parse(fs.readFileSync(configFilePath, 'utf8'));
    return {
      ...DEFAULT_APP_CONFIG,
      ...(typeof raw === 'object' && raw !== null ? raw : {}),
    };
  } catch {
    return { ...DEFAULT_APP_CONFIG };
  }
}

export function writeAppConfig(patch: Partial<AppConfigFile>): AppConfigFile {
  const merged = {
    ...readAppConfig(),
    ...patch,
  };
  if (configFilePath) {
    fs.mkdirSync(path.dirname(configFilePath), { recursive: true });
    const tmp = `${configFilePath}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(merged, null, 2), 'utf8');
    fs.renameSync(tmp, configFilePath);
  }
  return merged;
}

export function resetAppConfigFile(): AppConfigFile {
  if (configFilePath) {
    fs.mkdirSync(path.dirname(configFilePath), { recursive: true });
    fs.writeFileSync(configFilePath, JSON.stringify(DEFAULT_APP_CONFIG, null, 2), 'utf8');
  }
  return { ...DEFAULT_APP_CONFIG };
}
