'use client';
import Link from 'next/link';
import { flushSync } from 'react-dom';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Menu, X, ArrowUpRight, BookOpen, Plus, LayoutDashboard, Files, FolderTree, Users, Search, Globe, Layers, Tag as TagIcon, Shield } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ContentEditor } from '@/components/content-editor';
import { ArticleSkeleton, Bar, LoadingRegion, RecordSkeleton, StorySkeleton } from '@/components/loading';
import { AdminPanel } from '@/components/admin-panel';
import { api, type User, type Content, type Category, type Tag } from '@/lib/api';
export default function Cms({publicSite=false, initialSlug, sessionHint=false}:{publicSite?:boolean;initialSlug?:string;sessionHint?:boolean}){
 const [user,setUser]=useState<User|null>(null),[mode,setMode]=useState(initialSlug?'article':publicSite?'public':sessionHint?'workspace':'login'),[items,setItems]=useState<Content[]>([]),[categories,setCategories]=useState<Category[]>([]),[tags,setTags]=useState<Tag[]>([]),[detail,setDetail]=useState<Content|null>(null),[editing,setEditing]=useState<Content|null>(null),[error,setError]=useState(''),[notice,setNotice]=useState(''),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[query,setQuery]=useState(''),[category,setCategory]=useState(''),[publicType,setPublicType]=useState('');
 const [sessionReady,setSessionReady]=useState(publicSite),[statusFilter,setStatusFilter]=useState(''),[contentQuery,setContentQuery]=useState('');
 const filteredItems=items.filter(c=>(!statusFilter||c.status===statusFilter)&&(!contentQuery||c.title.toLowerCase().includes(contentQuery.toLowerCase())));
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
   if(token===request.current)setError('This content is unavailable.');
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
  request.current++;
  if(window.innerWidth<=850)window.scrollTo(0,0);
  setMode(view);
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
 async function auth(e:FormEvent<HTMLFormElement>){e.preventDefault();const data=Object.fromEntries(new FormData(e.currentTarget));await act(async()=>{setUser(await api<User>(`/auth/${mode}`, 'POST',data));navigate('workspace');});}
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
     throw new Error(`Changes saved. Publication failed. ${(cause as Error).message}`);
    }
   }
   await moveWorkspace('workspace',null,publish?'Content published.':editing?'Changes saved.':'Draft saved.');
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
 const brand=<Link href="/" className="cms-brand"><span><Layers size={20}/></span><strong>Fieldnotes <small>CMS Dashboard</small></strong></Link>;
 const navigation=<>
  {user&&<nav aria-label="Dashboard" onClick={event=>{if((event.target as HTMLElement).closest("button"))menu.current?.close();}}>
   <button aria-current={['workspace','editor'].includes(mode)?'page':undefined} onClick={()=>mode==='editor'?moveWorkspace('workspace'):navigate('workspace')}><Files size={18}/> Content</button>
   {has('category.manage')&&<button aria-current={mode==='categories'?'page':undefined} onClick={()=>navigate('categories')}><FolderTree size={18}/> Categories</button>}
   {has('tag.manage')&&<button aria-current={mode==='tags'?'page':undefined} onClick={()=>navigate('tags')}><TagIcon size={18}/> Tags</button>}
   {has('user.manage')&&<button aria-current={mode==='users'?'page':undefined} onClick={()=>navigate('users')}><Users size={18}/> Users</button>}
   {has('role.manage')&&<button aria-current={mode==='roles'?'page':undefined} onClick={()=>navigate('roles')}><Shield size={18}/> Roles &amp; permissions</button>}
 </nav>}
  <Link href="/site" className="cms-site-link"><Globe size={17}/> Public website <ArrowUpRight size={15}/></Link>
 </>;
 return <div className={publicSite?'':'cms-dashboard'}>
 {!publicSite&&<>
  <aside className="cms-sidebar">{brand}{navigation}</aside>
  <div className="mobile-header">
   {brand}
   {user ? <button className="mobile-toggle" aria-label="Open menu" aria-haspopup="dialog" onClick={()=>menu.current?.showModal()}><Menu size={23}/></button>
    : <Link className="mobile-public" href="/site">Public site <ArrowUpRight size={16}/></Link>}
  </div>
  <dialog ref={menu} className="mobile-menu" aria-label="Navigation" onClick={event=>{
   if(event.target===event.currentTarget)menu.current?.close();
  }}>
   <div className="mobile-menu-inner">
    <div className="mobile-header">{brand}<button className="mobile-toggle" aria-label="Close menu" onClick={()=>menu.current?.close()}><X size={22}/></button></div>
    {navigation}
    {user&&<div className="mobile-user">
     <span className="cms-account"><span className="cms-avatar">{user.fullName[0]}</span>{user.fullName}</span>
     <Button variant="outline" disabled={busy} onClick={()=>{menu.current?.close();void signOut();}}>Sign out</Button>
    </div>}
   </div>
  </dialog>
 </>}
 <div className="cms-body"><header><nav className="shell">
 {publicSite?<Link href="/site" className="brand">fieldnotes<span>.</span></Link>:<span className="cms-location"><LayoutDashboard size={17}/> Management</span>}
 <div className="links">{publicSite?<Link className="button button-outline" href="/">CMS dashboard <ArrowUpRight size={15}/></Link>:user&&<><span className="cms-account"><span className="cms-avatar" aria-hidden="true">{user.fullName.trim().slice(0,1).toUpperCase()}</span>{user.fullName}</span><Button variant="outline" onClick={signOut}>Sign out</Button></>}</div>
 </nav></header><main id="main" className="shell" aria-busy={!sessionReady||editorPending||articlePending||(loading&&['workspace','public'].includes(mode))}>
 {error&&<div role="alert" className="error" style={{marginTop:20}}>{error}</div>}{notice&&<div role="status" className="notice" style={{marginTop:20}}>{notice}</div>}
 {mode==='public'&&<><section className="hero"><div><div className="eyebrow">The campus journal</div><h1>Small discoveries.<br/>Shared perspectives.</h1></div><p>A space for ideas, research, and stories from our university community. Written here. Shared with everyone.</p></section><div className="rule"/><form className="filters" onSubmit={e=>{e.preventDefault();void load('public');}}><label>Search the journal<input type="search" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Find an idea or a story…"/></label><label>Category<select value={category} onChange={e=>setCategory(e.target.value)}><option value="">All categories</option>{categories.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label><label>Content type<select value={publicType} onChange={e=>setPublicType(e.target.value)}><option value="">Articles and pages</option><option value="article">Articles</option><option value="page">Pages</option></select></label><Button>Search</Button></form><LoadingRegion pending={loading} placeholder={<StorySkeleton/>}>{items.length?<div className="grid">{items.map(c=><article className="story" key={c.id}><div className="eyebrow">{c.contentType}</div><h2><a href={`/site?slug=${c.slug}`} onClick={e=>{e.preventDefault();void open(c);}}>{c.title}</a></h2><p>{c.excerpt}</p><div className="meta">{c.authorName} · {c.publishedAt?new Date(c.publishedAt).toLocaleDateString():''}</div></article>)}</div>:<div className="empty"><BookOpen size={28} style={{margin:'0 auto 12px'}}/><h2>No stories found</h2><p className="muted">Try a different search, or come back when a new story is published.</p></div>}</LoadingRegion></>}
 {['login','register'].includes(mode)&&<section className="panel">
 <LoadingRegion pending={!sessionReady} placeholder={<>
  <h1><Bar width="72%"/></h1>
  <div className="form">
   <label><Bar width="4rem"/><input disabled/></label>
   <label><Bar width="6rem"/><input disabled/></label>
   <span className="button">Sign in</span>
  </div>
  <p className="muted"><span className="button">Create account</span></p>
 </>}><h1>{mode==='login'?'Sign in to the CMS':'Create an author account'}</h1><form className="form" onSubmit={auth}>{mode==='register'&&<label>Full name<input name="fullName" autoComplete="name" required maxLength={150}/></label>}<label>Email<input name="email" type="email" autoComplete="email" required maxLength={255}/></label><label>Password<input aria-describedby={mode==='register'?'password-help':undefined} name="password" type="password" autoComplete={mode==='register'?'new-password':'current-password'} required minLength={10} maxLength={128}/></label>{mode==='register'&&<span id="password-help" className="muted">Use at least 10 characters.</span>}<Button disabled={busy}>{busy?'Please wait…':mode==='login'?'Sign in':'Create account'}</Button></form><p className="muted">{mode==='login'?'Need an author account?':'Already have an account?'} <button className="button button-ghost" onClick={()=>navigate(mode==='login'?'register':'login')}>{mode==='login'?'Create account':'Sign in'}</button></p></LoadingRegion></section>}
 {mode==='article'&&<article className="article"><button className="back" onClick={()=>{history.replaceState(null,'','/site');navigate('public');}}>← Back to the journal</button><LoadingRegion pending={articlePending} placeholder={<ArticleSkeleton/>}>{detail&&<><div className="eyebrow" style={{marginTop:30}}>{detail.contentType}</div><h1>{detail.title}</h1><p className="meta">{detail.authorName} {detail.publishedAt&&`· ${new Date(detail.publishedAt).toLocaleDateString()}`}</p><div className="article-body" dir="auto">{detail.body}</div></>}</LoadingRegion></article>}
 {(user||!sessionReady)&&['workspace','editor','categories','users','tags','roles'].includes(mode)&&<section className="workspace">{mode!=='editor'&&<div className={`toolbar ${mode==='workspace'?'workspace-toolbar':''}`}><div><h1 id="workspace-heading" tabIndex={-1} className="section-title">{{workspace:'Content',editor:editing?'Edit content':'New content',categories:'Categories',users:'Users',tags:'Tags',roles:'Roles & permissions'}[mode]}</h1></div>{mode==='workspace'&&(!sessionReady||has('content.create'))&&<Button className="cms-motion-action" disabled={loading||!sessionReady} onClick={()=>moveWorkspace('editor')}><Plus size={16}/>New content</Button>}</div>}
 {mode==='workspace'&&<><div className="cms-stats">{[['All content',''],['Drafts','draft'],['Published','published'],['Unpublished','unpublished']].map(([label,status])=><button key={label} aria-pressed={statusFilter===status} onClick={()=>setStatusFilter(status)}><span>{label}</span><strong>{loading?<Bar width="1.1em"/>:status?items.filter(c=>c.status===status).length:items.length}</strong></button>)}</div><label className="cms-search"><span><Search size={16}/><span className="sr-only">Search by title</span></span><input type="search" placeholder="Search by title" value={contentQuery} onChange={e=>setContentQuery(e.target.value)}/></label></>}
 {mode==='workspace'&&<LoadingRegion pending={loading} placeholder={<RecordSkeleton section="content"
  actions={!sessionReady?3:Number(has('content.edit_any')||has('content.edit_own'))+Number(has('content.publish'))+Number(has('content.delete_any')||has('content.delete_own'))}
  count={Math.min(filteredItems.length||4,8)}/>}>{filteredItems.length?<div className="table-wrap content-list"><table><thead><tr><th>Title</th><th>Author</th><th>Status</th><th>Actions</th></tr></thead><tbody>{filteredItems.map(c=><tr key={c.id}><td><span dir="auto">{c.title}</span><div className="muted">{c.contentType}</div></td><td data-label="Author">{c.authorName}</td><td><span className={`badge ${c.status}`}>{c.status}</span></td><td><div className="actions">{canEdit(c)&&<Button variant="outline" disabled={busy} onClick={()=>void editContent(c)}>Edit</Button>}{canPublish(c)&&<Button variant="outline" onClick={()=>act(async()=>{await api(`/workspace/contents/${c.id}/${c.status==='published'?'unpublish':'publish'}`,'POST');await load();})}>{c.status==='published'?'Unpublish':'Publish'}</Button>}{canDelete(c)&&<Button variant="ghost" onClick={()=>{if(confirm(`Delete “${c.title}”? This cannot be undone.`))void act(async()=>{await api(`/workspace/contents/${c.id}`,'DELETE');await load();});}}>Delete</Button>}</div></td></tr>)}</tbody></table></div>:<div className="empty"><h2>No content found</h2><p className="muted">{items.length?"Change the search or status filter.":"Create an article or page to get started."}</p></div>}</LoadingRegion>}
 {mode==='editor'&&<LoadingRegion pending={editorPending} placeholder={
  <ContentEditor content={editing} categories={[]} tags={[]} canPublish={!!editing&&canPublish(editing)}
   busy={false} placeholder onBack={()=>{}} onSave={()=>{}}/>
 }><ContentEditor key={editing?.id??'new'} content={editing} categories={categories} tags={tags}
  canPublish={editing ? canPublish(editing) : has('content.publish')} busy={busy} onBack={()=>moveWorkspace('workspace')} onSave={save}/></LoadingRegion>}
 {user&&mode==='categories'&&has('category.manage')&&<AdminPanel key="categories" section="categories" account={user}/>}
 {user&&mode==='users'&&has('user.manage')&&<AdminPanel key="users" section="users" account={user}/>}
 {user&&mode==='roles'&&has('role.manage')&&<AdminPanel key="roles" section="roles" account={user}/>}
 {user&&mode==='tags'&&has('tag.manage')&&<AdminPanel key="tags" section="tags" account={user}/>}
 </section>}</main>{publicSite&&<footer><div className="shell"><span>Fieldnotes · A university journal</span><span>Made for curious minds.</span></div></footer>}</div></div>;
}
