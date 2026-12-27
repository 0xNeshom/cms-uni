const messages: Record<string, string> = {
  'This draft was changed in another tab.': 'پیش‌نویس در تب دیگری تغییر کرده است. متن فعلی را کپی کنید و صفحه را تازه‌سازی کنید.',
  'This content was changed in another tab.': 'نسخهٔ اصلی مطلب تغییر کرده است. متن فعلی را کپی کنید و دوباره مطلب را باز کنید.',
  'This draft has already been saved.': 'این پیش‌نویس قبلاً ذخیره شده است.',
  'This media cannot be attached.': 'این تصویر دیگر در دسترس نیست یا مجوز استفاده از آن را ندارید.',
  'Published content needs readable text.': 'برای انتشار، متن مطلب را تکمیل کنید.',
  'The values conflict with an existing record or database rule.': 'اطلاعات واردشده با یک رکورد موجود یا قوانین ثبت اطلاعات سازگار نیست.',
  'Refresh the page and try again.': 'صفحه را تازه‌سازی کنید و دوباره تلاش کنید.',
  'Enter a valid title, slug, body, and content type.': 'عنوان، نامک، متن و نوع مطلب را بررسی کنید.',
  'Enter a name, a valid email, and a password of 10–128 characters when required.': 'نام و ایمیل معتبر وارد کنید. رمز عبور باید ۱۰ تا ۱۲۸ کاراکتر باشد.',
  'Email or password is incorrect.': 'ایمیل یا رمز عبور نادرست است.',
  'Enter a permission code such as content.review.': 'کد مجوز را مانند content.review وارد کنید.',
  'Name and URL slug are required.': 'نام و نامک معتبر را وارد کنید.',
  'Enter a tag name.': 'نام برچسب را وارد کنید.',
  'You cannot deactivate your own account.': 'غیرفعال‌کردن حساب خودتان امکان‌پذیر نیست.',
  'Choose at least one role.': 'دست‌کم یک نقش انتخاب کنید.',
  'You cannot remove your own administrator role.': 'برداشتن نقش مدیریتی حساب خودتان امکان‌پذیر نیست.',
  'One or more roles no longer exist.': 'یک یا چند نقش انتخاب‌شده دیگر وجود ندارند.',
  'Enter a role name and valid permissions.': 'نام نقش و مجوزهای معتبر را وارد کنید.',
  'The built-in Admin role is protected.': 'نقش سیستمی مدیر قابل تغییر نیست.',
  'The built-in Author role cannot be renamed.': 'نام نقش سیستمی نویسنده قابل تغییر نیست.',
  'One or more permissions no longer exist.': 'یک یا چند مجوز انتخاب‌شده دیگر وجود ندارند.',
};

const fallback: Record<number, string> = {
  400: 'اطلاعات واردشده را بررسی کنید و دوباره تلاش کنید.',
  401: 'برای ادامه وارد حساب کاربری شوید.',
  403: 'مجوز انجام این کار را ندارید.',
  404: 'مورد درخواستی پیدا نشد یا دیگر در دسترس نیست.',
  409: 'اطلاعات تغییر کرده یا با یک رکورد موجود تداخل دارد.',
};

export function apiErrorMessage(status: number, message?: unknown) {
  if (typeof message === 'string' && Object.hasOwn(messages, message)) return messages[message];
  if (typeof message === 'string' && /[\u0600-\u06ff]/u.test(message)) return message;
  return fallback[status] ?? 'انجام درخواست ممکن نشد. دوباره تلاش کنید.';
}
