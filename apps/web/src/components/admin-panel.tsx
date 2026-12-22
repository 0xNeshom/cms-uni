'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { Bar, LoadingRegion, RecordSkeleton } from '@/components/loading';
import { Button } from '@/components/ui/button';
import { api, type Category, type Permission, type Role, type Tag, type User } from '@/lib/api';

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
    },'Saved.');
  }

  const user = section==='users' ? edit as User|null : null;
  const role = section==='roles' ? edit as Role|null : null;
  const category = section==='categories' ? edit as Category|null : null;
  const recordName = {users:'user',roles:'role',categories:'category',tags:'tag'}[section];
  const rows = section==='categories' ? categories : section==='tags' ? tags : section==='users' ? users : roles;

  return <div className="form">
    {error&&<div className="error" role="alert">{error}</div>}
    {notice&&<div className="notice" role="status">{notice}</div>}
    {!edit&&<button className="create-toggle button button-primary" type="button" aria-expanded={creating} aria-controls="record-form" onClick={()=>setCreating(!creating)}>
      {creating?'Close form':`+ Create ${recordName}`}
    </button>}
    <form id="record-form" className="form editor" data-expanded={creating||!!edit} key={edit?.id??'new'} onSubmit={save}>
      <h2>{edit?'Edit':'Create'} {recordName}</h2>
      {section==='users'?<>
        <label>Full name<input name="fullName" maxLength={150} defaultValue={user?.fullName} required/></label>
        <label>Email<input name="email" type="email" maxLength={255} defaultValue={user?.email} required/></label>
        {!user?<label>Initial password<input name="password" type="password" autoComplete="new-password" minLength={10} maxLength={128} required/></label>:
          <div className="checks"><label><input type={user.id===account.id?'hidden':'checkbox'} name="isActive" defaultChecked={user.isActive}/>Active account</label></div>}
        {user&&account.roles.includes('Admin')&&<fieldset><legend>Assigned roles</legend><div className="checks">
          {roles.map(item=><label key={item.id}><input name="roles" type={user.id===account.id&&item.name==='Admin'?'hidden':'checkbox'} value={item.name} defaultChecked={user.roles.includes(item.name)}/>{item.name}</label>)}
        </div></fieldset>}
      </>:<>
        <label>Name<input name="name" maxLength={section==='roles'?50:100} defaultValue={(edit as Role|Tag|null)?.name} readOnly={role?.name==='Author'} required/></label>
        {section==='categories'&&<>
          <label>URL slug<input name="slug" defaultValue={category?.slug} maxLength={150} pattern="[a-z0-9]+(?:-[a-z0-9]+)*" required/></label>
          <label>Description<input name="description" defaultValue={category?.description}/></label>
        </>}
        {section==='roles'&&<>
          <label>Description<input name="description" maxLength={255} defaultValue={role?.description??''}/></label>
          <fieldset><legend>Permissions</legend><LoadingRegion pending={loading} placeholder={
            <div className="checks">{Array.from({length:11},(_,i)=><label key={i}><Bar width={i%2?'7rem':'8rem'}/></label>)}</div>
          }><div className="checks">{permissions.map(permission=><label key={permission.id}><input type="checkbox" name="permissions" value={permission.name} defaultChecked={role?.permissions.includes(permission.name)}/>{permission.name}</label>)}</div></LoadingRegion></fieldset>
        </>}
      </>}
      <div className="actions"><Button disabled={busy||loading}>{edit?'Save changes':'Create'}</Button>{edit&&<Button type="button" variant="outline" onClick={()=>setEdit(null)}>Cancel</Button>}</div>
    </form>


    <LoadingRegion pending={loading} placeholder={<RecordSkeleton section={section} actions={section==='users'?1:2}/>}>
    {rows.length===0?<p className="muted">No records yet.</p>:
      <div className="table-wrap"><table><thead><tr><th>Name</th>{section==='users'&&<><th>Email</th><th>Roles</th><th>Status</th></>}{section==='roles'&&<th>Permissions</th>}<th>Actions</th></tr></thead><tbody>
        {rows.map(row=>{
          const member = 'email' in row ? row : null;
          const itemRole = 'name' in row && 'permissions' in row && Array.isArray(row.permissions) ? {name:row.name,permissions:row.permissions} : null;
          const name = 'name' in row ? row.name : row.fullName;
          return <tr key={row.id}>
            <td>{name}</td>
            {member&&<><td data-label="Email">{member.email}</td><td data-label="Roles">{member.roles.join(', ')}</td><td data-label="Status">{member.isActive?'Active':'Inactive'}</td></>}
            {itemRole&&<td data-label="Permissions">{itemRole.permissions.join(', ')||'None'}</td>}
            <td><div className="actions">
              {itemRole?.name!=='Admin'&&<Button variant="outline" disabled={busy} onClick={()=>{setCreating(false);setEdit(row);setError('');
                requestAnimationFrame(()=>document.querySelector<HTMLElement>('.workspace .editor input')?.focus());}}>Edit</Button>}
              {(section==='tags'||section==='categories'||(itemRole&&itemRole.name!=='Admin'&&itemRole.name!=='Author'))&&
                <Button variant="ghost" disabled={busy} onClick={()=>{
                  if(confirm(`Delete “${name}”?`)) void change(()=>api(`/admin/${section}/${row.id}`,'DELETE'),'Deleted.');
                }}>Delete</Button>}
            </div></td>
          </tr>;
        })}
      </tbody></table></div>}
    </LoadingRegion>
    {section==='roles'&&<section className="form">
      <h2>Permission catalog</h2>
      <form className="filters" key={permissionEdit?.id??'new'} onSubmit={event=>{
        event.preventDefault();
        const form = event.currentTarget;
        const data = Object.fromEntries(new FormData(form));
        void change(async()=>{
          await api(permissionEdit?`/admin/permissions/${permissionEdit.id}`:'/admin/permissions',permissionEdit?'PUT':'POST',data);
          form.reset();
          setPermissionEdit(null);
        },'Permission saved.');
      }}>
        <label>Permission code<input name="name" defaultValue={permissionEdit?.name} placeholder="content.review" maxLength={100} required/></label>
        <label>Description<input name="description" defaultValue={permissionEdit?.description??''} maxLength={255}/></label>
        <Button disabled={busy||loading}>{permissionEdit?'Save permission':'Add permission'}</Button>
        {permissionEdit&&<Button type="button" variant="outline" onClick={()=>setPermissionEdit(null)}>Cancel</Button>}
      </form>
      <LoadingRegion pending={loading} placeholder={<RecordSkeleton section="permissions" actions={1}/>}>
      <div className="table-wrap"><table><thead><tr><th>Permission</th><th>Description</th><th>Actions</th></tr></thead><tbody>
        {permissions.map(permission=><tr key={permission.id}><td>{permission.name}</td><td>{permission.description}</td>
          <td>{permission.isBuiltIn?'Built-in':<div className="actions">
            <Button variant="outline" disabled={busy} onClick={()=>{
              setPermissionEdit(permission);
              requestAnimationFrame(()=>document.querySelector<HTMLElement>('.workspace .filters input')?.focus());
            }}>Edit</Button>
            <Button variant="ghost" disabled={busy} onClick={()=>{
              if(confirm(`Delete permission “${permission.name}” and its role assignments?`))
                void change(async()=>{await api(`/admin/permissions/${permission.id}`,'DELETE');setPermissionEdit(null);},'Permission deleted.');
            }}>Delete</Button>
          </div>}</td></tr>)}
      </tbody></table></div>
      </LoadingRegion>
    </section>}
  </div>;
}
