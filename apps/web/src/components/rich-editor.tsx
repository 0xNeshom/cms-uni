'use client';

import type { JSONContent } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import Image from '@tiptap/extension-image';
import TextAlign from '@tiptap/extension-text-align';
import { EditorContent, useEditor, useEditorState, type Editor } from '@tiptap/react';
import { useEffect, useRef, useState } from 'react';
import { Button } from './ui/button';

export const extensions = () => [
  StarterKit.configure({heading:{levels:[2,3]},link:{openOnClick:false,HTMLAttributes:{rel:'noopener noreferrer'}}}),
  Image.configure({allowBase64:false}),
  TextAlign.configure({types:['heading','paragraph']}),
];
export function plainDocument(text:string):JSONContent {
  return {type:'doc',content:text.split('\n').map(line=>({type:'paragraph',content:line?[{type:'text',text:line}]:[]}))};
}
export function RichEditor({body,format,onChange,onReady,disabled,onImage}:{body:string;format:'plain'|'html';onChange:(html:string,text:string)=>void;onReady:(editor:Editor)=>void;disabled:boolean;onImage:()=>void}) {
  const change=useRef(onChange);
  useEffect(()=>{change.current=onChange;},[onChange]);
  const editor=useEditor({
    extensions:extensions(), textDirection:'auto', immediatelyRender:false, content:format==='plain'?plainDocument(body):body,
    editorProps:{attributes:{class:'rich-content',dir:'auto','aria-label':'متن مطلب'}},
    onUpdate:({editor:instance})=>change.current(instance.getHTML(),instance.getText()),
  });
  useEditorState({editor,selector:context=>context.editor?.state});
  const ready=useRef(onReady);
  useEffect(()=>{ready.current=onReady;},[onReady]);
  useEffect(()=>{if(editor)ready.current(editor);},[editor]);
  useEffect(()=>{editor?.setEditable(!disabled);},[editor,disabled]);
  const linkDialog=useRef<HTMLDialogElement>(null);
  const [url,setUrl]=useState('');
  function tool(label:string,run:()=>void,active=false) {
    return <button type="button" disabled={disabled||!editor} aria-pressed={active} onClick={run}>{label}</button>;
  }
  return <><div className="rich-toolbar" role="toolbar" aria-label="قالب‌بندی متن">
    {tool('درشت',()=>editor?.chain().focus().toggleBold().run(),editor?.isActive('bold'))}
    {tool('مورب',()=>editor?.chain().focus().toggleItalic().run(),editor?.isActive('italic'))}
    {tool('زیرخط',()=>editor?.chain().focus().toggleUnderline().run(),editor?.isActive('underline'))}
    {tool('عنوان ۲',()=>editor?.chain().focus().toggleHeading({level:2}).run(),editor?.isActive('heading',{level:2}))}
    {tool('عنوان ۳',()=>editor?.chain().focus().toggleHeading({level:3}).run(),editor?.isActive('heading',{level:3}))}
    {tool('فهرست',()=>editor?.chain().focus().toggleBulletList().run(),editor?.isActive('bulletList'))}
    {tool('شماره‌دار',()=>editor?.chain().focus().toggleOrderedList().run(),editor?.isActive('orderedList'))}
    {tool('نقل‌قول',()=>editor?.chain().focus().toggleBlockquote().run(),editor?.isActive('blockquote'))}
    {tool('کد',()=>editor?.chain().focus().toggleCodeBlock().run(),editor?.isActive('codeBlock'))}
    <button type="button" disabled={disabled||!editor} aria-pressed={editor?.isActive('link')} onClick={()=>{setUrl(editor?.getAttributes('link').href??'');linkDialog.current?.showModal();}}>لینک</button>
    {tool('تصویر',onImage)}
    {tool('راست‌چین',()=>editor?.chain().focus().setTextAlign('right').run())}
    {tool('وسط‌چین',()=>editor?.chain().focus().setTextAlign('center').run())}
    {tool('چپ‌چین',()=>editor?.chain().focus().setTextAlign('left').run())}
    {tool('راست‌به‌چپ',()=>editor?.chain().focus().updateAttributes('paragraph',{dir:'rtl'}).updateAttributes('heading',{dir:'rtl'}).run())}
    {tool('چپ‌به‌راست',()=>editor?.chain().focus().updateAttributes('paragraph',{dir:'ltr'}).updateAttributes('heading',{dir:'ltr'}).run())}
    {tool('پاک‌کردن قالب',()=>editor?.chain().focus().unsetAllMarks().clearNodes().run())}
    {tool('واگرد',()=>editor?.chain().focus().undo().run())}
    {tool('بازانجام',()=>editor?.chain().focus().redo().run())}
  </div><EditorContent editor={editor}/><dialog ref={linkDialog} className="confirm-dialog"><h2>پیوند متن</h2><label>آدرس لینک<input dir="ltr" type="url" value={url} onChange={event=>setUrl(event.target.value)} placeholder="https://example.com"/></label><div className="actions"><Button type="button" onClick={()=>{if(!url.trim())editor?.chain().focus().unsetLink().run();else if(/^(https?:\/\/|mailto:)/i.test(url.trim()))editor?.chain().focus().extendMarkRange('link').setLink({href:url.trim()}).run();else return;linkDialog.current?.close();}}>ثبت لینک</Button><Button type="button" variant="outline" onClick={()=>linkDialog.current?.close()}>انصراف</Button></div></dialog></>;
}

export function RichPreview({document}:{document:JSONContent}) {
  const editor=useEditor({extensions:extensions(),textDirection:'auto',content:document,editable:false,immediatelyRender:false,editorProps:{attributes:{class:'rich-content'}}});
  useEffect(()=>{editor?.commands.setContent(document,{emitUpdate:false});},[editor,document]);
  return <EditorContent editor={editor}/>;
}
