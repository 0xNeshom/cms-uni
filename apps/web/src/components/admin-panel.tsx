'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Bar, LoadingRegion, RecordSkeleton } from '@/components/loading';
import { Button } from '@/components/ui/button';
import { api, type Category, type Permission, type Role, type Tag, type User } from '@/lib/api';

import { formatNumber, normalizeSearch, permissionDescription, permissionLabel, roleLabel } from '@/lib/fa';
import './forms.css';

type Section = 'tags' | 'users' | 'roles' | 'categories';

export function AdminPanel({section, account}: {section:Section;account:User}) {
  const [categories,setCategories] = useState<Category[]>([]);
  const [creating,setCreating] = useState(false);
  const [tags,setTags] = useState<Tag[]>([]);
  const [users,setUsers] = useState<User[]>([]);
  const [roles,setRoles] = useState<Role[]>([]);
  const [permissions,setPermissions] = useState<Permission[]>([]);
  const [permissionEdit,setPermissionEdit] = useState<Permission|null>(null);
  const [edit,setEdit] = useState<Tag|Role|User|Category|null>(null);
  const [error,setError] = useState('');
  const [notice,setNotice] = useState('');
  const [busy,setBusy] = useState(false);
  const [loading,setLoading] = useState(true);
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState('name');
  const [statusFilter, setStatusFilter] = useState('all');
  const [permissionQuery, setPermissionQuery] = useState('');
  const [permissionPage, setPermissionPage] = useState(1);
  const [page, setPage] = useState(1);
  const [deletion, setDeletion] = useState<{title:string; action:()=>Promise<unknown>; message:string}|null>(null);
  const deleteDialog = useRef<HTMLDialogElement>(null);

  function confirmDeletion(title:string, action:()=>Promise<unknown>, message:string) {
    setDeletion({title, action, message});
    deleteDialog.current?.showModal();
  }


  async function load() {
    if(section==='categories') setCategories(await api<Category[]>('/categories'));
    if(section==='tags') setTags(await api<Tag[]>('/tags'));
    if(section==='users') {
      setUsers(await api<User[]>('/admin/users'));
      if(account.roles.includes('Admin')) setRoles(await api<Role[]>('/admin/roles'));
    }
    if(section==='roles') {
      const [roleData, permissionData] = await Promise.all([
        api<Role[]>('/admin/roles'), api<Permission[]>('/admin/permissions')
      ]);
      setRoles(roleData);
      setPermissions(permissionData);
    }
  }

  useEffect(()=>{
    void Promise.resolve().then(load).catch(e=>setError(e.message)).finally(()=>setLoading(false));
    // The parent remounts this panel when its section changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[]);

  async function change(action:()=>Promise<unknown>, message:string) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await action();
      setEdit(null);
      setNotice(message);
      await load();
    } catch(e) {
      setError((e as Error).message);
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
      if(section==='roles') {
        await api(edit?`/admin/roles/${edit.id}`:'/admin/roles',edit?'PUT':'POST',
          {...payload,permissions:data.getAll('permissions')});
      } else if(section==='users' && edit) {
        const roles = account.roles.includes('Admin') ? data.getAll('roles') : undefined;
        await api(`/admin/users/${edit.id}`,'PUT',{...payload,isActive:data.has('isActive'),roles});
      } else {
        await api(edit?`/admin/${section}/${edit.id}`:`/admin/${section}`,edit?'PUT':'POST',payload);
      }
      form.reset();
      setCreating(false);
    },'تغییرات ذخیره شد.');
  }

  const user = section==='users' ? edit as User|null : null;
  const role = section==='roles' ? edit as Role|null : null;
  const category = section==='categories' ? edit as Category|null : null;
  const recordName = {users:'کاربر',roles:'نقش',categories:'دسته‌بندی',tags:'برچسب'}[section];
  const rows = section==='categories' ? categories : section==='tags' ? tags : section==='users' ? users : roles;

  const filteredRows = rows.filter(row => {
    const name = 'name' in row ? (section==='roles'?roleLabel(row.name):row.name) : row.fullName;
    const extra = 'email' in row ? row.email : 'description' in row ? row.description ?? '' : '';
    if ('isActive' in row && statusFilter !== 'all' && Boolean(row.isActive) !== (statusFilter === 'active')) return false;
    return normalizeSearch(`${name} ${extra}`).includes(normalizeSearch(query));
  }).sort((a,b) => {
    if(sort==='newest') return b.id-a.id;
    const left = 'name' in a ? (section==='roles'?roleLabel(a.name):a.name) : a.fullName;
    const right = 'name' in b ? (section==='roles'?roleLabel(b.name):b.name) : b.fullName;
    return left.localeCompare(right,'fa') * (sort==='reverse'?-1:1);
  });
  const pageCount = Math.max(1,Math.ceil(filteredRows.length/10));
  const currentPage = Math.min(page,pageCount);
  const visibleRows = filteredRows.slice((currentPage-1)*10,currentPage*10);

  const filteredPermissions = permissions.filter(permission =>
    normalizeSearch(`${permission.name} ${permissionLabel(permission.name)} ${permissionDescription(permission.name, permission.description)}`).includes(normalizeSearch(permissionQuery))
  ).sort((left,right) => permissionLabel(left.name).localeCompare(permissionLabel(right.name),'fa'));
  const permissionPageCount = Math.max(1,Math.ceil(filteredPermissions.length/10));
  const currentPermissionPage = Math.min(permissionPage,permissionPageCount);
  const visiblePermissions = filteredPermissions.slice((currentPermissionPage-1)*10,currentPermissionPage*10);

  return <div className="form admin-panel">
    {error&&<div className="error" role="alert">{error}</div>}
    {notice&&<div className="notice" role="status">{notice}</div>}
    {!edit&&<button className="create-toggle button button-primary" type="button" aria-expanded={creating} aria-controls="record-form" onClick={()=>setCreating(!creating)}>
      {creating?'بستن فرم':`افزودن ${recordName}`}
    </button>}
    <form id="record-form" className="form editor" data-expanded={creating||!!edit} key={edit?.id??'new'} onSubmit={save}>
      <h2>{edit?'ویرایش':'افزودن'} {recordName}</h2>
      {section==='users'?<>
        <label>نام و نام خانوادگی<input dir="auto" name="fullName" maxLength={150} defaultValue={user?.fullName} required/></label>
        <label>ایمیل<input name="email" type="email" maxLength={255} dir="ltr" defaultValue={user?.email} required/></label>
        {!user?<label>رمز عبور اولیه<input name="password" dir="ltr" type="password" autoComplete="new-password" minLength={10} maxLength={128} required/></label>:
          <div className="checks"><label><input type={user.id===account.id?'hidden':'checkbox'} name="isActive" defaultChecked={user.isActive}/>حساب فعال</label></div>}
        {user&&account.roles.includes('Admin')&&<fieldset><legend>نقش‌های کاربر</legend><div className="checks">
          {roles.map(item=><label key={item.id}><input name="roles" type={user.id===account.id&&item.name==='Admin'?'hidden':'checkbox'} value={item.name} defaultChecked={user.roles.includes(item.name)}/>{roleLabel(item.name)}</label>)}
        </div></fieldset>}
      </>:<>
        <label>نام<input name="name" maxLength={section==='roles'?50:100} defaultValue={(edit as Role|Tag|null)?.name} readOnly={role?.name==='Author'} required/></label>
        {section==='categories'&&<>
          <label>نامک<input name="slug" dir="ltr" title="حروف کوچک انگلیسی، عدد و خط تیره" defaultValue={category?.slug} maxLength={150} pattern="[a-z0-9]+(?:-[a-z0-9]+)*" required/></label>
          <label>توضیحات<input name="description" defaultValue={category?.description}/></label>
        </>}
        {section==='roles'&&<>
          <label>توضیحات<input name="description" maxLength={255} defaultValue={role?.description??''}/></label>
          <fieldset><legend>دسترسی‌ها</legend><LoadingRegion pending={loading} placeholder={
            <div className="checks">{Array.from({length:11},(_,i)=><label key={i}><Bar width={i%2?'7rem':'8rem'}/></label>)}</div>
          }><div className="checks">{permissions.map(permission=><label key={permission.id}><input type="checkbox" name="permissions" value={permission.name} defaultChecked={role?.permissions.includes(permission.name)}/><span title={permissionDescription(permission.name, permission.description)}>{permissionLabel(permission.name)}</span></label>)}</div></LoadingRegion></fieldset>
        </>}
      </>}
      <div className="actions"><Button disabled={busy||loading}>{edit?'ذخیرهٔ تغییرات':'افزودن'}</Button>{edit&&<Button type="button" variant="outline" onClick={()=>setEdit(null)}>انصراف</Button>}</div>
    </form>


    <div className="admin-list-tools">
      <label>جست‌وجو<input dir="auto" type="search" value={query} onChange={event=>{setQuery(event.target.value);setPage(1);}} placeholder={`جست‌وجوی ${recordName}…`}/></label>
      <label>مرتب‌سازی<select value={sort} onChange={event=>{setSort(event.target.value);setPage(1);}}><option value="name">نام، از ابتدا</option><option value="reverse">نام، از انتها</option><option value="newest">جدیدترین</option></select></label>
      {section==='users'&&<label>وضعیت حساب<select value={statusFilter} onChange={event=>{setStatusFilter(event.target.value);setPage(1);}}><option value="all">همهٔ حساب‌ها</option><option value="active">فعال</option><option value="inactive">غیرفعال</option></select></label>}
      <span className="muted" role="status">{formatNumber(filteredRows.length)} مورد</span>
    </div>
    <LoadingRegion pending={loading} placeholder={<RecordSkeleton section={section} actions={section==='users'?1:2}/>}>
    {filteredRows.length===0?<p className="muted">{query || statusFilter!=='all' ? 'موردی با این فیلترها پیدا نشد.' : 'هنوز موردی ثبت نشده است.'}</p>:
      <div className="table-wrap"><table><thead><tr><th>نام</th>{section==='users'&&<><th>ایمیل</th><th>نقش‌ها</th><th>وضعیت</th></>}{section==='roles'&&<th>دسترسی‌ها</th>}<th>عملیات</th></tr></thead><tbody>
        {visibleRows.map(row=>{
          const member = 'email' in row ? row : null;
          const itemRole = 'name' in row && 'permissions' in row && Array.isArray(row.permissions) ? {name:row.name,permissions:row.permissions} : null;
          const name = 'name' in row ? row.name : row.fullName;
          return <tr key={row.id}>
            <td dir="auto">{section==='roles'?roleLabel(name):name}</td>
            {member&&<><td data-label="ایمیل"><bdi dir="ltr">{member.email}</bdi></td><td data-label="نقش‌ها">{member.roles.map(roleLabel).join('، ')}</td><td data-label="وضعیت">{member.isActive?'فعال':'غیرفعال'}</td></>}
            {itemRole&&<td data-label="دسترسی‌ها">{itemRole.permissions.map(permissionLabel).join('، ')||'بدون دسترسی'}</td>}
            <td><div className="actions">
              {itemRole?.name!=='Admin'&&<Button variant="outline" disabled={busy} onClick={()=>{setCreating(false);setEdit(row);setError('');
                requestAnimationFrame(()=>document.querySelector<HTMLElement>('.workspace .editor input')?.focus());}}>ویرایش</Button>}
              {(section==='tags'||section==='categories'||(itemRole&&itemRole.name!=='Admin'&&itemRole.name!=='Author'))&&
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
    <dialog ref={deleteDialog} className="confirm-dialog" onClick={event=>{if(event.target===event.currentTarget)deleteDialog.current?.close();}} aria-labelledby="admin-delete-title">
      <h2 id="admin-delete-title">{deletion?.title}</h2><p>این عملیات قابل بازگشت نیست. برای ادامه تأیید کنید.</p>
      <div className="actions"><Button type="button" variant="outline" onClick={()=>deleteDialog.current?.close()}>انصراف</Button><Button type="button" variant="destructive" disabled={busy} onClick={()=>{deleteDialog.current?.close();if(deletion)void change(deletion.action,deletion.message);}}>حذف</Button></div>
    </dialog>
    {section==='roles'&&<section className="form">
      <h2>فهرست مجوزها</h2>
      <form className="filters" key={permissionEdit?.id??'new'} onSubmit={event=>{
        event.preventDefault();
        const form = event.currentTarget;
        const data = Object.fromEntries(new FormData(form));
        void change(async()=>{
          await api(permissionEdit?`/admin/permissions/${permissionEdit.id}`:'/admin/permissions',permissionEdit?'PUT':'POST',data);
          form.reset();
          setPermissionEdit(null);
        },'دسترسی ذخیره شد.');
      }}>
        <label>کد دسترسی<input name="name" dir="ltr" defaultValue={permissionEdit?.name} placeholder="content.review" maxLength={100} required/></label>
        <label>توضیحات<input name="description" defaultValue={permissionEdit?.description??''} maxLength={255}/></label>
        <Button disabled={busy||loading}>{permissionEdit?'ذخیرهٔ دسترسی':'افزودن دسترسی'}</Button>
        {permissionEdit&&<Button type="button" variant="outline" onClick={()=>setPermissionEdit(null)}>انصراف</Button>}
      </form>
      <label>جست‌وجوی مجوز<input type="search" dir="auto" value={permissionQuery} onChange={event=>{setPermissionQuery(event.target.value);setPermissionPage(1);}} placeholder="نام یا کد مجوز…"/></label>
      <LoadingRegion pending={loading} placeholder={<RecordSkeleton section="permissions" actions={1}/>}>
      <div className="table-wrap"><table><thead><tr><th>دسترسی</th><th>توضیحات</th><th>عملیات</th></tr></thead><tbody>
        {visiblePermissions.map(permission=><tr key={permission.id}><td><strong>{permissionLabel(permission.name)}</strong><small className="technical-code" dir="ltr">{permission.name}</small></td><td>{permissionDescription(permission.name, permission.description)}</td>
          <td>{permission.isBuiltIn?'سیستمی':<div className="actions">
            <Button variant="outline" disabled={busy} onClick={()=>{
              setPermissionEdit(permission);
              requestAnimationFrame(()=>document.querySelector<HTMLElement>('.workspace .filters input')?.focus());
            }}>ویرایش</Button>
            <Button variant="ghost" disabled={busy} onClick={()=>{
              confirmDeletion(`حذف دسترسی «${permissionLabel(permission.name)}» و تخصیص‌های آن`, async()=>{await api(`/admin/permissions/${permission.id}`,'DELETE');setPermissionEdit(null);},'دسترسی حذف شد.');
            }}>حذف</Button>
          </div>}</td></tr>)}
      </tbody></table></div>
      </LoadingRegion>
      {!loading&&filteredPermissions.length===0&&<p className="muted">مجوزی پیدا نشد.</p>}
      {filteredPermissions.length>10&&<nav className="admin-pagination" aria-label="صفحه‌بندی مجوزها">
        <Button type="button" variant="outline" disabled={currentPermissionPage===1} onClick={()=>setPermissionPage(currentPermissionPage-1)}>قبلی</Button>
        <span>صفحهٔ {formatNumber(currentPermissionPage)} از {formatNumber(permissionPageCount)}</span>
        <Button type="button" variant="outline" disabled={currentPermissionPage===permissionPageCount} onClick={()=>setPermissionPage(currentPermissionPage+1)}>بعدی</Button>
      </nav>}
    </section>}
  </div>;
}
