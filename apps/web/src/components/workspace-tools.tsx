'use client';

import { useEffect, useRef, useState } from 'react';
import { Search, Sun, Moon, Monitor, ArrowUpLeft } from 'lucide-react';
import { api, type Content, type Category, type Tag, type User } from '@/lib/api';
import { normalizeSearch } from '@/lib/fa';

type Destination={id:string;label:string;run:()=>void};
export function WorkspaceTools({user,navigate,onCreate,onEdit}:{user:User;navigate:(view:string)=>void;onCreate:()=>void;onEdit:(content:Content)=>void}) {
  const root=useRef<HTMLDivElement>(null);
  const dialog=useRef<HTMLDialogElement>(null);
  const [query,setQuery]=useState('');
  const [selected,setSelected]=useState(0);
  const [items,setItems]=useState<Destination[]>([]);
  const [error,setError]=useState('');
  const [theme,setTheme]=useState('light');
  function chooseTheme(value:string){
    setTheme(value);
    localStorage.setItem('fieldnotes-theme',value);
    window.dispatchEvent(new Event('fieldnotes-theme-change'));
    document.documentElement.dataset.theme=value==='system'?(matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light'):value;
  }
  useEffect(()=>{
    const saved=localStorage.getItem('fieldnotes-theme')??'light';
    const media=matchMedia('(prefers-color-scheme: dark)');
    const update=()=>{const preference=localStorage.getItem('fieldnotes-theme')??'light';document.documentElement.dataset.theme=preference==='system'?(media.matches?'dark':'light'):preference;};
    const synchronize=()=>{setTheme(localStorage.getItem('fieldnotes-theme')??'light');update();};
    window.addEventListener('fieldnotes-theme-change',synchronize);
    update();
    media.addEventListener('change',update);
    // Initial preference is read after hydration.
    const timer=setTimeout(()=>setTheme(saved),0);
    return ()=>{clearTimeout(timer);media.removeEventListener('change',update);window.removeEventListener('fieldnotes-theme-change',synchronize);};
  },[theme]);
  async function open(){
    setQuery('');setSelected(0);setError('');dialog.current?.showModal();
    const destinations:Destination[]=[{id:'overview',label:'نمای کلی',run:()=>navigate('overview')},{id:'workspace',label:'همهٔ مطالب',run:()=>navigate('workspace')}];
    if(user.permissions?.includes('content.create'))destinations.push({id:'create',label:'مطلب جدید',run:onCreate});
    for(const [permission,view,label] of [['category.manage','categories','دسته‌بندی‌ها'],['tag.manage','tags','برچسب‌ها'],['user.manage','users','کاربران'],['role.manage','roles','نقش‌ها و مجوزها']]){
      if(user.permissions?.includes(permission))destinations.push({id:view,label,run:()=>navigate(view)});
    }
    setItems(destinations);
    try {
      const [contents,categories,tags,users]=await Promise.all([
        api<Content[]>('/workspace/contents'),api<Category[]>('/categories'),api<Tag[]>('/tags'),
        user.permissions?.includes('user.manage')?api<User[]>('/admin/users'):Promise.resolve([]),
      ]);
      setItems([...destinations,
        ...contents.map(content=>({id:'content-'+content.id,label:content.title,run:()=>onEdit(content)})),
        ...categories.filter(()=>user.permissions?.includes('category.manage')).map(category=>({id:'category-'+category.id,label:'دسته‌بندی · '+category.name,run:()=>navigate('categories')})),
        ...tags.filter(()=>user.permissions?.includes('tag.manage')).map(tag=>({id:'tag-'+tag.id,label:'برچسب · '+tag.name,run:()=>navigate('tags')})),
        ...users.map(member=>({id:'user-'+member.id,label:member.fullName+' · '+member.email,run:()=>navigate('users')})),
      ]);
    }catch(cause){setError((cause as Error).message);}
  }
  const openRef=useRef(open);
  useEffect(()=>{openRef.current=open;});
  useEffect(()=>{
    function keydown(event:KeyboardEvent){if(!root.current?.getClientRects().length)return;if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='k'){event.preventDefault();void openRef.current();}}
    document.addEventListener('keydown',keydown);
    return ()=>document.removeEventListener('keydown',keydown);
  },[]);
  const results=items.filter(item=>normalizeSearch(item.label).includes(normalizeSearch(query))).slice(0,30);
  function select(index:number){results[index]?.run();dialog.current?.close();}
  return <div ref={root} className="workspace-tools"><button className="palette-trigger" onClick={()=>void open()}><Search size={16}/><span>جست‌وجو در فضای کار</span><kbd dir="ltr">⌘ K</kbd></button><label className="theme-control"><span className="sr-only">تم نمایش</span>{theme==='dark'?<Moon size={16}/>:theme==='system'?<Monitor size={16}/>:<Sun size={16}/>}<select value={theme} onChange={event=>chooseTheme(event.target.value)}><option value="light">روشن</option><option value="dark">تاریک</option><option value="system">سیستم</option></select></label>
    <dialog ref={dialog} className="command-palette" aria-label="جست‌وجوی سراسری"><div className="palette-input"><Search size={18}/><input aria-label="جست‌وجوی سراسری" placeholder="مطلب، صفحه یا کاربری را پیدا کنید…" value={query} onChange={event=>{setQuery(event.target.value);setSelected(0);}} onKeyDown={event=>{if(event.key==='ArrowDown'){event.preventDefault();setSelected(Math.min(selected+1,results.length-1));}if(event.key==='ArrowUp'){event.preventDefault();setSelected(Math.max(0,selected-1));}if(event.key==='Enter'){event.preventDefault();select(selected);}}}/><button onClick={()=>dialog.current?.close()} aria-label="بستن جست‌وجو">Esc</button></div>{error&&<p role="alert" className="error">{error}</p>}<ul className="palette-results">{results.map((item,index)=><li key={item.id}><button className={index===selected?'selected':''} onClick={()=>select(index)}><span>{item.label}</span><ArrowUpLeft size={15}/></button></li>)}</ul>{!results.length&&<p className="muted">نتیجه‌ای پیدا نشد.</p>}</dialog>
  </div>;
}
