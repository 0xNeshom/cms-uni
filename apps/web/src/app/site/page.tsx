import type { Metadata } from 'next';
import Link from 'next/link';
import { cache } from 'react';
import { notFound } from 'next/navigation';
import { ArrowRight, BookOpen, Clock } from 'lucide-react';
import type { Category, Tag } from '@/lib/api';
import { formatDate, formatNumber } from '@/lib/fa';
import { ArticleReader } from '@/components/article-reader';
import { MagazineFilters, MagazineGrid, PublicFooter, PublicHeader, StoryCard, StoryImage, type PageResult, type PublicContent } from '@/components/public-magazine';
import '@/components/public-magazine.css';

type Search = {[key:string]:string|string[]|undefined};
type Props = {searchParams:Promise<Search>};
const single=(value:string|string[]|undefined)=>Array.isArray(value)?value[0]??'':value??'';
const origin=process.env.SITE_URL??'http://localhost:3000';
const serverApi=process.env.API_URL??'http://localhost:5080';
class PublicApiError extends Error { constructor(public status:number){super('Public API unavailable');} }
const read=cache(async function read<T>(path:string):Promise<T|null> {
  const response=await fetch(`${serverApi}/api${path}`,{cache:'no-store'});
  if(response.status===404)return null;
  if(!response.ok)throw new PublicApiError(response.status);
  return response.json();
});

export async function generateMetadata({searchParams}:Props):Promise<Metadata> {
  const search=await searchParams;
  const slug=single(search.slug);
  try {
    if(slug) {
      const item=await read<PublicContent>(`/contents/${encodeURIComponent(slug)}`);
      if(!item)return {title:'مطلب پیدا نشد | فیلدنوتس',robots:{index:false,follow:false}};
      const url=new URL('/site',origin);url.searchParams.set('slug',slug);
      const description=(item.bodyText??item.excerpt??'').slice(0,160);
      const images=item.coverImage?[{url:new URL(item.coverImage.url,origin).href,width:item.coverImage.width,height:item.coverImage.height,alt:item.coverImage.alt}]:[];
      return {title:`${item.title} | فیلدنوتس`,description,alternates:{canonical:url.href},openGraph:{title:item.title,description,url:url.href,type:'article',locale:'fa_IR',publishedTime:item.publishedAt,authors:item.authorName?[item.authorName]:[],images},twitter:{card:images.length?'summary_large_image':'summary',title:item.title,description,images:images.map(image=>image.url)}};
    }
    return {title:'فیلدنوتس | نشریهٔ دانشگاه',description:'ایده‌ها، پژوهش‌ها و روایت‌هایی از جامعهٔ دانشگاه.',openGraph:{title:'فیلدنوتس | نشریهٔ دانشگاه',description:'روایت‌هایی برای ذهن‌های جست‌وجوگر',locale:'fa_IR',type:'website'}};
  } catch {return {title:'فیلدنوتس',robots:{index:false}};}
}

export default async function PublicSitePage({searchParams}:Props) {
  const search=await searchParams;
  const slug=single(search.slug);
  let result;
  try {result=slug?await article(slug):await magazine(search);}
  catch(cause) {const invalid=cause instanceof PublicApiError&&cause.status===400;result=<div className="magazine-shell public-error"><h1>{invalid?'فیلترهای جست‌وجو معتبر نیستند':'ارتباط با نشریه برقرار نشد'}</h1><p>{invalid?'فیلترها را پاک کنید و دوباره جست‌وجو کنید.':'دریافت مطالب ممکن نشد. دوباره تلاش کنید.'}</p><Link className="button button-outline" href="/site">تلاش دوباره</Link></div>;}
  if(result===null)notFound();
  return <div className="public-magazine"><PublicHeader/><main id="main">{result}</main><PublicFooter/></div>;
}

async function article(slug:string) {
  const item=await read<PublicContent>(`/contents/${encodeURIComponent(slug)}`);
  if(!item)return null;
  const related=await read<PublicContent[]>(`/contents/${encodeURIComponent(slug)}/related`).catch(()=>[])??[];
  return <><article className="magazine-shell magazine-article"><Link href="/site" className="article-back"><ArrowRight size={16}/>بازگشت به نشریه</Link><div className="article-title"><span className="story-category">{item.categories?.map(category=>category.name).join(' · ')??'نشریهٔ دانشگاه'}</span><h1 dir="auto">{item.title}</h1><div className="story-meta"><span>{item.authorName}</span>{item.publishedAt&&<time dateTime={item.publishedAt}>{formatDate(item.publishedAt)}</time>}<span><Clock size={14}/>{formatNumber(item.readingMinutes??Math.max(1,Math.ceil((item.bodyText??item.body??'').trim().split(/\s+/u).filter(Boolean).length/200)))} دقیقه مطالعه</span></div></div>{item.coverImage&&<div className="article-cover"><StoryImage item={item} priority/></div>}<ArticleReader title={item.title} body={item.body??''} format={item.bodyFormat}/></article>{related.length>0&&<section className="magazine-shell related-stories"><div className="section-heading"><h2>برای ادامهٔ خواندن</h2></div><div className="magazine-grid">{related.map(story=><StoryCard key={story.id} item={story}/>)}</div></section>}</>;
}

async function magazine(search:Search) {
  const query=single(search.q),category=single(search.categoryId),tag=single(search.tagId),type=single(search.type);
  const filters=new URLSearchParams();
  if(query)filters.set('q',query);
  if(category)filters.set('categoryId',category);
  if(tag)filters.set('tagId',tag);
  if(type)filters.set('type',type);
  const filtered=Boolean(query||category||tag||type);
  const [page,categories,tags]=await Promise.all([
    read<PageResult>(`/contents?${filters}&page=1&pageSize=12`),
    read<Category[]>('/categories'),
    read<Tag[]>('/tags'),
  ]);
  if(!page)throw new Error('Missing page');
  const feature=filtered?[]:page.items.slice(0,3);
  return <div className="magazine-shell"><section className="magazine-hero"><div><p className="magazine-kicker">نشریهٔ جامعهٔ دانشگاه</p><h1>هر نگاه،<br/><span>آغاز یک روایت.</span></h1></div><div className="hero-note"><BookOpen size={24} strokeWidth={1.2}/><p>اینجا از ایده‌ها می‌نویسیم، پژوهش‌ها را به اشتراک می‌گذاریم و روایت‌های تازه را کشف می‌کنیم.</p></div></section>
    {feature.length>0&&<section className="featured-grid" aria-label="تازه‌ترین مطالب"><StoryCard item={feature[0]} featured/>{feature.length>1&&<div className="featured-secondary">{feature.slice(1).map(story=><StoryCard key={story.id} item={story}/>)}</div>}</section>}
    <section id="stories" className="magazine-stories"><div className="section-heading"><h2>{filtered?'نتایج جست‌وجو':'تازه‌ترین روایت‌ها'}</h2><span>{formatNumber(page.total)} مطلب</span></div><div className="category-tabs" aria-label="دسته‌بندی‌های نشریه"><Link className={!category?'active':''} href="/site#stories">همهٔ مطالب</Link>{(categories??[]).map(item=><Link key={item.id} className={category===String(item.id)?'active':''} href={`/site?categoryId=${item.id}#stories`}>{item.name}</Link>)}</div><div id="search"><MagazineFilters categories={categories??[]} tags={tags??[]} query={query} category={category} tag={tag} type={type}/></div>{filtered&&<Link href="/site#stories" className="clear-filters">پاک‌کردن فیلترها</Link>}{page.items.length?<MagazineGrid key={filters.toString()} initial={page} filters={filters.toString()} skipFeatured={!filtered}/>:<div className="magazine-empty"><BookOpen size={40} strokeWidth={1}/><h2>{filtered?'مطلبی پیدا نشد':'اولین روایت در راه است'}</h2><p>{filtered?'عبارت یا فیلتر دیگری را امتحان کنید.':'با انتشار نخستین مطلب، نشریه جان می‌گیرد.'}</p></div>}</section></div>;
}
