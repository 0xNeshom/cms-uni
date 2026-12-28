'use client';

import { useEffect, useRef } from 'react';
import { Toaster as Sonner, toast } from 'sonner';

export function Toaster() {
  const layer = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const element = layer.current;
    if (!element || typeof element.showPopover !== 'function') return;
    let activeDialog: HTMLDialogElement | null = null;
    const syncLayer = () => {
      const dialogs = document.querySelectorAll<HTMLDialogElement>('dialog[open]');
      const nextDialog = dialogs[dialogs.length - 1] ?? null;
      if (nextDialog === activeDialog) return;
      activeDialog = nextDialog;
      if (element.matches(':popover-open')) element.hidePopover();
      if (activeDialog) element.showPopover();
    };
    const observer = new MutationObserver(syncLayer);
    observer.observe(document.body, {subtree: true, childList: true, attributes: true, attributeFilter: ['open']});
    syncLayer();
    return () => observer.disconnect();
  }, []);

  return <div ref={layer} popover="manual" className="toast-layer">
    <Sonner theme="light" dir="rtl" position="bottom-left" richColors closeButton containerAriaLabel="اعلان‌ها"/>
  </div>;
}

export function RequestErrorToast({ message }: { message: string }) {
  useEffect(() => { toast.error(message, {id: message}); }, [message]);
  return null;
}
