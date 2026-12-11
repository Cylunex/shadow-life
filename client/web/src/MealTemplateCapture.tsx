import {useEffect,useState,type FormEvent} from "react";
import {mealTemplatesResultSchema} from "@shadow/contracts";
import {suggestedMealType,type MealType} from "./record-form.js";
import {MealTemplateEditor} from "./MealTemplateEditor.js";
import type {Execute} from "./command-controller.js";

type Template=ReturnType<typeof mealTemplatesResultSchema.parse>["items"][number];

export function MealTemplateCapture({day,timeZone,headers,execute,onRecorded,canRecord=true,canCreate=false}:{
  day:string;timeZone:string;headers:HeadersInit;execute:Execute;onRecorded:()=>void;canRecord?:boolean;canCreate?:boolean;
}) {
  const [open,setOpen]=useState(false),[list,setList]=useState<Template[]>(),[retry,setRetry]=useState(0);
  const [selected,setSelected]=useState(""),[mealType,setMealType]=useState(suggestedMealType(day,timeZone));
  const [loading,setLoading]=useState(false),[pending,setPending]=useState(false),[error,setError]=useState<string>(),[saved,setSaved]=useState(false);
  useEffect(()=>{
    if(!open||!canRecord)return;
    const controller=new AbortController();
    setLoading(true);setError(undefined);
    void (async()=>{
      try{
        const response=await fetch("/api/life/meal-templates",{headers,signal:controller.signal});
        if(!response.ok)throw new Error(`读取餐食模板失败（HTTP ${response.status}）`);
        const result=mealTemplatesResultSchema.parse(await response.json());
        if(!controller.signal.aborted)setList(result.items);
      }catch(caught){if(!controller.signal.aborted)setError(caught instanceof Error?caught.message:"读取模板失败");}
      finally{if(!controller.signal.aborted)setLoading(false);}
    })();
    return()=>controller.abort();
  },[open,retry,headers,canRecord]);
  const template=list?.find(item=>item.id===selected);
  async function save(event:FormEvent){
    event.preventDefault();
    if(!template||pending)return;
    setPending(true);setError(undefined);setSaved(false);
    try{
      await execute("life.record_meal_from_template",{
        template_id:template.id,expected_template_revision:template.revision,occurred_on:day,time_zone:timeZone,meal_type:mealType,
      },`meal-template:${template.id}:${day}`);
      setSaved(true);onRecorded();
    }catch(caught){setError(caught instanceof Error?caught.message:"保存餐次失败");}
    finally{setPending(false);}
  }
  return <details onToggle={event=>setOpen(event.currentTarget.open)}>
    <summary>{canRecord?"按模板记餐":"餐食模板"}</summary>
    {open&&canCreate&&<MealTemplateEditor execute={execute} onSaved={id=>{setSelected(id);setSaved(false);setRetry(value=>value+1);}}/>}
    {loading&&<p role="status">正在读取餐食模板…</p>}
    {error&&<p role="alert" className="inline-error">{error} <button type="button" className="secondary" onClick={()=>setRetry(value=>value+1)}>重新读取模板</button></p>}
    {list?.length?<form className="compact-form" onSubmit={save}>
      <label>餐食模板<select required value={selected} onChange={event=>{setSelected(event.target.value);setSaved(false);}}>
        <option value="">请选择</option>{list.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}
      </select></label>
      {template&&<p>{template.items.map(item=>item.name).join("、")}</p>}
      <label>餐次<select aria-label="餐次" value={mealType} onChange={event=>{setMealType(event.target.value as MealType);setSaved(false);}}>
        <option value="breakfast">早餐</option><option value="lunch">午餐</option><option value="dinner">晚餐</option>
        <option value="snack">加餐</option><option value="other">其他</option>
      </select></label>
      <button disabled={!template||pending||loading||saved}>{pending?"正在保存…":"记录这份餐食"}</button>
      {saved&&<p role="status">已保存至 {day}。</p>}
    </form>:list&&!loading&&<p>暂无餐食模板。</p>}
  </details>;
}
