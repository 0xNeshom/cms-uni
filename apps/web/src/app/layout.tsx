import type { Metadata } from 'next';
import './globals.css';
export const metadata: Metadata = { title: 'Fieldnotes · Campus journal', description: 'Ideas, research and stories from our university community.' };
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) { return <html lang="en"><body><a className="skip" href="#main">Skip to content</a>{children}</body></html>; }
