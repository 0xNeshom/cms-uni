'use client';

import { toast } from 'sonner';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { LoadingRegion, RecordSkeleton } from '@/components/loading';
import { Plus, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { api, type Category, type Role, type Tag, type User } from '@/lib/api';

import { formatNumber, normalizeSearch, roleLabel } from '@/lib/fa';
import './forms.css';

type Section = 'tags' | 'users' | 'categories';

export function AdminPanel({section, account}: {section:Section;account:User}) {
  const [categories,setCategories] = useState<Category[]>([]);
  const recordDialog = useRef<HTMLDialogElement>(null);
  const [formOpen,setFormOpen] = useState(false);
  const [tags,setTags] = useState<Tag[]>([]);
  const [users,setUsers] = useState<User[]>([]);
  const [roles,setRoles] = useState<Role[]>([]);
  const [edit,setEdit] = useState<Tag|User|Category|null>(null);
  const [busy,setBusy] = useState(false);
  const [loading,setLoading] = useState(true);
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState('name');
  const [statusFilter, setStatusFilter] = useState('all');
  const [page, setPage] = useState(1);
  const [deletion, setDeletion] = useState<{title:string; action:()=>Promise<unknown>; message:string}|null>(null);
  const deleteDialog = useRef<HTMLDialogElement>(null);

  function openForm(row: Tag | User | Category | null) {
    setEdit(row);


    setFormOpen(true);
  }

  useEffect(() => {
    if (formOpen) recordDialog.current?.showModal();
  }, [formOpen]);

  function confirmDeletion(title:string, action:()=>Promise<unknown>, message:string) {
    setDeletion({title, action, message});
  }

  useEffect(() => {
    if (deletion && !deleteDialog.current?.open) deleteDialog.current?.showModal();
  }, [deletion]);

  async function load() {
    if(section==='categories') setCategories(await api<Category[]>('/categories'));
    if(section==='tags') setTags(await api<Tag[]>('/tags'));
    if(section==='users') {
      setUsers(await api<User[]>('/admin/users'));
      if(account.roles.includes('Admin')) setRoles(await api<Role[]>('/admin/roles'));
    }

  }

  useEffect(()=>{
    void Promise.resolve().then(load).catch(e=>toast.error(e.message)).finally(()=>setLoading(false));
    // The parent remounts this panel when its section changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[]);

  async function change(action:()=>Promise<unknown>, message:string) {
    setBusy(true);


    try {
      await action();
      setEdit(null);
      toast.success(message);
      await load();
    } catch(e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function save(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const payload = Object.fromEntries(data);
    void change(async()=>{
      if(section==='users' && edit) {
        const roles = account.roles.includes('Admin') ? data.getAll('roles') : undefined;
        await api(`/admin/users/${edit.id}`,'PUT',{...payload,isActive:data.has('isActive'),roles});
      } else {
        await api(edit?`/admin/${section}/${edit.id}`:`/admin/${section}`,edit?'PUT':'POST',payload);
      }
      recordDialog.current?.close();
    },'تغییرات ذخیره شد.');
  }

  const user = section==='users' ? edit as User|null : null;
  const category = section==='categories' ? edit as Category|null : null;
  const recordName = {users:'کاربر',categories:'دسته‌بندی',tags:'برچسب'}[section];
  const rows = section==='categories' ? categories : section==='tags' ? tags : users;

  const filteredRows = rows.filter(row => {
    const name = 'name' in row ? row.name : row.fullName;
    const extra = 'email' in row ? row.email : 'description' in row ? row.description ?? '' : '';
    if ('isActive' in row && statusFilter !== 'all' && Boolean(row.isActive) !== (statusFilter === 'active')) return false;
    return normalizeSearch(`${name} ${extra}`).includes(normalizeSearch(query));
  }).sort((a,b) => {
    if(sort==='newest') return b.id-a.id;
    const left = 'name' in a ? a.name : a.fullName;
    const right = 'name' in b ? b.name : b.fullName;
    return left.localeCompare(right,'fa') * (sort==='reverse'?-1:1);
  });
  const pageCount = Math.max(1,Math.ceil(filteredRows.length/10));
  const currentPage = Math.min(page,pageCount);
  const visibleRows = filteredRows.slice((currentPage-1)*10,currentPage*10);

  return <div className="form admin-panel">
    <dialog ref={recordDialog} className="record-dialog" aria-labelledby="record-title"
      onCancel={event=>{if(busy) event.preventDefault();}}
      onClose={()=>{setFormOpen(false);setEdit(null);}}>
      {formOpen && <form id="record-form" className="form" onSubmit={save}>
      <div className="record-heading">
        <h2 id="record-title">{edit?'ویرایش':'افزودن'} {recordName}</h2>
        <Button type="button" variant="ghost" aria-label="بستن" disabled={busy} onClick={()=>recordDialog.current?.close()}><X size={18}/></Button>
      </div>
      {section==='users'?<>
        <label>نام و نام خانوادگی<input dir="auto" name="fullName" maxLength={150} defaultValue={user?.fullName} required/></label>
        <label>ایمیل<input name="email" type="email" maxLength={255} dir="ltr" defaultValue={user?.email} required/></label>
        {!user?<label>رمز عبور اولیه<input name="password" dir="ltr" type="password" autoComplete="new-password" minLength={10} maxLength={128} required/></label>:
          <div className="checks"><label><input type={user.id===account.id?'hidden':'checkbox'} name="isActive" defaultChecked={user.isActive}/>حساب فعال</label></div>}
        {user&&account.roles.includes('Admin')&&<fieldset><legend>نقش‌های کاربر</legend><div className="checks">
          {roles.map(item=><label key={item.id}><input name="roles" type={user.id===account.id&&item.name==='Admin'?'hidden':'checkbox'} value={item.name} defaultChecked={user.roles.includes(item.name)}/>{roleLabel(item.name)}</label>)}
        </div></fieldset>}
      </>:<>
        <label>نام<input name="name" maxLength={100} defaultValue={(edit as Tag|null)?.name} required/></label>
        {section==='categories'&&<>
          <label>نامک<input name="slug" dir="ltr" title="حروف کوچک انگلیسی، عدد و خط تیره" defaultValue={category?.slug} maxLength={150} pattern="[a-z0-9]+(?:-[a-z0-9]+)*" required/></label>
          <label>توضیحات<input name="description" defaultValue={category?.description}/></label>
        </>}
      </>}
      <div className="actions">
        <Button disabled={busy||loading}>{busy?'در حال ذخیره…':edit?'ذخیرهٔ تغییرات':'افزودن'}</Button>
        <Button type="button" variant="outline" disabled={busy} onClick={()=>recordDialog.current?.close()}>انصراف</Button>
      </div>
      </form>}
    </dialog>
    <div className="admin-list-tools">
      <label>جست‌وجو<input dir="auto" type="search" value={query} onChange={event=>{setQuery(event.target.value);setPage(1);}} placeholder={`جست‌وجوی ${recordName}…`}/></label>
      <label>مرتب‌سازی<select value={sort} onChange={event=>{setSort(event.target.value);setPage(1);}}><option value="name">نام، از ابتدا</option><option value="reverse">نام، از انتها</option><option value="newest">جدیدترین</option></select></label>
      {section==='users'&&<label>وضعیت حساب<select value={statusFilter} onChange={event=>{setStatusFilter(event.target.value);setPage(1);}}><option value="all">همهٔ حساب‌ها</option><option value="active">فعال</option><option value="inactive">غیرفعال</option></select></label>}
      <div className="admin-list-actions">
        <span className="muted" role="status">{formatNumber(filteredRows.length)} مورد</span>
        <Button disabled={loading||busy} aria-haspopup="dialog" onClick={()=>openForm(null)}><Plus size={18}/>افزودن {recordName}</Button>
      </div>
    </div>
    <LoadingRegion pending={loading} placeholder={<RecordSkeleton section={section} actions={section==='users'?1:2}/>}>
    {filteredRows.length===0?<p className="muted">{query || statusFilter!=='all' ? 'موردی با این فیلترها پیدا نشد.' : 'هنوز موردی ثبت نشده است.'}</p>:
      <div className="table-wrap"><table><thead><tr><th>نام</th>{section==='users'&&<><th>ایمیل</th><th>نقش‌ها</th><th>وضعیت</th></>}<th>عملیات</th></tr></thead><tbody>
        {visibleRows.map(row=>{
          const member = 'email' in row ? row : null;
          const name = 'name' in row ? row.name : row.fullName;
          return <tr key={row.id}>
            <td dir="auto">{name}</td>
            {member&&<><td data-label="ایمیل"><bdi dir="ltr">{member.email}</bdi></td><td data-label="نقش‌ها">{member.roles.map(roleLabel).join('، ')}</td><td data-label="وضعیت">{member.isActive?'فعال':'غیرفعال'}</td></>}
            <td><div className="actions">
              <Button variant="outline" disabled={busy} aria-haspopup="dialog" onClick={()=>openForm(row)}>ویرایش</Button>
              {(section==='tags'||section==='categories')&&
                <Button variant="ghost" disabled={busy} onClick={()=>{
                  confirmDeletion(`حذف «${name}»`, ()=>api(`/admin/${section}/${row.id}`,'DELETE'),'مورد انتخاب‌شده حذف شد.');
                }}>حذف</Button>}
            </div></td>
          </tr>;
        })}
      </tbody></table></div>}
    </LoadingRegion>
    {filteredRows.length>10&&<nav className="admin-pagination" aria-label="صفحه‌بندی فهرست">
      <Button variant="outline" disabled={currentPage===1} onClick={()=>setPage(currentPage-1)}>قبلی</Button>
      <span>صفحهٔ {formatNumber(currentPage)} از {formatNumber(pageCount)}</span>
      <Button variant="outline" disabled={currentPage===pageCount} onClick={()=>setPage(currentPage+1)}>بعدی</Button>
    </nav>}
    <dialog ref={deleteDialog} className="confirm-dialog" onClose={()=>setDeletion(null)} onClick={event=>{if(event.target===event.currentTarget)deleteDialog.current?.close();}} aria-labelledby="admin-delete-title" aria-describedby="admin-delete-description">
      <h2 id="admin-delete-title">{deletion?.title}</h2><p id="admin-delete-description">این عملیات قابل بازگشت نیست. برای ادامه تأیید کنید.</p>
      <div className="actions"><Button type="button" variant="outline" onClick={()=>deleteDialog.current?.close()}>انصراف</Button><Button type="button" variant="destructive" disabled={busy} onClick={()=>{deleteDialog.current?.close();if(deletion)void change(deletion.action,deletion.message);}}>حذف</Button></div>
    </dialog>
  </div>;
}
