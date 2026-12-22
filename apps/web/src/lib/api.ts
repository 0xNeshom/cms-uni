export type User = {id:number; fullName:string; email:string; roles:string[];permissions?:string[];isActive?:boolean};
export type Category = {id:number;name:string;slug:string;description?:string};
export type Content = {id:number;title:string;slug:string;body?:string;excerpt?:string;contentType:string;status?:string;publishedAt?:string;updatedAt?:string;authorName?:string;categoryIds?:number[];tagIds?:number[];authorId?:number};
export async function api<T>(path:string, method='GET', data?:unknown):Promise<T> {
 let token:string|undefined;
 if(method!=='GET') { const response=await fetch('/api/auth/csrf',{cache:'no-store'}); if(!response.ok) throw new Error('Could not secure this request. Please try again.'); token=(await response.json()).token; }
 const response=await fetch(`/api${path}`,{method,cache:'no-store',headers:{...(data!==undefined?{'Content-Type':'application/json'}:{}),...(token?{'X-CSRF-TOKEN':token}:{})},body:data===undefined?undefined:JSON.stringify(data)});
 if(!response.ok){const error=await response.json().catch(()=>({}));throw new Error(error.detail||error.error||error.message|| (response.status===401?'Please sign in to continue.':response.status===403?'You do not have permission for this action.':'Unable to complete the request. Please try again.'));}
 return response.status===204?undefined as T:response.json();
}

export type Tag = {id:number;name:string};
export type Role = {id:number;name:string;description:string|null;permissions:string[]};
export type Permission = {id:number;name:string;description:string|null;isBuiltIn:boolean};
