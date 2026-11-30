// Sources credit support through the weapons and teammates present in the lineup.
// Each interaction is fitted to party outcomes, which already include credited damage.
const partySynergyTargets=new Map([
  ['spectral_leaf',null],
  ['bluestones_cutlass',new Set(['white_moon_axe','destiny_spear','zibong_staff','winter_scepter','sea_witchs_blade'])],
  ['destiny_spear',new Set(['zibong_staff','winter_scepter','white_moon_axe'])]
]);

function partySetupFamilies({leader,bag}){
  return new Set([leader.weapon,...(bag||[])].filter(Boolean).map(tierFamily));
}

function partyMemberFeatures(member,sources){
  const family=tierFamily(member.weapon);
  const features=['actor:'+member.actor,'family:'+family,'loadout:'+JSON.stringify([member.actor,member.weapon])];
  for(const source of sources){
    const targets=partySynergyTargets.get(source);
    if(source!==family&&(!targets||targets.has(family)))features.push('pair:'+source+'/'+family);
  }
  return features;
}

function partyForecastFeatures({leader,bag,cap,lfg},members){
  const sources=partySetupFamilies({leader,bag});
  for(const member of members)sources.add(tierFamily(member.weapon));
  const active=new Set([...sources].filter(family=>partySynergyTargets.has(family)));
  const features=new Map([['leader:'+leader.weapon,1]]);
  if(bag!==undefined)features.set('bag:'+JSON.stringify(bag.map(tierFamily).sort()),1);
  if(cap>0)features.set('mana',Math.log(cap/1e7));
  if(Number.isFinite(lfg))features.set('lfg:'+lfg,1);
  for(const member of members){
    for(const feature of partyMemberFeatures(member,active))features.set(feature,(features.get(feature)||0)+1);
  }
  return features;
}

function partyForecastExamples(hunts,size,objective){
  const groups=[];
  for(const hunt of hunts){
    const examples=[];
    let timed=0;
    for(const lineup of hunt.lineups.values()){
      if(lineup.size!==size)continue;
      const value=partyOutcome(lineup,objective);
      if(!Number.isFinite(value)||value<0)continue;
      const [leader,...members]=lineup.members;
      const setup={leader,bag:lineup.bag,cap:lineup.cap,lfg:lineup.lfg};
      const ms=objective==='dps'?lineup.sentryMs:lineup.xpMs;
      examples.push({setup,members,value,weight:ms,features:partyForecastFeatures(setup,members)});
      timed+=ms;
    }
    if(!examples.length)continue;
    for(const example of examples)example.weight/=timed;
    groups.push({...hunt,examples});
  }
  return groups.sort((a,b)=>a.end-b.end||a.id.localeCompare(b.id));
}

// Ridge regression in log-rate units. Shrink sparsely observed recruit and
// weapon effects toward zero, with stronger shrinkage for weapon pairings.
function fitPartyForecast(groups){
  const rows=groups.flatMap(group=>group.examples);
  const baseline=rows.reduce((sum,row)=>sum+row.weight*row.value,0)/groups.length;
  const scale=baseline||1;
  const targets=rows.map(row=>Math.log1p(row.value/scale));
  let intercept=rows.reduce((sum,row,index)=>sum+row.weight*targets[index],0)/groups.length;
  const residual=targets.map(value=>value-intercept),columns=new Map(),coefficients=new Map();
  rows.forEach(({features,weight},index)=>{
    for(const [key,value] of features){
      if(!columns.has(key))columns.set(key,[]);
      columns.get(key).push({index,value,weighted:value*weight});
    }
  });
  for(let pass=0;pass<40;pass++){
    const adjustment=rows.reduce((sum,row,i)=>sum+row.weight*residual[i],0)/groups.length;
    intercept+=adjustment;
    for(let i=0;i<residual.length;i++)residual[i]-=adjustment;
    let change=Math.abs(adjustment);
    for(const [key,entries] of columns){
      const penalty=key.startsWith('pair:')?3:1;
      const previous=coefficients.get(key)||0;
      let numerator=-penalty*previous,denominator=penalty;
      for(const {index,value,weighted} of entries){
        numerator+=weighted*residual[index];
        denominator+=weighted*value;
      }
      const delta=numerator/denominator;
      coefficients.set(key,previous+delta);
      change=Math.max(change,Math.abs(delta));
      for(const {index,value} of entries)residual[index]-=delta*value;
    }
    if(change<1e-6)break;
  }
  const score=features=>{
    let value=intercept;
    for(const [key,amount] of features)value+=(coefficients.get(key)||0)*amount;
    return value;
  };
  const rate=value=>Math.max(0,Math.expm1(value)*scale);
  return {baseline,coefficients,score,rate};
}

function validatePartyForecast(groups){
  const test=groups.slice(-Math.max(1,Math.ceil(groups.length/5)));
  const firstStart=Math.min(...test.map(hunt=>hunt.start));
  const train=groups.slice(0,groups.length-test.length).filter(hunt=>hunt.end<=firstStart);
  if(train.length<3)return null;
  const model=fitPartyForecast(train);
  let error=0,baselineError=0,actual=0,pairs=0,wins=0;
  const outcomes=[];
  for(const {id,examples} of test){
    for(const row of examples){
      const prediction=model.rate(model.score(row.features));
      error+=row.weight*Math.abs(prediction-row.value);
      baselineError+=row.weight*Math.abs(model.baseline-row.value);
      actual+=row.weight*row.value;
      outcomes.push({...row,id,prediction,
        setting:JSON.stringify([row.setup.leader.weapon,row.setup.bag,row.setup.cap,row.setup.lfg]),
        lineup:JSON.stringify(row.members.map(({actor,weapon})=>[actor,weapon]))});
    }
  }
  // Ordering is meaningful only for different lineups in comparable recorded setups.
  for(let i=0;i<outcomes.length;i++)for(let j=0;j<i;j++){
    const a=outcomes[i],b=outcomes[j];
    if(a.id===b.id||a.setting!==b.setting||a.lineup===b.lineup||a.value===b.value)continue;
    pairs++;
    const direction=(a.prediction-b.prediction)*(a.value-b.value);
    if(direction>0)wins++;
    else if(direction===0)wins+=.5;
  }
  return {train:train.length,test:test.length,error:error/test.length,baselineError:baselineError/test.length,
    actual:actual/test.length,pairs,agreement:pairs?wins/pairs:null};
}

// Once the active synergy sources are fixed, scores add independently by
// recruit. Try every source combination, keeping one recruit per weapon family.
function bestPartyForecast(model,setup,recruits,slots){
  const fixed=partySetupFamilies(setup);
  const families=new Map();
  for(const member of recruits){
    if(!identifiedPartyWeapon(member.weapon)||!model.coefficients.has('actor:'+member.actor))continue;
    const family=tierFamily(member.weapon);
    if(!families.has(family))families.set(family,[]);
    families.get(family).push(member);
  }
  const variable=[...partySynergyTargets.keys()].filter(key=>families.has(key)&&!fixed.has(key));
  let best=null;
  for(let mask=0;mask<2**variable.length;mask++){
    const required=new Set(variable.filter((_,index)=>mask&(1<<index)));
    const active=new Set([...fixed,...required].filter(key=>partySynergyTargets.has(key)));
    if(required.size>slots)continue;
    const choices=[];
    for(const [family,group] of families){
      if(variable.includes(family)&&!required.has(family))continue;
      let pick=null;
      for(const member of group){
        const score=partyMemberFeatures(member,active).reduce((sum,key)=>sum+(model.coefficients.get(key)||0),0);
        if(!pick||score>pick.score||(score===pick.score&&member.actor.localeCompare(pick.member.actor)<0))pick={family,member,score};
      }
      choices.push(pick);
    }
    if(choices.length<slots)continue;
    const line=choices.sort((a,b)=>Number(required.has(b.family))-Number(required.has(a.family))||
      b.score-a.score||a.member.actor.localeCompare(b.member.actor)).slice(0,slots).map(choice=>choice.member);
    const score=model.score(partyForecastFeatures(setup,line));
    if(!best||score>best.score)best={members:line,score,value:model.rate(score)};
  }
  return best;
}

const partyForecastCache=new Map();
function predictParty(hunts,format,pool,unavailable){
  const {size,objective}=format,key=size+'/'+objective;
  let cached=partyForecastCache.get(key);
  if(!cached||hunts.length!==cached.hunts.length||hunts.some((hunt,index)=>hunt!==cached.hunts[index])){
    const groups=partyForecastExamples(hunts,size,objective);
    cached={hunts,groups,validation:validatePartyForecast(groups),
      model:groups.length>=3?fitPartyForecast(groups):null};
    partyForecastCache.set(key,cached);
  }
  const {groups,validation,model}=cached;
  if(!model)return {hunts:groups.length,validation};
  const latest=groups.at(-1).examples.reduce((a,b)=>a.weight>=b.weight?a:b);
  const setup={...latest.setup,cap:format.cap??latest.setup.cap};
  const excluded=new Set(unavailable);
  const current=pool.recruits.filter(member=>!excluded.has(member.actor));
  const result=bestPartyForecast(model,setup,current,size-1);
  return {hunts:groups.length,validation,setup,result};
}
