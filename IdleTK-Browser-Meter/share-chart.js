const palette=['#a34b36','#34796c','#a97820','#586d9d','#80547c','#417c94','#927349','#676ca2','#57854a','#ad5d72','#52736a','#8a623e'];
const partyPalette=['#40788f','#a35337','#59814b','#a7772e','#875589','#287d70','#a75c7b','#5969a0','#7f783d','#a64e55','#5e757a','#8b674f'];
const sharePieRadius=.472, sharePieStart=-Math.PI/2;
function color(key){let h=0;for(const c of key)h=(31*h+c.charCodeAt(0))>>>0;return palette[h%palette.length]}

function distinctPartyColors(members){
  const names=members.map(member=>member.name).sort();
  return new Map(names.map((name,index)=>[name,partyPalette[index%partyPalette.length]]));
}

function sharePieLabel(focus,total){
  if(!total)return 'No recorded damage';
  return focus?focus.name+' · '+(100*focus.damage/total).toFixed(1)+'%':'Whole party · 100%';
}

function partyFacePositions(rows,total){
  const positions=new Map();
  if(!(total>0))return positions;
  const radius=100*sharePieRadius, gap=2;
  const minFaceRadius=7, maxFaceRadius=11;
  const minModelRadius=19, maxModelRadius=24;
  let start=sharePieStart;
  for(const row of rows){
    if(!(row.damage>0))continue;
    const share=row.damage/total, halfAngle=Math.PI*share;
    const middle=start+halfAngle;
    start+=2*halfAngle;
    // Along the bisector, clearance from a divider grows with distance while
    // clearance from the outer arc shrinks. Their intersection bounds the badge.
    const divider=Math.sin(Math.min(halfAngle,Math.PI/2));
    const room=(share===1?radius:radius*divider/(1+divider))-gap;
    const faceRadius=Math.min(maxFaceRadius,room);
    if(faceRadius<minFaceRadius)continue;
    const centroid=2*radius*Math.sin(halfAngle)/(3*halfAngle);
    function place(badgeRadius){
      const distance=share===1?0:Math.max(centroid,(badgeRadius+gap)/divider);
      return {x:50+distance*Math.cos(middle),y:50+distance*Math.sin(middle),size:2*badgeRadius};
    }
    const position=place(faceRadius);
    if(room>=minModelRadius)position.model=place(Math.min(maxModelRadius,room));
    positions.set(row.name,position);
  }
  return positions;
}

function drawSharePie(canvas, rows, total, prefix) {
  const ctx=canvas.getContext('2d'),size=canvas.width,center=size/2,radius=size*sharePieRadius;
  ctx.clearRect(0,0,size,size);
  let angle=sharePieStart;
  for(const row of rows){
    if(!(row.damage>0&&total>0))continue;
    const end=angle+2*Math.PI*row.damage/total;
    ctx.beginPath();ctx.moveTo(center,center);ctx.arc(center,center,radius,angle,end);
    ctx.closePath();ctx.fillStyle=row.sliceColor??color(prefix+row.name);ctx.fill();
    ctx.strokeStyle='#f1d297';ctx.lineWidth=size*.009;ctx.stroke();angle=end;
  }
  if(!total){
    ctx.beginPath();ctx.arc(center,center,radius,0,2*Math.PI);ctx.fillStyle='#cbbea1';ctx.fill();
  }
  return event=>{
    const rect=canvas.getBoundingClientRect();
    if(!total||!rect.width||!rect.height)return;
    const x=(event.clientX-rect.left)/rect.width*size-center;
    const y=(event.clientY-rect.top)/rect.height*size-center;
    if(Math.hypot(x,y)>radius)return;
    let position=((Math.atan2(y,x)+Math.PI/2+2*Math.PI)%(2*Math.PI))/(2*Math.PI)*total;
    for(const row of rows){position-=row.damage;if(position<0)return row}
  };
}
