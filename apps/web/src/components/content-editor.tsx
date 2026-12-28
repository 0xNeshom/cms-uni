'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Bold, Italic, List, ListOrdered, Quote, Link2, Code2, Image, Eye, FilePenLine, Globe, Maximize2, Minimize2, PencilLine, Save, Send, SlidersHorizontal, X } from 'lucide-react';
import Markdown from 'react-markdown';
import { Button } from '@/components/ui/button';
import type { Category, Content, Tag } from '@/lib/api';

import {  formatNumber, statusLabel } from '@/lib/fa';
import './editor.css';

type Props = {
  content: Content | null;
  categories: Category[];
  tags: Tag[];
  canPublish: boolean;
  busy: boolean;
  placeholder?: boolean;
  onBack: () => void;
  onDirtyChange?: (dirty: boolean) => void;
  onSave: (event: FormEvent<HTMLFormElement>) => void;
};

export function ContentEditor({content, categories, tags, canPublish, busy, onBack, onDirtyChange, onSave, placeholder=false}: Props) {
  const [publishing, setPublishing] = useState(false);
  const [errors, setErrors] = useState<Partial<Record<'title' | 'slug' | 'body', string>>>({});
  const [title, setTitle] = useState(content?.title ?? '');
  const [body, setBody] = useState(content?.body ?? '');
  const [type, setType] = useState(content?.contentType ?? 'article');
  const [dirty, setDirty] = useState(false);
  const leaveDialog = useRef<HTMLDialogElement>(null);

  useEffect(()=>{
    function warnBeforeUnload(event:BeforeUnloadEvent) {
      if(dirty) event.preventDefault();
    }
    window.addEventListener('beforeunload', warnBeforeUnload);
    return ()=>window.removeEventListener('beforeunload', warnBeforeUnload);
  },[dirty]);

  function back() {
    if(dirty) leaveDialog.current?.showModal();
    else onBack();
  }
  const status = content?.status ?? 'draft';
  const published = status === 'published';
  const [preview, setPreview] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const bodyField = useRef<HTMLTextAreaElement>(null);
  function insert(before: string, after = '') {
    const field = bodyField.current;
    if (!field) return;
    field.focus();
    const start = field.selectionStart;
    const end = field.selectionEnd;
    const selected = field.value.slice(start, end);
    const snippet = before + selected + after;
    if (field.value.length - selected.length + snippet.length > field.maxLength) return;
    // Keep insertion in the native textarea undo history when supported.
    if (!document.execCommand('insertText', false, snippet)) {
      field.setRangeText(snippet, start, end, 'end');
      setBody(field.value);
      setDirty(true);
      onDirtyChange?.(true);
    }
    field.setSelectionRange(start + before.length, start + before.length + selected.length);
  }
  const excerpt = body.trim();
  const words = excerpt ? excerpt.split(/\s+/u).length : 0;

  return (
    <>
    <form noValidate onChange={event=>{
      setDirty(true);
      onDirtyChange?.(true);
      const field = event.nativeEvent.target;
      const name = field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement ? field.name : null;
      if (name === 'title' || name === 'slug' || name === 'body') {
        setErrors(previous => ({ ...previous, [name]: undefined }));
      }
    }} className="content-editor" aria-busy={busy} data-publishing={busy && publishing} onSubmit={event => {
      const action = (event.nativeEvent as SubmitEvent).submitter;
      event.preventDefault();
      const slug = event.currentTarget.elements.namedItem('slug') as HTMLInputElement;
      const fieldErrors: typeof errors = {};
      if (!title.trim()) fieldErrors.title = 'عنوان مطلب را وارد کنید.';
      if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug.value) || slug.value.length > 150) {
        fieldErrors.slug = 'نامک را با حروف کوچک انگلیسی، عدد و خط تیره وارد کنید.';
      }
      const publish = action?.getAttribute('value') === 'publish';
      if (publish && !excerpt) fieldErrors.body = 'برای انتشار، متن مطلب را بنویسید.';
      setErrors(fieldErrors);
      if (fieldErrors.body) setPreview(false);
      const firstInvalid = (['title', 'slug', 'body'] as const).find(name => fieldErrors[name]);
      if (firstInvalid) {
        (event.currentTarget.elements.namedItem(firstInvalid) as HTMLElement | null)?.focus();
        return;
      }
      setPublishing(publish);
      onSave(event);
    }}>
      <header className="compose-header">
        <span className="compose-mark"><FilePenLine size={22}/></span>
        <h1 id={placeholder?undefined:'editor-heading'}>{content ? 'ویرایش مطلب' : 'مطلب جدید'}</h1>
        <span className={`badge ${status}`}>{statusLabel(status)}</span>
        <div className="compose-actions">
          <Button name="intent" value="save" variant={canPublish && !published ? 'outline' : undefined} disabled={busy || placeholder}>
            <Save size={16}/>{busy && !publishing ? 'در حال ذخیره…' : content ? 'ذخیرهٔ تغییرات' : 'ذخیرهٔ پیش‌نویس'}
          </Button>
          {canPublish && !published && <Button name="intent" value="publish" disabled={busy || placeholder}><Send size={16}/>{busy && publishing ? 'در حال انتشار…' : 'انتشار مطلب'}</Button>}
          <button type="button" className="editor-back" aria-label="بازگشت به مطالب" disabled={busy} onClick={back}><X size={21}/></button>
        </div>
      </header>
      <div className={`compose-layout${expanded ? ' is-expanded' : ''}`}>
        <section className="compose-main">
          <div className="compose-tabs" aria-label="حالت ویرایشگر">
            <button type="button" aria-pressed={!preview} onClick={()=>setPreview(false)}><PencilLine size={17}/>ویرایش</button>
            <button type="button" aria-pressed={preview} onClick={()=>setPreview(true)}><Eye size={17}/>پیش‌نمایش</button>
          </div>
          <label className="compose-title"><span className="sr-only">عنوان مطلب</span>
            <input dir="auto" name="title" value={title} onChange={event=>setTitle(event.target.value)} placeholder="عنوان مطلب را بنویسید" required maxLength={255} aria-invalid={Boolean(errors.title)} aria-describedby={errors.title ? 'title-error' : undefined}/>
            {errors.title && <small className="editor-error" id="title-error">{errors.title}</small>}
          </label>
          <label className="compose-slug"><Link2 size={16}/>نامک
            <input name="slug" dir="ltr" defaultValue={content?.slug} required maxLength={150} placeholder="content-slug" aria-invalid={Boolean(errors.slug)} aria-describedby={errors.slug ? 'slug-error' : undefined}/>
          </label>
          {errors.slug && <small className="editor-error" id="slug-error">{errors.slug}</small>}
          <div className="compose-document">
            {!preview && <div className="compose-tools" aria-label="قالب‌بندی متن">
              <select aria-label="سبک پاراگراف" value="" onChange={event=>insert(event.target.value)}>
                <option value="">متن عادی</option><option value={'\n## '}>عنوان بخش</option><option value={'\n### '}>زیرعنوان</option>
              </select>
              {[
                {icon:Bold,label:'پررنگ',before:'**',after:'**'},
                {icon:Italic,label:'مورب',before:'*',after:'*'},
                {icon:List,label:'فهرست',before:'\n- '},
                {icon:ListOrdered,label:'فهرست شماره‌دار',before:'\n1. '},
                {icon:Quote,label:'نقل‌قول',before:'\n> '},
                {icon:Link2,label:'پیوند',before:'[',after:'](https://)'},
                {icon:Image,label:'تصویر',before:'![',after:'](https://)'},
                {icon:Code2,label:'کد',before:'`',after:'`'},
              ].map(tool=><button type="button" key={tool.label} title={tool.label} aria-label={tool.label} onClick={()=>insert(tool.before,tool.after)}><tool.icon size={17}/></button>)}
            </div>}
            <textarea hidden={preview} ref={bodyField} name="body" value={body} onChange={event=>setBody(event.target.value)} dir="auto" maxLength={200000} placeholder="اینجا شروع به نوشتن کنید…" aria-label="متن مطلب" aria-invalid={Boolean(errors.body)} aria-describedby={errors.body ? 'body-error' : undefined}/>
            {preview && <div className="compose-preview article-copy" dir="auto">{excerpt?<Markdown>{body}</Markdown>:<p>هنوز متنی نوشته نشده است.</p>}</div>}
            {errors.body && <small className="editor-error" id="body-error">{errors.body}</small>}
            <footer className="compose-footer">
              <span>{formatNumber(words)} کلمه{words>0 && ` · ${formatNumber(Math.ceil(words/200))} دقیقه مطالعه`}</span>
              <button type="button" aria-pressed={expanded} onClick={()=>setExpanded(!expanded)}>{expanded?<Minimize2 size={16}/>:<Maximize2 size={16}/>} {expanded?'نمایش تنظیمات':'تمرکز بر متن'}</button>
            </footer>
          </div>
        </section>
        <aside className="compose-settings" hidden={expanded}>
          <h2><SlidersHorizontal size={19}/> تنظیمات مطلب</h2>
          <label>نوع محتوا<select name="contentType" value={type} onChange={event=>setType(event.target.value)}><option value="article">مقاله</option><option value="page">برگه</option></select></label>
          <fieldset><legend>دسته‌بندی</legend><div className="compose-options">
            {categories.map(category=><label key={category.id}><input type="checkbox" name="categories" value={category.id} defaultChecked={content?.categoryIds?.includes(category.id)}/>{category.name}</label>)}
            {!categories.length && <span>دسته‌بندی‌ای ثبت نشده است.</span>}
          </div></fieldset>
          <fieldset><legend>برچسب‌ها</legend><div className="compose-options">
            {tags.map(tag=><label key={tag.id}><input type="checkbox" name="tags" value={tag.id} defaultChecked={content?.tagIds?.includes(tag.id)}/>{tag.name}</label>)}
            {!tags.length && <span>برچسبی ثبت نشده است.</span>}
          </div></fieldset>
          <section className="compose-publication">
            <h2><Globe size={19}/> تنظیمات انتشار</h2>
            <p>قابلیت مشاهده</p>
            <div className="compose-visibility"><Eye size={17}/>{published ? 'عمومی' : 'فضای مدیریت'}</div>
            {published && content && <a href={`/site?slug=${encodeURIComponent(content.slug)}`} target="_blank" rel="noreferrer">مشاهدهٔ مطلب منتشرشده</a>}
          </section>
        </aside>
      </div>
    </form>
      <dialog ref={leaveDialog} className="confirm-dialog editor-leave-dialog" aria-labelledby="editor-leave-title" aria-describedby="editor-leave-description">
        <h2 id="editor-leave-title">تغییرات ذخیره نشده‌اند</h2><p id="editor-leave-description">برای نگه‌داری تغییرات، به ویرایشگر برگردید و مطلب را ذخیره کنید.</p>
        <div className="actions"><Button type="button" onClick={()=>leaveDialog.current?.close()}>ادامهٔ ویرایش</Button><Button type="button" variant="outline" onClick={()=>{leaveDialog.current?.close();onDirtyChange?.(false);onBack();}}>خروج از ویرایشگر</Button></div>
      </dialog>
    </>
  );
}
