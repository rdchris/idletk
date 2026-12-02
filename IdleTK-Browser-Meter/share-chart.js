const palette=['#a34b36','#34796c','#a97820','#586d9d','#80547c','#417c94','#927349','#676ca2','#57854a','#ad5d72','#52736a','#8a623e'];
function color(key){let h=0;for(const c of key)h=(31*h+c.charCodeAt(0))>>>0;return palette[h%palette.length]}

function sharePieLabel(focus,total){
  if(!total)return 'No recorded damage';
  return focus?focus.name+' · '+(100*focus.damage/total).toFixed(1)+'%':'Whole party · 100%';
}

// The roster sets the portrait centers while the slices track measured damage.
function partyFacePositions(rows,total,party){
  const positions=new Map();
  if(!total)return positions;
  const slots=party.map(row=>row.name).sort().slice(0,8);
  const count=slots.length,distance=count===1?0:24;
  const largest=count<2?26:Math.min(26,2*distance*Math.sin(Math.PI/count)-2);
  const smallest=Math.min(13,largest*.65);
  const angleAt=turn=>2*Math.PI*turn-Math.PI/2;
  let start=0;
  for(const row of rows){
    if(!(row.damage>0))continue;
    const share=row.damage/total,end=start+share;
    const slot=slots.indexOf(row.name);
    if(slot>=0){
      const turn=(slot+.5)/count,angle=angleAt(turn);
      const position={x:50+distance*Math.cos(angle),y:50+distance*Math.sin(angle),
        size:smallest+(largest-smallest)*Math.sqrt(share)};
      if(count>1&&(turn<start||turn>end)){
        const sliceAngle=angleAt(start+share/2);
        position.fromX=50+34*Math.cos(sliceAngle);
        position.fromY=50+34*Math.sin(sliceAngle);
      }
      positions.set(row.name,position);
    }
    start=end;
  }
  return positions;
}

function drawSharePie(canvas, rows, total, prefix) {
  const ctx=canvas.getContext('2d'),size=canvas.width,center=size/2,radius=size*.472;
  ctx.clearRect(0,0,size,size);
  let angle=-Math.PI/2;
  for(const row of rows){
    if(!(row.damage>0&&total>0))continue;
    const end=angle+2*Math.PI*row.damage/total;
    ctx.beginPath();ctx.moveTo(center,center);ctx.arc(center,center,radius,angle,end);
    ctx.closePath();ctx.fillStyle=color(prefix+row.name);ctx.fill();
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
