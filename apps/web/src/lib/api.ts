import { apiErrorMessage } from './api-errors';

export type User = {id:number; fullName:string; email:string; roles:string[];permissions?:string[];isActive?:boolean};
export type Category = {id:number;name:string;slug:string;description?:string};
export type Content = {id:number;title:string;slug:string;body?:string;excerpt?:string;contentType:string;status?:string;publishedAt?:string;updatedAt?:string;authorName?:string;categoryIds?:number[];tagIds?:number[];authorId?:number};
export async function api<T>(path: string, method = 'GET', data?: unknown): Promise<T> {
  const headers = new Headers();
  if (data !== undefined) headers.set('Content-Type', 'application/json');
  if (method !== 'GET') {
    const response = await request('/api/auth/csrf', { cache: 'no-store' });
    if (!response.ok) throw new Error('آماده‌سازی درخواست امن ممکن نشد. دوباره تلاش کنید.');
    const csrf = await response.json().catch(() => null);
    if (typeof csrf?.token !== 'string' || !csrf.token) {
      throw new Error('آماده‌سازی درخواست امن ممکن نشد. دوباره تلاش کنید.');
    }
    headers.set('X-CSRF-TOKEN', csrf.token);
  }

  const response = await request(`/api${path}`, {
    method,
    cache: 'no-store',
    headers,
    body: data === undefined ? undefined : JSON.stringify(data),
  });
  if (!response.ok) {
    const error = await response.json().catch(() => ({}));
    throw new Error(apiErrorMessage(response.status, error?.detail ?? error?.error ?? error?.message));
  }
  if (response.status === 204) return undefined as T;
  return response.json().catch(() => {
    throw new Error('پاسخ سرور قابل خواندن نبود. دوباره تلاش کنید.');
  });
}

async function request(path: string, options: RequestInit) {
  try {
    return await fetch(path, options);
  } catch {
    throw new Error('ارتباط با سرور برقرار نشد. دوباره تلاش کنید.');
  }
}

export type Tag = {id:number;name:string};
export type Role = {id:number;name:string;description:string|null;permissions:string[]};
export type Permission = {id:number;name:string;description:string|null;isBuiltIn:boolean};
