'use client';

import { toast } from 'sonner';
import { contentTypeLabel, formatDate, formatNumber, statusLabel, normalizeSearch } from '@/lib/fa';
import Link from 'next/link';
import './cms-design.css';
import './auth.css';
import { flushSync } from 'react-dom';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Mail, Check, FileText, MousePointer2, ArrowLeft, Menu, X, ArrowUpRight, BookOpen, Plus, LayoutDashboard, Files, FolderTree, Users, Search, Globe, Layers, Tag as TagIcon, Shield, PanelRightClose, PanelRightOpen, Eye, EyeOff, LogOut, Ellipsis } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ContentEditor } from '@/components/content-editor';
import { ArticleSkeleton, Bar, LoadingRegion, RecordSkeleton, StorySkeleton } from '@/components/loading';
import { AccessPanel } from './access-panel';
import { AdminPanel } from '@/components/admin-panel';
import { api, type User, type Content, type Category, type Tag } from '@/lib/api';
function WorkspacePreview() {
 const samples = [
  'راهنمای شروع کار',
  'معرفی امکانات جدید',
  'دربارهٔ ما',
  'سؤالات متداول',
 ];
 return (
  <aside className="auth-stage" aria-hidden="true">
   <div className="preview-scene">
    <div className="preview-window">
     <div className="preview-rail">
      <Layers/><Files/><FolderTree/><TagIcon/><Users/>
     </div>
     <div className="preview-list">
      <div className="preview-heading">
       <strong>مطالب</strong>
       <span><Plus/> ایجاد محتوا</span>
      </div>
      <div className="preview-tabs"><b>همهٔ مطالب</b> پیش‌نویس‌ها</div>
      {samples.map((title,index)=>(
       <div key={title} className="preview-row">
        <FileText/>
        <span>{title}</span>
        {index===1 ? <b>پیش‌نویس</b> : <b className="is-live">منتشرشده</b>}
        <Ellipsis/>
       </div>
      ))}
     </div>
    </div>
    <div className="preview-publish">
     <span><Globe/> انتشار مطلب</span>
     <strong>معرفی امکانات جدید</strong>
     <div><Check/> تأیید و انتشار</div>
     <MousePointer2 className="preview-pointer"/>
    </div>
   </div>
  </aside>
 );
}

export default function Cms({publicSite=false, initialSlug, sessionHint=false}:{publicSite?:boolean;initialSlug?:string;sessionHint?:boolean}){
 const [user,setUser]=useState<User|null>(null),[mode,setMode]=useState(initialSlug?'article':publicSite?'public':sessionHint?'workspace':'login'),[items,setItems]=useState<Content[]>([]),[categories,setCategories]=useState<Category[]>([]),[tags,setTags]=useState<Tag[]>([]),[detail,setDetail]=useState<Content|null>(null),[editing,setEditing]=useState<Content|null>(null), [loadFailed,setLoadFailed]=useState(false),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[query,setQuery]=useState(''),[category,setCategory]=useState(''),[publicType,setPublicType]=useState('');
 const [sessionReady,setSessionReady]=useState(publicSite),[statusFilter,setStatusFilter]=useState(''),[contentQuery,setContentQuery]=useState('');
 const [collapsed,setCollapsed]=useState(false);
 const [showPassword,setShowPassword]=useState(false);
 const [authErrors, setAuthErrors] = useState<Record<string, string>>({});
 const [sort,setSort]=useState('updated');
 const [page,setPage]=useState(1);
 const [deleting,setDeleting]=useState<Content|null>(null);
 const editorDirty=useRef(false);
 function confirmLeavingEditor(){
  return !editorDirty.current || window.confirm('تغییرات ذخیره نشده‌اند. از ویرایشگر خارج می‌شوید؟');
 }
 const deleteDialog=useRef<HTMLDialogElement>(null);
 const filteredItems=items.filter(c=>(!statusFilter||c.status===statusFilter)&&(!contentQuery||normalizeSearch(c.title).includes(normalizeSearch(contentQuery)))).sort((a,b)=>sort==='title'?a.title.localeCompare(b.title,'fa'):String(b.updatedAt??'').localeCompare(String(a.updatedAt??'')));
 const pageSize=20;
 const pageCount=Math.max(1,Math.ceil(filteredItems.length/pageSize));
 const currentPage=Math.min(page,pageCount);
 const visibleItems=filteredItems.slice((currentPage-1)*pageSize,currentPage*pageSize);
 const has=(permission:string)=>user?.permissions?.includes(permission)??false;
 const own=(content:Content)=>content.authorId===user?.id;
 const canEdit=(content:Content)=>(has('content.edit_any')||(own(content)&&has('content.edit_own')))&&(content.status!=='published'||has('content.publish'));
 const canDelete=(content:Content)=>has('content.delete_any')||(own(content)&&has('content.delete_own'));
 const canPublish=(content:Content)=>has('content.publish')&&(own(content)||has('content.edit_any'));
 const request=useRef(0);
 const [editorPending,setEditorPending]=useState(false);
 const [articlePending,setArticlePending]=useState(Boolean(initialSlug));

 async function load(view=mode){
  const token=++request.current;
  setLoading(true);
  setLoadFailed(false);

  try{
   const path=view==='public'
    ?`/contents?q=${encodeURIComponent(query)}${category?`&categoryId=${category}`:''}${publicType?`&type=${publicType}`:''}`
    :'/workspace/contents';
   const [records,groups,keywords]=await Promise.all([
    api<Content[]>(path),api<Category[]>('/categories'),
    view==='workspace'?api<Tag[]>('/tags'):[]
   ]);
   if(token!==request.current)return;
   setItems(records);
   setCategories(groups);
   setTags(keywords);
  }catch(e){
   if(token===request.current){setLoadFailed(true);toast.error((e as Error).message);}
  }finally{
   if(token===request.current)setLoading(false);
  }
 }

 async function showArticle(slug:string){
  const token=++request.current;
  setMode('article');
  setDetail(null);
  setArticlePending(true);

  window.scrollTo(0,0);
  try{
   const article=await api<Content>(`/contents/${encodeURIComponent(slug)}`);
   if(token===request.current)setDetail(article);
  }catch{
   if(token===request.current)toast.error('این مطلب در دسترس نیست.');
  }finally{
   if(token===request.current)setArticlePending(false);
  }
 }

 useEffect(()=>{
  if(!publicSite){
   api<User>('/auth/me').then(account=>{setUser(account);navigate('workspace');}).catch(()=>setMode('login')).finally(()=>setSessionReady(true));
   return;
  }
  void Promise.resolve().then(()=>initialSlug?showArticle(initialSlug):load('public'));
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[publicSite,initialSlug]);

 function navigate(view:string){
  if(!confirmLeavingEditor())return;
  editorDirty.current=false;
  request.current++;
  if(window.innerWidth<=850)window.scrollTo(0,0);
  setMode(view);
  setShowPassword(false);
  setAuthErrors({});
  setPage(1);
  setEditorPending(false);
  setArticlePending(false);


  setDetail(null);
  if(['public','workspace'].includes(view))void load(view);
 }

 async function editContent(item:Content){
  await moveWorkspace('editor',item,'',true);
  const token=request.current;
  try{
   const content=await api<Content>(`/workspace/contents/${item.id}`);
   if(request.current===token)setEditing(content);
  }catch(e){
   if(request.current===token){
    setMode('workspace');
    toast.error((e as Error).message);
   }
  }finally{
   if(request.current===token)setEditorPending(false);
  }
 }
 async function moveWorkspace(view:'workspace'|'editor', content:Content|null=null, message='', pending=false){
  const update=()=>{
   flushSync(()=>{
    setEditing(content);
    navigate(view);
    setEditorPending(pending);
    if(message)toast.success(message);
   });
   if(view==='workspace') document.getElementById('workspace-heading')?.focus({preventScroll:true});
  };
  if(!document.startViewTransition||window.matchMedia('(prefers-reduced-motion: reduce)').matches){
   update();
   return;
  }
  const transition=document.startViewTransition(update);
  void transition.ready.catch(()=>{});
  await transition.updateCallbackDone;
 }
 async function act(work:()=>Promise<void>){setBusy(true);try{await work();}catch(e){toast.error((e as Error).message);}finally{setBusy(false);}}
 async function auth(event: FormEvent<HTMLFormElement>) {
  event.preventDefault();
  const form = event.currentTarget;
  const inputs = Array.from(form.querySelectorAll('input'));
  const invalidFields = inputs.filter(field => !field.validity.valid ||
    (field.name === 'fullName' && !field.value.trim()));
  const errors = Object.fromEntries(invalidFields.map(field => {
   let message = 'این فیلد را تکمیل کنید.';
   if (field.validity.typeMismatch) message = 'یک آدرس ایمیل معتبر وارد کنید.';
   else if (field.validity.tooShort) message = `دست‌کم ${formatNumber(field.minLength)} کاراکتر وارد کنید.`;
   return [field.name, message];
  }));
  setAuthErrors(errors);
  if (invalidFields.length) {
   invalidFields[0].focus();
   return;
  }
  const credentials = Object.fromEntries(new FormData(form));
  await act(async () => {
   setUser(await api<User>(`/auth/${mode}`, 'POST', credentials));
   navigate('workspace');
   toast.success(mode==='register'?'حساب شما ساخته شد.':'با موفقیت وارد شدید.');
  });
 }
 function authFieldError(name: string) {
  return authErrors[name] && <small className="auth-field-error" id={`auth-error-${name}`} role="alert">{authErrors[name]}</small>;
 }
 async function save(e:FormEvent<HTMLFormElement>){
  e.preventDefault();
  const data=new FormData(e.currentTarget);
  const publish=(e.nativeEvent as SubmitEvent).submitter?.getAttribute('value')==='publish';
  const draft={
   title:String(data.get('title')??''),slug:String(data.get('slug')??''),body:String(data.get('body')??''),
   contentType:String(data.get('contentType')??'article'),categoryIds:data.getAll('categories').map(Number),tagIds:data.getAll('tags').map(Number)
  };
  await act(async()=>{
   const saved=await api<{id:number}>(editing?`/workspace/contents/${editing.id}`:'/workspace/contents',editing?'PUT':'POST',draft);
   if(publish){
    try{await api(`/workspace/contents/${saved.id}/publish`,'POST');}
    catch(cause){
     setEditing({...editing,...draft,id:saved.id,authorId:editing?.authorId??user?.id,status:editing?.status??'draft'});
     throw new Error(`تغییرات ذخیره شد، اما انتشار انجام نشد. ${(cause as Error).message}`);
    }
   }
   editorDirty.current=false;
   await moveWorkspace('workspace',null,publish?'مطلب منتشر شد.':editing?'تغییرات ذخیره شد.':'پیش‌نویس ذخیره شد.');
  });
 }
 function open(c:Content){
  history.replaceState(null,'',`/site?slug=${encodeURIComponent(c.slug)}`);
  void showArticle(c.slug);
 }
 function signOut(){
  if(!confirmLeavingEditor())return;
  editorDirty.current=false;
  return act(async()=>{await api('/auth/logout','POST');setUser(null);setItems([]);navigate('login');toast.success('از حساب خارج شدید.');});
 }
 const menu=useRef<HTMLDialogElement>(null);
 useEffect(()=>{
  const desktop=window.matchMedia('(min-width: 851px)');
  function closeOnDesktop(){if(desktop.matches)menu.current?.close();}
  desktop.addEventListener('change',closeOnDesktop);
  return ()=>desktop.removeEventListener('change',closeOnDesktop);
 },[]);
 const brand=<Link href="/" className="cms-brand" onClick={event=>{if(!confirmLeavingEditor())event.preventDefault();}}><span><Layers size={20}/></span><strong>فیلدنوتس <small>مدیریت محتوا</small></strong></Link>;
 const navigation=<>
  {user&&<nav aria-label="داشبورد" onClick={event=>{if((event.target as HTMLElement).closest("button"))menu.current?.close();}}>
   <span className="nav-group-label">مدیریت محتوا</span>
   <button aria-label="مطالب" title="مطالب" aria-current={['workspace','editor'].includes(mode)?'page':undefined} onClick={()=>navigate('workspace')}><Files size={18}/><span>مطالب</span></button>
   {has('category.manage')&&<button aria-label="دسته‌بندی‌ها" title="دسته‌بندی‌ها" aria-current={mode==='categories'?'page':undefined} onClick={()=>navigate('categories')}><FolderTree size={18}/><span>دسته‌بندی‌ها</span></button>}
   {has('tag.manage')&&<button aria-label="برچسب‌ها" title="برچسب‌ها" aria-current={mode==='tags'?'page':undefined} onClick={()=>navigate('tags')}><TagIcon size={18}/><span>برچسب‌ها</span></button>}
   {(has('user.manage')||has('role.manage'))&&<span className="nav-group-label">مدیریت سیستم</span>}
   {has('user.manage')&&<button aria-label="کاربران" title="کاربران" aria-current={mode==='users'?'page':undefined} onClick={()=>navigate('users')}><Users size={18}/><span>کاربران</span></button>}
   {has('role.manage')&&<button aria-label="نقش‌ها و مجوزها" title="نقش‌ها و مجوزها" aria-current={mode==='roles'?'page':undefined} onClick={()=>navigate('roles')}><Shield size={18}/><span>نقش‌ها و مجوزها</span></button>}
 </nav>}
  <Link href="/site" className="cms-site-link" onClick={event=>{if(!confirmLeavingEditor())event.preventDefault();}} aria-label="مشاهدهٔ وب‌سایت" title="مشاهدهٔ وب‌سایت"><Globe size={17}/><span>مشاهدهٔ وب‌سایت</span><ArrowUpRight size={15}/></Link>
 </>;
 const showingList = mode==='workspace' || mode==='editor';
 const authenticating = mode === 'login' || mode === 'register';
 return <div className={publicSite?'public-site':`cms-dashboard${collapsed?' sidebar-collapsed':''}${['login','register'].includes(mode)?' auth-dashboard':''}`}>
 {!publicSite&&!authenticating&&<>
  <aside className="cms-sidebar">{brand}<span className="sidebar-caption">فضای مدیریت</span>{navigation}<div className="sidebar-bottom">{user&&<button className="sidebar-logout" onClick={()=>void signOut()} disabled={busy}><LogOut size={18}/><span>خروج از حساب</span></button>}<button className="sidebar-collapse" aria-label={collapsed?'باز کردن سایدبار':'جمع کردن سایدبار'} aria-expanded={!collapsed} onClick={()=>setCollapsed(!collapsed)}>{collapsed?<PanelRightOpen size={18}/>:<PanelRightClose size={18}/>}<span>جمع کردن منو</span></button></div></aside>
  <div className="mobile-header">
   {brand}
   {user ? <button className="mobile-toggle" aria-label="باز کردن منو" aria-haspopup="dialog" onClick={()=>menu.current?.showModal()}><Menu size={23}/></button>
    : <Link className="mobile-public" href="/site">سایت عمومی <ArrowUpRight size={16}/></Link>}
  </div>
  <dialog ref={menu} className="mobile-menu" aria-label="ناوبری" onClick={event=>{
   if(event.target===event.currentTarget)menu.current?.close();
  }}>
   <div className="mobile-menu-inner">
    <div className="mobile-header">{brand}<button className="mobile-toggle" aria-label="بستن منو" onClick={()=>menu.current?.close()}><X size={22}/></button></div>
    {navigation}
    {user&&<div className="mobile-user">
     <span className="cms-account"><span className="cms-avatar">{user.fullName[0]}</span>{user.fullName}</span>
     <Button variant="outline" disabled={busy} onClick={()=>{menu.current?.close();void signOut();}}>خروج</Button>
    </div>}
   </div>
  </dialog>
 </>}
 <div className="cms-body">{!authenticating&&<header><nav className="shell">
 {publicSite?<Link href="/site" className="brand">فیلدنوتس<span>.</span></Link>:<span className="cms-location"><LayoutDashboard size={17}/><span>فضای کار</span><span className="header-divider">/</span><strong>{{workspace:'مطالب',editor:'ویرایشگر',categories:'دسته‌بندی‌ها',tags:'برچسب‌ها',users:'کاربران',roles:'نقش‌ها و مجوزها',login:'ورود',register:'ثبت‌نام'}[mode]}</strong></span>}
 <div className="links">{publicSite?<Link className="button button-outline" href="/">مدیریت محتوا <ArrowUpRight size={15}/></Link>:user&&<>{mode==='workspace'&&<label className="cms-search cms-search-header"><span><Search size={16}/><span className="sr-only">جست‌وجو با عنوان</span></span><input type="search" dir="auto" placeholder="جست‌وجو با عنوان" value={contentQuery} onChange={e=>{setContentQuery(e.target.value);setPage(1);}}/></label>}<details className="cms-account-menu"><summary className="cms-account"><span className="cms-avatar" aria-hidden="true">{user.fullName.trim().slice(0,1).toUpperCase()}</span><bdi>{user.fullName}</bdi></summary><div className="cms-account-actions"><Button variant="outline" onClick={signOut}>خروج از حساب</Button></div></details></>}</div>
 </nav></header>}<main id="main" className="shell" aria-busy={!sessionReady||editorPending||articlePending||(loading&&['workspace','public'].includes(mode))}>
 {mode==='public'&&<><section className="hero"><div><div className="eyebrow">فیلدنوتس</div><h1>آخرین مطالب</h1></div><p>مقاله‌ها، راهنماها و تازه‌های سایت</p></section><div className="rule"/><form className="filters" onSubmit={e=>{e.preventDefault();void load('public');}}><label>جست‌وجو در سایت<input type="search" dir="auto" value={query} onChange={e=>setQuery(e.target.value)} placeholder="عنوان یا موضوعی را جست‌وجو کنید…"/></label><label>دسته‌بندی<select value={category} onChange={e=>setCategory(e.target.value)}><option value="">همهٔ دسته‌بندی‌ها</option>{categories.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label><label>نوع مطلب<select value={publicType} onChange={e=>setPublicType(e.target.value)}><option value="">مقاله‌ها و صفحه‌ها</option><option value="article">مقاله‌ها</option><option value="page">صفحه‌ها</option></select></label><Button>جست‌وجو</Button></form><LoadingRegion pending={loading} placeholder={<StorySkeleton/>}>{items.length?<div className="grid">{items.map(c=><article className="story" key={c.id}><div className="eyebrow">{contentTypeLabel(c.contentType)}</div><h2><a href={`/site?slug=${c.slug}`} onClick={e=>{e.preventDefault();void open(c);}}>{c.title}</a></h2><p>{c.excerpt}</p><div className="meta">{c.authorName} · {c.publishedAt?formatDate(c.publishedAt):''}</div></article>)}</div>:<div className="empty"><BookOpen size={28} style={{margin:'0 auto 12px'}}/><h2>مطلبی پیدا نشد</h2><p className="muted">عبارت دیگری را جست‌وجو کنید یا بعداً برای خواندن مطالب تازه برگردید.</p></div>}</LoadingRegion></>}
 {authenticating && <section className="auth-layout">
  <div className="auth-entry">
   <div className="auth-masthead">
    <Link className="auth-logo" href="/site"><Layers size={24}/> فیلدنوتس</Link>
    <Link href="/site">مشاهدهٔ سایت <ArrowUpRight size={16}/></Link>
   </div>
   <div className="panel">
  <LoadingRegion pending={!sessionReady} placeholder={<>
  <h1><Bar width="72%"/></h1>
  <div className="form">
   <label><Bar width="4rem"/><input disabled/></label>
   <label><Bar width="6rem"/><input disabled/></label>
   <span className="button">ورود</span>
  </div>
  <p className="muted"><span className="button">ساخت حساب</span></p>
 </>}>
    <h1>{mode==='login'?'ورود به پنل مدیریت':'ساخت حساب نویسنده'}</h1>
    <p className="auth-hint">{mode==='login'?'برای ورود، ایمیل و رمز عبور خود را وارد کنید.':'برای ساخت حساب، مشخصات خود را وارد کنید.'}</p>
    <form className="form" noValidate onSubmit={auth} onInput={event=>{
      const field = event.target;
      if (field instanceof HTMLInputElement && authErrors[field.name]) {
       setAuthErrors(previous => ({...previous, [field.name]: ''}));
      }
    }}>
     {mode==='register' && <label>نام و نام خانوادگی<input name="fullName" dir="auto" autoComplete="name" required maxLength={150} aria-invalid={!!authErrors.fullName} aria-describedby={authErrors.fullName ? "auth-error-fullName" : undefined}/>{authFieldError("fullName")}</label>}
     <label>ایمیل
      <span className="auth-field">
       <Mail size={18} aria-hidden="true"/>
       <input name="email" placeholder="name@example.com" dir="ltr" type="email" autoComplete={mode==='login'?'username':'email'} required maxLength={255} aria-invalid={!!authErrors.email} aria-describedby={authErrors.email ? "auth-error-email" : undefined}/>
      </span>
      {authFieldError("email")}
     </label>
     <label>رمز عبور
      <span className="auth-field">
       <input aria-invalid={!!authErrors.password} aria-describedby={authErrors.password ? 'auth-error-password' : mode==='register' ? 'password-help' : undefined} name="password" dir="ltr" type={showPassword?'text':'password'} autoComplete={mode==='register'?'new-password':'current-password'} required minLength={10} maxLength={128}/>
       <button type="button" aria-label={showPassword?'مخفی کردن رمز عبور':'نمایش رمز عبور'} aria-pressed={showPassword} onClick={()=>setShowPassword(!showPassword)}>{showPassword?<EyeOff size={19}/>:<Eye size={19}/>}</button>
      </span>
      {authFieldError("password")}
     </label>
     {mode==='register' && <span id="password-help" className="muted">دست‌کم ۱۰ کاراکتر وارد کنید.</span>}
     <Button disabled={busy}>{busy?'لطفاً منتظر بمانید…':mode==='login'?'ورود':'ساخت حساب'}<ArrowLeft size={18} aria-hidden="true"/></Button>
    </form>
    <p className="auth-switch">{mode==='login'?'حساب نویسنده ندارید؟':'حساب کاربری دارید؟'}
     <button disabled={busy} onClick={()=>navigate(mode==='login'?'register':'login')}>{mode==='login'?'ساخت حساب':'ورود'}</button>
    </p>
   </LoadingRegion>
   </div>
  </div>
  <WorkspacePreview/>
 </section>}
 {mode==='article'&&<article className="article"><button className="back" onClick={()=>{history.replaceState(null,'','/site');navigate('public');}}>→ بازگشت به مطالب</button><LoadingRegion pending={articlePending} placeholder={<ArticleSkeleton/>}>{detail&&<><div className="eyebrow" style={{marginTop:30}}>{contentTypeLabel(detail.contentType)}</div><h1>{detail.title}</h1><p className="meta">{detail.authorName} {detail.publishedAt&&`· ${formatDate(detail.publishedAt)}`}</p><div className="article-body" dir="auto">{detail.body}</div></>}</LoadingRegion></article>}
 {(user||!sessionReady)&&['workspace','editor','categories','users','tags','roles'].includes(mode)&&<section className="workspace"><div className={`toolbar ${mode==='workspace'?'workspace-toolbar':''}`}><div><h1 id="workspace-heading" tabIndex={-1} className="section-title">{{workspace:'مطالب',editor:'مطالب',categories:'دسته‌بندی‌ها',users:'کاربران',tags:'برچسب‌ها',roles:'نقش‌ها و مجوزها'}[mode]}</h1></div>{showingList&&(!sessionReady||has('content.create'))&&<Button className="cms-motion-action" disabled={loading||!sessionReady} onClick={()=>moveWorkspace('editor')}><Plus size={16}/>ایجاد محتوا</Button>}</div>
 {showingList&&<><div className="cms-stats">{[['همهٔ مطالب',''],['پیش‌نویس‌ها','draft'],['منتشرشده','published'],['لغو انتشارشده','unpublished']].map(([label,status])=><button key={label} aria-pressed={statusFilter===status} onClick={()=>{setStatusFilter(status);setPage(1);}}><span>{label}</span><strong>{loading?<Bar width="1.1em"/>:formatNumber(status?items.filter(c=>c.status===status).length:items.length)}</strong></button>)}</div><div className="content-controls"><label className="cms-search cms-search-mobile"><span><Search size={16}/><span className="sr-only">جست‌وجو با عنوان</span></span><input type="search" dir="auto" placeholder="جست‌وجو با عنوان" value={contentQuery} onChange={e=>{setContentQuery(e.target.value);setPage(1);}}/></label><label className="sort-control">مرتب‌سازی<select value={sort} onChange={event=>{setSort(event.target.value);setPage(1);}}><option value="updated">آخرین ویرایش</option><option value="title">عنوان مطلب</option></select></label><span className="result-count">{formatNumber(filteredItems.length)} مطلب</span></div></>}
 {showingList&&<LoadingRegion pending={loading} placeholder={<RecordSkeleton section="content"
  actions={!sessionReady?3:Number(has('content.edit_any')||has('content.edit_own'))+Number(has('content.publish'))+Number(has('content.delete_any')||has('content.delete_own'))}
  count={Math.min(filteredItems.length||4,8)}/>}>{loadFailed&&!items.length?<div className="empty"><Button variant="outline" onClick={()=>void load()}>تلاش دوباره</Button></div>:filteredItems.length?<div className="table-wrap content-list"><table>
   <thead><tr><th>عنوان</th><th>نوع</th><th>نویسنده</th><th>وضعیت</th><th>آخرین ویرایش</th><th>عملیات</th></tr></thead>
   <tbody>{visibleItems.map(c=><tr key={c.id}>
    <td><bdi>{c.title}</bdi></td>
    <td>{contentTypeLabel(c.contentType)}</td>
    <td><bdi>{c.authorName}</bdi></td>
    <td><span className={`badge ${c.status}`}>{statusLabel(c.status)}</span></td>
    <td>{c.updatedAt?formatDate(c.updatedAt):'—'}</td>
    <td>{(canEdit(c)||canPublish(c)||canDelete(c))&&<details className="row-actions" name="content-actions"
      onKeyDown={event=>{if(event.key==='Escape'){event.currentTarget.open=false;event.currentTarget.querySelector('summary')?.focus();}}}
      onBlur={event=>{if(!event.currentTarget.contains(event.relatedTarget))event.currentTarget.open=false;}}
      onClick={event=>{if((event.target as HTMLElement).closest('button'))event.currentTarget.open=false;}}>
     <summary aria-label={`عملیات ${c.title}`}><Ellipsis size={19}/></summary>
     <div>
      {canEdit(c)&&<Button variant="ghost" disabled={busy} onClick={()=>void editContent(c)}>ویرایش</Button>}
      {canPublish(c)&&<Button variant="ghost" disabled={busy} onClick={()=>act(async()=>{await api(`/workspace/contents/${c.id}/${c.status==='published'?'unpublish':'publish'}`,'POST');toast.success(c.status==='published'?'انتشار مطلب لغو شد.':'مطلب منتشر شد.');await load();})}>{c.status==='published'?'لغو انتشار':'انتشار'}</Button>}
      {canDelete(c)&&<Button variant="ghost" disabled={busy} onClick={()=>{setDeleting(c);deleteDialog.current?.showModal();}}>حذف</Button>}
     </div>
    </details>}</td>
   </tr>)}</tbody></table><nav className="list-pagination" aria-label="صفحه‌بندی مطالب"><Button variant="ghost" disabled={currentPage===1} onClick={()=>setPage(currentPage-1)}>قبلی</Button><span>صفحهٔ {formatNumber(currentPage)} از {formatNumber(pageCount)}</span><Button variant="ghost" disabled={currentPage===pageCount} onClick={()=>setPage(currentPage+1)}>بعدی</Button></nav></div>:<div className="empty"><h2>{items.length?"نتیجه‌ای پیدا نشد":"هنوز محتوایی اضافه نشده"}</h2><p className="muted">{items.length?"عبارت جست‌وجو یا فیلتر وضعیت را تغییر دهید.":"برای شروع یک مقاله یا صفحه بسازید."}</p></div>}</LoadingRegion>}
 {mode==='editor'&&<dialog className="content-dialog" aria-label={editing?'ویرایش مطلب':'ایجاد محتوا'}
   ref={element=>{if(element&&!element.open)element.showModal();}}
   onCancel={event=>{
    event.preventDefault();
    if(!busy) event.currentTarget.querySelector<HTMLButtonElement>('.editor-back')?.click();
   }}>
   <LoadingRegion pending={editorPending} placeholder={
  <ContentEditor content={editing} categories={[]} tags={[]} canPublish={!!editing&&canPublish(editing)}
   busy={false} placeholder onBack={()=>{}} onSave={()=>{}}/>
 }><ContentEditor key={editing?.id??'new'} content={editing} categories={categories} tags={tags}
  canPublish={editing ? canPublish(editing) : has('content.publish')} busy={busy} onDirtyChange={dirty=>{editorDirty.current=dirty;}} onBack={()=>moveWorkspace('workspace')} onSave={save}/></LoadingRegion></dialog>}
 {user&&mode==='categories'&&has('category.manage')&&<AdminPanel key="categories" section="categories" account={user}/>}
 {user&&mode==='users'&&has('user.manage')&&<AdminPanel key="users" section="users" account={user}/>}
 {user&&mode==='roles'&&has('role.manage')&&<AccessPanel/>}
 {user&&mode==='tags'&&has('tag.manage')&&<AdminPanel key="tags" section="tags" account={user}/>}
 </section>}</main>{publicSite&&<footer><div className="shell"><span>فیلدنوتس</span><span>مدیریت محتوا</span></div></footer>}</div><dialog ref={deleteDialog} className="cms-confirm" onClose={()=>setDeleting(null)}><h2>حذف مطلب</h2><p>آیا می‌خواهید «{deleting?.title}» را حذف کنید؟ این کار قابل بازگشت نیست.</p><div className="actions"><Button variant="outline" disabled={busy} onClick={()=>deleteDialog.current?.close()}>انصراف</Button><Button variant="destructive" disabled={busy} onClick={()=>{if(deleting)void act(async()=>{await api(`/workspace/contents/${deleting.id}`,'DELETE');deleteDialog.current?.close();toast.success('مطلب حذف شد.');await load();});}}>حذف مطلب</Button></div></dialog></div>;
}
