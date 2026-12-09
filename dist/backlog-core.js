(function(root){
  const priorities=[['M','Must'],['S','Should'],['C','Could'],['W','Won’t'],['','—']];
  const codes=priorities.map(p=>p[0]),uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
  const priority=value=>codes.includes(value)?value:'';
  const effort=value=>Number.isInteger(value)&&value>=1&&value<=5?value:0;
  const position=value=>Number.isSafeInteger(value)&&value>=0?value:0;
  const validName=(value,max)=>typeof value==='string'&&value.trim().length>0&&value.length<=max;
  function textFields(item){return Object.fromEntries(['description','result'].filter(k=>typeof item[k]==='string').map(k=>[k,item[k]]));}
  function toEntities(plan){
    const entities=new Map();
    for(const p of plan.products||[]){
      if(!uuid.test(p.id)||!validName(p.name,80))continue;
      const id='p:'+p.id;entities.set(id,{id,kind:'product',deleted:!!p.deleted,payload:{name:p.name,color:p.color,position:position(p.position),...textFields(p)}});
    }
    for(const e of plan.epics||[]){
      if(!uuid.test(e.id)||!uuid.test(e.productId)||!validName(e.name,120))continue;
      const id='e:'+e.id;entities.set(id,{id,kind:'epic',deleted:!!e.deleted,payload:{productId:e.productId,name:e.name,priority:priority(e.priority),effort:effort(e.effort),description:typeof e.description==='string'?e.description:'',position:position(e.position),...textFields(e)}});
    }
    return entities;
  }
  function toPlan(entities){
    const products=[],epics=[];
    for(const entity of entities.values()){
      const id=entity.id.slice(2),p=entity.payload;
      if(!uuid.test(id)||!p||typeof p!=='object')continue;
      if(entity.kind==='product'&&entity.id.startsWith('p:')&&validName(p.name,80)&&/^#[0-9a-f]{6}$/i.test(p.color)){
        products.push({id,name:p.name,color:p.color,position:position(p.position),deleted:!!entity.deleted,...textFields(p)});
      }else if(entity.kind==='epic'&&entity.id.startsWith('e:')&&validName(p.name,120)&&uuid.test(p.productId)){
        epics.push({id,productId:p.productId,name:p.name,priority:priority(p.priority),effort:effort(p.effort),description:typeof p.description==='string'?p.description:'',position:position(p.position),deleted:!!entity.deleted,...textFields(p)});
      }
    }
    const byPosition=(a,b)=>a.position-b.position||a.id.localeCompare(b.id);
    return {products:products.sort(byPosition),epics:epics.sort(byPosition)};
  }
  function visibleEpics(plan,productId,hidden=new Set()){
    const liveProduct=plan.products.some(p=>p.id===productId&&!p.deleted);
    if(!liveProduct)return [];
    return plan.epics.filter(e=>!e.deleted&&e.productId===productId&&!hidden.has(priority(e.priority)))
      .sort((a,b)=>codes.indexOf(priority(a.priority))-codes.indexOf(priority(b.priority))||a.position-b.position||a.id.localeCompare(b.id));
  }
  const api={priorities,codes,priority,effort,toEntities,toPlan,visibleEpics};
  if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.TrackerBacklogCore=api;
})(globalThis);
