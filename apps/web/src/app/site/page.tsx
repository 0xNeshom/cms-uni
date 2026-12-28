import Markdown from 'react-markdown';
import { RequestErrorToast } from '@/components/ui/sonner';
import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowRight, ArrowUpLeft, BookOpen, Search } from 'lucide-react';
import type { Category, Content } from '@/lib/api';
import { contentTypeLabel, formatDate, formatNumber } from '@/lib/fa';
import './magazine.css';

export const metadata: Metadata = {
  title: 'فیلدنوتس | مطالب',
  description: 'مقاله‌ها، راهنماها و تازه‌های سایت',
};

type SearchParams = Record<string, string | string[] | undefined>;
const single = (value: string | string[] | undefined) => Array.isArray(value) ? value[0] ?? '' : value ?? '';
const storyUrl = (slug: string) => `/site?slug=${encodeURIComponent(slug)}`;

async function read<T>(path: string): Promise<T | null> {
  const origin = process.env.API_URL || 'http://localhost:5080';
  const response = await fetch(`${origin}/api${path}`, { cache: 'no-store' });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error('Public API unavailable');
  return response.json();
}

function Byline({ story }: { story: Content }) {
  return (
    <div className="story-byline">
      {story.authorName && <bdi>{story.authorName}</bdi>}
      {story.publishedAt && <time dateTime={story.publishedAt}>{formatDate(story.publishedAt)}</time>}
    </div>
  );
}

function StoryCard({ story, featured = false }: { story: Content; featured?: boolean }) {
  return (
    <article className={featured ? 'story-card story-feature' : 'story-card'}>
      <div>
        <span className="story-type">{featured ? 'تازه‌ترین مطلب' : contentTypeLabel(story.contentType)}</span>
        <h2 dir="auto"><Link href={storyUrl(story.slug)}>{story.title}</Link></h2>
        {story.excerpt && <p dir="auto">{story.excerpt}</p>}
        <Byline story={story} />
      </div>
      {featured && <BookOpen className="story-feature-icon" size={76} strokeWidth={1} aria-hidden="true" />}
    </article>
  );
}

async function Story({ slug }: { slug: string }) {
  const story = await read<Content>(`/contents/${encodeURIComponent(slug)}`);
  if (!story) {
    return <section className="journal-message"><h1>مطلب پیدا نشد</h1><Link href="/site">بازگشت به مطالب</Link></section>;
  }
  return (
    <article className="journal-article">
      <Link href="/site" className="journal-back"><ArrowRight size={16} aria-hidden="true" /> بازگشت به مطالب</Link>
      <header className="journal-article-header">
        <span className="story-type">{contentTypeLabel(story.contentType)}</span>
        <h1 dir="auto">{story.title}</h1>
        <Byline story={story} />
      </header>
      <div className="journal-body article-copy" dir="auto"><Markdown>{story.body}</Markdown></div>
    </article>
  );
}

async function Magazine({ search }: { search: SearchParams }) {
  const q = single(search.q).trim();
  const rawCategory = single(search.categoryId);
  const categoryId = /^[1-9][0-9]{0,17}$/.test(rawCategory) ? rawCategory : '';
  const rawType = single(search.type);
  const type = ['article', 'page'].includes(rawType) ? rawType : '';
  const params = new URLSearchParams();
  if (q) params.set('q', q);
  if (categoryId) params.set('categoryId', categoryId);
  if (type) params.set('type', type);

  const [stories, categories] = await Promise.all([
    read<Content[]>(`/contents?${params}`),
    read<Category[]>('/categories'),
  ]);
  if (!stories || !categories) throw new Error('Public list unavailable');

  const filtered = params.size > 0;
  const featured = filtered ? undefined : stories[0];
  return (
    <>
      <section className="journal-intro">
        <h1>آخرین مطالب</h1>
        <p>مقاله‌ها، راهنماها و تازه‌های سایت</p>
      </section>
      {featured && <StoryCard story={featured} featured />}
      <section className="journal-list" id="stories" aria-labelledby="journal-list-title">
        <div className="journal-list-heading">
          <h2 id="journal-list-title">{filtered ? 'نتایج جست‌وجو' : 'همهٔ مطالب'}</h2>
          <span>{formatNumber(stories.length)} مطلب</span>
        </div>
        <form action="/site#stories" className="journal-filters">
          <label>
            جست‌وجوی مطالب
            <input name="q" type="search" defaultValue={q} placeholder="عنوان یا متن مطلب" dir="auto" />
          </label>
          <label>
            دسته‌بندی
            <select name="categoryId" defaultValue={categoryId}>
              <option value="">همهٔ دسته‌بندی‌ها</option>
              {categories.map(category => <option key={category.id} value={category.id}>{category.name}</option>)}
            </select>
          </label>
          <label>
            نوع محتوا
            <select name="type" defaultValue={type}>
              <option value="">همهٔ انواع</option>
              <option value="article">مقاله</option>
              <option value="page">برگه</option>
            </select>
          </label>
          <button type="submit" className="button button-primary"><Search size={16} aria-hidden="true" /> جست‌وجو</button>
        </form>
        {filtered && <Link className="journal-reset" href="/site#stories">پاک‌کردن فیلترها</Link>}
        {stories.length ? (
          <div className="journal-grid">{stories.map(story => <StoryCard key={story.id} story={story} />)}</div>
        ) : (
          <div className="journal-message">
            <h3>{filtered ? 'مطلبی مطابق جست‌وجو پیدا نشد' : 'هنوز مطلبی منتشر نشده است'}</h3>
            {filtered && <p>عبارت دیگری جست‌وجو کنید یا فیلترها را تغییر دهید.</p>}
          </div>
        )}
      </section>
    </>
  );
}

export default async function PublicSitePage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const search = await searchParams;
  const slug = single(search.slug);
  let page;
  try {
    page = slug ? await Story({ slug }) : await Magazine({ search });
  } catch {
    const retry = new URLSearchParams();
    for (const name of ['slug', 'q', 'categoryId', 'type']) {
      const value = single(search[name]);
      if (value) retry.set(name, value);
    }
    page = <section className="journal-message">
      <RequestErrorToast message="دریافت مطالب ممکن نشد."/>
      <Link href={retry.size ? `/site?${retry}` : '/site'}>تلاش دوباره</Link>
    </section>;
  }
  return (
    <div className="journal" dir="rtl" lang="fa">
      <header className="journal-header">
        <nav className="journal-shell" aria-label="ناوبری سایت">
          <Link className="journal-brand" href="/site"><BookOpen size={22} aria-hidden="true" /> فیلدنوتس</Link>
          <div className="journal-nav">
            <Link href="/site#stories">مطالب</Link>
            <Link href="/" className="button button-outline">پنل مدیریت <ArrowUpLeft size={15} aria-hidden="true" /></Link>
          </div>
        </nav>
      </header>
      <main className="journal-shell journal-main" id="main">{page}</main>
      <footer className="journal-footer"><div className="journal-shell">فیلدنوتس</div></footer>
    </div>
  );
}
