import { Toaster } from '@/components/ui/sonner';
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

export const metadata: Metadata = { title: 'فیلدنوتس · مدیریت محتوا', description: 'ایجاد، ویرایش و انتشار محتوای سایت با فیلدنوتس.' };
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) { return <html lang="fa" dir="rtl" className={vazirmatn.variable}><body><PersianValidation/><a className="skip" href="#main">رفتن به محتوای اصلی</a><Toaster/>{children}</body></html>; }
