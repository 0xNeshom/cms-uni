'use client';

import Link from 'next/link';
import Image from 'next/image';
import { useState } from 'react';
import { ArrowUpLeft, BookOpen, Clock, Search } from 'lucide-react';
import { api, type Content, type Category, type Tag } from '@/lib/api';
import { formatDate, formatNumber } from '@/lib/fa';
import { Button } from './ui/button';
import './public-magazine.css';

export type PublicContent = Content & {
  coverImage?:{id:number;url:string;thumbnailUrl?:string;alt:string;width:number;height:number}|null;
  categories?:{id:number;name:string}[];
  readingMinutes?:number;
};
export type PageResult = {items:PublicContent[];total:number;page:number;pageSize:number;totalPages:number};
export function readingMinutes(item:PublicContent) {
  if(item.readingMinutes!==undefined)return Math.max(1,item.readingMinutes);
  const words=(item.bodyText??item.body??item.excerpt??'').trim().split(/\s+/u).filter(Boolean).length;
  return Math.max(1,Math.ceil(words/200));
}
export function StoryImage({item,priority=false}:{item:PublicContent;priority?:boolean}) {
  return item.coverImage
    ? <Image src={priority?item.coverImage.url:item.coverImage.thumbnailUrl??item.coverImage.url} alt={item.coverImage.alt} width={item.coverImage.width} height={item.coverImage.height} preload={priority} unoptimized/>
    : <div className={`story-placeholder tone-${item.id%3}`} aria-hidden="true"><BookOpen strokeWidth={.8} size={72}/></div>;
}
export function StoryCard({item,featured=false}:{item:PublicContent;featured?:boolean}) {
  return <article className={`magazine-card${featured?' featured-story':''}`}><Link href={`/site?slug=${encodeURIComponent(item.slug)}`} className="story-image" aria-label={item.title}><StoryImage item={item} priority={featured}/></Link><div className="story-copy"><span className="story-category">{item.categories?.[0]?.name??(item.contentType==='page'?'برگه':'مجلهٔ دانشگاه')}</span><h2><Link href={`/site?slug=${encodeURIComponent(item.slug)}`}>{item.title}</Link></h2>{item.excerpt&&<p>{item.excerpt}</p>}<div className="story-meta"><span>{item.authorName}</span>{item.publishedAt&&<time dateTime={item.publishedAt}>{formatDate(item.publishedAt)}</time>}<span><Clock size={12}/>{formatNumber(readingMinutes(item))} دقیقه</span></div></div></article>;
}
export function MagazineFilters({categories,tags,query,category,tag,type}:{categories:Category[];tags:Tag[];query:string;category:string;tag:string;type:string}) {
  return <form action="/site" className="magazine-filters"><label className="magazine-search"><span className="sr-only">جست‌وجوی مطالب</span><Search size={18}/><input type="search" name="q" defaultValue={query} placeholder="دنبال چه موضوعی می‌گردید؟" dir="auto"/></label><label><span className="sr-only">دسته‌بندی</span><select name="categoryId" defaultValue={category}><option value="">همهٔ دسته‌بندی‌ها</option>{categories.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select></label><label><span className="sr-only">برچسب</span><select name="tagId" defaultValue={tag}><option value="">همهٔ برچسب‌ها</option>{tags.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select></label><label><span className="sr-only">نوع محتوا</span><select name="type" defaultValue={type}><option value="">همهٔ مطالب</option><option value="article">مقاله</option><option value="page">برگه</option></select></label><Button>جست‌وجو</Button></form>;
}
export function MagazineGrid({initial,filters,skipFeatured=false}:{initial:PageResult;filters:string;skipFeatured?:boolean}) {
  const [items,setItems]=useState(initial.items);
  const [page,setPage]=useState(initial.page);
  const [pending,setPending]=useState(false);
  const [error,setError]=useState('');
  async function more() {
    setPending(true);setError('');
    try {
      const next=await api<PageResult>(`/contents?${filters}&page=${page+1}&pageSize=${initial.pageSize}`);
      setItems(previous=>[...previous,...next.items.filter(item=>!previous.some(existing=>existing.id===item.id))]);
      setPage(next.page);
    } catch(cause) {setError((cause as Error).message);}finally{setPending(false);}
  }
  const shown=skipFeatured?items.slice(3):items;
  return <><div className="magazine-grid">{shown.map(item=><StoryCard key={item.id} item={item}/>)}</div>{error&&<p className="error" role="alert">{error}</p>}{page<initial.totalPages&&<div className="magazine-more"><Button variant="outline" disabled={pending} onClick={()=>void more()}>{pending?'در حال دریافت مطالب…':'نمایش مطالب بیشتر'}<ArrowUpLeft size={16}/></Button></div>}</>;
}
export function PublicHeader() {
  return <header className="magazine-header"><nav className="magazine-shell"><Link className="magazine-brand" href="/site">فیلدنوتس<span>نشریهٔ دانشگاه</span></Link><div className="magazine-nav"><Link href="/site">خانه</Link><Link href="/site#stories">مطالب</Link><Link href="/site#search" aria-label="جست‌وجوی مطالب"><Search size={18}/></Link><Link className="button button-outline" href="/">ورود به پنل <ArrowUpLeft size={15}/></Link></div></nav></header>;
}
export function PublicFooter() {
  return <footer className="magazine-footer"><div className="magazine-shell"><Link href="/site" className="magazine-brand">فیلدنوتس<span>روایت‌هایی از جامعهٔ دانشگاه</span></Link><Link href="/site">بازگشت به نشریه <ArrowUpLeft size={15}/></Link></div></footer>;
}
