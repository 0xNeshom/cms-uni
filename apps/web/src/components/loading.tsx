import { useState, type ReactNode } from 'react';

type LoadingProps = {
  pending: boolean;
  placeholder: ReactNode;
  children: ReactNode;
};

// Keep the outgoing layer only until the crossfade finishes. It never receives input.
export function LoadingRegion({pending, placeholder, children}: LoadingProps) {
  const [leaving, setLeaving] = useState(false);
  const [previous, setPrevious] = useState(pending);
  if (previous !== pending) {
    setPrevious(pending);
    setLeaving(!pending && !window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }

  return <div className="load-region" aria-busy={pending}>
    {pending && <span className="sr-only" role="status">Loading…</span>}
    {(pending || leaving) && <div inert aria-hidden="true"
      className={leaving ? 'load-mask leaving' : 'load-mask'}
      onAnimationEnd={event=>{
        if(event.animationName==='mask-out') setLeaving(false);
      }}>{placeholder}</div>}
    {!pending && <div className={leaving?'load-ready entering':'load-ready'}>{children}</div>}
  </div>;
}

export function Bar({width='100%'}:{width?:string}) {
  return <span className="skeleton-bar" style={{width}} aria-hidden="true"/>;
}

export function RecordSkeleton({section,actions=2,count=4}:{
  section:'content'|'categories'|'tags'|'roles'|'users'|'permissions';
  actions?:number;
  count?:number;
}) {
  const columns = {
    content:['Title','Author','Status','Actions'],
    categories:['Name','Actions'],
    tags:['Name','Actions'],
    users:['Name','Email','Roles','Status','Actions'],
    roles:['Name','Permissions','Actions'],
    permissions:['Permission','Description','Actions']
  }[section];
  const content = section==='content';
  return <div className={content?'table-wrap content-list':'table-wrap'}>
    <table>
      <thead><tr>{columns.map(label=><th key={label}>{label}</th>)}</tr></thead>
      <tbody>{Array.from({length:count},(_,index)=><tr key={index}>
        <td><Bar width={index%2?'min(12rem, 84%)':'min(15rem, 94%)'}/>
          {content && <div className="muted"><Bar width="3.3rem"/></div>}
        </td>
        {columns.slice(1,-1).map(label=><td key={label}>
          {content && label==='Status' ? <span className="badge skeleton-block">Published</span>
            : <Bar width={label==='Permissions'?'95%':'min(9rem, 75%)'}/>}
        </td>)}
        <td><div className="actions">{Array.from({length:actions},(_,i)=>
          <span key={i} className="button skeleton-block">{['Edit','Publish','Delete'][i]}</span>)}</div></td>
      </tr>)}</tbody>
    </table>
  </div>;
}

export function StorySkeleton() {
  return <div className="grid">{[0,1,2].map(index=>
    <article className="story" key={index}>
      <div className="eyebrow"><Bar width="28%"/></div>
      <h2><Bar width="92%"/><Bar width="55%"/></h2>
      <p><Bar/><Bar width="86%"/><Bar width="65%"/></p>
      <div className="meta"><Bar width="60%"/></div>
    </article>)}</div>;
}

export function ArticleSkeleton() {
  return <>
    <div className="eyebrow" style={{marginTop:30}}><Bar width="6rem"/></div>
    <h1><Bar width="83%"/></h1>
    <p className="meta"><Bar width="13rem"/></p>
    <div className="article-body">{[98,96,92,68,97,95,54].map(width=>
      <div key={width}><Bar width={width+'%'}/></div>)}</div>
  </>;
}
