import type { Metadata } from 'next';
import localFont from 'next/font/local';
import './globals.css';
import './cms-motion.css';
import './mobile.css';
import './loading.css';

const inter = localFont({
  src: './fonts/InterVariable.woff2',
  weight: '100 900',
  variable: '--font-inter',
  display: 'swap',
});

export const metadata: Metadata = { title: 'Fieldnotes · Campus journal', description: 'Ideas, research and stories from our university community.' };
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) { return <html lang="en" className={inter.variable}><body><a className="skip" href="#main">Skip to content</a>{children}</body></html>; }
