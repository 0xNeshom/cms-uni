const numberFormatter = new Intl.NumberFormat('fa-IR');

export function formatNumber(value: number) {
  return numberFormatter.format(value);
}

export function formatDate(value: string | Date, options: Intl.DateTimeFormatOptions = { dateStyle: 'medium' }) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : new Intl.DateTimeFormat('fa-IR-u-ca-persian', {
    ...options,
    timeZone: 'Asia/Tehran',
  }).format(date);
}

export function normalizeSearch(value: string) {
  return value.normalize('NFKC').replaceAll('ي', 'ی').replaceAll('ك', 'ک').toLowerCase().trim();
}

const statuses: Record<string, string> = {
  draft: 'پیش‌نویس', published: 'منتشرشده', unpublished: 'لغو انتشارشده',
};
const types: Record<string, string> = { article: 'مقاله', page: 'صفحه' };
const roles: Record<string, string> = { Admin: 'مدیر', Author: 'نویسنده' };
const roleDescriptions: Record<string, string> = {
  Admin: 'مدیریت کاربران، نقش‌ها، دسته‌بندی‌ها و انتشار مطالب',
  Author: 'ایجاد و مدیریت مطالب خود',
};
const permissions: Record<string, string> = {
  'content.create': 'ایجاد مطلب',
  'content.view_own': 'مشاهدهٔ مطالب خود',
  'content.edit_own': 'ویرایش مطالب خود',
  'content.delete_own': 'حذف مطالب خود',
  'content.publish': 'انتشار و لغو انتشار مطالب',
  'content.edit_any': 'ویرایش همهٔ مطالب',
  'content.delete_any': 'حذف همهٔ مطالب',
  'category.manage': 'مدیریت دسته‌بندی‌ها',
  'tag.manage': 'مدیریت برچسب‌ها',
  'user.manage': 'مدیریت کاربران',
  'role.manage': 'مدیریت نقش‌ها و مجوزها',
};
const permissionDescriptions: Record<string, string> = {
  'content.create': 'ایجاد مقاله و صفحه',
  'content.view_own': 'مشاهدهٔ مطالب خود، از جمله پیش‌نویس‌ها',
  'user.manage': 'مدیریت حساب کاربران و نقش‌های آن‌ها',
  'role.manage': 'مدیریت نقش‌ها و مجوزهای هر نقش',
};

function lookup(labels: Record<string, string>, value: string) {
  return Object.hasOwn(labels, value) ? labels[value] : undefined;
}

export const statusLabel = (value?: string | null) => value ? lookup(statuses, value) ?? value : '—';
export const contentTypeLabel = (value?: string | null) => value ? lookup(types, value) ?? value : '—';
export const roleLabel = (value: string) => lookup(roles, value) ?? value;
export const permissionLabel = (value: string) => lookup(permissions, value) ?? value;
export const roleDescription = (code: string, description?: string | null) =>
  lookup(roleDescriptions, code) ?? description ?? '';
export const permissionDescription = (code: string, description?: string | null) =>
  lookup(permissionDescriptions, code) ?? lookup(permissions, code) ?? description ?? '';
