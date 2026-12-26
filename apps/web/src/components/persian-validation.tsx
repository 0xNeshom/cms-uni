'use client';

import { useEffect } from 'react';
import { formatNumber } from '@/lib/fa';

function showPersianError(event: Event) {
  const field = event.target;
  if (!(field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement || field instanceof HTMLSelectElement)) return;
  const { validity } = field;
  if (validity.customError) return;
  if (validity.valueMissing) field.setCustomValidity('این فیلد را تکمیل کنید.');
  else if (validity.typeMismatch && field instanceof HTMLInputElement && field.type === 'email') {
    field.setCustomValidity('یک آدرس ایمیل معتبر وارد کنید.');
  } else if (validity.patternMismatch && field instanceof HTMLInputElement) {
    const message = field.name === 'slug'
      ? 'برای نامک از حروف کوچک لاتین و اعداد استفاده کنید. بخش‌ها را با خط تیره جدا کنید.'
      : 'مقدار را با قالب خواسته‌شده وارد کنید.';
    field.setCustomValidity(message);
  } else if (validity.tooShort && (field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement)) {
    field.setCustomValidity(`دست‌کم ${formatNumber(field.minLength)} کاراکتر وارد کنید.`);
  } else field.setCustomValidity('مقدار واردشده را بررسی کنید.');
}

function clearError(event: Event) {
  const field = event.target;
  if (field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement || field instanceof HTMLSelectElement) {
    field.setCustomValidity('');
  }
}

export function PersianValidation() {
  useEffect(() => {
    document.addEventListener('invalid', showPersianError, true);
    document.addEventListener('input', clearError);
    document.addEventListener('change', clearError);
    return () => {
      document.removeEventListener('invalid', showPersianError, true);
      document.removeEventListener('input', clearError);
      document.removeEventListener('change', clearError);
    };
  }, []);
  return null;
}
