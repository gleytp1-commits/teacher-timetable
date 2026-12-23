import type { Metadata } from 'next';
import './globals.css';
import './workspace.css';

export const metadata: Metadata = {
  title: 'Teacher Timetable - โปรแกรมจัดตารางเรียนและตารางสอน',
  description: 'Windows Desktop Application สำหรับจัดตารางเรียนและตารางสอนสำหรับครู',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="th" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: `
          (() => {
            const root = document.documentElement;
            let choice;
            try { choice = localStorage.getItem('teacher-timetable:theme'); } catch {}
            if (choice !== 'light' && choice !== 'dark') choice = 'system';
            root.dataset.appearance = choice;
            const dark = choice === 'dark' || (choice === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
            root.className = dark ? 'ios-dark dark' : 'ios-light';
          })();
        ` }} />
      </head>
      <body className="min-h-screen overflow-x-hidden">{children}</body>
    </html>
  );
}
