'use client';
import { contentTypeLabel, formatDate, formatNumber, statusLabel, normalizeSearch } from '@/lib/fa';
import Link from 'next/link';
import './cms-design.css';
import { flushSync } from 'react-dom';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Menu, X, ArrowUpRight, BookOpen, Plus, LayoutDashboard, Files, FolderTree, Users, Search, Globe, Layers, Tag as TagIcon, Shield, PanelRightClose, PanelRightOpen, Eye, EyeOff, LogOut } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ContentEditor } from '@/components/content-editor';
import { ArticleSkeleton, Bar, LoadingRegion, RecordSkeleton, StorySkeleton } from '@/components/loading';
import { DashboardOverview } from './dashboard-overview';
import { WorkspaceTools } from './workspace-tools';
import { AdminPanel } from '@/components/admin-panel';
import { api, type User, type Content, type Category, type Tag } from '@/lib/api';
export default function Cms({publicSite=false, initialSlug, sessionHint=false}:{publicSite?:boolean;initialSlug?:string;sessionHint?:boolean}){
 const [user,setUser]=useState<User|null>(null),[mode,setMode]=useState(initialSlug?'article':publicSite?'public':sessionHint?'overview':'login'),[items,setItems]=useState<Content[]>([]),[categories,setCategories]=useState<Category[]>([]),[tags,setTags]=useState<Tag[]>([]),[detail,setDetail]=useState<Content|null>(null),[editing,setEditing]=useState<Content|null>(null),[error,setError]=useState(''),[notice,setNotice]=useState(''),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[query,setQuery]=useState(''),[category,setCategory]=useState(''),[publicType,setPublicType]=useState('');
 const [sessionReady,setSessionReady]=useState(publicSite),[statusFilter,setStatusFilter]=useState(''),[contentQuery,setContentQuery]=useState('');
 const [collapsed,setCollapsed]=useState(false);
 const [showPassword,setShowPassword]=useState(false);
 const [sort,setSort]=useState('updated');
 const [page,setPage]=useState(1);
 const [deleting,setDeleting]=useState<Content|null>(null);
 const deleteDialog=useRef<HTMLDialogElement>(null);
 const filteredItems=items.filter(c=>(!statusFilter||c.status===statusFilter)&&(!contentQuery||normalizeSearch(c.title).includes(normalizeSearch(contentQuery)))).sort((a,b)=>sort==='title'?a.title.localeCompare(b.title,'fa'):String(b.updatedAt??'').localeCompare(String(a.updatedAt??'')));
 const pageCount=Math.max(1,Math.ceil(filteredItems.length/10));
 const currentPage=Math.min(page,pageCount);
 const visibleItems=filteredItems.slice((currentPage-1)*10,currentPage*10);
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
  setError('');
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
   if(token===request.current)setError((e as Error).message);
  }finally{
   if(token===request.current)setLoading(false);
  }
 }

 async function showArticle(slug:string){
  const token=++request.current;
  setMode('article');
  setDetail(null);
  setArticlePending(true);
  setError('');
  window.scrollTo(0,0);
  try{
   const article=await api<Content>(`/contents/${encodeURIComponent(slug)}`);
   if(token===request.current)setDetail(article);
  }catch{
   if(token===request.current)setError('این مطلب در دسترس نیست.');
  }finally{
   if(token===request.current)setArticlePending(false);
  }
 }

 useEffect(()=>{
  if(!publicSite){
   api<User>('/auth/me').then(account=>{setUser(account);navigate('overview');}).catch(()=>setMode('login')).finally(()=>setSessionReady(true));
   return;
  }
  void Promise.resolve().then(()=>initialSlug?showArticle(initialSlug):load('public'));
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[publicSite,initialSlug]);

 function navigate(view:string){
  request.current++;
  if(window.innerWidth<=850)window.scrollTo(0,0);
  setMode(view);
  setShowPassword(false);
  setPage(1);
  setEditorPending(false);
  setArticlePending(false);
  setError('');
  setNotice('');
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
    setError((e as Error).message);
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
    if(message)setNotice(message);
   });
   document.getElementById('workspace-heading')?.focus({preventScroll:true});
  };
  if(!document.startViewTransition||window.matchMedia('(prefers-reduced-motion: reduce)').matches){
   update();
   return;
  }
  const transition=document.startViewTransition(update);
  void transition.ready.catch(()=>{});
  await transition.updateCallbackDone;
 }
 async function act(work:()=>Promise<void>){setBusy(true);setError('');setNotice('');try{await work();}catch(e){setError((e as Error).message);}finally{setBusy(false);}}
 async function auth(e:FormEvent<HTMLFormElement>){e.preventDefault();const data=Object.fromEntries(new FormData(e.currentTarget));await act(async()=>{setUser(await api<User>(`/auth/${mode}`, 'POST',data));navigate('overview');});}
 async function save(e:FormEvent<HTMLFormElement>){
  e.preventDefault();
  const data=new FormData(e.currentTarget);
  const publish=(e.nativeEvent as SubmitEvent).submitter?.getAttribute('value')==='publish';
  const draft={
   title:String(data.get('title')??''),slug:String(data.get('slug')??''),body:String(data.get('body')??''),
   contentType:String(data.get('contentType')??'article'),categoryIds:data.getAll('categories').map(Number),tagIds:data.getAll('tags').map(Number),
   bodyFormat:data.get('bodyFormat')==='html'?'html' as const:'plain' as const,
   coverImageId:data.get('coverImageId')?Number(data.get('coverImageId')):null,
   rowVersion:String(data.get('rowVersion')||editing?.rowVersion||'')||undefined,
   draftId:String(data.get('draftId')||'')||undefined,
   draftRowVersion:String(data.get('draftRowVersion')||'')||undefined,
  };
  await act(async()=>{
   const saved=await api<{id:number}>(editing?`/workspace/contents/${editing.id}`:'/workspace/contents',editing?'PUT':'POST',draft);
   if(draft.draftId){
    const storageKey=`fieldnotes-draft-${user?.id??'session'}-${editing?.id??'new'}`;
    try{if(localStorage.getItem(storageKey)===draft.draftId)localStorage.removeItem(storageKey);}catch{}
   }
   if(publish){
    try{await api(`/workspace/contents/${saved.id}/publish`,'POST');}
    catch(cause){
     const persisted=await api<Content>(`/workspace/contents/${saved.id}`).catch(()=>null);
     setEditing(persisted??{...editing,...draft,id:saved.id,rowVersion:undefined,authorId:editing?.authorId??user?.id,status:editing?.status??'draft'});
     throw new Error(`تغییرات ذخیره شد، اما انتشار انجام نشد. ${(cause as Error).message}`);
    }
   }
   await moveWorkspace('workspace',null,publish?'مطلب منتشر شد.':editing?'تغییرات ذخیره شد.':'پیش‌نویس ذخیره شد.');
  });
 }
 function open(c:Content){
  history.replaceState(null,'',`/site?slug=${encodeURIComponent(c.slug)}`);
  void showArticle(c.slug);
 }
 function signOut(){
  return act(async()=>{await api('/auth/logout','POST');setUser(null);setItems([]);navigate('login');});
 }
 const menu=useRef<HTMLDialogElement>(null);
 useEffect(()=>{
  const desktop=window.matchMedia('(min-width: 851px)');
  function closeOnDesktop(){if(desktop.matches)menu.current?.close();}
  desktop.addEventListener('change',closeOnDesktop);
  return ()=>desktop.removeEventListener('change',closeOnDesktop);
 },[]);
 const brand=<Link href="/" className="cms-brand"><span><Layers size={20}/></span><strong>فیلدنوتس <small>داشبورد مدیریت</small></strong></Link>;
 const navigation=<>
  {user&&<nav aria-label="داشبورد" onClick={event=>{if((event.target as HTMLElement).closest("button"))menu.current?.close();}}>
   <button aria-label="نمای کلی" title="نمای کلی" aria-current={mode==='overview'?'page':undefined} onClick={()=>navigate('overview')}><LayoutDashboard size={18}/><span>نمای کلی</span></button>
   <button aria-label="مطالب" title="مطالب" aria-current={['workspace','editor'].includes(mode)?'page':undefined} onClick={()=>mode==='editor'?moveWorkspace('workspace'):navigate('workspace')}><Files size={18}/><span>مطالب</span></button>
   {has('category.manage')&&<button aria-label="دسته‌بندی‌ها" title="دسته‌بندی‌ها" aria-current={mode==='categories'?'page':undefined} onClick={()=>navigate('categories')}><FolderTree size={18}/><span>دسته‌بندی‌ها</span></button>}
   {has('tag.manage')&&<button aria-label="برچسب‌ها" title="برچسب‌ها" aria-current={mode==='tags'?'page':undefined} onClick={()=>navigate('tags')}><TagIcon size={18}/><span>برچسب‌ها</span></button>}
   {has('user.manage')&&<button aria-label="کاربران" title="کاربران" aria-current={mode==='users'?'page':undefined} onClick={()=>navigate('users')}><Users size={18}/><span>کاربران</span></button>}
   {has('role.manage')&&<button aria-label="نقش‌ها و مجوزها" title="نقش‌ها و مجوزها" aria-current={mode==='roles'?'page':undefined} onClick={()=>navigate('roles')}><Shield size={18}/><span>نقش‌ها و مجوزها</span></button>}
 </nav>}
  <Link href="/site" className="cms-site-link" aria-label="مشاهدهٔ وب‌سایت" title="مشاهدهٔ وب‌سایت"><Globe size={17}/><span>مشاهدهٔ وب‌سایت</span><ArrowUpRight size={15}/></Link>
 </>;
 return <div className={publicSite?'public-site':`cms-dashboard${collapsed?' sidebar-collapsed':''}${['login','register'].includes(mode)?' auth-dashboard':''}`}>
 {!publicSite&&<>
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
 <div className="cms-body"><header><nav className="shell">
 {publicSite?<Link href="/site" className="brand">فیلدنوتس<span>.</span></Link>:<span className="cms-location"><LayoutDashboard size={17}/><span>فضای کار</span><span className="header-divider">/</span><strong>{{overview:'نمای کلی',workspace:'مطالب',editor:'ویرایشگر',categories:'دسته‌بندی‌ها',tags:'برچسب‌ها',users:'کاربران',roles:'نقش‌ها و مجوزها',login:'ورود',register:'ثبت‌نام'}[mode]}</strong></span>}
 <div className="links">{user&&!publicSite&&<WorkspaceTools user={user} navigate={navigate} onCreate={()=>void moveWorkspace('editor')} onEdit={item=>void editContent(item)}/>} {publicSite?<Link className="button button-outline" href="/">داشبورد مدیریت <ArrowUpRight size={15}/></Link>:user&&<><span className="cms-account"><span className="cms-avatar" aria-hidden="true">{user.fullName.trim().slice(0,1).toUpperCase()}</span>{user.fullName}</span><Button variant="outline" onClick={signOut}>خروج</Button></>}</div>
 </nav></header><main id="main" className="shell" aria-busy={!sessionReady||editorPending||articlePending||(loading&&['workspace','public'].includes(mode))}>
 {user&&!publicSite&&<div className="mobile-workspace-tools"><WorkspaceTools user={user} navigate={navigate} onCreate={()=>void moveWorkspace('editor')} onEdit={item=>void editContent(item)}/></div>}
 {error&&<div role="alert" className="error" style={{marginTop:20}}>{error}</div>}{notice&&<div role="status" className="notice" style={{marginTop:20}}>{notice}</div>}
 {user&&mode==='overview'&&<DashboardOverview user={user} onCreate={()=>void moveWorkspace('editor')} onEdit={item=>void editContent(item)} onFilter={status=>{setStatusFilter(status);navigate('workspace');}}/>}
 {mode==='public'&&<><section className="hero"><div><div className="eyebrow">نشریهٔ دانشگاه</div><h1>کشف‌های کوچک،<br/>نگاه‌های مشترک</h1></div><p>جایی برای ایده‌ها، پژوهش‌ها و روایت‌های جامعهٔ دانشگاه.</p></section><div className="rule"/><form className="filters" onSubmit={e=>{e.preventDefault();void load('public');}}><label>جست‌وجو در نشریه<input type="search" dir="auto" value={query} onChange={e=>setQuery(e.target.value)} placeholder="عنوان یا موضوعی را جست‌وجو کنید…"/></label><label>دسته‌بندی<select value={category} onChange={e=>setCategory(e.target.value)}><option value="">همهٔ دسته‌بندی‌ها</option>{categories.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label><label>نوع مطلب<select value={publicType} onChange={e=>setPublicType(e.target.value)}><option value="">مقاله‌ها و صفحه‌ها</option><option value="article">مقاله‌ها</option><option value="page">صفحه‌ها</option></select></label><Button>جست‌وجو</Button></form><LoadingRegion pending={loading} placeholder={<StorySkeleton/>}>{items.length?<div className="grid">{items.map(c=><article className="story" key={c.id}><div className="eyebrow">{contentTypeLabel(c.contentType)}</div><h2><a href={`/site?slug=${c.slug}`} onClick={e=>{e.preventDefault();void open(c);}}>{c.title}</a></h2><p>{c.excerpt}</p><div className="meta">{c.authorName} · {c.publishedAt?formatDate(c.publishedAt):''}</div></article>)}</div>:<div className="empty"><BookOpen size={28} style={{margin:'0 auto 12px'}}/><h2>مطلبی پیدا نشد</h2><p className="muted">عبارت دیگری را جست‌وجو کنید یا بعداً برای خواندن مطالب تازه برگردید.</p></div>}</LoadingRegion></>}
 {['login','register'].includes(mode)&&<section className="auth-layout"><aside className="auth-intro"><div className="auth-monogram"><Layers size={32}/></div><p className="eyebrow">فیلدنوتس، نشریهٔ دانشگاه</p><h2>ایده‌ها از اینجا<br/>شروع می‌شوند.</h2><p>فضایی برای نوشتن، به‌اشتراک‌گذاشتن و الهام‌گرفتن از روایت‌های جامعهٔ دانشگاه.</p><div className="auth-lines" aria-hidden="true"><span/><span/><span/><span/></div><span className="auth-intro-footer">هر نگاه، آغاز یک روایت تازه است.</span></aside><div className="panel">
 <LoadingRegion pending={!sessionReady} placeholder={<>
  <h1><Bar width="72%"/></h1>
  <div className="form">
   <label><Bar width="4rem"/><input disabled/></label>
   <label><Bar width="6rem"/><input disabled/></label>
   <span className="button">ورود</span>
  </div>
  <p className="muted"><span className="button">ساخت حساب</span></p>
 </>}><h1>{mode==='login'?'ورود به پنل مدیریت':'ساخت حساب نویسنده'}</h1><form className="form" onSubmit={auth}>{mode==='register'&&<label>نام و نام خانوادگی<input name="fullName" dir="auto" autoComplete="name" required maxLength={150}/></label>}<label>ایمیل<input name="email" dir="ltr" type="email" autoComplete="email" required maxLength={255}/></label><label>رمز عبور<span className="password-field"><input aria-describedby={mode==='register'?'password-help':undefined} name="password" dir="ltr" type={showPassword?'text':'password'} autoComplete={mode==='register'?'new-password':'current-password'} required minLength={10} maxLength={128}/><button type="button" aria-label={showPassword?'مخفی کردن رمز عبور':'نمایش رمز عبور'} aria-pressed={showPassword} onClick={()=>setShowPassword(!showPassword)}>{showPassword?<EyeOff size={18}/>:<Eye size={18}/>}</button></span></label>{mode==='register'&&<span id="password-help" className="muted">دست‌کم ۱۰ کاراکتر وارد کنید.</span>}<Button disabled={busy}>{busy?'لطفاً منتظر بمانید…':mode==='login'?'ورود':'ساخت حساب'}</Button></form><p className="muted">{mode==='login'?'حساب نویسنده ندارید؟':'حساب کاربری دارید؟'} <button className="button button-ghost" onClick={()=>navigate(mode==='login'?'register':'login')}>{mode==='login'?'ساخت حساب':'ورود'}</button></p></LoadingRegion></div></section>}
 {mode==='article'&&<article className="article"><button className="back" onClick={()=>{history.replaceState(null,'','/site');navigate('public');}}>→ بازگشت به نشریه</button><LoadingRegion pending={articlePending} placeholder={<ArticleSkeleton/>}>{detail&&<><div className="eyebrow" style={{marginTop:30}}>{contentTypeLabel(detail.contentType)}</div><h1>{detail.title}</h1><p className="meta">{detail.authorName} {detail.publishedAt&&`· ${formatDate(detail.publishedAt)}`}</p>{detail.bodyFormat==='html'?<div className="article-body rich-article-body" dir="auto" dangerouslySetInnerHTML={{__html:detail.body??''}}/>:<div className="article-body" dir="auto">{detail.body}</div>}</>}</LoadingRegion></article>}
 {(user||!sessionReady)&&['workspace','editor','categories','users','tags','roles'].includes(mode)&&<section className="workspace">{mode!=='editor'&&<div className={`toolbar ${mode==='workspace'?'workspace-toolbar':''}`}><div><h1 id="workspace-heading" tabIndex={-1} className="section-title">{{overview:'نمای کلی',workspace:'مطالب',editor:editing?'ویرایش مطلب':'مطلب جدید',categories:'دسته‌بندی‌ها',users:'کاربران',tags:'برچسب‌ها',roles:'نقش‌ها و مجوزها'}[mode]}</h1></div>{mode==='workspace'&&(!sessionReady||has('content.create'))&&<Button className="cms-motion-action" disabled={loading||!sessionReady} onClick={()=>moveWorkspace('editor')}><Plus size={16}/>مطلب جدید</Button>}</div>}
 {mode==='workspace'&&<><div className="cms-stats">{[['همهٔ مطالب',''],['پیش‌نویس‌ها','draft'],['منتشرشده','published'],['لغو انتشارشده','unpublished']].map(([label,status])=><button key={label} aria-pressed={statusFilter===status} onClick={()=>{setStatusFilter(status);setPage(1);}}><span>{label}</span><strong>{loading?<Bar width="1.1em"/>:formatNumber(status?items.filter(c=>c.status===status).length:items.length)}</strong></button>)}</div><div className="content-controls"><label className="cms-search"><span><Search size={16}/><span className="sr-only">جست‌وجو با عنوان</span></span><input type="search" dir="auto" placeholder="جست‌وجو با عنوان" value={contentQuery} onChange={e=>{setContentQuery(e.target.value);setPage(1);}}/></label><label className="sort-control">مرتب‌سازی<select value={sort} onChange={event=>{setSort(event.target.value);setPage(1);}}><option value="updated">آخرین ویرایش</option><option value="title">عنوان مطلب</option></select></label><span className="result-count">{formatNumber(filteredItems.length)} مطلب</span></div></>}
 {mode==='workspace'&&<LoadingRegion pending={loading} placeholder={<RecordSkeleton section="content"
  actions={!sessionReady?3:Number(has('content.edit_any')||has('content.edit_own'))+Number(has('content.publish'))+Number(has('content.delete_any')||has('content.delete_own'))}
  count={Math.min(filteredItems.length||4,8)}/>}>{filteredItems.length?<div className="table-wrap content-list"><table><thead><tr><th>عنوان</th><th>نویسنده</th><th>وضعیت</th><th>عملیات</th></tr></thead><tbody>{visibleItems.map(c=><tr key={c.id}><td><span dir="auto">{c.title}</span><div className="muted">{contentTypeLabel(c.contentType)}</div></td><td data-label="نویسنده">{c.authorName}</td><td><span className={`badge ${c.status}`}>{statusLabel(c.status)}</span></td><td><div className="actions">{canEdit(c)&&<Button variant="outline" disabled={busy} onClick={()=>void editContent(c)}>ویرایش</Button>}{canPublish(c)&&<Button variant="outline" onClick={()=>act(async()=>{await api(`/workspace/contents/${c.id}/${c.status==='published'?'unpublish':'publish'}`,'POST');await load();})}>{c.status==='published'?'لغو انتشار':'انتشار'}</Button>}{canDelete(c)&&<Button variant="ghost" onClick={()=>{setDeleting(c);deleteDialog.current?.showModal();}}>حذف</Button>}</div></td></tr>)}</tbody></table><nav className="list-pagination" aria-label="صفحه‌بندی مطالب"><Button variant="ghost" disabled={currentPage===1} onClick={()=>setPage(currentPage-1)}>قبلی</Button><span>صفحهٔ {formatNumber(currentPage)} از {formatNumber(pageCount)}</span><Button variant="ghost" disabled={currentPage===pageCount} onClick={()=>setPage(currentPage+1)}>بعدی</Button></nav></div>:<div className="empty"><h2>مطلبی پیدا نشد</h2><p className="muted">{items.length?"عبارت جست‌وجو یا فیلتر وضعیت را تغییر دهید.":"برای شروع یک مقاله یا صفحه بسازید."}</p></div>}</LoadingRegion>}
 {mode==='editor'&&<LoadingRegion pending={editorPending} placeholder={
  <ContentEditor content={editing} categories={[]} tags={[]} canPublish={!!editing&&canPublish(editing)}
   busy={false} placeholder onBack={()=>{}} onSave={()=>{}}/>
 }><ContentEditor key={editing?.id??'new'} userId={user?.id} content={editing} categories={categories} tags={tags}
  canPublish={editing ? canPublish(editing) : has('content.publish')} busy={busy} onBack={()=>moveWorkspace('workspace')} onSave={save}/></LoadingRegion>}
 {user&&mode==='categories'&&has('category.manage')&&<AdminPanel key="categories" section="categories" account={user}/>}
 {user&&mode==='users'&&has('user.manage')&&<AdminPanel key="users" section="users" account={user}/>}
 {user&&mode==='roles'&&has('role.manage')&&<AdminPanel key="roles" section="roles" account={user}/>}
 {user&&mode==='tags'&&has('tag.manage')&&<AdminPanel key="tags" section="tags" account={user}/>}
 </section>}</main>{publicSite&&<footer><div className="shell"><span>فیلدنوتس · نشریهٔ دانشگاه</span><span>برای ذهن‌های جست‌وجوگر</span></div></footer>}</div><dialog ref={deleteDialog} className="cms-confirm" onClose={()=>setDeleting(null)}><h2>حذف مطلب</h2><p>آیا می‌خواهید «{deleting?.title}» را حذف کنید؟ این کار قابل بازگشت نیست.</p><div className="actions"><Button variant="outline" disabled={busy} onClick={()=>deleteDialog.current?.close()}>انصراف</Button><Button variant="destructive" disabled={busy} onClick={()=>{if(deleting)void act(async()=>{await api(`/workspace/contents/${deleting.id}`,'DELETE');deleteDialog.current?.close();await load();});}}>حذف مطلب</Button></div></dialog></div>;
}
