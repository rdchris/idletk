// The original trace descriptions use the names in 722672a1fed8. Only translate
// those descriptions for specifically verified clients, never the game source.
const currentBuild='00dd2ff6f25e';
const clientNames={
  // Damage accounting, proc classifiers, and scene readers.
  kk:'Ek', Dw:'Kw', y_:'v_', ou:'lu', YDe:'vLe', wn:'kn', cV:'vV', Pm:'Wm', Ude:'b0e',
  Fr:'Yr', Bm:'Gm', n7:'c7', ts:'qt', en:'sn', pt:'mt', Ft:'Wt', ro:'ho', yh:'Sh',
  E1:'I1', RDe:'iLe', zm:'Zm', Ede:'e0e', Lvt:'CSt', Pvt:'OSt', ZS:'o7', VL:'l8', EDe:'aLe',
  // Weapon and skill effect bindings.
  Bz:'Zz', BNe:'pDe', KNe:'mDe', Ade:'Zde', Sde:'Qde', QNe:'MDe', qNe:'EDe',
  Nvt:'RSt', Ovt:'MSt', pf:'yf', Ho:'Ko', C_:'L_', Bo:'Fo', B1:'W1', h7:'p7',
  T1:'R1', A1:'M1', X7:'sA', D1:'H1', kr:'xr', J$e:'NGe', p7:'w7', m8:'I8',
  Dn:'Mn', g2:'S2', r7:'u7', j0:'z0', H1:'F1', j4:'Z4', l7:'T2', k2:'M2',
  Um:'qm', h4:'w4', T2:'N2', l0e:'L0e', MV:'$V', EV:'WV', bV:'CV', y0e:'Y0e',
  H_:'W_', xa:'va', Y0:'X0', H7t:'OAt', z1:'q1', bSt:'u7t', Ms:'Cs', FDe:'gLe',
  KDe:'mLe', IL:'GL', T_:'I_', R1:'O1', qL:'h8', ld:'dd', F0:'j0', XR:'nI',
  s8:'m8', Zz:'dV', LNe:'dDe', jde:'g0e', gl:'wl', i7t:'tAt'
};
// These shorter names are local to an individual function in the client.
const siteNames={
  'spite-estimate':{a:'e',o:'a',r:'i',i:'o',e:'t'}, 'spite-credit':{e:'t',r:'i',a:'e'},
  'heal-player':{g:'b'}, 'call-wild':{p:'m',m:'p'}, inspire:{m:'p'}, valor:{p:'m',m:'p'},
  'poet-spite':{p:'m'}, 'wind-master':{g:'b'}, 'poet-retribution':{g:'b',m:'p'},
  'poet-requiem':{b:'g',g:'b'}, 'poet-requiem-effect':{b:'g',g:'b',p:'m'},
  'poet-awe':{b:'g',g:'b'}, 'physical-estimate':{b:'g',g:'b',T:'E'},
  'amber-drops':{O:'C'}, 'hunt-xp':{b:'g'}, 'axe-sweep':{p:'m'}
};
function currentCode(code,site){
  const locals=siteNames[site];
  // Substitute whole identifiers in one pass so swapped names stay distinct.
  // String literals and property names in these snippets retain their meaning.
  return code.replace(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|[a-zA-Z_$][\w$]*/g,(word,index)=>{
      if(code[index-1]==='.')return word;
      if(locals&&Object.hasOwn(locals,word))return locals[word];
      return Object.hasOwn(clientNames,word)?clientNames[word]:word;
    });
}
const summonSite={kind:'summon-owner',prefix:'o.shift();',anchor:'a._dealtTotal=(a._dealtTotal??0)+s',
  when:'a!==n&&a?._isRecruit&&!n._isRecruit&&!n._isWindMaster',
  args:"a.name,s,n.name||'Troop',a.classId||'Recruit',n._isSpirit?'ally:spirit':'ally:troop'"};
function currentSite(probe){
  if(probe.kind==='wind-credit')return {...probe,prefix:'a._dealtTotal=(a._dealtTotal??0)+s}',
    anchor:'n?._scene?.player?.recordDamage?.(s,n?._isWindMaster?',
    args:"n._scene.player.name,s,tracker.sourced(n._scene.player,'Wind Master',null,s)"};
  const result={...probe};
  for(const field of ['prefix','anchor','when','args','action']){
    if(result[field])result[field]=currentCode(result[field],probe.kind);
  }
  return result;
}
function clientProfile(build){
  if(build===currentBuild)return {code:currentCode,site:currentSite,extra:[summonSite]};
  if(build==='722672a1fed8')return {code:code=>code,site:probe=>probe,extra:[]};
  throw Error('Unverified IdleTK client build '+(build||'(unknown)')+'. Its damage trace locations need verification.');
}
