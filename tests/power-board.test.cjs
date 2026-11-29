const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const vm = require('node:vm');
const test = require('node:test');
const assert = require('node:assert/strict');
const source = readFileSync(join(__dirname,'../IdleTK-Browser-Meter/power-board.js'),'utf8');
const board = vm.runInNewContext(source + '\nPowerBoard', {Intl, Date});
const at = Date.parse('2026-11-29T16:00:00Z');
const row = (name, rank, score, self = false, id = null) => ({name,rank,score,self,id,role:'poet'});
const sonia = (rank,score) => row('Sonia',rank,score,true);
const days = (rows, age = 0, extras = {}) => ({at:at-age*86400000,ladder:'normal',rows,...extras});
const page = (rows,offset=0,more=false,total=rows.length) => ({rows,offset,more,total,ladder:'normal',ownRank:null});

test('collects the top 100 across pages and verifies the game-marked YOU row', async () => {
  const calls = [];
  const snapshot = await board.capture(async offset => {
    calls.push(offset);
    return {...page(Array.from({length:60},(_,i) => offset+i === 29 ? sonia(30,6.15e15) :
      row('Hero '+(offset+i),offset+i+1,1000-offset-i)),offset,true,506),ownRank:30};
  },() => at);
  assert.deepEqual(calls,[0,60]); assert.equal(snapshot.rows.length,100);
  assert.equal(snapshot.ownRank,30); assert.equal(snapshot.ownRow.score,6.15e15);
  assert.equal(snapshot.day,'2026-11-29');
});

test('retains Sonia outside the top 100 without putting her into another player’s slot', async () => {
  const calls=[];
  const snapshot=await board.capture(async offset => {
    calls.push(offset);
    if (offset===107) return page([sonia(108,1700)],offset,true,161);
    return {...page(Array.from({length:100},(_,i) => row('Hero '+i,i+1,9500-i)),0,true,161),ownRank:108};
  },() => at);
  assert.deepEqual(calls,[0,107]); assert.equal(snapshot.rows.length,100); assert.equal(snapshot.ownRow.rank,108);
  assert.equal(board.compare(snapshot,null).rows[0].gap,-7800);
});

test('ignores partial pages and invalid scores, reports a moving board and never invents a self row', async () => {
  const first = page([row('A',1,100)],0,true,2);
  for (const next of [page([],1,true,2),page([],1,false,2),page([row('B',2,null)],1,false,2),
        page([row('B',1,2)],1,false,2),page([row('B',2,95)],1,false,3)]) {
    await assert.rejects(board.capture(async offset => offset ? next : first,() => at));
  }
  await assert.rejects(board.capture(async () => ({...page([row('Other',1,10)]),ownRank:1}),() => at));
  const unlisted=await board.capture(async () => page([row('Sonia',1,10)]),() => at);
  assert.equal(unlisted.ownRank,null); assert.equal(board.compare(unlisted,null).rows[0].gap,null);
});

test('daily pace uses elapsed hours even when days are skipped, and positive relative gain favors Sonia', () => {
  const initial = days([row('A',1,200),row('B',2,140),sonia(3,100)],2.5);
  const now = days([row('A',1,300),sonia(2,275),row('B',3,130)]);
  const result=board.compare(now,initial);
  const [a,s,b]=result.rows;
  assert.equal(a.pace,40); assert.equal(a.gap,-25); assert.equal(a.gained,75);
  assert.equal(s.climb,1); assert.equal(s.places,.4); assert.equal(s.change,175);
  assert.equal(b.pace,-4); assert.equal(b.climb,-1); assert.equal(b.gained,185);
  assert.equal(result.days,2.5);
});

test('first reading, new players, exits, ladder changes and ambiguous identities have no fabricated movement', () => {
  const initial=days([sonia(1,500),row('Twin',2,110),row('Twin',3,100),row('Gone',4,80)],1);
  const now=days([sonia(1,550),row('Twin',2,120),row('New',3,90)]);
  const comp=board.compare(now,initial);
  assert.equal(comp.rows[1].status,'Ambiguous identity'); assert.equal(comp.rows[1].change,null);
  assert.equal(comp.rows[2].status,'Entered top 100'); assert.equal(comp.rows[2].places,null);
  assert.equal(comp.left[0].name,'Gone');
  assert.equal(board.compare(now,null).own.change,null);
  assert.equal(board.compare(now,{...initial,ladder:'veteran'}).rows[0].pace,null);
  const prior=days([row('Twin',1,75,false,'17'),row('Twin',2,50,false,'18')],1);
  const current=days([row('Twin',1,90,false,'18'),row('Twin',2,80,false,'17')]);
  assert.equal(board.compare(current,prior).rows[0].change,40);
});

test('the board binding calls only the game’s reader and projects the ranking fields', async () => {
  const context={tracker:{scene:() => game},reader:{fetchLeaderboard:async query => {
    assert.deepEqual({...query},{board:'alltime',ladder:'normal',offset:0,own:true});
    return {ok:true,rows:[{rank:1,name:'Sonia',score:455,is_self:true,base_class:'poet',appearance:{}}],hasMore:false,total:1,offset:0,ownRank:1};
  }}};
  const game={player:{name:'Sonia'},_boundCharId:'sonia'};
  vm.runInNewContext(board.readerBinding('reader.fetchLeaderboard({board:this._serverBoard()'),context);
  const result=await board.capture(context.tracker.powerBoardPage,() => at);
  assert.equal(result.rows[0].self,true); assert.equal(result.rows[0].appearance,undefined);
  assert.equal(board.readerBinding('a changed layout'), '');
  assert.equal(board.dayOf(Date.parse('2026-11-30T05:59:59Z')),'2026-11-29');
});

