'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowRight, ArrowUpLeft, Eye, FileText, Globe, PanelTop, Send } from 'lucide-react';
import { Bar } from '@/components/loading';
import { Button } from '@/components/ui/button';
import type { Category, Content, Tag } from '@/lib/api';

import { contentTypeLabel, formatDate, formatNumber, statusLabel } from '@/lib/fa';
import './forms.css';

type Props = {
  content: Content | null;
  categories: Category[];
  tags: Tag[];
  canPublish: boolean;
  busy: boolean;
  placeholder?: boolean;
  onBack: () => void;
  onSave: (event: FormEvent<HTMLFormElement>) => void;
};

export function ContentEditor({content, categories, tags, canPublish, busy, onBack, onSave, placeholder=false}: Props) {
  const [publishing, setPublishing] = useState(false);
  const [section, setSection] = useState<'writing' | 'organization'>('writing');
  const [title, setTitle] = useState(content?.title ?? '');
  const [body, setBody] = useState(content?.body ?? '');
  const [type, setType] = useState(content?.contentType ?? 'article');
  const [dirty, setDirty] = useState(false);
  const leaveDialog = useRef<HTMLDialogElement>(null);

  useEffect(()=>{
    function warnBeforeUnload(event:BeforeUnloadEvent) {
      if(dirty && !busy) event.preventDefault();
    }
    window.addEventListener('beforeunload', warnBeforeUnload);
    return ()=>window.removeEventListener('beforeunload', warnBeforeUnload);
  },[dirty,busy]);

  function back() {
    if(dirty) leaveDialog.current?.showModal();
    else onBack();
  }
  const status = content?.status ?? 'draft';
  const published = status === 'published';
  const TypeIcon = type === 'page' ? PanelTop : FileText;
  const excerpt = body.trim();
  const updated = content?.updatedAt ? new Date(content.updatedAt) : null;

  return (
    <>
    <form onChange={()=>setDirty(true)} className="content-editor" aria-busy={busy} data-publishing={busy && publishing} onSubmit={event => {
      const action = (event.nativeEvent as SubmitEvent).submitter;
      setPublishing(action?.getAttribute('value') === 'publish');
      onSave(event);
    }}>
      <div className="editor-toolbar cms-card">
        <div className="editor-heading">
          <button type="button" className="editor-back cms-motion-action" aria-label="بازگشت به مطالب" onClick={back}><ArrowRight size={18}/></button>
          <div>
            <h1 id={placeholder?undefined:'workspace-heading'} tabIndex={-1}>{content ? 'ویرایش مطلب' : 'مطلب جدید'}</h1>
            {updated && <time dateTime={content?.updatedAt}>آخرین ویرایش {formatDate(updated)}</time>}
          </div>
        </div>
        <div className="editor-actions">
          <Button className="cms-motion-action" name="intent" value="save" variant={canPublish && !published ? 'outline' : undefined} disabled={busy}>
            {busy && !publishing ? 'در حال ذخیره…' : content ? 'ذخیرهٔ تغییرات' : 'ذخیرهٔ پیش‌نویس'}
          </Button>
          {canPublish && !published && <Button className="cms-motion-action" name="intent" value="publish" disabled={busy || !title.trim() || !excerpt}><Send size={15}/> {busy && publishing ? 'در حال انتشار…' : 'انتشار مطلب'}</Button>}
        </div>
      </div>

      <div className="editor-layout">
        <div className="editor-context">
          <section className="cms-card editor-preview" aria-labelledby="editor-preview-heading">
            <h2 id={placeholder?undefined:'editor-preview-heading'}><Eye size={16}/> پیش‌نمایش زنده</h2>
            <div className="editor-preview-sheet">
              <div className="editor-preview-mark"><TypeIcon size={21}/></div>
              <span className="editor-preview-type">{contentTypeLabel(type)}</span>
              <h3 dir="auto">{placeholder?<Bar width="85%"/>:title.trim() || 'مطلب بدون عنوان'}</h3>
              <p dir="auto">{placeholder?<><Bar/><Bar/><Bar width="62%"/></>:excerpt ? excerpt.slice(0, 360) + (excerpt.length > 360 ? '…' : '') : 'هم‌زمان با نوشتن، پیش‌نمایش مطلب را اینجا می‌بینید.'}</p>
            </div>
          </section>
          <section className="cms-card editor-visibility" aria-labelledby="editor-visibility-heading">
            <div className="editor-visibility-icon"><Globe size={18}/></div>
            <div>
              <h2 id={placeholder?undefined:'editor-visibility-heading'}>نمایش مطلب</h2>
              <p>{published ? 'در وب‌سایت عمومی قابل مشاهده است.' : 'در فضای مدیریت قابل مشاهده است.'}</p>
              {published && <a href={`/site?slug=${encodeURIComponent(content!.slug)}`} target="_blank" rel="noreferrer">مشاهدهٔ مطلب منتشرشده <ArrowUpLeft size={14}/></a>}
            </div>
          </section>
        </div>

        <section className="cms-card editor-details" aria-labelledby="editor-details-heading">
          <div className="editor-details-header">
            <h2 id={placeholder?undefined:'editor-details-heading'}>جزئیات مطلب</h2>
            <span className={`badge ${status}`}>{statusLabel(status)}</span>
          </div>
          <label>عنوان<input dir="auto" name="title" value={title} onChange={event=>setTitle(event.target.value)} placeholder="عنوان مطلب را بنویسید" required maxLength={255}/></label>
          <div className="row">
            <label>نامک<input name="slug" dir="ltr" aria-describedby="slug-help" defaultValue={content?.slug} required maxLength={150} pattern="[a-z0-9]+(?:-[a-z0-9]+)*" placeholder="your-content-slug"/><small id="slug-help" className="muted">فقط حروف کوچک انگلیسی، عدد و خط تیره</small></label>
            <label>نوع محتوا<select name="contentType" value={type} onChange={event=>setType(event.target.value)}><option value="article">مقاله</option><option value="page">برگه</option></select></label>
          </div>
          <div className="editor-segments" role="group" aria-label="بخش‌های ویرایش مطلب" data-section={section}>
            <button type="button" aria-pressed={section==='writing'} onClick={()=>setSection('writing')}>نوشتن</button>
            <button type="button" aria-pressed={section==='organization'} onClick={()=>setSection('organization')}>دسته‌بندی و برچسب</button>
          </div>
          <div className="editor-writing" hidden={section!=='writing'}>
            <label>متن مطلب<textarea name="body" value={body} onChange={event=>setBody(event.target.value)} dir="auto" maxLength={200000} placeholder="اینجا شروع به نوشتن کنید…"/></label>
          </div>
          <div className="editor-metadata" hidden={section!=='organization'}>
            <fieldset>
              <legend>دسته‌بندی‌ها</legend>
              <div className="checks">{categories.map(category=><label key={category.id}><input type="checkbox" name="categories" value={category.id} defaultChecked={content?.categoryIds?.includes(category.id)}/>{category.name}</label>)}</div>
              {categories.length===0 && <p className="muted">هنوز دسته‌بندی‌ای ثبت نشده است.</p>}
            </fieldset>
            <fieldset>
              <legend>برچسب‌ها</legend>
              <div className="checks">{tags.map(tag=><label key={tag.id}><input type="checkbox" name="tags" value={tag.id} defaultChecked={content?.tagIds?.includes(tag.id)}/>{tag.name}</label>)}</div>
              {tags.length===0 && <p className="muted">هنوز برچسبی ثبت نشده است.</p>}
            </fieldset>
          </div>
        </section>
      </div>
      <div className="editor-word-count muted">{formatNumber(body.trim()?body.trim().split(/\s+/u).length:0)} کلمه</div>
    </form>
      <dialog ref={leaveDialog} className="confirm-dialog" aria-labelledby="editor-leave-title">
        <h2 id="editor-leave-title">تغییرات ذخیره نشده‌اند</h2><p>برای نگه‌داری تغییرات، به ویرایشگر برگردید و مطلب را ذخیره کنید.</p>
        <div className="actions"><Button type="button" onClick={()=>leaveDialog.current?.close()}>ادامهٔ ویرایش</Button><Button type="button" variant="outline" onClick={()=>{leaveDialog.current?.close();onBack();}}>خروج از ویرایشگر</Button></div>
      </dialog>
    </>
  );
}
