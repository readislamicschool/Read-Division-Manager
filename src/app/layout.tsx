import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'READ Online Islamic School — Division & Timetable Manager',
  description:
    'Internal Academic Division, Smart Clubbing, Master Timetable & Teacher Workload Management for READ Online Islamic School.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen antialiased bg-slate-50 text-slate-900">
        {children}
      </body>
    </html>
  );
}
