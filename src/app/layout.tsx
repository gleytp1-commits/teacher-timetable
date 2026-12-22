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
    <html lang="th">
      <body className="min-h-screen overflow-x-hidden">{children}</body>
    </html>
  );
}
