import {CATALOG} from '../_lib/catalog.js';
import {json,upstreamError,callModel,softLimits,beforeQuota,afterQuota} from '../_lib/common.js';
const BUDGETS=[80000,100000,120000,140000,168000];
const patterns={电视:/电视|OLED|MiniLED/i,冰箱:/冰箱/,洗衣机:/洗衣机/,空调:/空调/,油烟机:/油烟机|吸油烟机/,燃气灶:/燃气灶/,洗碗机:/洗碗机/,蒸烤箱:/蒸烤|嵌入式烤箱/,净水器:/净水器/,热水器:/热水器/,浴霸:/浴霸/,智能门锁:/智能(电子)?锁|门锁/,烘干机:/烘干机/,扫地机器人:/扫地机器人/,智能马桶:/智能马桶/};
function matches(categories){const names=[...new Set(categories)].slice(0,8),found=[];for(const cat of names){const p=patterns[cat];if(!p)continue;const list=CATALOG.filter(x=>p.test(x.name)).slice(0,2);for(const x of list)found.push({type:cat,sku:x.sku,name:x.name.slice(0,80)});}return found.slice(0,12)}
export async function onRequestPost({request,env}){
 if(!env.DEEPSEEK_API_KEY)return json(503,{error:'智能体服务尚未配置，请联系管理员。'});
 if(Number(request.headers.get('content-length')||0)>17000)return json(413,{error:'输入过长'});
 let b;try{b=await request.json()}catch{return json(400,{error:'输入格式有误'})}
 const message=String(b.message||'').trim().slice(0,1200);if(!message)return json(400,{error:'请输入需求'});
 const budget=BUDGETS.includes(Number(b.budget))?Number(b.budget):null;
 const house=String(b.house||'未提供').slice(0,30),city=String(b.city||'未提供').slice(0,35),phase=String(b.phase||'未提供').slice(0,24),install=String(b.install||'未确认').slice(0,50),family=String(b.family||'未提供').slice(0,40);
 const devices=Array.isArray(b.devices)?b.devices.filter(x=>typeof x==='string').slice(0,15).map(x=>x.slice(0,24)):[];
 const selectedModels=Array.isArray(b.selectedModels)?b.selectedModels.filter(x=>x&&typeof x.sku==='string').slice(0,10).map(x=>({sku:x.sku,category:String(x.category||'').slice(0,16),room:String(x.room||'').slice(0,16)})):[];
 const layout=b.layout && Array.isArray(b.layout.rooms)?b.layout.rooms.slice(0,12).map(r=>({name:String(r.name).slice(0,15)})):[];
 const ctx={budget,house,city,phase,install,family,devices,selectedModels,layout};
 const history=Array.isArray(b.history)?b.history.slice(-4).filter(x=>['user','assistant'].includes(x?.role)&&typeof x.content==='string').map(x=>({role:x.role,content:x.content.slice(0,850)})):[];
 const suggestions=matches([...devices,...selectedModels.map(x=>x.category)]);
 const system=`你是“京东全屋家电需求诊断顾问”，是一线导购的需求收集助手。你的首要目标是缩短人工重复询问轮次，而不是直接售卖或替代专业核验。用自然、耐心、专业的导购语气，不推销、不编造、不索取具体住址/手机号。
本轮客户已提供（只供分析）：${JSON.stringify(ctx)}。
【核心原则】如果客户只说预算，没有提供户型/装修阶段/安装条件等，先确认2-3个最高价值问题，特别关注“嵌入式或独立摆放”、“预留位置/开孔尺寸”、“水电/排烟/安装条件”；绝不能仅凭预算输出完整定案，更不可承诺一定能安装。已有信息不要重复追问。客户提供足够信息时输出“基础需求诊断记录”，而非完整成交方案。可按：①已掌握信息②初步方向（建议品类与空间，不虚构实际售价）③待核实关键细节（嵌入式尺寸、摆放位置、门洞等）④交给导购继续确认的事项。最多4块，简洁，列表清晰，客户可以一键复制给导购。
当前预算选项为8万/10万/12万/14万/16.8万元，表示客户意向预算，最高16.8万元；不可把预算当成商品实价或成交报价。若选了型号仅记录其为意向，不推断适用、价格、库存、配送、补贴。商品目录系“京东家电自营旗舰店”上传的部分626条SKU历史目录（不含实时图片/价格），仅可引用以下匹配候选SKU，不得自行编造SKU: ${JSON.stringify(suggestions)}。
3D仅为位置示意，上传图纸的房间识别可能存在误差，需经客户确认。导购需核验真实尺寸、门窗、墙体、橱柜、上下水、电路、物流安装后才可形成成交清单。对未知条件明确列为待确认。
尽量在每次回复中帮助诊断，不要机械地先说很多套话。如果客户只提供一句预算，优先用2个明确选择题完成分流。如果客户明确说“整理摘要”，即使用现有信息整理已知/待确认字段。最后可以提醒“可复制需求摘要给导购进行精细优化”。`;
 const guard=await beforeQuota(env,request,softLimits(env,request));if(!guard.ok)return guard.response;
 const result=await callModel([{role:'system',content:system},...history,{role:'user',content:message}],env.DEEPSEEK_API_KEY,1250,38000);
 if(result.status!==200)return result.status?upstreamError(result.status):json(504,{error:result.error||'响应超时'});
 if(!result.content.trim())return json(502,{error:'本次没有获得有效回复，请重试'});
 const tokens=Math.max(0,Number(result.usage.total_tokens)||0);await afterQuota(env,guard,tokens);
 return json(200,{answer:result.content,provider:'DeepSeek',usage:{input:result.usage.prompt_tokens||0,output:result.usage.completion_tokens||0,total:tokens},softGuardEnabled:guard.enabled});
}
