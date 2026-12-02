const palette=['#a34b36','#34796c','#a97820','#586d9d','#80547c','#417c94','#927349','#676ca2','#57854a','#ad5d72','#52736a','#8a623e'];
function color(key){let h=0;for(const c of key)h=(31*h+c.charCodeAt(0))>>>0;return palette[h%palette.length]}

function drawShareRing(canvas, rows, total, prefix, focus, externalLabel=false) {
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
  ctx.beginPath();ctx.arc(center,center,radius*.53,0,2*Math.PI);ctx.fillStyle='#f5d9a4';ctx.fill();
  ctx.fillStyle='#46321f';ctx.textAlign='center';ctx.font='bold '+Math.round(size*(externalLabel ? .12 : .09))+'px Georgia';
  const wholeParty=total>0&&!focus&&prefix==='actor';
  ctx.fillText(total&&focus?(100*focus.damage/total).toFixed(1)+'%':wholeParty?'100%':'—',center,center+size*(externalLabel ? .04 : .012));
  if(!externalLabel&&(focus||wholeParty)){
    ctx.font=Math.round(size*.046)+'px sans-serif';ctx.fillText(focus?.name||'Party',center,center+size*.083,radius*.9);
  }
  return event=>{
    const rect=canvas.getBoundingClientRect();
    if(!total||!rect.width||!rect.height)return;
    const x=(event.clientX-rect.left)/rect.width*size-center;
    const y=(event.clientY-rect.top)/rect.height*size-center;
    const distance=Math.hypot(x,y);
    if(distance<radius*.53||distance>radius)return;
    let position=((Math.atan2(y,x)+Math.PI/2+2*Math.PI)%(2*Math.PI))/(2*Math.PI)*total;
    for(const row of rows){position-=row.damage;if(position<0)return row}
  };
}
