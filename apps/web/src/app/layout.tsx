import type { Metadata } from 'next';
import localFont from 'next/font/local';
import { PersianValidation } from '@/components/persian-validation';
import './globals.css';
import './cms-motion.css';
import './mobile.css';
import './loading.css';

const vazirmatn = localFont({
  src: './fonts/VazirmatnVariable.woff2',
  weight: '100 900',
  variable: '--font-vazirmatn',
  display: 'swap',
  adjustFontFallback: false,
});

export const metadata: Metadata = { title: 'فیلدنوتس · نشریهٔ دانشگاه', description: 'ایده‌ها، پژوهش‌ها و روایت‌هایی از جامعهٔ دانشگاه.' };
const initializeTheme = `
try {
  const saved = localStorage.getItem('fieldnotes-theme');
  const dark = saved === 'dark' || (saved === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
} catch {}
`;

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="fa" dir="rtl" className={vazirmatn.variable} suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: initializeTheme }}/></head>
      <body>
        <PersianValidation/>
        <a className="skip" href="#main">رفتن به محتوای اصلی</a>
        {children}
      </body>
    </html>
  );
}
