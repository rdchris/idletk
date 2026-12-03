const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');

function archive(){
  const elements=new Map();
  const document={
    addEventListener(){},
    getElementById(id){
      if(!elements.has(id))elements.set(id,{value:'',hidden:true,options:[],addEventListener(){},replaceChildren(){}});
      return elements.get(id);
    }
  };
  const context=vm.createContext({
    document,window:{frameElement:null},localStorage:{getItem(){}},defaultCharacters:[],weaponData:{},
    scanArchive:async()=>{},roomLabel:room=>room
  });
  for(const file of ['hunt-insights','table-sort','archive']){
    vm.runInContext(fs.readFileSync('IdleTK-Browser-Meter/'+file+'.js','utf8'),context);
  }
  return {context,document};
}

test('descending DPS sorts unavailable projections after measured scores',()=>{
  const {context}=archive();
  const values=['Unpriced','2,350,000','900,000'];
  for(const descending of [false,true]){
    values.sort((a,b)=>context.compareValues(context.sortableValue(a),context.sortableValue(b),descending));
    assert.equal(values.at(-1),'Unpriced');
  }
  assert.deepEqual(values,['2,350,000','900,000','Unpriced']);
});
