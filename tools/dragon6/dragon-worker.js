importScripts('weapon-data.js','cave-catalog.js','cave-labels.js','database.js','performance.js',
  'previous-hunt.js','tier-catalog.js','held-model.js','role-ratings.js','tier-model.js','party-plans.js',
  'hunt-simulator.js','simulator-records.js','dragon-gear-catalog.js','dragon-gear.js','dragon-evidence.js',
  'dragon-study.js','dragon-priority.js');

async function runDragonStudy(options,send) {
  const {sessions,weapons}=await readDragonStudy(rows=>send({type:'reading',rows}));
  let four;
  for(const size of [4,9]){
    const profile=dragonProfile(sessions,size);
    if(!profile){send({type:'empty',size});continue}
    const {ref}=profile;
    const counts={weapons:weapons.length,helms:dragonBestGear.helm.length,hands:dragonBestGear.hand.length};
    const roomInfo=profile.rooms.map(g=>({name:g.name,weight:g.weight,hunts:g.worlds.length,targets:dragonExpected(g.naturalDist),
      forced:dragonExpected(g.forcedDist),linked:g.naturalCount,forcedLinked:g.forcedCount}));
    send({type:'profile',size,sourceSize:profile.sourceSize,hunts:profile.hunts,rooms:roomInfo,counts,gearKnown:ref.gearKnown});
    const result=dragonHalving(weapons,profile,options,r=>send({type:'round',size,...r}));
    send({type:'gear',size,count:result.gearCount,helms:result.gear.byHelm,hands:dragonBestGear.hand,holdout:dragonHoldout(profile)});
    const field=dragonCandidates(weapons);
    if(options.fullField){
      dragonScoreRound(field,profile,result.gear.all,Infinity);
      send({type:'builds',size,builds:field});
    }else dragonFitBuilds(field,profile,Infinity);
    const lineups=dragonRankLineups(field,result.gear.all,size-1);
    send({type:'lineups',size,lineups,leaderDps:ref.leaderDps});
    if(size===4)four={result,profile,lineups};
  }
  if(four){
    const {profile,result}=four, groups=dragonGroups(result,profile),policies=dragonPolicies();
    for(const lineup of four.lineups){
      const existing=groups.find(g=>g.ids.join('~')===lineup.key);
      if(existing)existing.sources.push('Top party');
      else groups.push({ids:lineup.ids,sources:['Top party']});
    }
    if(options.planner?.length===3){
      const ids=[...options.planner].sort();
      const existing=groups.find(g=>g.ids.join('~')===ids.join('~'));
      if(existing)existing.sources.push('Planner lineup');
      else groups.push({ids,sources:['Planner lineup']});
    }
    const lineups=dragonLineupScores(groups.map(g=>g.ids),profile,result.gear.all);
    groups.forEach((g,i)=>g.lineup=lineups[i]);
    groups.sort((a,b)=>b.lineup.score-a.lineup.score);
    const {frames,observedShare,knownQuestShare}=dragonPriorityFrames(profile,options);
    const cache=new Map();
    send({type:'priorities',count:groups.length,observedShare,knownQuestShare});
    for(const [index,g] of groups.entries()){
      const volley=dragonVolley(g.ids,profile.ref),key=JSON.stringify(volley);
      if(!cache.has(key)){
        const scores=policies.map(p=>dragonReplayPolicy(volley,frames,p));
        scores.sort((a,b)=>b.damage-a.damage||b.kills-a.kills||a.rules.length-b.rules.length);
        cache.set(key,scores);
      }
      send({type:'policy',index,count:groups.length,group:g,scores:cache.get(key)});
    }
  }
  send({type:'done'});
}
self.onmessage=e=>runDragonStudy(e.data,m=>self.postMessage(m)).catch(error=>self.postMessage({type:'error',message:error.message}));
