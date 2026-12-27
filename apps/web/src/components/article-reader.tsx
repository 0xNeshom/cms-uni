'use client';

import { useEffect, useRef, useState } from 'react';
import { Check, Copy, Share2, Moon, Sun, Minus, Plus } from 'lucide-react';
import { Button } from './ui/button';

export function ArticleReader({title,body,format}:{title:string;body:string;format?:'plain'|'html'}) {
  const article=useRef<HTMLDivElement>(null);
  const [headings,setHeadings]=useState<{id:string;text:string;level:number}[]>([]);
  const [progress,setProgress]=useState(0);
  const [size,setSize]=useState(18);
  const [notice,setNotice]=useState('');
  const [dark,setDark]=useState(false);
  useEffect(()=>{
    const frame=requestAnimationFrame(()=>{
      const savedSize=Number(localStorage.getItem('fieldnotes-reading-size'));
      setSize(Number.isFinite(savedSize)&&savedSize>=16&&savedSize<=26?savedSize:18);
      setDark(document.documentElement.dataset.theme==='dark');
      const result=Array.from(article.current?.querySelectorAll('h2,h3')??[]).map((heading,index)=>{
        heading.id=`article-heading-${index}`;return {id:heading.id,text:heading.textContent??'',level:heading.tagName==='H3'?3:2};
      });
      setHeadings(result);
      scroll();
    });
    function scroll() {
      if(!article.current)return;
      const rect=article.current.getBoundingClientRect();
      const scrollable=rect.height-window.innerHeight;
      setProgress(scrollable<=0?(rect.bottom<=window.innerHeight?100:0):Math.min(100,Math.max(0,-rect.top/scrollable*100)));
    }
    window.addEventListener('scroll',scroll,{passive:true});
    window.addEventListener('resize',scroll);
    return ()=>{cancelAnimationFrame(frame);window.removeEventListener('scroll',scroll);window.removeEventListener('resize',scroll);};
  },[body]);
  function fontSize(value:number) {
    const next=Math.max(16,Math.min(26,value));setSize(next);localStorage.setItem('fieldnotes-reading-size',String(next));
  }
  function theme() {
    const next=!dark;setDark(next);document.documentElement.dataset.theme=next?'dark':'light';localStorage.setItem('fieldnotes-theme',next?'dark':'light');
  }
  async function share() {
    try {
      if(navigator.share)await navigator.share({title,url:window.location.href});
      else {await navigator.clipboard.writeText(window.location.href);setNotice('لینک کپی شد');}
    }catch(cause){if((cause as Error).name!=='AbortError')setNotice('اشتراک‌گذاری ممکن نشد. لینک را از نوار آدرس کپی کنید.');}
  }
  async function copy() {try{await navigator.clipboard.writeText(window.location.href);setNotice('لینک کپی شد');}catch{setNotice('لینک را از نوار آدرس کپی کنید.');}}
  return <><div className="reading-progress" role="progressbar" aria-label="پیشرفت مطالعه" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress)}><span style={{width:`${progress}%`}}/></div><div className="reading-tools"><div><Button variant="ghost" aria-label="کاهش اندازهٔ متن" disabled={size<=16} onClick={()=>fontSize(size-1)}><Minus size={16}/></Button><span>اندازهٔ متن</span><Button variant="ghost" aria-label="افزایش اندازهٔ متن" disabled={size>=26} onClick={()=>fontSize(size+1)}><Plus size={16}/></Button></div><div><Button variant="ghost" aria-label="حالت مطالعهٔ شب" aria-pressed={dark} onClick={theme}>{dark?<Sun size={17}/>:<Moon size={17}/>}</Button><Button variant="ghost" onClick={()=>void share()}><Share2 size={16}/>اشتراک‌گذاری</Button><Button variant="ghost" onClick={()=>void copy()}>{notice==='لینک کپی شد'?<Check size={16}/>:<Copy size={16}/>}کپی لینک</Button></div></div>{notice&&<p className="reading-notice" role="status">{notice}</p>}<div className="article-reading-layout">{headings.length>0&&<aside className="article-toc"><h2>در این مطلب</h2><nav aria-label="فهرست مقاله">{headings.map(heading=><a key={heading.id} className={heading.level===3?'subheading':''} href={`#${heading.id}`}>{heading.text}</a>)}</nav></aside>}<div ref={article} className="published-body" style={{fontSize:size}}>{format==='html'?<div dangerouslySetInnerHTML={{__html:body}}/>:<div className="plain-body" dir="auto">{body}</div>}</div></div></>;
}
