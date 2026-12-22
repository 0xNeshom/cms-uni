'use client';

import { useState, type FormEvent } from 'react';
import { ArrowLeft, ArrowUpRight, Eye, FileText, Globe, PanelTop, Send } from 'lucide-react';
import { Bar } from '@/components/loading';
import { Button } from '@/components/ui/button';
import type { Category, Content, Tag } from '@/lib/api';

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
  const status = content?.status ?? 'draft';
  const published = status === 'published';
  const TypeIcon = type === 'page' ? PanelTop : FileText;
  const excerpt = body.trim();
  const updated = content?.updatedAt ? new Date(content.updatedAt) : null;

  return (
    <form className="content-editor" aria-busy={busy} data-publishing={busy && publishing} onSubmit={event => {
      const action = (event.nativeEvent as SubmitEvent).submitter;
      setPublishing(action?.getAttribute('value') === 'publish');
      onSave(event);
    }}>
      <div className="editor-toolbar cms-card">
        <div className="editor-heading">
          <button type="button" className="editor-back cms-motion-action" aria-label="Back to content" onClick={onBack}><ArrowLeft size={18}/></button>
          <div>
            <h1 id={placeholder?undefined:'workspace-heading'} tabIndex={-1}>{content ? 'Edit content' : 'New content'}</h1>
            {updated && <time dateTime={content?.updatedAt}>Updated {updated.toLocaleDateString(undefined, {dateStyle:'medium'})}</time>}
          </div>
        </div>
        <div className="editor-actions">
          <Button className="cms-motion-action" name="intent" value="save" variant={canPublish && !published ? 'outline' : undefined} disabled={busy}>
            {busy && !publishing ? 'Saving…' : content ? 'Save changes' : 'Save draft'}
          </Button>
          {canPublish && !published && <Button className="cms-motion-action" name="intent" value="publish" disabled={busy || !title.trim() || !excerpt}><Send size={15}/> {busy && publishing ? 'Publishing…' : 'Publish'}</Button>}
        </div>
      </div>

      <div className="editor-layout">
        <div className="editor-context">
          <section className="cms-card editor-preview" aria-labelledby="editor-preview-heading">
            <h2 id={placeholder?undefined:'editor-preview-heading'}><Eye size={16}/> Live preview</h2>
            <div className="editor-preview-sheet">
              <div className="editor-preview-mark"><TypeIcon size={21}/></div>
              <span className="editor-preview-type">{type}</span>
              <h3 dir="auto">{placeholder?<Bar width="85%"/>:title.trim() || 'Untitled content'}</h3>
              <p dir="auto">{placeholder?<><Bar/><Bar/><Bar width="62%"/></>:excerpt ? excerpt.slice(0, 360) + (excerpt.length > 360 ? '…' : '') : 'Your content will appear here as you write.'}</p>
            </div>
          </section>
          <section className="cms-card editor-visibility" aria-labelledby="editor-visibility-heading">
            <div className="editor-visibility-icon"><Globe size={18}/></div>
            <div>
              <h2 id={placeholder?undefined:'editor-visibility-heading'}>Visibility</h2>
              <p>{published ? 'Visible on the public website.' : 'Visible in the workspace only.'}</p>
              {published && <a href={`/site?slug=${encodeURIComponent(content!.slug)}`} target="_blank" rel="noreferrer">View published content <ArrowUpRight size={14}/></a>}
            </div>
          </section>
        </div>

        <section className="cms-card editor-details" aria-labelledby="editor-details-heading">
          <div className="editor-details-header">
            <h2 id={placeholder?undefined:'editor-details-heading'}>Content details</h2>
            <span className={`badge ${status}`}>{status}</span>
          </div>
          <label>Title<input name="title" value={title} onChange={event=>setTitle(event.target.value)} placeholder="Enter a title" required maxLength={255}/></label>
          <div className="row">
            <label>URL slug<input name="slug" defaultValue={content?.slug} required maxLength={150} pattern="[a-z0-9]+(?:-[a-z0-9]+)*" placeholder="your-content-slug"/></label>
            <label>Content type<select name="contentType" value={type} onChange={event=>setType(event.target.value)}><option value="article">Article</option><option value="page">Page</option></select></label>
          </div>
          <div className="editor-segments" role="group" aria-label="Content fields" data-section={section}>
            <button type="button" aria-pressed={section==='writing'} onClick={()=>setSection('writing')}>Writing</button>
            <button type="button" aria-pressed={section==='organization'} onClick={()=>setSection('organization')}>Organization</button>
          </div>
          <div className="editor-writing" hidden={section!=='writing'}>
            <label>Body<textarea name="body" value={body} onChange={event=>setBody(event.target.value)} dir="auto" maxLength={200000} placeholder="Start writing…"/></label>
          </div>
          <div className="editor-metadata" hidden={section!=='organization'}>
            <fieldset>
              <legend>Categories</legend>
              <div className="checks">{categories.map(category=><label key={category.id}><input type="checkbox" name="categories" value={category.id} defaultChecked={content?.categoryIds?.includes(category.id)}/>{category.name}</label>)}</div>
              {categories.length===0 && <p className="muted">No categories available.</p>}
            </fieldset>
            <fieldset>
              <legend>Tags</legend>
              <div className="checks">{tags.map(tag=><label key={tag.id}><input type="checkbox" name="tags" value={tag.id} defaultChecked={content?.tagIds?.includes(tag.id)}/>{tag.name}</label>)}</div>
              {tags.length===0 && <p className="muted">No tags available.</p>}
            </fieldset>
          </div>
        </section>
      </div>
    </form>
  );
}
