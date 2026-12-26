'use client';

import { useEffect, useState } from 'react';
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Plus, ArrowUpLeft, FileText, Clock, FolderTree } from 'lucide-react';
import { api, type Content, type User } from '@/lib/api';
import { formatDate, formatNumber, statusLabel } from '@/lib/fa';
import { Button } from './ui/button';

type Summary = { total:number; draft:number; published:number; unpublished:number; categories:number; tags:number; users?:number; recent:Content[] };
type Statistics = { trend:{date:string;count:number}[]; categories:{name:string;count:number}[] };
type Activity = {id:number;contentId:number|null;title:string;action:string;occurredAt:string;actorName:string};
const colors = ['#0f9488', '#94a3b8', '#d5a040'];
const actions:Record<string,string> = {create:'ایجاد',update:'ویرایش',publish:'انتشار',unpublish:'لغو انتشار',delete:'حذف'};
const labels = [['total','همهٔ مطالب',''],['published','منتشرشده','published'],['draft','پیش‌نویس‌ها','draft'],['unpublished','لغو انتشارشده','unpublished']] as const;

function AnimatedNumber({value}:{value:number}) {
  const [shown,setShown]=useState(value);
  useEffect(()=>{
    if(matchMedia('(prefers-reduced-motion: reduce)').matches)return;
    const start=performance.now();
    let frame=0;
    function tick(now:number) {
      const progress=Math.min((now-start)/450,1);
      setShown(Math.round(value*(1-Math.pow(1-progress,3))));
      if(progress<1)frame=requestAnimationFrame(tick);
    }
    frame=requestAnimationFrame(tick);
    return ()=>cancelAnimationFrame(frame);
  },[value]);
  return <>{formatNumber(shown)}</>;
}

export function DashboardOverview({user,onFilter,onCreate,onEdit}:{user:User;onFilter:(status:string)=>void;onCreate:()=>void;onEdit:(item:Content)=>void}) {
  const [summary,setSummary]=useState<Summary|null>(null);
  const [statistics,setStatistics]=useState<Statistics|null>(null);
  const [activities,setActivities]=useState<Activity[]>([]);
  const [days,setDays]=useState(30);
  const [error,setError]=useState('');
  useEffect(()=>{
    let active=true;
    Promise.all([api<Summary>('/dashboard/summary'),api<Activity[]>('/dashboard/activities')])
      .then(([nextSummary,nextActivities])=>{if(active){setSummary(nextSummary);setActivities(nextActivities);}})
      .catch(cause=>{if(active)setError(cause.message);});
    return ()=>{active=false;};
  },[]);
  useEffect(()=>{
    let active=true;
    api<Statistics>(`/dashboard/statistics?days=${days}`).then(result=>{if(active)setStatistics(result);})
      .catch(cause=>{if(active)setError(cause.message);});
    return ()=>{active=false;};
  },[days]);
  const distribution = summary ? [
    {name:'منتشرشده',value:summary.published},
    {name:'پیش‌نویس',value:summary.draft},
    {name:'لغو انتشار',value:summary.unpublished},
  ] : [];
  return <section className="workspace dashboard-overview">
    <div className="overview-heading"><div><p className="eyebrow">{formatDate(new Date(),{dateStyle:'full'})}</p><h1>سلام، {user.fullName.split(' ')[0]}</h1><p className="muted">نگاهی به جریان محتوا و تازه‌ترین فعالیت‌های شما</p></div>
      {user.permissions?.includes('content.create')&&<Button onClick={onCreate}><Plus size={17}/>مطلب جدید</Button>}
    </div>
    {error&&<div role="alert" className="error">{error}</div>}
    <div className="overview-stats">{labels.map(([key,label,status])=><button key={key} onClick={()=>onFilter(status)}><span>{label}</span><strong>{summary?<AnimatedNumber value={summary[key]}/>: '…'}</strong><ArrowUpLeft size={16}/></button>)}</div>
    <div className="overview-secondary">{summary&&<><span><FolderTree size={15}/>{formatNumber(summary.categories)} دسته‌بندی</span><span>{formatNumber(summary.tags)} برچسب</span>{summary.users!==undefined&&<span>{formatNumber(summary.users)} کاربر</span>}</>}</div>
    <div className="overview-charts">
      <section className="overview-card"><div className="chart-heading"><h2>روند انتشار</h2><label><span className="sr-only">بازهٔ نمودار</span><select value={days} onChange={event=>setDays(Number(event.target.value))}>{[7,30,90].map(value=><option key={value} value={value}>{formatNumber(value)} روز گذشته</option>)}</select></label></div>
        <div className="chart-frame" dir="ltr">{statistics?<ResponsiveContainer width="100%" height="100%"><AreaChart data={statistics.trend}><defs><linearGradient id="publication-fill" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor="#0f9488" stopOpacity={.3}/><stop offset="100%" stopColor="#0f9488" stopOpacity={0}/></linearGradient></defs><CartesianGrid vertical={false} stroke="var(--border)"/><XAxis dataKey="date" tickFormatter={value=>formatDate(value,{month:'short',day:'numeric'})} tick={{fontSize:10}} minTickGap={30}/><YAxis allowDecimals={false} tickFormatter={formatNumber} tick={{fontSize:10}} width={32}/><Tooltip labelFormatter={value=>formatDate(String(value))} formatter={value=>[formatNumber(Number(value)),'انتشار']}/><Area type="monotone" dataKey="count" stroke="#0f9488" fill="url(#publication-fill)" strokeWidth={3} isAnimationActive={false}/></AreaChart></ResponsiveContainer>:<p className="muted">در حال بارگذاری نمودار…</p>}</div>
      </section>
      <section className="overview-card"><h2>وضعیت مطالب</h2>{summary?.total?<><div className="chart-frame" dir="ltr"><ResponsiveContainer width="100%" height="100%"><PieChart><Pie data={distribution} dataKey="value" innerRadius={66} outerRadius={90} paddingAngle={4} isAnimationActive={false}>{distribution.map((item,index)=><Cell key={item.name} fill={colors[index]}/>)}</Pie><Tooltip formatter={value=>formatNumber(Number(value))}/></PieChart></ResponsiveContainer></div><div className="chart-legend">{distribution.map((item,index)=><span key={item.name}><i style={{background:colors[index]}}/>{item.name} <strong>{formatNumber(item.value)}</strong></span>)}</div></>:<div className="chart-empty"><FileText size={30}/><p>هنوز مطلبی ثبت نشده است.</p></div>}</section>
    </div>
    <section className="overview-card"><h2>مطالب در دسته‌بندی‌ها</h2>{statistics?.categories.length?<div className="chart-frame" dir="ltr"><ResponsiveContainer width="100%" height="100%"><BarChart data={statistics.categories}><CartesianGrid vertical={false} stroke="var(--border)"/><XAxis dataKey="name" tick={{fontSize:11}}/><YAxis allowDecimals={false} tickFormatter={formatNumber}/><Tooltip formatter={value=>[formatNumber(Number(value)),'مطلب']}/><Bar dataKey="count" fill="#0f9488" radius={[5,5,0,0]} isAnimationActive={false}/></BarChart></ResponsiveContainer></div>:<p className="muted">آماری برای نمایش وجود ندارد.</p>}</section>
    <div className="overview-quick"><span>دسترسی سریع</span><button onClick={()=>onFilter('draft')}>پیش‌نویس‌ها <ArrowUpLeft size={14}/></button><button onClick={()=>onFilter('published')}>مطالب منتشرشده <ArrowUpLeft size={14}/></button>{user.permissions?.includes('content.create')&&<button onClick={onCreate}>نوشتن مطلب جدید <Plus size={14}/></button>}</div>
    <div className="overview-bottom"><section className="overview-card"><div className="chart-heading"><h2>آخرین مطالب</h2><button className="text-link" onClick={()=>onFilter('')}>همهٔ مطالب <ArrowUpLeft size={14}/></button></div>{summary?.recent.length?<ul className="recent-list">{summary.recent.map(item=><li key={item.id}><button onClick={()=>onEdit(item)}><span>{item.title}<small>{item.authorName}</small></span><span className={`badge ${item.status}`}>{statusLabel(item.status)}</span></button></li>)}</ul>:<p className="muted">هنوز مطلبی ثبت نشده است.</p>}</section>
      <section className="overview-card"><h2>فعالیت‌های اخیر</h2>{activities.length?<ul className="activity-list">{activities.map(activity=><li key={activity.id}><span className="activity-dot"><Clock size={14}/></span><div><p>{activity.actorName} · {actions[activity.action]??activity.action}</p><strong>{activity.title}</strong><time>{formatDate(activity.occurredAt,{dateStyle:'short',timeStyle:'short'})}</time></div></li>)}</ul>:<p className="muted">فعالیت تازه‌ای ثبت نشده است.</p>}</section>
    </div>
  </section>;
}
