'use client';

import { Monitor, Sun, Moon, Check } from 'lucide-react';
import { useEffect, useLayoutEffect, useState } from 'react';

const choices = [
  { id: 'light', label: 'สว่าง', Icon: Sun },
  { id: 'dark', label: 'มืด', Icon: Moon },
  { id: 'system', label: 'ตามระบบ', Icon: Monitor },
] as const;
export type Appearance = typeof choices[number]['id'];

export function useAppearance() {
  const [preference, setPreference] = useState<Appearance>(() => {
    const saved = document.documentElement.dataset.appearance;
    return saved === 'dark' || saved === 'light' ? saved : 'system';
  });
  const [systemDark, setSystemDark] = useState(() => matchMedia('(prefers-color-scheme: dark)').matches);
  const mode = preference === 'system' ? systemDark ? 'dark' : 'light' : preference;
  useEffect(() => {
    const query = matchMedia('(prefers-color-scheme: dark)');
    const sync = () => setSystemDark(query.matches);
    query.addEventListener('change', sync);
    sync();
    return () => query.removeEventListener('change', sync);
  }, []);
  useLayoutEffect(() => {
    const root = document.documentElement;
    root.dataset.appearance = preference;
    root.classList.toggle('ios-dark', mode === 'dark');
    root.classList.toggle('dark', mode === 'dark');
    root.classList.toggle('ios-light', mode === 'light');
  }, [preference, mode]);
  function change(next: Appearance) {
    setPreference(next);
    if (!document.documentElement.hasAttribute('data-smoke')) {
      try { localStorage.setItem('teacher-timetable:theme', next); } catch { /* Session only */ }
    }
  }
  return { preference, mode, change };
}

export function AppearancePicker({ value, onChange, compact = false }: {
  value: Appearance;
  onChange: (value: Appearance) => void;
  compact?: boolean;
}) {
  return (
    <div role="group" aria-label="โหมดการแสดงผล" className={compact ? 'appearance-bar' : 'appearance-options'}>
      {choices.map(({ id, label, Icon }) => (
        <button key={id} type="button" data-appearance-option={id} title={label}
          aria-label={label} aria-pressed={value === id} onClick={() => onChange(id)}>
          {!compact && <span className="theme-sample" aria-hidden="true"><i/><i/><i/></span>}
          <span className="theme-label"><Icon size={16}/>{!compact && label}
            {!compact && value === id && <Check size={15}/>}
          </span>
        </button>
      ))}
    </div>
  );
}
