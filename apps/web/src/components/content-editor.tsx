'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import Image from 'next/image';
import { type Editor, type JSONContent } from '@tiptap/react';
import { ArrowRight, Eye, Maximize, Minimize, Upload, ImagePlus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { api, apiForm, type Category, type Content, type Tag } from '@/lib/api';
import { contentTypeLabel, formatDate, formatNumber, statusLabel } from '@/lib/fa';
import { RichEditor, RichPreview } from './rich-editor';
import './forms.css';
import './rich-editor.css';

type Props = {
  content:Content|null; categories:Category[]; tags:Tag[]; canPublish:boolean; busy:boolean;
  userId?:number; placeholder?:boolean; onBack:()=>void; onSave:(event:FormEvent<HTMLFormElement>)=>void;
};
type Values = {title:string;slug:string;body:string;bodyFormat:'plain'|'html';contentType:string;categoryIds:number[];tagIds:number[];coverImageId:number|null};
type Draft = {id:string;data:Values;rowVersion:string;contentRowVersion:string|null};
type Media = {id:number;alt:string;width:number;height:number};
const emptyDocument:JSONContent={type:'doc',content:[{type:'paragraph'}]};

export function ContentEditor({content,categories,tags,canPublish,busy,userId,placeholder=false,onBack,onSave}:Props) {
  const [values,setValues]=useState<Values>({title:content?.title??'',slug:content?.slug??'',body:content?.body??'',bodyFormat:content?.bodyFormat??'plain',contentType:content?.contentType??'article',categoryIds:content?.categoryIds??[],tagIds:content?.tagIds??[],coverImageId:content?.coverImageId??null});
  const [document,setDocument]=useState<JSONContent>(emptyDocument);
  const [text,setText]=useState(content?.bodyFormat==='html'?'':content?.body??'');
  const [dirty,setDirty]=useState(false);
  const [ready,setReady]=useState(false);
  const [saveState,setSaveState]=useState('در حال بررسی پیش‌نویس…');
  const [error,setError]=useState('');
  const [focus,setFocus]=useState(false);
  const [preview,setPreview]=useState(false);
  const [mobilePreview,setMobilePreview]=useState(false);
  const [committing,setCommitting]=useState(false);
  const [uploading,setUploading]=useState(false);
  const [alt,setAlt]=useState('');
  const [slugState,setSlugState]=useState('');
  const editor=useRef<Editor|null>(null);
  const draftId=useRef('');
  const draftVersion=useRef<string|null>(null);
  const contentVersion=useRef<string|null>(content?.rowVersion??null);
  const data=useRef(values);
  const saved=useRef('');
  const serial=useRef<Promise<void>>(Promise.resolve());
  const committingRef=useRef(false);
  const form=useRef<HTMLFormElement>(null);
  const leaveDialog=useRef<HTMLDialogElement>(null);
  const deleteMediaDialog=useRef<HTMLDialogElement>(null);
  const mediaDialog=useRef<HTMLDialogElement>(null);
  const file=useRef<HTMLInputElement>(null);
  const imageKind=useRef<'cover'|'inline'>('cover');
  const localKey=`fieldnotes-draft-${userId??'session'}-${content?.id??'new'}`;
  const published=content?.status==='published';
  const words=text.trim()?text.trim().split(/\s+/u).length:0;

  function update(patch:Partial<Values>) {
    const next={...data.current,...patch};
    data.current=next;setValues(next);setDirty(true);setSaveState('تغییرات تازه');
  }
  useEffect(()=>{
    if(placeholder)return;
    let active=true;
    async function restore() {
      try {
        const stored=localStorage.getItem(localKey);
        draftId.current=stored??crypto.randomUUID();
        localStorage.setItem(localKey,draftId.current);
        const draft=content
          ? await api<Draft|null>(`/workspace/drafts?contentId=${content.id}`)
          : stored?await api<Draft|null>(`/workspace/drafts/${stored}`).catch(cause=>{if(cause.status===404)return null;throw cause;}):null;
        if(!active)return;
        if(draft) {
          draftId.current=draft.id;draftVersion.current=draft.rowVersion;contentVersion.current=draft.contentRowVersion;
          data.current=draft.data;setValues(draft.data);saved.current=JSON.stringify(draft.data);setDirty(true);
          editor.current?.commands.setContent(draft.data.bodyFormat==='html'?draft.data.body:plain(draft.data.body),{emitUpdate:false});
          if(editor.current){setDocument(editor.current.getJSON());setText(editor.current.getText());}
          setSaveState('پیش‌نویس قبلی بازیابی شد');
        } else {saved.current=JSON.stringify(data.current);setSaveState('آمادهٔ نوشتن');}
        setReady(true);
      } catch(cause) {if(active){setError((cause as Error).message);setSaveState('بازیابی پیش‌نویس انجام نشد');}}
    }
    void restore();
    return ()=>{active=false;};
  // Draft lifetime is tied to editor mount, keyed by CMS.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  },[]);
  function saveDraft():Promise<void> {
    serial.current=serial.current.catch(()=>{}).then(async()=>{
      if(saved.current===JSON.stringify(data.current))return;
      const snapshot={...data.current};
      setSaveState('در حال ذخیرهٔ پیش‌نویس…');
      try {
        const draft=await api<Draft>(`/workspace/drafts/${draftId.current}`,'PUT',{contentId:content?.id??null,data:snapshot,rowVersion:draftVersion.current,contentRowVersion:contentVersion.current});
        draftVersion.current=draft.rowVersion;
        saved.current=JSON.stringify(snapshot);
        setSaveState('پیش‌نویس ذخیره شد');
        setError('');
      } catch(cause) {setSaveState('ذخیره انجام نشد');setError((cause as Error).message);throw cause;}
    });
    return serial.current;
  }
  useEffect(()=>{
    if(!ready||!dirty||busy||committing)return;
    const timer=setTimeout(()=>{if(!committingRef.current)void saveDraft().catch(()=>{});},2000);
    return ()=>clearTimeout(timer);
  // Values trigger a serialized autosave.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  },[values,ready,dirty,busy,committing]);
  useEffect(()=>{
    function beforeUnload(event:BeforeUnloadEvent){if(dirty&&saved.current!==JSON.stringify(data.current))event.preventDefault();}
    window.addEventListener('beforeunload',beforeUnload);
    return ()=>window.removeEventListener('beforeunload',beforeUnload);
  },[dirty]);
  useEffect(()=>{
    if(!values.slug){return;}
    let active=true;
    const timer=setTimeout(()=>{
      api<{available:boolean}>(`/workspace/slugs/available?slug=${encodeURIComponent(values.slug)}${content?'&excludeId='+content.id:''}`).then(result=>{if(active)setSlugState(result.available?'نامک در دسترس است':'این نامک قبلاً استفاده شده است');}).catch(()=>{if(active)setSlugState('دسترسی نامک هنگام ذخیره بررسی می‌شود');});
    },500);
    return ()=>{active=false;clearTimeout(timer);};
  },[values.slug,content]);
  function plain(body:string):JSONContent{return {type:'doc',content:body.split('\n').map(line=>({type:'paragraph',content:line?[{type:'text',text:line}]:[]}))};}
  function back(){if(dirty&&saved.current!==JSON.stringify(data.current))leaveDialog.current?.showModal();else onBack();}
  function startUpload(kind:'cover'|'inline'){imageKind.current=kind;setAlt('');mediaDialog.current?.showModal();}
  async function upload(selected:File) {
    if(busy||committing||!ready)return;
    if(selected.size>5*1024*1024){setError('حجم تصویر باید حداکثر ۵ مگابایت باشد.');return;}
    if(!['image/jpeg','image/png','image/webp'].includes(selected.type)){setError('تصویر JPEG، PNG یا WebP انتخاب کنید.');return;}
    setUploading(true);setError('');
    try {
      const body=new FormData();body.set('file',selected);body.set('alt',alt);
      const media=await apiForm<Media>('/media',body);
      if(imageKind.current==='cover')update({coverImageId:media.id});
      else editor.current?.chain().focus().setImage({src:`/api/media/${media.id}`,alt:media.alt}).run();
      mediaDialog.current?.close();
    }catch(cause){setError((cause as Error).message);}finally{setUploading(false);}
  }
  async function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if(committingRef.current)return;
    const sourceForm=event.currentTarget;
    const nativeEvent=event.nativeEvent;
    const snapshotForm=window.document.createElement('form');
    for(const [name,value] of new FormData(sourceForm).entries()){
      const input=window.document.createElement('input');input.type='hidden';input.name=name;input.value=String(value);snapshotForm.appendChild(input);
    }
    committingRef.current=true;setCommitting(true);
    try {
      await saveDraft();
      for(const [name,value] of Object.entries({draftId:draftId.current,draftRowVersion:draftVersion.current??'',rowVersion:contentVersion.current??''})){
        const field=snapshotForm.elements.namedItem(name) as HTMLInputElement|null;if(field)field.value=value;
      }
      await onSave({preventDefault:()=>{},currentTarget:snapshotForm,nativeEvent} as FormEvent<HTMLFormElement>);
    }catch(cause){setError((cause as Error).message);}finally{committingRef.current=false;setCommitting(false);}
  }
  const disabled=busy||committing||placeholder||!ready;
  return <><form ref={form} className={`content-editor rich-editor-shell${focus?' focus-editor':''}`} onSubmit={event=>void submit(event)} aria-busy={busy||committing}>
    <input type="hidden" name="body" value={values.body}/><input type="hidden" name="bodyFormat" value={values.bodyFormat}/><input type="hidden" name="coverImageId" value={values.coverImageId??''}/><input type="hidden" name="rowVersion" defaultValue={content?.rowVersion??''}/><input type="hidden" name="draftId" defaultValue=""/><input type="hidden" name="draftRowVersion" defaultValue=""/>
    <div className="editor-toolbar cms-card"><div className="editor-heading"><button type="button" className="editor-back" aria-label="بازگشت به مطالب" onClick={back}><ArrowRight size={18}/></button><div><h1 id={placeholder?undefined:'workspace-heading'} tabIndex={-1}>{content?'ویرایش مطلب':'مطلب جدید'}</h1><span className="autosave-state" role="status">{saveState}</span></div></div><div className="editor-actions"><Button type="button" variant="ghost" aria-label="حالت تمرکز" aria-pressed={focus} onClick={()=>setFocus(!focus)}>{focus?<Minimize size={17}/>:<Maximize size={17}/>}</Button><Button type="button" variant="outline" aria-pressed={preview} onClick={()=>setPreview(!preview)}><Eye size={16}/>پیش‌نمایش</Button><Button name="intent" value="save" disabled={disabled}>ذخیرهٔ تغییرات</Button>{canPublish&&!published&&<Button name="intent" value="publish" disabled={disabled||!values.title.trim()||!text.trim()}>انتشار مطلب</Button>}</div></div>
    {error&&<div className="error" role="alert">{error}<div className="actions"><button type="button" className="text-link" onClick={()=>{if(ready)void saveDraft().catch(()=>{});else window.location.reload();}}>تلاش دوباره</button><button type="button" className="text-link" onClick={()=>void navigator.clipboard.writeText(values.title+'\n\n'+text).then(()=>setSaveState('متن برای نگه‌داری کپی شد')).catch(()=>setError('کپی خودکار ممکن نشد. متن را از ویرایشگر انتخاب و کپی کنید.'))}>کپی متن</button></div></div>}
    <div className="rich-editor-layout"><section className="cms-card rich-writing"><label>عنوان<input disabled={disabled} name="title" value={values.title} onChange={event=>update({title:event.target.value})} required maxLength={255} dir="auto" placeholder="عنوان مطلب را بنویسید"/></label>
      <RichEditor body={values.body} format={values.bodyFormat} disabled={disabled} onReady={instance=>{editor.current=instance;instance.commands.setContent(data.current.bodyFormat==='html'?data.current.body:plain(data.current.body),{emitUpdate:false});setDocument(instance.getJSON());setText(instance.getText());}} onChange={(html,bodyText)=>{update({body:html,bodyFormat:'html'});setText(bodyText);if(editor.current)setDocument(editor.current.getJSON());}} onImage={()=>startUpload('inline')}/>
      <div className="editor-count">{formatNumber(words)} کلمه <span>·</span> {formatNumber(Math.max(1,Math.ceil(words/200)))} دقیقه مطالعه</div>
    </section><aside className="cms-card rich-settings"><h2>تنظیمات مطلب</h2><span className={`badge ${content?.status??'draft'}`}>{statusLabel(content?.status??'draft')}</span><label>نامک<input disabled={disabled} name="slug" value={values.slug} onChange={event=>update({slug:event.target.value})} dir="ltr" required maxLength={150} pattern="[a-z0-9]+(?:-[a-z0-9]+)*"/><small className="muted">حروف کوچک انگلیسی، عدد و خط تیره</small><small className="muted" role="status">{slugState}</small></label><label>نوع محتوا<select disabled={disabled} name="contentType" value={values.contentType} onChange={event=>update({contentType:event.target.value})}><option value="article">مقاله</option><option value="page">برگه</option></select></label>
      <div className="cover-upload" onDragOver={event=>event.preventDefault()} onDrop={event=>{event.preventDefault();imageKind.current='cover';const selected=event.dataTransfer.files[0];if(selected)void upload(selected);}}>{values.coverImageId?<><Image unoptimized src={`/api/media/${values.coverImageId}`} alt="تصویر شاخص مطلب" width="360" height="220"/><div className="actions"><Button type="button" variant="outline" onClick={()=>startUpload('cover')}>جایگزینی</Button><Button type="button" variant="ghost" onClick={()=>update({coverImageId:null})}>برداشتن تصویر</Button><Button type="button" variant="ghost" onClick={()=>deleteMediaDialog.current?.showModal()}>حذف فایل</Button></div></>:<button type="button" disabled={uploading} onClick={()=>startUpload('cover')}><ImagePlus size={27}/><span>افزودن تصویر شاخص</span><small>یا تصویر را اینجا رها کنید</small></button>}</div>
      <fieldset><legend>دسته‌بندی‌ها</legend><div className="checks">{categories.map(item=><label key={item.id}><input disabled={disabled} type="checkbox" name="categories" value={item.id} checked={values.categoryIds.includes(item.id)} onChange={event=>update({categoryIds:event.target.checked?[...values.categoryIds,item.id]:values.categoryIds.filter(id=>id!==item.id)})}/>{item.name}</label>)}</div>{!categories.length&&<p className="muted">دسته‌بندی‌ای وجود ندارد.</p>}</fieldset>
      <fieldset><legend>برچسب‌ها</legend><div className="checks">{tags.map(item=><label key={item.id}><input disabled={disabled} type="checkbox" name="tags" value={item.id} checked={values.tagIds.includes(item.id)} onChange={event=>update({tagIds:event.target.checked?[...values.tagIds,item.id]:values.tagIds.filter(id=>id!==item.id)})}/>{item.name}</label>)}</div>{!tags.length&&<p className="muted">برچسبی وجود ندارد.</p>}</fieldset>
      {content?.updatedAt&&<p className="muted">آخرین ویرایش {formatDate(content.updatedAt)}</p>}
    </aside></div>
    {preview&&<section className={`cms-card rich-preview${mobilePreview?' mobile-preview':''}`}><div className="chart-heading"><h2>پیش‌نمایش {contentTypeLabel(values.contentType)}</h2><Button type="button" variant="outline" onClick={()=>setMobilePreview(!mobilePreview)}>{mobilePreview?'نمای دسکتاپ':'نمای موبایل'}</Button></div>{values.coverImageId&&<Image unoptimized src={`/api/media/${values.coverImageId}`} alt="تصویر شاخص" width="760" height="440"/>}<h1 dir="auto">{values.title||'مطلب بدون عنوان'}</h1><RichPreview document={document}/></section>}
  </form>
  <dialog ref={deleteMediaDialog} className="confirm-dialog"><h2>حذف فایل تصویر</h2><p>فایل تصویری که در مطلب دیگری استفاده نشده باشد حذف می‌شود.</p><div className="actions"><Button type="button" variant="destructive" onClick={()=>{const mediaId=data.current.coverImageId;if(!mediaId)return;update({coverImageId:null});void saveDraft().then(()=>api(`/media/${mediaId}`,'DELETE')).then(()=>deleteMediaDialog.current?.close()).catch(cause=>{setError(cause.message);deleteMediaDialog.current?.close();});}}>حذف فایل</Button><Button type="button" variant="outline" onClick={()=>deleteMediaDialog.current?.close()}>انصراف</Button></div></dialog>
  <dialog ref={mediaDialog} className="confirm-dialog"><h2>افزودن تصویر</h2><p>JPEG، PNG یا WebP تا ۵ مگابایت</p><label>متن جایگزین تصویر<input value={alt} onChange={event=>setAlt(event.target.value)} maxLength={500}/></label><input ref={file} type="file" accept="image/jpeg,image/png,image/webp" disabled={uploading} onChange={event=>{const selected=event.target.files?.[0];if(selected)void upload(selected);event.target.value='';}}/><div className="actions"><Button type="button" disabled={uploading} onClick={()=>file.current?.click()}><Upload size={15}/>{uploading?'در حال بارگذاری…':'انتخاب تصویر'}</Button><Button type="button" variant="outline" disabled={uploading} onClick={()=>mediaDialog.current?.close()}>بستن</Button></div></dialog>
  <dialog ref={leaveDialog} className="confirm-dialog"><h2>خروج از ویرایشگر</h2><p>پیش‌نویس خودکار را ذخیره می‌کنیم تا بعداً ادامه دهید.</p><div className="actions"><Button type="button" onClick={()=>leaveDialog.current?.close()}>ادامهٔ ویرایش</Button><Button type="button" variant="outline" onClick={()=>{void saveDraft().then(()=>{leaveDialog.current?.close();onBack();}).catch(()=>{});}}>ذخیرهٔ پیش‌نویس و خروج</Button></div></dialog>
  </>;
}
