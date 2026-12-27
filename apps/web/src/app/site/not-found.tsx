import Link from 'next/link';
import { BookOpen } from 'lucide-react';
import { PublicFooter, PublicHeader } from '@/components/public-magazine';

export default function NotFound() {
  return <div className="public-magazine"><PublicHeader/><main id="main" className="magazine-shell public-error"><BookOpen size={40} strokeWidth={1}/><h1>این مطلب در دسترس نیست</h1><p>ممکن است آدرس تغییر کرده باشد یا مطلب دیگر منتشر نباشد.</p><Link className="button button-outline" href="/site">بازگشت به نشریه</Link></main><PublicFooter/></div>;
}
