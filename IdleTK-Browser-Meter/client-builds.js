// The original trace descriptions use the names in 722672a1fed8.
// Each profile translates those descriptions into the identifiers used by that bundle.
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
const c316Names={
  ...clientNames,
  kk:'Lk', Dw:'Vw', YDe:'JLe', wn:'xn', cV:'LV', Pm:'Gm', Ude:'D0e',
  Fr:'zr', Bm:'Um', n7:'g7', ts:'zt', en:'nn', pt:'yt', ro:'_o',
  yh:'Ah', E1:'D1', RDe:'K0e', zm:'eg', Ede:'m0e', Lvt:'_7t', Pvt:'p7t',
  ZS:'u7', VL:'g8', EDe:'LLe', Bz:'hV', BNe:'YDe', KNe:'zDe', Ade:'_0e',
  Sde:'u0e', QNe:'oLe', qNe:'aLe', Nvt:'d7t', Ovt:'f7t', Ho:'$o', C_:'P_',
  Bo:'Go', B1:'U1', h7:'v7', T1:'N1', A1:'O1', X7:'hA', D1:'W1',
  kr:'Sr', J$e:'dje', p7:'M7', m8:'K8', Dn:'En', g2:'N2', r7:'k7',
  H1:'j1', j4:'aR', l7:'L2', k2:'H2', Um:'Zm', h4:'T4', T2:'$2',
  l0e:'tue', MV:'eX', EV:'JV', bV:'GV', y0e:'due', H_:'$_', H7t:'bTt',
  z1:'ey', bSt:'Q7t', Ms:'Is', FDe:'zLe', KDe:'YLe', IL:'ZL', T_:'C_',
  R1:'P1', qL:'y8', XR:'hI', s8:'A8', Zz:'SV', LNe:'GDe', jde:'N0e',
  gl:'xl', i7t:'WAt', Oe:'Ne', dt:'ut', os:'is'
};
const c316SiteNames={
  ...siteNames,
  'physical-estimate':{...siteNames['physical-estimate'], I:'C'},
  'amber-drops':{O:'I', I:'C'}
};
const build90eecNames={
  ...c316Names,
  kk:'P2', Dw:'qw', y_:'E_', ou:'fu', YDe:'y8e', wn:'vn', cV:'GV', Pm:'$m', Ude:'Q0e',
  Fr:'Vr', Bm:'jm', n7:'S7', ts:'Wt', en:'an', Ft:'$t', E1:'L1', RDe:'sue',
  Ede:'N0e', Lvt:'D7t', Pvt:'L7t', ZS:'b7', VL:'A8', EDe:'t8e',
  Bz:'wV', BNe:'dLe', KNe:'uLe', Ade:'C0e', Sde:'I0e', QNe:'ALe', qNe:'SLe',
  Nvt:'O7t', Ovt:'C7t', pf:'wf', Ho:'Wo', C_:'F_', Bo:'$o', B1:'Y1', h7:'I7',
  T1:'D1', A1:'N1', X7:'bA', D1:'G1', J$e:'Tje', p7:'L7', m8:'z8', g2:'Dk',
  r7:'M7', j0:'Q0', H1:'U1', j4:'_R', l7:'Pk', k2:'Bk', h4:'P4', T2:'Gk',
  l0e:'bue', MV:'lX', EV:'rX', bV:'QV', y0e:'Rue', H_:'Y_', xa:'Ta', Y0:'J0',
  H7t:'BTt', z1:'ty', bSt:'gAt', FDe:'u8e', KDe:'d8e', IL:'i8', T_:'L_', R1:'H1',
  qL:'E8', ld:'pd', F0:'V0', XR:'wI', s8:'N8', Zz:'OV', LNe:'cLe', jde:'q0e',
  i7t:'rTt', Oe:'Oe', dt:'pt', os:'ns', ke:'xe'
};
const build9f6Names={
  kk:'fx', Dw:'Ak', y_:'B_', ou:'vu', YDe:'UPe', wn:'An', cV:'yq', Pm:'Jm', Ude:'X_e',
  Fr:'_r', Bm:'tg', n7:'l7', ts:'Wt', en:'Ks', pt:'wt', Ft:'$t', ro:'wo', yh:'Dh',
  E1:'J1', RDe:'epe', zm:'dg', Ede:'I_e', Lvt:'Q5t', Pvt:'Z5t', ZS:'t7', VL:'C9', EDe:'TPe',
  Bz:'qX', BNe:'H9e', KNe:'B9e', Ade:'M_e', Sde:'E_e', QNe:'q9e', qNe:'X9e',
  Nvt:'X5t', Ovt:'V5t', pf:'If', Ho:'Go', C_:'Q_', Bo:'Uo', B1:'hy', h7:'_7',
  T1:'Z1', A1:'Q1', X7:'nT', D1:'ry', kr:'Dr', J$e:'tze', p7:'y7', m8:'J9',
  Dn:'Rn', g2:'c2', r7:'d7', j0:'lu', H1:'cy', j4:'nI', l7:'f2', k2:'u2',
  Um:'hg', h4:'yR', T2:'b2', l0e:'mpe', MV:'Dq', EV:'Nq', bV:'tI', y0e:'Epe',
  H_:'np', xa:'Ia', Y0:'cu', H7t:'n4t', z1:'yy', bSt:'DEt', Ms:'Cs', FDe:'BPe',
  KDe:'HPe', IL:'d9', T_:'Y_', R1:'ty', qL:'N9', ld:'Rd', F0:'au', XR:'eI',
  s8:'K9', Zz:'lq', LNe:'D9e', jde:'V_e', gl:'Sl', i7t:'TMt', Oe:'Ie', dt:'_t', os:'is', ke:'ye'
};
const build9f6SiteNames={
  'spite-estimate':{e:'t'}, 'spite-credit':{e:'t',r:'l',a:'e'},
  'heal-player':siteNames['heal-player'], 'wind-master':siteNames['wind-master'],
  'poet-retribution':siteNames['poet-retribution'], 'poet-requiem':siteNames['poet-requiem'],
  'poet-requiem-effect':siteNames['poet-requiem'], 'poet-awe':siteNames['poet-awe'],
  'physical-estimate':{b:'g',g:'b',I:'R',M:'C'}, 'amber-drops':{O:'D',I:'R',R:'M'},
  'hunt-xp':siteNames['hunt-xp'], destiny_spear:{r:'c'}
};
// Spite can temporarily suppress the wake multiplier. Read the same target state
// the game passes to its damage function, after that temporary change.
const build9f6SiteOverrides={'spite-estimate':{prefix:'let l;try{l=Math.max(1,'}};
function currentCode(code,site,names=clientNames,localNames=siteNames){
  const locals=localNames[site];
  // Substitute whole identifiers in one pass so swapped names stay distinct.
  // String literals and property names in these snippets retain their meaning.
  return code.replace(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|[a-zA-Z_$][\w$]*/g,(word,index)=>{
      if(code[index-1]==='.')return word;
      if(locals&&Object.hasOwn(locals,word))return locals[word];
      return Object.hasOwn(names,word)?names[word]:word;
    });
}
const summonSite={kind:'summon-owner',prefix:'o.shift();',anchor:'a._dealtTotal=(a._dealtTotal??0)+s',
  when:'a!==n&&a?._isRecruit&&!n._isRecruit&&!n._isWindMaster',
  args:"a.name,s,n.name||'Troop',a.classId||'Recruit',n._isSpirit?'ally:spirit':'ally:troop'"};
function currentSite(probe,translate=currentCode){
  if(probe.kind==='wind-credit')probe= {...probe,prefix:'a._dealtTotal=(a._dealtTotal??0)+s}',
    anchor:'n?._scene?.player?.recordDamage?.(s,n?._isWindMaster?',
    args:"n._scene.player.name,s,tracker.sourced(n._scene.player,'Wind Master',null,s)"};
  const result={...probe};
  for(const field of ['prefix','anchor','when','args','action']){
    if(result[field])result[field]=translate(result[field],probe.kind);
  }
  return result;
}
function mappedProfile(names,locals,overrides={}){
  const code=(source,site)=>currentCode(source,site,names,locals);
  return {code,site:probe=>currentSite({...probe,...overrides[probe.kind]},code),extra:[summonSite]};
}
const buildBd557Names={
  kk:'Dx', Dw:'zk', y_:'j_', ou:'e0', YDe:'OBe', wn:'An', cV:'mQ', Pm:'lb', Ude:'bme', Fr:'ci',
  Bm:'hb', n7:'HA', ts:'Ht', en:'Ks', pt:'pt', Ft:'Bt', ro:'ko', yh:'Kh', E1:'wy', RDe:'xme', zm:'xb',
  Ede:'Zpe', Lvt:'q4t', Pvt:'Q4t', ZS:'IA', VL:'_P', EDe:'_Be', Bz:'zq', BNe:'AHe', KNe:'THe',
  Ade:'qpe', Sde:'Xpe', QNe:'BHe', qNe:'HHe', Nvt:'V4t', Ovt:'z4t', pf:'Hf', Ho:'jo', C_:'np',
  Bo:'Uo', B1:'Cy', h7:'$A', T1:'yy', A1:'gy', X7:'OT', D1:'My', kr:'Hr', J$e:'aXe', p7:'zA', m8:'PP',
  Dn:'Rn', g2:'C2', r7:'FA', j0:'yu', H1:'Iy', j4:'KI', l7:'N2', k2:'L2', Um:'wb', h4:'tI', T2:'F2',
  l0e:'Hme', MV:'OQ', EV:'CQ', bV:'HI', y0e:'Vme', H_:'cp', xa:'Ia', Y0:'wu', H7t:'s6t', z1:'Fy',
  bSt:'NRt', Ms:'Os', FDe:'TBe', KDe:'ABe', IL:'X9', T_:'Z_', R1:'xy', qL:'mP', ld:'Kd', F0:'pu',
  XR:'PI', s8:'xP', Zz:'oQ', LNe:'xHe', jde:'mme', gl:'Rl', i7t:'AIt', Oe:'Me', dt:'_t', os:'rs',
  ke:'we'
};
const buildBd557SiteNames={
  'spite-estimate':{e:'t'}, 'spite-credit':{e:'t',r:'l',a:'e'},
  'physical-estimate':{I:'R',M:'C'}, 'amber-drops':{I:'R',R:'M'}, destiny_spear:{r:'c'}
};
const buildAa4feNames={
  ...buildBd557Names,
  kk:'jx', Dw:'s2', y_:'z_', ou:'o0', YDe:'pKe', cV:'PQ', Pm:'pb', Ude:'Wme', Fr:'fi', Bm:'bb',
  n7:'UA', ts:'Lt', pt:'ut', ro:'vo', yh:'Wh', E1:'Sy', RDe:'Yme', zm:'Rb', Ede:'xme', Lvt:'ZRt',
  Pvt:'JRt', ZS:'BA', VL:'RP', EDe:'QBe', Bz:'uQ', BNe:'lBe', KNe:'cBe', Ade:'wme', Sde:'yme',
  QNe:'kBe', qNe:'wBe', Nvt:'qRt', Ovt:'XRt', pf:'Wf', Ho:'Uo', C_:'ip', Bo:'Yo', B1:'Ly', h7:'qA',
  T1:'vy', A1:'xy', X7:'KT', kr:'Fr', J$e:'jXe', p7:'tT', m8:'QP', g2:'F2', r7:'VA', j0:'ku', H1:'Dy',
  j4:'JI', l7:'$2', k2:'j2', Um:'Eb', h4:'_I', T2:'X2', l0e:'rbe', MV:'ZQ', EV:'QQ', bV:'QI',
  y0e:'gbe', H_:'dp', xa:'Na', Y0:'xu', H7t:'aCt', z1:'jy', bSt:'LIt', FDe:'cKe', KDe:'lKe', IL:'hP',
  T_:'tp', R1:'Ty', qL:'CP', ld:'jd', F0:'bu', XR:'qI', s8:'HP', Zz:'AQ', LNe:'oBe', jde:'Fme',
  gl:'Dl', i7t:'E6t', Oe:'Ie', dt:'dt', wn:'Sn', D1:'Oy'
};
const build00c2Names={
  ...buildAa4feNames, kk:'Qx', Dw:'c2', y_:'ep', ou:'l0', YDe:'zFe', cV:'fZ', Pm:'vb', Ude:'Fbe',
  Fr:'_i', Bm:'Ab', n7:'nT', ts:'Pt', Ft:'Kt', ro:'So', yh:'Gh', E1:'Ny', RDe:'Ube', Ede:'kbe',
  Lvt:'M6t', Pvt:'R6t', ZS:'qA', VL:'nH', EDe:'RFe', Bz:'$Q', BNe:'FKe', KNe:'WKe', Ade:'ybe',
  Sde:'gbe', QNe:'JKe', qNe:'ZKe', Nvt:'T6t', Ovt:'A6t', pf:'Uf', Ho:'zo', C_:'up', Bo:'Vo', B1:'jy',
  h7:'lT', T1:'Oy', A1:'Cy', X7:'qT', D1:'Wy', kr:'Gr', J$e:'Aqe', p7:'uT', m8:'AH', Dn:'In',
  g2:'V2', r7:'iT', j0:'Au', H1:'Gy', j4:'u6', l7:'q2', k2:'Z2', Um:'Lb', h4:'MI', T2:'nx',
  l0e:'ige', MV:'EZ', EV:'TZ', bV:'f6', y0e:'bge', H_:'yp', xa:'La', Y0:'Tu', H7t:'DOt', z1:'Jy',
  bSt:'fCt', FDe:'WFe', KDe:'FFe', IL:'KP', R1:'Ly', qL:'oH', ld:'Xd', F0:'ku', XR:'h6', Zz:'eZ',
  LNe:'HKe', jde:'Kbe', gl:'Pl', i7t:'nOt', os:'ls', s8:'fH', zm:'Hb', T_:'lp'
};
const build7314Names={
  ...buildAa4feNames, kk:'uv', Dw:'A2', y_:'op', ou:'d0', YDe:'JWe', cV:'GZ', Pm:'Cb', Ude:'Rge',
  Fr:'pi', Bm:'Nb', n7:'wT', ts:'Pt', en:'Fs', pt:'pt', ro:'Ao', yh:'zh', E1:'Uy', RDe:'HH',
  Ede:'hge', Lvt:'dOt', Pvt:'uOt', ZS:'dT', VL:'MH', EDe:'LWe', Bz:'gZ', BNe:'YFe', KNe:'zFe',
  Ade:'lge', Sde:'rge', QNe:'oWe', qNe:'aWe', Nvt:'hOt', Ovt:'cOt', pf:'qf', Ho:'Xo', C_:'gp',
  Bo:'qo', B1:'i3', h7:'AT', T1:'jy', A1:'Gy', X7:'u5', D1:'n3', kr:'Ur', J$e:'CQe', p7:'IT',
  m8:'qH', Dn:'Cn', g2:'cx', r7:'vT', j0:'Mu', H1:'o3', j4:'O6', l7:'fx', k2:'ux', Um:'Gb', h4:'zI',
  T2:'gx', l0e:'zge', MV:'oJ', EV:'aJ', bV:'I6', y0e:'a1e', H_:'Ap', xa:'La', Y0:'Eu', H7t:'yDt',
  z1:'p3', bSt:'qOt', Ms:'As', FDe:'zWe', KDe:'YWe', IL:'cH', R1:'Qy', qL:'RH', ld:'Jd', F0:'vu',
  XR:'R6', Zz:'CZ', LNe:'GFe', jde:'Ege', gl:'Pl', i7t:'$Nt', Oe:'Ce', dt:'_t', os:'$t', ke:'ke',
  s8:'LH', zm:'Ub', T_:'up'
};
const buildF1b2Names={
  ...build7314Names, YDe:'s$e', cV:'jZ', Ude:'Dge', Ede:'pge', Lvt:'bOt', Pvt:'gOt', EDe:'BWe',
  Bz:'yZ', BNe:'XFe', KNe:'qFe', Ade:'uge', Sde:'dge', QNe:'lWe', qNe:'rWe', Nvt:'pOt', Ovt:'_Ot',
  J$e:'DQe', l0e:'Zge', MV:'iJ', EV:'oJ', y0e:'c1e', H7t:'SDt', bSt:'tNt', FDe:'qWe', KDe:'XWe',
  Zz:'OZ', LNe:'YFe', jde:'Nge', i7t:'zNt'
};
const buildEa86Names={
  ...buildF1b2Names, kk:'_v', Dw:'T2', y_:'ip', YDe:'r$e', cV:'zZ', Pm:'Nb', Ude:'Bge',
  Fr:'mi', Bm:'Lb', n7:'kT', ro:'To', E1:'zy', RDe:'WH', zm:'zb', Ede:'yge', Pvt:'MOt', ZS:'uT',
  VL:'CH', EDe:'GWe', Bz:'xZ', BNe:'eWe', KNe:'tWe', C_:'yp', B1:'l3', h7:'TT', T1:'Yy',
  A1:'Uy', X7:'_5', D1:'o3', p7:'CT', m8:'eB', g2:'hx', r7:'ST', H1:'r3', j4:'N6', l7:'dx',
  k2:'_x', Um:'Ub', h4:'VI', T2:'yx', l0e:'s1e', MV:'cJ', EV:'lJ', bV:'C6', y0e:'u1e',
  H_:'Tp', H7t:'NDt', z1:'b3', bSt:'hNt', FDe:'t$e', KDe:'e$e', IL:'uH', T_:'_p', R1:'Jy',
  qL:'NH', XR:'I6', s8:'KH', Zz:'LZ', LNe:'QFe', jde:'Hge', i7t:'sDt', Lvt:'TOt', Ade:'bge',
  Sde:'mge', QNe:'uWe', qNe:'dWe', Nvt:'SOt', Ovt:'vOt', J$e:'WQe'
};
const decemberSiteNames={
  ...buildBd557SiteNames,'physical-estimate':{I:'E',M:'I',T:'M'},'amber-drops':{O:'P',I:'D'}
};
function decemberProfile(names,healHelper,locals=decemberSiteNames){
  return mappedProfile(names,locals,{...build9f6SiteOverrides,
    player:{prefix:'recordDamage(e,t){let s='+healHelper+'(this,e,this.scene?.time?.now??0);s>0&&this.applyHeal(s),'}
  });
}
const buildC050Names={
  ...buildEa86Names, kk:'Av', Dw:'H2', y_:'dp', ou:'k0', YDe:'xGe', wn:'Rn', cV:'gJ', Pm:'Hg',
  Ude:'M1e', Fr:'xi', Bm:'Kg', n7:'OT', ts:'Rt', en:'Gs', pt:'mt', Ft:'Wt', ro:'Io', yh:'of',
  E1:'a3', RDe:'_B', zm:'Qg', Ede:'l1e', Pvt:'dDt', ZS:'vT', VL:'aB', EDe:'aGe', Bz:'YZ',
  BNe:'p$e', KNe:'m$e', pf:'ad', Ho:'Zo', C_:'Sp', Bo:'Jo', B1:'y3', h7:'BT', T1:'n3', A1:'s3',
  X7:'T5', D1:'m3', kr:'Yr', p7:'GT', m8:'AB', Dn:'Pn', g2:'kx', r7:'PT', j0:'Nu', H1:'b3',
  j4:'eC', l7:'vx', k2:'Ax', Um:'Xg', h4:'_6', T2:'Ix', l0e:'Y1e', MV:'NJ', EV:'OJ', bV:'Z6',
  y0e:'aye', H_:'Cp', xa:'Fa', Y0:'Du', H7t:'b8t', z1:'R3', bSt:'XDt', Ms:'Ms', FDe:'mGe',
  KDe:'pGe', IL:'FH', T_:'yp', R1:'h3', qL:'iB', ld:'c0', F0:'Ru', XR:'Q6', s8:'dB', Zz:'oJ',
  LNe:'d$e', jde:'T1e', gl:'Fl', i7t:'WLt', Oe:'Ne', dt:'dt', os:'Yt', ke:'xe', Lvt:'fDt',
  Ade:'i1e', Sde:'o1e', QNe:'E$e', qNe:'M$e', Nvt:'cDt', Ovt:'lDt', J$e:'gJe'
};
const buildEa698Names={
  ...buildC050Names, kk:'Cv', Dw:'K2', y_:'pp', ou:'A0', YDe:'KGe', wn:'Os', cV:'vJ', Pm:'Bg',
  Ude:'H1e', Bm:'Fg', n7:'PT', ts:'Et', en:'Us', E1:'o3', RDe:'bB', zm:'Zg', Ede:'b1e', Pvt:'ODt',
  ZS:'MT', VL:'lB', EDe:'kGe', BNe:'O$e', pf:'od', C_:'Mp', B1:'w3', T1:'a3', A1:'n3', X7:'C5',
  D1:'g3', p7:'zT', m8:'RB', r7:'FT', j0:'Hu', H1:'y3', j4:'nC', k2:'Mx', Um:'qg', h4:'g6',
  l0e:'sye', MV:'KJ', EV:'BJ', bV:'tC', y0e:'_ye', H_:'Dp', Y0:'Bu', H7t:'B8t', z1:'I3', bSt:'pLt',
  FDe:'NGe', KDe:'OGe', IL:'UH', R1:'f3', qL:'hB', ld:'f0', F0:'Nu', XR:'eC', s8:'mB', Zz:'fJ',
  LNe:'R$e', jde:'P1e', i7t:'r8t', Lvt:'CDt', Ade:'m1e', Sde:'p1e', QNe:'j$e', qNe:'U$e', Nvt:'RDt',
  Ovt:'EDt', J$e:'fet', Bz:'ZZ', KNe:'N$e', h7:'$T', g2:'vx', l7:'Ax', T2:'Ox', T_:'xp'
};
const december7SiteNames={
    ...decemberSiteNames,'heal-player':{g:'b'},'wind-master':{g:'b'},'poet-retribution':{g:'b'},
    'poet-requiem':{g:'b',b:'g'},'poet-requiem-effect':{g:'b',b:'g'},'poet-awe':{g:'b',b:'g'},
    'physical-estimate':{I:'R',M:'I',b:'g',g:'b',A:'M'},'amber-drops':{O:'N',R:'E',I:'O'},
    'hunt-xp':{b:'g'}
};
const buildCb326Names={
  ...buildEa698Names,
  kk:'eS', Dw:'a2', y_:'Np', ou:'W0', YDe:'dYe', wn:'Ds', cV:'Lee',
  Pm:'nb', Ude:'E3e', Fr:'Er', Bm:'ob', n7:'i5', ts:'Rt', en:'js',
  pt:'ut', Ft:'$t', ro:'Lo', yh:'pf', E1:'A3', RDe:'MK', zm:'gb',
  Ede:'c3e', Pvt:'Y9t', ZS:'JT', VL:'gK', EDe:'Vje', Bz:'hee', BNe:'oje',
  KNe:'rje', pf:'_d', Ho:'or', C_:'jp', Bo:'rr', B1:'F3', h7:'u5',
  T1:'S3', A1:'v3', X7:'dM', D1:'H3', kr:'Qi', p7:'b5', m8:'BK',
  Dn:'Hn', g2:'U2', r7:'f5', j0:'t_', H1:'K3', j4:'$C', l7:'Y2',
  k2:'V2', Um:'pb', h4:'sC', T2:'J2', l0e:'z3e', MV:'Qee', EV:'qee',
  bV:'FC', y0e:'owe', H_:'Zp', xa:'$a', Y0:'s_', H7t:'ZHt', z1:'q3',
  bSt:'RPt', Ms:'Es', FDe:'rYe', KDe:'oYe', IL:'JB', T_:'Fp', R1:'C3',
  qL:'yK', ld:'A0', F0:'Qu', XR:'KC', s8:'AK', Zz:'vee', LNe:'sje',
  jde:'M3e', gl:'Ul', i7t:'kHt', dt:'_t', os:'zt', Lvt:'j9t', Ade:'i3e',
  Sde:'r3e', QNe:'bje', qNe:'gje', Nvt:'G9t', Ovt:'$9t', J$e:'Xst'
};
const december11SiteNames={
  ...december7SiteNames,
  'player-weapon-roll':{r:'i'}, 'player-weapon-fired':{i:'r'},
  'rend-chung_ryong_scale':{i:'r',r:'i'},
  'spite-estimate':{e:'t',i:'r',r:'i'},
  'revival':{i:'r',r:'i'},
  'ally-sea-breeze':{i:'r',r:'i'},
  'ally-requiem-start':{i:'r',r:'i'},
  'vex-target':{i:'r',r:'i'},
  'ju-jak-curse':{i:'r',r:'i'},
  'crystal-curse':{i:'r',r:'i'},
  'cutlass-sunder':{i:'r',r:'i'},
  'blade-curse':{i:'r',r:'i'},
  'charge-estimate':{i:'r',r:'i'},
  'charge-credit':{i:'r',r:'i'},
  'swing-estimate':{i:'r',r:'i'},
  'swing-credit':{i:'r',r:'i'},
  'enlighten-full':{i:'r',r:'i'},
  'enlighten-restore':{i:'r',r:'i'},
  'spell-credit':{i:'r',r:'i'},
  'physical-estimate':{...december7SiteNames['physical-estimate'],I:'E',A:'R'},
  'amber-drops':{O:'D',R:'M',I:'O'}
};
const build197fNames={
  kk:'S7', Dw:'mv', y_:'_m', ou:'vu', YDe:'CQe', wn:'Ls', cV:'gae', Pm:'Rm', Ude:'Hw',
  Fr:'nr', Bm:'Zg', n7:'FM', ts:'Mt', en:'js', pt:'_t', Ft:'jt', ro:'Fo', yh:'Kf', E1:'Ew',
  RDe:'d$', zm:'h1', Ede:'B2e', Pvt:'EGt', ZS:'OM', VL:'s$', EDe:'mae', Bz:'Vne', BNe:'Aqe',
  KNe:'Tqe', pf:'zd', Ho:'ur', C_:'Mm', Bo:'_r', B1:'Uw', h7:'YM', T1:'Mw', A1:'Tw', X7:'GE',
  D1:'Ww', kr:'ml', p7:'QM', m8:'S$', Dn:'zn', g2:'lS', r7:'UM', j0:'H_', H1:'Gw', j4:'FN',
  l7:'hS', k2:'dS', Um:'l1', h4:'tN', T2:'bS', l0e:'kve', MV:'Dae', EV:'Nae', bV:'BN',
  y0e:'Nve', H_:'Lm', xa:'eo', Y0:'B_', H7t:'Njt', z1:'ek', bSt:'fUt', Ms:'Rs', FDe:'AQe',
  KDe:'SQe', IL:'BW', T_:'xm', R1:'Dw', qL:'a$', ld:'ou', F0:'N_', XR:'HN', s8:'h$', Zz:'iae',
  LNe:'kqe', jde:'tve', gl:'Fl', i7t:'sjt', Oe:'Ne', dt:'pt', os:'Vt', ke:'ve', Lvt:'MGt',
  Ade:'P2e', Sde:'L2e', QNe:'Bqe', qNe:'Hqe', Nvt:'AGt', Ovt:'SGt', J$e:'Flt'
};
const december14SiteNames={
  ...december11SiteNames,
  'heal-player':{}, 'wind-master':{}, 'poet-retribution':{}, 'poet-requiem':{},
  'poet-requiem-effect':{}, 'poet-awe':{}, 'hunt-xp':{},
  'physical-estimate':{I:'R',M:'I',A:'E'}, 'amber-drops':{O:'N',R:'A',I:'O'}
};
const december14Profile=mappedProfile(build197fNames,december14SiteNames,{
  ...build9f6SiteOverrides,
  player:{prefix:'recordDamage(e,t){let s=aWe(this,e,this.scene?.time?.now??0);s>0&&this.applyHeal(s),'},
  'player-weapon-roll':{prefix:'let r=(a?.alive?a:s[0])??null;if('},
  // The game now reports a successful roll after it advances the cooldown.
  'player-weapon-fired':{prefix:'W1(this,e,o.key)}finally{'}
});
const buildD020Names={
  kk:'C7', Dw:'xv', y_:'xm', ou:'Eu', YDe:'CZe', wn:'Ls', cV:'Yae', Pm:'Hm', Ude:'Yw',
  Fr:'or', Bm:'n1', n7:'nE', ts:'vt', en:'Ys', pt:'ut', Ft:'Ut', ro:'$o', yh:'$f',
  E1:'Hw', RDe:'G$', zm:'p1', Ede:'xve', Pvt:'njt', ZS:'X5', VL:'N$', EDe:'Uae', Bz:'xae',
  BNe:'AQe', KNe:'TQe', pf:'Zd', Ho:'gr', C_:'Lm', Bo:'yr', B1:'ek', h7:'cE', T1:'Pw',
  A1:'Lw', X7:'o4', D1:'Qw', kr:'wl', p7:'_E', m8:'tG', Dn:'Vn', g2:'uS', r7:'iE',
  j0:'$_', H1:'Jw', j4:'oD', l7:'pS', k2:'bS', Um:'u1', h4:'yN', T2:'xS', l0e:'oSe',
  MV:'loe', EV:'ioe', bV:'nD', y0e:'bSe', H_:'Um', xa:'so', Y0:'G_', H7t:'lzt', z1:'hk',
  bSt:'Fjt', Ms:'Rs', FDe:'AZe', KDe:'SZe', IL:'p$', T_:'Im', R1:'Gw', qL:'L$', ld:'fu',
  F0:'B_', XR:'sD', s8:'W$', Zz:'Lae', LNe:'kQe', jde:'Kve', gl:'Ul', i7t:'CYt', Oe:'Oe',
  dt:'_t', os:'Vt', ke:'ve', Lvt:'sjt', Ade:'wve', Sde:'yve', QNe:'BQe', qNe:'HQe', Nvt:'ejt',
  Ovt:'JUt', J$e:'Vct'
};
const december16Profile=mappedProfile(buildD020Names,december14SiteNames,{
  ...build9f6SiteOverrides,
  player:{prefix:'recordDamage(e,t){let s=XWe(this,e,this.scene?.time?.now??0);s>0&&this.applyHeal(s),'},
  'player-weapon-roll':{prefix:'let r=(a?.alive?a:s[0])??null;if('},
  // The game now reports a successful roll after it advances the cooldown.
  'player-weapon-fired':{prefix:'Y1(this,e,o.key)}finally{'}
});
const buildD5fdNames={
  kk:'kA', Dw:'gv', y_:'sb', ou:'zu', YDe:'Kst', wn:'ks', cV:'tie', Pm:'Ku', Ude:'Lk', Fr:'fr',
  Bm:'$1', n7:'qE', ts:'At', en:'Zs', pt:'_t', Ft:'Kt', ro:'Xo', yh:'Sh', E1:'Ek', RDe:'eL',
  zm:'ey', Ede:'aAe', Pvt:'Eqt', ZS:'WE', VL:'JG', EDe:'Jre', Bz:'Cre', BNe:'Rtt', KNe:'Itt',
  pf:'S0', Ho:'Tr', C_:'pb', Bo:'Mr', B1:'Gk', h7:'s4', T1:'Tk', A1:'Ak', X7:'K4', D1:'Fk',
  kr:'Pl', p7:'i4', m8:'kU', Dn:'ea', g2:'lS', r7:'e4', j0:'xp', H1:'$k', j4:'lL', l7:'hS',
  k2:'dS', Um:'Z1', h4:'xD', T2:'bS', l0e:'UAe', MV:'bie', EV:'mie', bV:'rL', y0e:'sTe', H_:'vb',
  xa:'fo', Y0:'vp', H7t:'DZt', z1:'Jk', bSt:'fQt', Ms:'ps', FDe:'Ost', KDe:'Cst', IL:'LG',
  T_:'hb', R1:'Ck', qL:'sU', ld:'Hu', F0:'gp', XR:'oL', s8:'cU', Zz:'Gre', LNe:'Att', jde:'vAe',
  gl:'ic', i7t:'nZt', Oe:'Oe', dt:'bt', os:'Ut', ke:'ve', Lvt:'Mqt', Ade:'sAe', Sde:'tAe',
  QNe:'$tt', qNe:'Wtt', Nvt:'Aqt', Ovt:'Sqt', J$e:'F0t'
};
const december17Profile=mappedProfile(buildD5fdNames,december14SiteNames,{
  ...build9f6SiteOverrides,
  player:{prefix:'recordDamage(e,t){let s=QUe(this,e,this.scene?.time?.now??0);s>0&&this.applyHeal(s),'},
  'player-weapon-roll':{prefix:'let r=(a?.alive?a:s[0])??null;if('},
  'player-weapon-fired':{prefix:'Dy(this,e,o.key)}finally{'}
});
// The unversioned download is identified by its content. Tagged copies
// also match via the party and player signatures in clientProfile.
const currentClientBuild='sha256:7754e33e9ae8280214567787fe4bd7a40d615b157361736e7b1925ff0660248d';
const december22Profile=mappedProfile({
  kk:'cT', Dw:'s7', y_:'Ab', ou:'u_', YDe:'nit', wn:'vs', cV:'Ace', Pm:'o_', Ude:'ux',
  Fr:'br', Bm:'by', n7:'nR', ts:'Mt', en:'tn', pt:'ht', Ft:'$t', ro:'Qo', yh:'Nh',
  E1:'rx', RDe:'T8', zm:'Ey', Ede:'l5e', Pvt:'Vss', ZS:'V4', VL:'XU', EDe:'vce', BNe:'zot',
  pf:'F0', Ho:'pr', C_:'Fb', Bo:'Ir', B1:'kx', T1:'ax', A1:'nx', X7:'XR', D1:'gx',
  kr:'jl', p7:'mR', m8:'bY', Dn:'on', r7:'lR', j0:'Up', H1:'wx', j4:'L8', k2:'Z7',
  Um:'My', h4:'VL', T2:'nA', l0e:'X5e', MV:'Wce', EV:'Fce', bV:'O8', y0e:'rEe', H_:'Vb',
  xa:'po', Y0:'Yp', H7t:'oos', z1:'Cx', bSt:'Cns', Ms:'bs', FDe:'qrt', KDe:'Xrt', IL:'CU',
  R1:'cx', qL:'ZU', ld:'n_', F0:'Wp', XR:'C8', s8:'oY', Zz:'uce', LNe:'Got', jde:'M5e',
  gl:'_c', i7t:'Aas', Oe:'Oe', dt:'yt', os:'Xt', ke:'Ae', Lvt:'zss', Ade:'r5e', Sde:'o5e',
  QNe:'rrt', qNe:'ort', Nvt:'Uss', Ovt:'jss', J$e:'ybt', Bz:'tce', KNe:'Vot', h7:'fR', g2:'V7',
  l7:'q7', T_:'Lb'
},{
  ...december14SiteNames,
  'physical-estimate':{I:'C',M:'R',A:'E'}, 'amber-drops':{O:'D',R:'A',I:'O'}
},{
  ...build9f6SiteOverrides,
  player:{prefix:'recordDamage(e,t){let s=iXe(this,e,this.scene?.time?.now??0);s>0&&this.applyHeal(s),'},
  'player-weapon-roll':{prefix:'let r=(a?.alive?a:s[0])??null;if('},
  'player-weapon-fired':{prefix:'f3(this,e,o.key)}finally{'}
});
const december22LateProfile=mappedProfile({
  kk:'uM', Dw:'q7', y_:'lg', ou:'K_', YDe:'MI', wn:'Ts', cV:'Fde', Pm:'I_', Ude:'e2',
  Fr:'xr', Bm:'s3', n7:'RI', ts:'bt', en:'Zs', pt:'ft', Ft:'$t', ro:'ar', yh:'Vh',
  E1:'Yx', RDe:'bP', zm:'d3', Ede:'rIe', Pvt:'Hhs', ZS:'yI', VL:'oV', EDe:'Bde', BNe:'Hft',
  pf:'ru', Ho:'yr', C_:'mm', Bo:'wr', B1:'c2', T1:'jx', A1:'Gx', X7:'x6', D1:'r2',
  kr:'tc', p7:'$I', m8:'MV', Dn:'ns', r7:'DI', j0:'ym', H1:'l2', j4:'TP', k2:'sT',
  Um:'Eg', h4:'B9', T2:'iT', l0e:'zIe', MV:'s0e', EV:'t0e', bV:'SP', y0e:'a6e', H_:'Cg',
  xa:'eo', Y0:'km', H7t:'zds', z1:'y2', bSt:'wfs', Ms:'gs', FDe:'Wdt', KDe:'Fdt', IL:'Wz',
  R1:'Xx', qL:'lV', ld:'E_', F0:'pm', XR:'xP', s8:'pV', Zz:'Ede', LNe:'Nft', jde:'AIe',
  gl:'Ac', i7t:'_ds', Oe:'Ne', dt:'xt', os:'Qt', ke:'ve', Lvt:'Phs', Ade:'aIe', Sde:'nIe',
  QNe:'qft', qNe:'Xft', Nvt:'Dhs', Ovt:'Nhs', J$e:'Okt', Bz:'gde', KNe:'Bft', h7:'HI', g2:'ZA',
  l7:'eT', T_:'yg'
},{
  ...december14SiteNames,
  'heal-ally':{v:'S'}, scourge:{v:'S'},
  'physical-estimate':{v:'S',M:'R',A:'E'}, 'amber-drops':{O:'L',R:'A',I:'O'}
},{
  ...build9f6SiteOverrides,
  player:{prefix:'recordDamage(e,t){let s=BJe(this,e,this.scene?.time?.now??0);s>0&&this.applyHeal(s),'},
  'player-weapon-roll':{prefix:'let r=(a?.alive?a:s[0])??null;if('},
  'player-weapon-fired':{prefix:'J3(this,e,o.key)}finally{'}
});
const december23Profile=mappedProfile({
  kk:'vM', Dw:'lA', y_:'ug', ou:'G_', YDe:'HI', wn:'Es', cV:'r0e', Pm:'D_', Ude:'d2',
  Fr:'xr', Bm:'u3', n7:'KI', ts:'bt', en:'Js', pt:'ut', Ft:'Ut', ro:'ar', yh:'qh',
  E1:'a2', RDe:'vP', zm:'S3', Ede:'HIe', Pvt:'Lfs', ZS:'RI', VL:'yV', EDe:'a0e', BNe:'wdt',
  pf:'hu', Ho:'yr', C_:'wm', Bo:'wr', B1:'k2', T1:'s2', A1:'t2', X7:'O6', D1:'g2',
  kr:'tc', p7:'ZI', m8:'WV', Dn:'ns', r7:'jI', j0:'Sm', H1:'w2', j4:'NP', k2:'uT',
  Um:'Dg', h4:'U9', T2:'gT', l0e:'v6e', MV:'x0e', EV:'k0e', bV:'IP', y0e:'L6e', H_:'Hg',
  xa:'eo', Y0:'Am', H7t:'U0s', z1:'C2', bSt:'gds', Ms:'xs', FDe:'v0t', KDe:'S0t', IL:'tV',
  R1:'i2', qL:'xV', ld:'O_', F0:'ym', XR:'RP', s8:'RV', Zz:'Vde', LNe:'mdt', jde:'s6e',
  gl:'Ac', i7t:'d0s', Oe:'Le', dt:'vt', os:'Zt', ke:'ke', Lvt:'Dfs', Ade:'LIe', Sde:'DIe',
  QNe:'Ndt', qNe:'Odt', Nvt:'Ofs', Ovt:'Cfs', J$e:'gxt', Bz:'Bde', KNe:'kdt', h7:'zI', g2:'cT',
  l7:'fT', T_:'vg'
},{
  ...december14SiteNames,
  'heal-ally':{v:'S'}, scourge:{v:'S'},
  'physical-estimate':{v:'S',M:'R',A:'E'}, 'amber-drops':{O:'L',R:'A',I:'O'}
},{
  ...build9f6SiteOverrides,
  player:{prefix:'recordDamage(e,t){let s=xet(this,e,this.scene?.time?.now??0);s>0&&this.applyHeal(s),'},
  'player-weapon-roll':{prefix:'let r=(a?.alive?a:s[0])??null;if('},
  'player-weapon-fired':{prefix:'hw(this,e,o.key)}finally{'}
});
const december29Profile=mappedProfile({
  n:'a', a:'n', kk:'I2', Dw:'b4', y_:'r1', ou:'gm', YDe:'ig', wn:'ks', cV:'l1e', Pm:'m_', Ude:'_v',
  Fr:'$r', Bm:'$1', n7:'N8', ts:'ct', en:'Js', pt:'gt', Ft:'Gt', ro:'br', yh:'pf',
  E1:'ov', RDe:'A$', zm:'a2', Ede:'qHe', Pvt:'hAs', ZS:'v8', VL:'Uee', EDe:'n1e', BNe:'sxt',
  pf:'w_', Ho:'Br', C_:'ag', Bo:'Kr', B1:'cg', T1:'Gw', A1:'sv', X7:'BN', D1:'bv',
  kr:'Pc', p7:'Y8', m8:'pte', Dn:'Be', r7:'B8', j0:'k_', H1:'Y1', j4:'O$', k2:'BM',
  Um:'z1', h4:'r3e', T2:'WM', l0e:'WBe', MV:'S1e', EV:'x1e', bV:'I$', y0e:'ovt', H_:'V1',
  xa:'uo', Y0:'dg', H7t:'MTs', z1:'Tv', bSt:'QAs', Ms:'xs', FDe:'fSt', KDe:'cSt', IL:'jF',
  R1:'lv', qL:'Xee', ld:'rm', F0:'sg', XR:'R$', s8:'ste', Zz:'V3e', LNe:'Zkt', jde:'gBe',
  gl:'mf', i7t:'U5s', Oe:'Pe', dt:'xt', os:'Jt', ke:'xe', Lvt:'fAs', Ade:'VHe', Sde:'zHe',
  QNe:'pxt', qNe:'_xt', Nvt:'lAs', Ovt:'iAs', J$e:'HOt', Bz:'K3e', KNe:'axt', h7:'yv', g2:'NM',
  l7:'PM', T_:'sm'
},{
  ...december14SiteNames,
  'room-ready':{a:'a',n:'n'},
  'heal-player':{f:'h'}, 'heal-ally':{f:'h',v:'S'}, 'heal-group':{f:'h'},
  'call-wild':{f:'h'}, inspire:{f:'h'}, valor:{f:'h'},
  'chorus-estimate':{f:'h',h:'f'}, 'chorus-credit':{f:'h'},
  'poet-sea-breeze':{f:'h',w:'y'}, 'ally-sea-breeze':{i:'r',r:'i',h:'f'},
  'poet-spite':{f:'h'}, 'wind-master':{f:'h'}, 'poet-retribution':{f:'h',y:'w'},
  scourge:{f:'h',v:'S',y:'w',w:'y'}, 'poet-requiem':{f:'h',y:'w'},
  'poet-requiem-effect':{f:'h'}, 'poet-awe':{f:'h',y:'w'}, 'vex-room':{f:'h'},
  'physical-estimate':{v:'S',M:'R',A:'T',T:'M',w:'y',h:'f'},
  'physical-credit':{f:'p',h:'_'}, 'amber-drops':{O:'V',R:'M',I:'O'},
  'hunt-xp':{w:'y'}
},{
  ...build9f6SiteOverrides,
  'room-ready':{anchor:'n(this._mapId)'},
  natural:{anchor:'_lastProcAt=e,Cg(null,Vje(this),s.key),!0'},
  'bag-roll':{anchor:'t<e.readyAt||!ng(this,o.chance)'},
  'physical-credit':{prefix:'this.'},
  player:{prefix:'recordDamage(e,t){let s=n0t(this,e,this.scene?.time?.now??0);s>0&&this.applyHeal(s),'},
  'player-weapon-roll':{prefix:'let i=(a?.alive?a:s[0])??null;if('},
  'player-weapon-fired':{prefix:'Cg(this,e,o.key)}finally{'}
});
// These effects now contribute to the same recruit damage base as Valor.
december29Profile.extra.push(
  {kind:'battle-chant',resolved:true,prefix:'let b=Be(K8,e(h,"battle_chant_poet"));',
    anchor:'h.activeEffects?.set?.(E1,',action:"tracker.cast(h,'Battle Chant',u.time.now)"},
  {kind:'rhyme-walsuk',resolved:true,prefix:'let p=e(h,"rhyme_of_walsuk_poet");',
    anchor:'ag(h,Kr.RHYME,Be(GO,p)',action:"tracker.cast(h,'Rhyme of Walsuk',u.time.now)"}
);
const december30Names={
  n:'a', a:'n', kk:'K2', Dw:'ET', y_:'h1', ou:'Sp', YDe:'dg', wn:'xs', cV:'A1e', Pm:'w_', Ude:'A5',
  Fr:'jr', Bm:'z1', n7:'U9', ts:'ft', en:'ea', pt:'yt', Ft:'Wt', ro:'gr', yh:'yc',
  E1:'p5', RDe:'P$', zm:'h2', Ede:'mBe', Pvt:'evs', ZS:'P9', VL:'ete', EDe:'k1e', BNe:'Nxt',
  pf:'v_', Ho:'$r', C_:'lg', Bo:'Wr', B1:'_g', T1:'Qw', A1:'u5', X7:'V8', D1:'E5',
  kr:'$f', p7:'n8', m8:'vte', Dn:'Pe', r7:'q9', j0:'A_', H1:'Z1', j4:'G$', k2:'qM',
  Um:'J1', h4:'S3e', T2:'eE', l0e:'fKe', MV:'F1e', EV:'K1e', bV:'$$', y0e:'P5t', H_:'e7',
  xa:'uo', Y0:'gg', H7t:'pTs', z1:'H5', bSt:'Fvs', Ms:'Ss', FDe:'$St', KDe:'FSt', IL:'t$',
  R1:'y5', qL:'nte', ld:'hp', F0:'ig', XR:'F$', s8:'hte', Zz:'h1e', LNe:'Rxt', jde:'KBe',
  gl:'wc', i7t:'LAs', Oe:'De', dt:'St', os:'Jt', ke:'xe', Lvt:'J4s', Ade:'bBe', Sde:'_Be',
  QNe:'Yxt', qNe:'Uxt', Nvt:'Q4s', Ovt:'q4s', J$e:'_9t', Bz:'s1e', KNe:'Lxt', h7:'I5', g2:'UM',
  l7:'VM', T_:'ip'
};
const december30Locals={
  ...december14SiteNames,
  'axe-sweep':{r:'i'}, 'ally-awe':{c:'f'}, 'enlighten-restore':{r:'i',c:'f'},
  'room-ready':{a:'a',n:'n'},
  'heal-player':{f:'h',c:'f'}, 'heal-ally':{f:'h',v:'S',c:'f'}, 'heal-group':{f:'h'},
  'call-wild':{f:'h',p:'b',m:'p'}, inspire:{f:'h',m:'p'}, valor:{f:'h',p:'b',m:'p'},
  'chorus-estimate':{f:'h',h:'c'}, 'chorus-credit':{f:'h'},
  'poet-sea-breeze':{f:'h',w:'y'}, 'ally-sea-breeze':{i:'r',r:'i',h:'c'},
  'poet-spite':{f:'h',p:'b'}, 'wind-master':{f:'h'}, 'poet-retribution':{f:'h',y:'w',m:'p'},
  scourge:{f:'h',v:'S',y:'w',w:'y'}, 'poet-requiem':{f:'h',y:'w',b:'m'},
  'poet-requiem-effect':{f:'h',b:'m',p:'b'}, 'poet-awe':{f:'h',y:'w',b:'m'}, 'vex-room':{f:'h',c:'f'},
  'physical-estimate':{v:'S',M:'R',A:'T',T:'M',w:'y',h:'c',b:'m'},
  'physical-credit':{f:'b',h:'_'}, 'amber-drops':{O:'ee',R:'I',I:'D'},
  'hunt-xp':{w:'k',_:'b',b:'g'}
};
function modernProfile(names,player,roll,ally,chance,chant,effect,rhyme,locals=december30Locals,overrides={}){
  const profile=mappedProfile(names,locals,{
    ...build9f6SiteOverrides,
    'room-ready':{anchor:'n(this._mapId)'},
    natural:{anchor:`_lastProcAt=e,${roll}(null,${ally}(this),s.key),!0`},
    'bag-roll':{anchor:`t<e.readyAt||!${chance}(this,o.chance)`},
    'physical-credit':{prefix:'this.'},
    player:{prefix:player},
    'player-weapon-roll':{prefix:'let i=(a?.alive?a:s[0])??null;if('},
    'player-weapon-fired':{prefix:`${roll}(this,e,o.key)}finally{`},
    ...overrides
  });
  profile.extra.push(
    {kind:'battle-chant',resolved:true,prefix:`let m=${names.Dn}(${chant},e(h,"battle_chant_poet"));`,
      anchor:`h.activeEffects?.set?.(${effect},`,action:"tracker.cast(h,'Battle Chant',u.time.now)"},
    {kind:'rhyme-walsuk',resolved:true,prefix:'let b=e(h,"rhyme_of_walsuk_poet");',
      anchor:`${names.C_}(h,${names.Bo}.RHYME,${names.Dn}(${rhyme},b)`,action:"tracker.cast(h,'Rhyme of Walsuk',u.time.now)"}
  );
  return profile;
}
const december30Profile=modernProfile(december30Names,
  'recordDamage(e,t){let s=I0t(this,e,this.scene?.time?.now??0);s>0&&this.applyHeal(s),',
  'Hg','pUe','fg','Q9','N1','t9');
const januaryProfile=modernProfile({
  n:'s', s:'a', a:'n', kk:'rk', Dw:'ZT', y_:'O1', ou:'Bp', YDe:'Ng', wn:'vs',
  cV:'V7e', Pm:'K_', Ude:'ZS', Fr:'ei', Bm:'d7', n7:'N8', ts:'ht', en:'ea', pt:'gt',
  Ft:'Yt', ro:'Rr', yh:'kf', E1:'jS', RDe:'N$', zm:'O2', Ede:'bFe', Pvt:'k6s', ZS:'v8',
  VL:'ise', EDe:'j7e', Bz:'A7e', BNe:'c4t', KNe:'h4t', pf:'$_', Ho:'Qr', C_:'Eg', Bo:'Zr',
  B1:'Lg', h7:'av', T1:'p2', A1:'FS', X7:'BN', D1:'tv', kr:'ec', p7:'Y8', m8:'Ise',
  Dn:'Be', g2:'xM', r7:'B8', j0:'G_', H1:'m7', j4:'W$', l7:'AM', k2:'EM', Um:'g7',
  h4:'z1e', T2:'OM', l0e:'dWe', MV:'fye', EV:'lye', bV:'K$', y0e:'pTt', H_:'y7', xa:'xo',
  Y0:'Bg', H7t:'WIs', z1:'cv', bSt:'fRs', Ms:'ks', FDe:'wAt', KDe:'yAt', IL:'QW', T_:'xp',
  R1:'zS', qL:'cse', ld:'Tp', F0:'Tg', XR:'B$', s8:'mse', Zz:'D7e', LNe:'r4t', jde:'KFe',
  gl:'Zf', i7t:'oIs', Oe:'Le', dt:'vt', os:'Qt', ke:'ke', Lvt:'w6s', Ade:'uFe', Sde:'dFe',
  QNe:'S4t', qNe:'x4t', Nvt:'g6s', Ovt:'m6s', J$e:'tLt'
},'recordDamage(e,t){let s=obt(this,e,this.scene?.time?.now??0);s>0&&this.applyHeal(s),',
  'a3','Eze','Mg','K8','e7','G9',{
    ...december30Locals,
    'room-ready':{a:'a',n:'n',s:'s'},
    'poet-sea-breeze':{f:'h'}, 'poet-retribution':{f:'h',m:'p'},
    scourge:{f:'h',v:'S'}, 'poet-requiem':{f:'h',b:'m'}, 'poet-awe':{f:'h',b:'m'},
    'physical-estimate':{v:'S',M:'R',h:'c',b:'m'},
    'amber-drops':{O:'V',R:'I',I:'D'}
  },{
    incoming:{anchor:'if(!Dw||Bme)return'},
    'room-ready':{prefix:'a("remaining scene setup"),',anchor:'n(this._mapId)'}
  });
const clientProfiles=new Map([
  [currentClientBuild,januaryProfile],
  ['da250be06530',januaryProfile],
  ['sha256:0fd8db4680ffced2b25502daf1ab8a1033526d0e60f6105cf93382bba9773b12',december30Profile],
  ['sha256:c39eb365e1e86ba3e935b84b4c7941a2d24c51551633271d7770ff23ef7855f0',december29Profile],
  ['sha256:138d2f6c14bd5228a4e3077762c07cd135f4d5edeaf4b139df8d69ed215570f9',december23Profile],
  ['036e9fcf0566',december22LateProfile],
  ['1340642beac8',december22Profile],
  ['d5fd8db9a041',december17Profile],
  ['d020a1439528',december16Profile],
  ['197f60b3326e',december14Profile],
  ['cb326bd771d8',decemberProfile(buildCb326Names,'V9e',december11SiteNames)],
  ['ea698342caa7',decemberProfile(buildEa698Names,'$Le',december7SiteNames)],
  ['c050a5a5c018',decemberProfile(buildC050Names,'ALe',december7SiteNames)],
  ['ea86289d086c',decemberProfile(buildEa86Names,'vDe',{
    ...decemberSiteNames,'physical-estimate':{...decemberSiteNames['physical-estimate'],A:'T'}
  })],
  ['f1b2e63d5109',decemberProfile(buildF1b2Names,'gDe')],
  ['7314107697b7',decemberProfile(build7314Names,'pDe')],
  ['00c2d493a42c',mappedProfile(build00c2Names,{
    ...buildBd557SiteNames,'physical-estimate':{I:'M',M:'I',T:'E'},'amber-drops':{I:'M'}
  },build9f6SiteOverrides)],
  ['aa4fe554f42e',mappedProfile(buildAa4feNames,{
    ...buildBd557SiteNames,'physical-estimate':{I:'R',M:'I',T:'E'}
  },build9f6SiteOverrides)],
  ['bd557f63090e',mappedProfile(buildBd557Names,buildBd557SiteNames,build9f6SiteOverrides)],
  ['9f6aeea5afea',mappedProfile(build9f6Names,build9f6SiteNames,build9f6SiteOverrides)],
  ['90eec88e5d79',mappedProfile(build90eecNames,{...siteNames,destiny_spear:{r:'c'}})],
  ['c316a79ef396',mappedProfile(c316Names,c316SiteNames)],
  ['00dd2ff6f25e',mappedProfile(clientNames,siteNames)],
  ['722672a1fed8',{code:code=>code,site:probe=>probe,extra:[]}]
]);
function clientProfile(build,source){
  if(clientProfiles.has(build))return clientProfiles.get(build);
  if(source){
    const discovered=discoverClientProfile(source);
    if(discovered)return discovered;
  }
  // An unversioned or retagged bundle may still use an earlier set of bindings.
  if(source)for(const profile of clientProfiles.values()){
    const party=profile.site(probes[0]);
    const player=profile.site(probes.find(site=>site.kind==='player'));
    if(source.includes(party.prefix+party.anchor)&&source.includes(player.prefix+player.anchor))return profile;
  }
  return clientProfiles.get(currentClientBuild);
}
