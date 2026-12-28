'use client';

import { toast } from 'sonner';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Check, FileText, Folder, KeyRound, LockKeyhole, Plus, Search, ShieldCheck, Users, X } from 'lucide-react';
import { api, type Role, type Permission } from '@/lib/api';
import { formatNumber, normalizeSearch, permissionDescription, permissionLabel, roleDescription, roleLabel } from '@/lib/fa';
import { Button } from './ui/button';
import './access.css';

type Entry = Role | Permission;
type Operation = 'create' | 'edit' | 'delete';

function groups(items: Permission[]) {
  return [
    { title: 'محتوا', icon: FileText, items: items.filter(p => p.name.startsWith('content.')) },
    { title: 'سازمان‌دهی', icon: Folder, items: items.filter(p => /^(category|tag)\./.test(p.name)) },
    { title: 'مدیریت سیستم', icon: Users, items: items.filter(p => /^(user|role)\./.test(p.name)) },
    { title: 'سایر مجوزها', icon: KeyRound, items: items.filter(p => !/^(content|category|tag|user|role)\./.test(p.name)) },
  ].filter(group => group.items.length);
}

function label(entry: Entry) {
  return 'permissions' in entry ? roleLabel(entry.name) : permissionLabel(entry.name);
}

export function AccessPanel() {
  const [data, setData] = useState<{roles: Role[]; permissions: Permission[]}>();
  const [showRoles, setShowRoles] = useState(true);
  const [selected, setSelected] = useState<number>();
  const [query, setQuery] = useState('');
  const [operation, setOperation] = useState<Operation>();
  const [grants, setGrants] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);

  async function load() {
    try {
      const [roles, permissions] = await Promise.all([
        api<Role[]>('/admin/roles'), api<Permission[]>('/admin/permissions')
      ]);
      setData({roles, permissions});
    } catch (reason) {
      setData(undefined);
      setLoadFailed(true);
      toast.error((reason as Error).message);
    }
  }

  useEffect(() => { void Promise.resolve().then(load); }, []);
  useEffect(() => {
    if (operation) dialog.current?.showModal();
  }, [operation]);

  if (!data) return loadFailed ? <div className="empty">
    <Button onClick={() => {setLoadFailed(false); void load();}}>تلاش دوباره</Button>
  </div> : <p role="status">در حال دریافت نقش‌ها و مجوزها…</p>;

  const {roles, permissions} = data;
  const noun = showRoles ? 'نقش' : 'مجوز';
  const entries: Entry[] = showRoles ? roles : permissions;
  const matches = entries.filter(item => normalizeSearch([label(item), item.name, item.description].join(' ')).includes(normalizeSearch(query)));
  const active = matches.find(item => item.id === selected);
  const role = active && 'permissions' in active ? active : undefined;
  const permission = active && 'isBuiltIn' in active ? active : undefined;
  const assigned = roles.filter(item => item.permissions.includes(permission?.name ?? ''));
  const protectedEntry = role?.name === 'Admin' || permission?.isBuiltIn;
  const editing = operation === 'edit' ? active : undefined;
  const title = operation === 'create' ? 'ایجاد' : operation === 'edit' ? 'ویرایش' : 'حذف';

  function open(action: Operation, item?: Entry) {
    setGrants(action === 'edit' && item && 'permissions' in item ? item.permissions : []);


    setOperation(action);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    if (operation !== 'create' && !active) return;
    const values = Object.fromEntries(new FormData(event.currentTarget));
    const endpoint = showRoles ? '/admin/roles' : '/admin/permissions';
    const creating = operation === 'create';
    const deleting = operation === 'delete';
    setBusy(true);

    try {
      await api<{id:number} | undefined>(creating ? endpoint : endpoint + '/' + active?.id,
        deleting ? 'DELETE' : creating ? 'POST' : 'PUT',
        deleting ? undefined : showRoles ? {...values, permissions: grants} : values);
      setSelected(undefined);
      setQuery('');
      dialog.current?.close();
      toast.success(deleting ? noun + ' حذف شد.' : 'تغییرات ذخیره شد.');
      await load();
    } catch (reason) {
      toast.error((reason as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return <section className="access">
    <div className="access-top">
      <div className="access-tabs">
        {[true,false].map(tab => <button key={String(tab)} aria-pressed={tab === showRoles} disabled={busy}
          onClick={() => {setShowRoles(tab); setQuery(''); setSelected(undefined); }}>
          {tab ? <ShieldCheck/> : <KeyRound/>}{tab ? 'نقش‌ها' : 'مجوزها'}
          <span>{formatNumber(tab ? roles.length : permissions.length)}</span>
        </button>)}
      </div>
      <Button disabled={busy} onClick={() => open('create')}><Plus/>ایجاد {noun}</Button>
    </div>
    <div className="access-layout">
      <div className="access-list">
        <label className="access-search"><Search/><input type="search" dir="auto" aria-label={'جست‌وجوی '+noun}
          placeholder={showRoles ? 'جست‌وجوی نقش' : 'نام یا کد مجوز'} value={query} onChange={event => {setSelected(undefined);setQuery(event.target.value);}}/></label>
        <div className="table-wrap">
          <table>
            <thead><tr><th>{showRoles?'نقش':'مجوز'}</th><th>{showRoles?'تعداد مجوزها':'کد مجوز'}</th><th>نوع</th><th>عملیات</th></tr></thead>
            <tbody>{matches.map(item=>{
              const system = 'permissions' in item ? ['Admin','Author'].includes(item.name) : item.isBuiltIn;
              const locked = 'permissions' in item ? item.name==='Admin' : item.isBuiltIn;
              return <tr key={item.id}>
                <td><bdi>{label(item)}</bdi></td>
                <td data-label={showRoles?'تعداد مجوزها':'کد مجوز'}>{'permissions' in item ? formatNumber(item.permissions.length) : <bdi dir="ltr">{item.name}</bdi>}</td>
                <td data-label="نوع">{system?'سیستمی':'سفارشی'}</td>
                <td><div className="actions">
                  <Button disabled={busy} variant="outline" aria-expanded={item.id===selected}
                    onClick={()=>{
                      setSelected(item.id===selected?undefined:item.id);
                      if (item.id!==selected) requestAnimationFrame(()=>document.querySelector('.access-detail')?.scrollIntoView({block:'nearest'}));
                    }}>جزئیات</Button>
                  {!locked && <Button disabled={busy} variant="outline" onClick={()=>{
                    setSelected(item.id);
                    open('edit',item);
                  }}>ویرایش</Button>}
                  {!system && <Button disabled={busy} variant="ghost" onClick={()=>{setSelected(item.id);open('delete',item);}}>حذف</Button>}
                </div></td>
              </tr>;
            })}</tbody>
          </table>
          {!matches.length && <p className="empty">موردی پیدا نشد.</p>}
        </div>
      </div>
      {active && !operation &&
      <div className="access-detail">
        <div className="access-head">
          <div><h2><bdi>{label(active)}</bdi>{protectedEntry && <LockKeyhole aria-label="محافظت‌شده"/>}</h2>
            <p>{role ? roleDescription(role.name,role.description) : permissionDescription(active.name,active.description)}</p>
          </div>
          <Button variant="ghost" aria-label="بستن جزئیات" onClick={()=>setSelected(undefined)}><X/></Button>
        </div>
        {role ? <>
          <h3>مجوزهای فعال <span>{formatNumber(role.permissions.length)} از {formatNumber(permissions.length)}</span></h3>
          {!role.permissions.length && <p>هنوز مجوزی به این نقش اختصاص نیافته است.</p>}
          {groups(permissions.filter(item=>role.permissions.includes(item.name))).map(group=>
            <section key={group.title} className="grant-group">
              <h4><group.icon/>{group.title}</h4>
              <div>{group.items.map(item=><span key={item.id}><Check/><bdi>{permissionLabel(item.name)}</bdi></span>)}</div>
            </section>)}
        </> : <>
          <code dir="ltr">{active.name}</code>
          <h3>نقش‌های دارای این مجوز <span>{formatNumber(assigned.length)}</span></h3>
          {assigned.map(item=><button key={item.id} className="access-link" onClick={()=>{setShowRoles(true);setSelected(item.id);setQuery('');}}><ShieldCheck/>{roleLabel(item.name)}</button>)}
          {!assigned.length && <p>این مجوز به نقشی اختصاص نیافته است.</p>}
        </>}
      </div>}
    </div>
    <dialog ref={dialog} className="access-dialog" aria-labelledby="access-title" onCancel={event=>{if(busy) event.preventDefault();}} onClose={()=>setOperation(undefined)}>
      {operation && <form onSubmit={submit}>
        <div className="access-head"><h2 id="access-title">{title} {noun}</h2><Button type="button" disabled={busy} variant="ghost" aria-label="بستن" onClick={()=>dialog.current?.close()}><X/></Button></div>
        <div className="access-fields">
          {operation === 'delete' ? <p>«{active && label(active)}» حذف شود؟ {permission && 'این مجوز از همهٔ نقش‌های مرتبط نیز حذف خواهد شد.'}</p> : <>
            <label>{showRoles?'نام نقش':'کد مجوز'}<input name="name" dir={showRoles?'auto':'ltr'} required maxLength={showRoles?50:100}
              readOnly={showRoles && editing?.name==='Author'} defaultValue={editing?.name} placeholder={showRoles?'مثلاً ویراستار':'content.review'}/></label>
            <label>توضیحات<input name="description" dir="auto" maxLength={255} defaultValue={editing?.description??''}/></label>
            {showRoles && <>
              <h3>مجوزها <span>{formatNumber(grants.length)} انتخاب شده</span></h3>
              {groups(permissions).map(group=><fieldset className="grant-group" key={group.title}>
                <legend>{group.title}</legend>
                <div>{group.items.map(item=><label key={item.id}>
                  <input type="checkbox" checked={grants.includes(item.name)} onChange={event=>setGrants(event.target.checked ? [...grants,item.name] : grants.filter(name=>name!==item.name))}/>
                  <bdi>{permissionLabel(item.name)}</bdi>
                </label>)}</div>
              </fieldset>)}
            </>}
          </>}
        </div>
        <div className="access-actions">
          <Button disabled={busy} variant={operation==='delete'?'destructive':'default'}>{busy?'در حال انجام…':operation==='edit'?'ذخیرهٔ تغییرات':title+' '+noun}</Button>
          <Button type="button" disabled={busy} variant="outline" onClick={()=>dialog.current?.close()}>انصراف</Button>
        </div>
      </form>}
    </dialog>
  </section>;
}
