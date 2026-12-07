import type { Metadata } from 'next';
import { Geist, JetBrains_Mono } from 'next/font/google';
import { cookies } from 'next/headers';
import './globals.css';

const geist = Geist({ subsets: ['latin'], variable: '--font-geist' });
const mono = JetBrains_Mono({ subsets: ['latin'], variable: '--font-mono' });

export const metadata: Metadata = { title: 'QAtalyst', description: 'Platform QA automation internal', icons: { icon: '/icon.png' } };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const theme = (await cookies()).get('qa_theme')?.value;
  return (
    <html lang="id" data-theme={theme === 'light' || theme === 'dark' ? theme : undefined} className={`${geist.variable} ${mono.variable}`}>
      <body>{children}</body>
    </html>
  );
}
