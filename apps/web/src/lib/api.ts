import { apiErrorMessage } from './api-errors';

export type User = {id:number; fullName:string; email:string; roles:string[];permissions?:string[];isActive?:boolean};
export type Category = {id:number;name:string;slug:string;description?:string};
export type BodyFormat = 'plain' | 'html';
export type Media = {id:number; alt:string; width:number; height:number};
export type Content = {id:number;title:string;slug:string;body?:string;bodyFormat?:BodyFormat;bodyText?:string;coverImageId?:number|null;rowVersion?:string;excerpt?:string;contentType:string;status?:string;publishedAt?:string;updatedAt?:string;authorName?:string;categoryIds?:number[];tagIds?:number[];authorId?:number};
export class ApiError extends Error {
  constructor(public readonly status: number, message: string) {
    super(message);
    this.name = 'ApiError';
  }
}

export function api<T>(path: string, method = 'GET', data?: unknown): Promise<T> {
  return send<T>(path, method, data === undefined ? undefined : JSON.stringify(data), data !== undefined);
}

export function apiForm<T>(path: string, data: FormData): Promise<T> {
  return send<T>(path, 'POST', data, false);
}

async function send<T>(path: string, method: string, body: BodyInit | undefined, json: boolean): Promise<T> {
  const headers = new Headers();
  if (json) headers.set('Content-Type', 'application/json');
  if (method !== 'GET') {
    const response = await request('/api/auth/csrf', { cache: 'no-store' });
    if (!response.ok) throw new Error('آماده‌سازی درخواست امن ممکن نشد. دوباره تلاش کنید.');
    headers.set('X-CSRF-TOKEN', (await response.json()).token);
  }

  const response = await request(`/api${path}`, {
    method,
    cache: 'no-store',
    headers,
    body,
  });
  if (!response.ok) {
    const error = await response.json().catch(() => ({}));
    throw new ApiError(response.status, apiErrorMessage(response.status, error.detail ?? error.error ?? error.message));
  }
  return response.status === 204 ? undefined as T : response.json();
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
