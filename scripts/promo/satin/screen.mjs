export async function film({src,pcm,contacts,studio,proof}){
  const samples=new Float32Array(Uint8Array.from(atob(pcm),x=>x.charCodeAt(0)).buffer);
  const art={};
  await Promise.all(Object.entries(src).map(async([name,url])=>{
    const im=new Image();im.src=url;await im.decode();art[name]=im;
  }));
  const canvas=document.createElement("canvas");
  canvas.width=1280;canvas.height=720;
  const c=canvas.getContext("2d",{alpha:false}),tau=Math.PI*2;
  const clamp=x=>Math.max(0,Math.min(1,x)),ease=x=>(x=clamp(x),x*x*(3-2*x));
  const mint="#7cf9da";
  function dot(x,y,r,color){
    c.beginPath();c.arc(x,y,r,0,tau);c.fillStyle=color;c.fill();
  }
  function plate(id,x,y,w,alpha=1,h=w*art[id].height/art[id].width){
    if(alpha<=0)return;
    c.save();c.globalAlpha=alpha;
    c.beginPath();c.roundRect(x,y,w,h,22);
    c.shadowColor="#000b";c.shadowBlur=35;c.shadowOffsetY=16;c.fillStyle="#13242f";c.fill();
    c.shadowColor="transparent";c.clip();c.drawImage(art[id],x,y,w,h);
    c.lineWidth=2;c.strokeStyle="#befff939";c.stroke();c.restore();
  }
  const backdrop=c.createRadialGradient(640,280,0,640,330,770);
  backdrop.addColorStop(0,"#132d34");backdrop.addColorStop(.55,"#09151e");backdrop.addColorStop(1,"#03060c");
  // Fixed material coordinates. Light falls across a fine, satin graphite surface.
  const skin=document.createElement("canvas");skin.width=1280;skin.height=720;
  const sc=skin.getContext("2d"),pixels=sc.createImageData(1280,720);
  let seed=61;
  const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296-.5);
  for(let y=0;y<720;y++){
    let grain=0;
    for(let x=0;x<1280;x++){
      grain=.88*grain+random();
      const i=4*(y*1280+x),u=x/1280,v=y/720;
      const sheen=13*Math.exp(-7*((u-.14)**2+(v-.05)**2))+9*Math.exp(-16*((u-.91)**2+(v-.66)**2));
      const value=12+sheen+grain*1.3+random()*2;
      pixels.data.set([value,value+4+sheen*.18,value+8+sheen*.34,255],i);
    }
  }
  sc.putImageData(pixels,0,0);window.skin=skin;
  window.paint=frame=>{
    const t=frame/60,dt=(frame-240)/60,b=dt*2;
    c.globalAlpha=1;c.fillStyle=backdrop;c.fillRect(0,0,1280,720);
    c.drawImage(skin,0,0);
    if(frame<344){
      c.drawImage(art["v"+frame],0,0,1280,720);
      if(frame>=240&&frame<252){
        const age=(frame-240)/12;
        c.save();c.translate(...contacts[frame]);c.globalAlpha=1-age;
        c.shadowBlur=8;c.shadowColor=mint;
        dot(0,0,4*(1-age)+1,"#fff");
        for(const a of [-2.8,-2.4,-.76,-.15,.58]){
          c.save();c.rotate(a);
          c.beginPath();c.moveTo(4+age*44,0);c.lineTo(14+age*49,0);
          c.lineWidth=1.6;c.strokeStyle="#fff3cb";c.stroke();c.restore();
        }
        c.restore();
      }
    }
    if(frame<303)return canvas.toDataURL("image/jpeg",.95).split(",")[1];
    const ramp=(lo,hi)=>ease((frame-lo)/(hi-lo));
    const scene=[["sound",349,405,648],["session",717,780,1050],["mix",1137,1200,1470],
                 ["master",1557,1620,1890],["dj",1977,2040,2310]]
                 .find(([id,start,,end])=>(!proof||id==="sound")&&frame>=start-8&&frame<=end+63);
    if(scene){
      const [name,start,action,end]=scene;
      const enter=ramp(start-8,start+13), leave=ramp(end+36,end+63);
      const opacity=ramp(start,start+31)*(1-ramp(end+16,end+60));
      const focus=ramp(action-25,action)*(1-ramp(end+9,end+42));
      const phase=.398*ramp(start+2,action)+.204*ramp(action,end)+.398*ramp(end,end+42);
      const rim=t=>{
        // Equal arc distance along the four fillets, beginning at bottom centre.
        const radius=30,corner=Math.PI*radius/2,span=1020,side=438;
        let u=((t+1)%1)*(2*span+2*side+4*corner);
        let x=640,y=558,angle=Math.PI;
        for(const length of [span/2,side,span,side,span/2]){
          const run=Math.min(u,length);
          x+=run*Math.cos(angle);y+=run*Math.sin(angle);u-=run;
          if(u<=0)break;
          const turn=Math.min(corner,u)/radius;
          x+=radius*(Math.sin(angle+turn)-Math.sin(angle));
          y-=radius*(Math.cos(angle+turn)-Math.cos(angle));
          u-=corner;angle+=turn;
          if(u<=0)break;
        }
        return [x,y];
      };
      const [x,y]=rim(phase);
      if(opacity<1)window.route(c,samples,frame,{x,y,weight:enter*(1-leave),rest:opacity});
      c.save();c.globalAlpha=opacity;
      c.beginPath();c.roundRect(100,60,1080,498,30);
      c.shadowColor="#02080bd9";c.shadowBlur=38;c.fillStyle="#10202b";c.fill();
      c.shadowColor="transparent";c.clip();
      c.globalAlpha=opacity*(1-.72*focus);
      c.filter="blur("+(7*(1-opacity)+4*focus)+"px)";
      const top=name==="session"?288:0;
      c.drawImage(art[name],0,top,1280,590,100,60,1080,498);
      c.restore();
      const f=focus*opacity;
      c.save();c.globalAlpha=f;
      c.filter=focus===1?"none":"blur("+((1-focus)*6)+"px)";
      if(name==="sound")plate("s"+Math.round(clamp((b-6)/5)*50),130,147,1020,f);
      if(name==="session"){
        const hits=[0,.5,1,1.5,1.5,2,2.5,3,3.5];
        plate("r"+hits.filter(n=>b>=20+n).length,120,222,1040,f,174);
        c.fillStyle="#dcfffa";c.fillRect(158+1000*clamp(((b>=24?b-24:b-20))/4),213,2,192);
      }
      if(name==="mix"){
        const im=art["m"+Math.round(clamp((b-37)/4)*40)];
        c.beginPath();c.roundRect(349,92,582,434,18);c.clip();
        c.drawImage(im,0,0,im.width,84,349,92,582,64);
        c.drawImage(im,0,im.height-484,im.width,484,349,156,582,370);
      }
      if(name==="master"){
        const done=ease((b-49.2)/.95);
        plate("target",228,161,824,f*(1-done));
        for(let j=0;j<2;j++){
          const x=164+480*j;
          c.save();c.globalAlpha=f*done*(j?ease((b-49.68)/.98):1);
          c.beginPath();c.roundRect(x,198,470,222,18);c.clip();
          c.drawImage(art.stats,j*1239,0,534,252,x,198,470,222);c.restore();
        }
      }
      if(name==="dj"){
        const i=Math.round(clamp((b-60)/9)*108);
        c.save();c.beginPath();c.roundRect(145,117,990,255,18);c.clip();
        c.drawImage(art["j"+(2*Math.round(i/2))],145,117,990,295);c.restore();
        const im=art["w"+i];
        c.drawImage(im,(im.width-1780)/2,0,1780,im.height,145,388,990,112);
      }
      c.restore();
      c.save();c.globalAlpha=opacity;c.beginPath();c.roundRect(100,60,1080,498,30);
      c.strokeStyle="#cafffa66";c.lineWidth=1.45;c.stroke();
      c.shadowColor=mint;c.shadowBlur=7;
      for(let j=64;j>0;j--){
        c.globalAlpha=opacity*(1-j/65)**2*(1-.35*focus);
        c.strokeStyle=mint;c.lineWidth=2.1;c.beginPath();c.moveTo(...rim(phase-j/480));
        c.lineTo(...rim(phase-(j-1)/480));c.stroke();
      }
      c.globalAlpha=opacity;c.shadowBlur=12;dot(x,y,4,"#edffff");c.restore();
    }else if(frame<2490)window.route(c,samples,frame);
    if(frame>=2490){
      const nearest=name=>{
        const rows=studio[name];
        const nearest=rows.reduce((a,r)=>Math.abs(a[0]-b)<Math.abs(r[0]-b)?a:r);
        return art[nearest[1]];
      };
      c.save();c.globalAlpha=ramp(2490,2580);
      c.drawImage(nearest("arrange"),0,0,1280,350,0,0,1280,350);
      c.drawImage(nearest("mix"),0,73,1280,370,0,350,1280,370);
      c.restore();
    }
    if(frame>=2360&&frame<2580){
      const f=ramp(2360,2420)*(1-ramp(2515,2580));
      c.save();c.globalAlpha=f;
      const clean=c.createRadialGradient(640,360,140,640,360,680);
      clean.addColorStop(0,"#030d15");clean.addColorStop(.58,"#020a12fa");clean.addColorStop(1,"#050c137a");
      c.fillStyle=clean;c.fillRect(0,0,1280,720);
      c.drawImage(art.logo,342,215,596,596*108/513);
      c.fillStyle="#effcff";c.font="600 48px Arial";c.textAlign="center";
      c.fillText("Produce it. Mix it. Master it. Play it.",640,413);
      c.fillStyle=mint;c.fillText("Your way.",640,480);
      c.restore();
    }
    return canvas.toDataURL("image/jpeg",.947).split(",")[1];
  };
}
