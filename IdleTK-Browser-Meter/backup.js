function backupNotice(message){
  document.getElementById('backupReceipt').textContent=message;
}
// Export in IndexedDB key order, with bounded batches even for long-running archives.
async function backupPage(name,after){
  const db=await archiveDB();return new Promise((resolve,reject)=>{
    const q=db.transaction(name).objectStore(name).getAll(after===undefined?null:IDBKeyRange.lowerBound(after,true),100);
    q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error)
  });
}
document.getElementById('backup').onclick=async()=>{
  let output;
  try{
    const dest=await showSaveFilePicker({suggestedName:'IdleTK-character-archive.ndjson'});
    output=await dest.createWritable();await output.write('{"format":"idletk-archive","version":2}\n');
    for(const name of ['profiles','runs']){let after;
      for(;;){const batch=await backupPage(name,after);if(!batch.length)break;
        const rows=name==='runs'?batch.filter(row=>row.source==='Capture').map(archiveEvidenceRun):batch;
        if(rows.length)await output.write(rows.map(row=>JSON.stringify([name,row])+'\n').join(''));
        after=name==='profiles'?batch.at(-1).name:batch.at(-1).id;
      }
    }
    await output.close();backupNotice('Archive backup saved.');
  }catch(e){if(output)await output.abort().catch(()=>{});if(e.name!=='AbortError')backupNotice('Backup failed · '+e.message)}
};
async function readBackup(file,consumeBatch){
  let header=false,batch=[],lineNumber=0,tail='';
  function read(line){
    lineNumber++;
    if(!line.trim())return;
    let data;
    try{data=JSON.parse(line)}catch{throw Error('Invalid JSON on line '+lineNumber)}
    if(!header){
      if(data?.format!=='idletk-archive'||data.version!==2)throw Error('Unknown backup format');
      header=true;return;
    }
    const [type,row]=Array.isArray(data)?data:[];
    const named=value=>typeof value==='string'&&value.length>0;
    const number=value=>Number.isFinite(value)&&value>=0;
    const profile=type==='profiles'&&named(row?.name);
    const run=type==='runs'&&row?.archiveSentryOnly===true&&row.source==='Capture'&&named(row.id)&&named(row.actor)&&named(row.hunt)&&named(row.weapon)&&number(row.duration)&&number(row.damage);
    if(!profile&&!run)throw Error('Invalid archive record on line '+lineNumber);
    if(consumeBatch)batch.push([type,row]);
  }
  // A fresh stream over the same immutable File is used for each pass.
  for await(const chunk of file.stream().pipeThrough(new TextDecoderStream())){
    const lines=(tail+chunk).split('\n');
    tail=lines.pop();
    for(const line of lines){
      read(line);
      if(batch.length===100){await consumeBatch(batch);batch=[]}
    }
  }
  if(tail)read(tail);
  if(!header)throw Error('Empty backup');
  if(batch.length)await consumeBatch(batch);
}

document.getElementById('restore').onchange=async event=>{
  const input=event.currentTarget,file=input.files[0];
  if(!file||input.disabled)return;
  input.disabled=true;
  let count=0;
  try{
    backupNotice('Checking backup…');
    const hunts=new Set(),restoreCounts=new Map();
    let profileCount=0;
    await readBackup(file, batch=>{
      for(const [type,row] of batch){
        if(type==='runs')hunts.add(row.hunt);
        else profileCount++;
      }
    });
    if(!window.confirm('Merge '+file.name+' into this profile?\n'+hunts.size+(hunts.size===1?' hunt':' hunts')+' and '+profileCount+' profile records. Existing hunts keep the most complete checkpoints.')){
      backupNotice('Restore canceled. No changes made.');
      return;
    }
    backupNotice('Restoring backup…');
    await readBackup(file,async batch=>{
      const profiles=batch.filter(([type])=>type==='profiles').map(([,row])=>row);
      const runs=batch.filter(([type])=>type==='runs').map(([,row])=>{
        const note=typeof targetingCorrections==='undefined'?null:targetingCorrections.get(row.id);
        return note&&!row.targetingNote?{...row,targetingNote:note}:row;
      });
      if(profiles.length){await recordProfiles(profiles,{fillMissing:true});count+=profiles.length}
      if(runs.length){await writeRuns(runs,true,{restoreCounts});count+=runs.length}
    });
    await refresh();
    const totals=[0,0,0];
    for(const state of restoreCounts.values())totals[state]++;
    backupNotice('Hunts · '+totals[restoreState.added]+' new, '+totals[restoreState.updated]+' updated, '+totals[restoreState.unchanged]+' unchanged. Profile records processed · '+profileCount+'.');
  }catch(err){backupNotice('Restore stopped after '+count+' records · '+err.message)}
  finally{input.value='';input.disabled=false}
};
