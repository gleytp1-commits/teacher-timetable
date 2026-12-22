import { getDb, persistDatabase } from './db/database';
import { settings } from './db/schema';
const DEFAULT_SETTINGS_ROWS: Record<string, string> = {
  schoolName: 'โรงเรียนสาธิตพัฒนาการ',
  schoolAddress: '123 ถนนการศึกษา อำเภอเมือง จังหวัดกรุงเทพมหานคร 10110',
  schoolLogo: '',
  directorName: 'นายสมชาย รักเรียน',
  academicHeadName: 'นางสาววิภาดา พัฒนา',
  workingDays: JSON.stringify([1, 2, 3, 4, 5]),
  autoCheckUpdate: 'true',
  githubOwner: 'gleytp1-commits',
  githubRepo: 'teacher-timetable',
  updateServerUrl: '',
  maxBackups: '10',
};

export function resetSettingsTableInPlace(): void {
  const db = getDb();
  const now = new Date().toISOString();
  db.delete(settings).run();
  for (const [key, value] of Object.entries(DEFAULT_SETTINGS_ROWS)) {
    db.insert(settings).values({ key, value, updatedAt: now }).run();
  }
  persistDatabase();
}
