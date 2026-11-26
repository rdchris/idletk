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
    output=await dest.createWritable();await output.write('{"format":"idletk-archive","version":1}\n');
    for(const name of ['profiles','runs']){let after;
      for(;;){const batch=await backupPage(name,after);if(!batch.length)break;
        await output.write(batch.map(row=>JSON.stringify([name,row])+'\n').join(''));
        after=name==='profiles'?batch.at(-1).name:batch.at(-1).id;
      }
    }
    await output.close();note('Archive backup saved.');
  }catch(e){if(output)await output.abort().catch(()=>{});if(e.name!=='AbortError')fail(e)}
};
document.getElementById('restore').onchange=async e=>{
  const file=e.target.files[0];if(!file)return;let count=0;
  try{
    const stream=file.stream().pipeThrough(new TextDecoderStream()),reader=stream.getReader();
    let tail='',header=false,profiles=[],runs=[];
    async function commit(){if(profiles.length)await recordProfiles(profiles);if(runs.length)await transact('runs','readwrite',store=>{
      for(const row of runs){const q=store.get(row.id);q.onsuccess=()=>{if(!q.result||row.date>q.result.date)store.put(row)}}
    });count+=profiles.length+runs.length;profiles=[];runs=[]}
    function read(line){
      if(!line.trim())return;const data=JSON.parse(line);
      if(!header){if(data.format!=='idletk-archive'||data.version!==1)throw Error('Unknown backup format');header=true;return}
      const [type,row]=data;
      if(type==='profiles'&&typeof row?.name==='string'){profiles.push(row);return}
      if(type==='runs'&&typeof row?.id==='string'&&typeof row.actor==='string'&&typeof row.hunt==='string'&&typeof row.weapon==='string'&&Number.isFinite(row.duration)&&row.duration>=0&&Number.isFinite(row.damage)&&row.damage>=0){runs.push(row);return}
      throw Error('Invalid archive record')
    }
    for(;;){
      const {done,value}=await reader.read();if(done)break;
      const lines=(tail+value).split('\n');tail=lines.pop();
      for(const line of lines){read(line);if(profiles.length+runs.length>=100)await commit()}
      if(tail.length>8e6)throw Error('Invalid backup line length');
    }
    if(tail)read(tail);if(!header)throw Error('Empty backup');await commit();
    await refresh();updateTiers();note(count+' backup records restored.');
  }catch(err){note('Restore stopped after '+count+' records · '+err.message)}
  finally{e.target.value=''}
};
