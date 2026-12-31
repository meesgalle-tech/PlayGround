(() => {
  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  const $ = (id) => document.getElementById(id);
  const ui = {hud:$('raceHud'),intro:$('introOverlay'),pause:$('pauseOverlay'),finish:$('finishOverlay'),count:$('countdown'),speed:$('speed'),meter:$('speedMeter'),lap:$('lap'),position:$('position'),item:$('itemBox'),itemIcon:$('itemIcon'),itemName:$('itemName'),flash:$('flashMessage')};
  let W=800,H=500,DPR=1,previous=0,mode='menu',soundOn=true,audio=null,flashTimer=0;
  const LAP_LENGTH=9000,LAPS=3,MAX_AHEAD=2500;
  const player={distance:0,lateral:0,speed:0,boost:0,spin:0,drift:0,coins:0};
  const input={left:false,right:false,accelerate:false,brake:false,drift:false};
  const rivals=[
    {name:'Peach',distance:105,lane:-.38,speed:206,baseSpeed:206,color:'#ed6b94',helmet:'#f5d46d',stun:0},
    {name:'Toad',distance:-75,lane:.38,speed:198,baseSpeed:198,color:'#e6e9df',helmet:'#df514c',stun:0},
    {name:'Wario',distance:-230,lane:.05,speed:187,baseSpeed:187,color:'#e6bc42',helmet:'#a9d943',stun:0}
  ];
  const pickupSlots=[650,1710,2870,3980,5180,6470,7760];
  const pickups=pickupSlots.map((d,i)=>({distance:d,lane:i%2?-.48:.48,alive:true,offset:i*.7}));
  const types=[{name:'MUSHROOM',icon:'✦',color:'#e8564a'},{name:'GREEN SHELL',icon:'◉',color:'#42a84b'},{name:'BANANA',icon:'◒',color:'#d6a829'}];
  let heldItem=null;
  const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
  const mod=(n,m)=>((n%m)+m)%m;
  function resize(){const r=canvas.getBoundingClientRect();DPR=Math.min(window.devicePixelRatio||1,2);W=Math.max(1,r.width);H=Math.max(1,r.height);canvas.width=Math.round(W*DPR);canvas.height=Math.round(H*DPR);ctx.setTransform(DPR,0,0,DPR,0,0)}
  window.addEventListener('resize',resize,{passive:true});resize();
  function curveAt(d){return Math.sin(d/2300)*118+Math.sin(d/1060)*37+Math.sin(d/5100)*80}
  function sceneCenter(d,t){return W*.5+(curveAt(player.distance+d)-curveAt(player.distance))*(1-Math.pow(t,.4))*.76}
  function roadWidth(t){return 9+W*.34*Math.pow(t,.82)}
  function project(d){const t=clamp(1-d/MAX_AHEAD,0,1);return {t,y:H*.28+Math.pow(t,1.82)*H*.72,cx:sceneCenter(d,t),rw:roadWidth(t)}}
  function roundedRect(x,y,w,h,r,fill,stroke){ctx.beginPath();ctx.roundRect(x,y,w,h,r);if(fill){ctx.fillStyle=fill;ctx.fill()}if(stroke){ctx.strokeStyle=stroke;ctx.stroke()}}
  function drawBackground(now){
    const sky=ctx.createLinearGradient(0,0,0,H*.62);sky.addColorStop(0,'#83c8c0');sky.addColorStop(.58,'#b4d7b8');sky.addColorStop(1,'#e6d69d');ctx.fillStyle=sky;ctx.fillRect(0,0,W,H);
    const sunX=W*.76,sunY=H*.205,sunR=Math.min(W,H)*.075;const halo=ctx.createRadialGradient(sunX,sunY,1,sunX,sunY,sunR*2.7);halo.addColorStop(0,'#fff5b4a8');halo.addColorStop(1,'#fff1ad00');ctx.fillStyle=halo;ctx.fillRect(sunX-sunR*3,sunY-sunR*3,sunR*6,sunR*6);ctx.fillStyle='#ffe9a4';ctx.beginPath();ctx.arc(sunX,sunY,sunR,0,Math.PI*2);ctx.fill();
    for(let layer=0;layer<3;layer++){const base=H*(.31+layer*.045);ctx.beginPath();ctx.moveTo(0,H*.48);for(let x=0;x<=W+20;x+=20){const n=x/W;const wave=Math.sin(n*9+layer*1.8)*H*(.045+layer*.008)+Math.sin(n*21-layer)*H*.018;ctx.lineTo(x,base+wave)}ctx.lineTo(W,H*.54);ctx.lineTo(0,H*.54);ctx.closePath();ctx.fillStyle=['#7aa69a','#628d78','#50795e'][layer];ctx.fill()}
    const horizon=H*.34;for(let i=0;i<11;i++){const x=mod(i*173-player.distance*.015,W+100)-45,hh=H*(.025+(i%4)*.009);ctx.fillStyle=i%2?'#bbad87':'#d0b988';ctx.fillRect(x,horizon-hh,25+(i%3)*7,hh);ctx.fillStyle='#a97b63';ctx.beginPath();ctx.moveTo(x-3,horizon-hh);ctx.lineTo(x+17,horizon-hh-9);ctx.lineTo(x+42,horizon-hh);ctx.fill()}
  }
  function drawTree(x,y,size,variant=0){if(size<2)return;ctx.save();ctx.translate(x,y);ctx.scale(size,size);ctx.fillStyle='#264b38';ctx.fillRect(-2,-13,4,15);ctx.fillStyle=variant%2?'#2d6d49':'#39784b';for(let j=0;j<3;j++){ctx.beginPath();ctx.moveTo(0,-35+j*9);ctx.lineTo(-14+j*3,-11+j*8);ctx.lineTo(14-j*3,-11+j*8);ctx.closePath();ctx.fill()}ctx.fillStyle='#73a86b';ctx.beginPath();ctx.moveTo(-2,-34);ctx.lineTo(-11,-17);ctx.lineTo(-3,-19);ctx.closePath();ctx.fill();ctx.restore()}
  function drawTrack(now){drawBackground(now);const horizon=H*.28;ctx.fillStyle='#75a968';ctx.fillRect(0,horizon,W,H-horizon);const slices=100,step=MAX_AHEAD/slices;
    for(let i=0;i<slices;i++){const far=MAX_AHEAD-i*step,near=far-step,pf=project(far),pn=project(near),stripe=Math.floor((player.distance+near)/170)%2;ctx.fillStyle=stripe?'#6da15d':'#78ad65';ctx.fillRect(0,pf.y,W,Math.max(1,pn.y-pf.y+1));const wf=pf.rw,wn=pn.rw,cf=pf.cx,cn=pn.cx;
      ctx.fillStyle=stripe?'#e7e1ca':'#d9584b';ctx.beginPath();ctx.moveTo(cf-wf*1.12,pf.y);ctx.lineTo(cf+wf*1.12,pf.y);ctx.lineTo(cn+wn*1.12,pn.y);ctx.lineTo(cn-wn*1.12,pn.y);ctx.closePath();ctx.fill();
      ctx.fillStyle=stripe?'#555c56':'#505751';ctx.beginPath();ctx.moveTo(cf-wf,pf.y);ctx.lineTo(cf+wf,pf.y);ctx.lineTo(cn+wn,pn.y);ctx.lineTo(cn-wn,pn.y);ctx.closePath();ctx.fill();ctx.strokeStyle='#f3efd8';ctx.lineWidth=Math.max(.6,pn.t*2);ctx.beginPath();ctx.moveTo(cf-wf,pf.y);ctx.lineTo(cn-wn,pn.y);ctx.moveTo(cf+wf,pf.y);ctx.lineTo(cn+wn,pn.y);ctx.stroke();
      if(Math.floor((player.distance+near)/110)%2===0){ctx.strokeStyle='#d5d6bd99';ctx.lineWidth=Math.max(.5,pn.t*1.2);ctx.beginPath();ctx.moveTo(cf,pf.y);ctx.lineTo(cn,pn.y);ctx.stroke()}}
    const first=Math.floor(player.distance/230)*230;for(let world=first+230;world<player.distance+MAX_AHEAD;world+=230){const d=world-player.distance;if(d<20)continue;const p=project(d),sz=.12+p.t*1.42;for(const side of [-1,1])drawTree(p.cx+side*(p.rw*1.18+18*p.t),p.y+5*p.t,sz,Math.floor(world/230+side))}
    for(let world=Math.floor(player.distance/53)*53+53;world<player.distance+MAX_AHEAD;world+=53){if(Math.floor(world/53)%3)continue;const d=world-player.distance,p=project(d);ctx.fillStyle='#fff4c9';for(const side of [-1,1]){ctx.beginPath();ctx.arc(p.cx+side*(p.rw*1.18+5*p.t),p.y,Math.max(.7,p.t*1.4),0,Math.PI*2);ctx.fill()}}
  }
  function drawKart(x,y,s,color='#4da63d',hat='#348637',name='Luigi',isPlayer=false,now=0){
    if(s<.09)return;ctx.save();ctx.translate(x,y);ctx.scale(s,s);const lean=isPlayer?player.lateral*.025:0;ctx.rotate(lean);
    // soft shadow
    ctx.fillStyle='#18221b72';ctx.beginPath();ctx.ellipse(0,0,39,12,0,0,Math.PI*2);ctx.fill();
    // tires
    ctx.fillStyle='#20251f';roundedRect(-38,-24,14,25,5,'#20251f','#101510');roundedRect(24,-24,14,25,5,'#20251f','#101510');
    ctx.fillStyle='#bbb9a8';roundedRect(-35,-20,7,16,3,'#bbb9a8');roundedRect(28,-20,7,16,3,'#bbb9a8');
    // rear engine and chassis
    roundedRect(-26,-55,52,55,14,'#2d3430','#151a17');
    roundedRect(-23,-53,46,49,12,color,'#ecf0cf');
    ctx.fillStyle='#ffffff33';ctx.beginPath();ctx.moveTo(-17,-46);ctx.lineTo(17,-46);ctx.lineTo(11,-35);ctx.lineTo(-11,-35);ctx.fill();
    // front grille and lights
    roundedRect(-14,-9,28,8,3,'#27332b');ctx.fillStyle='#fbf1b6';ctx.fillRect(-18,-16,8,5);ctx.fillRect(10,-16,8,5);
    // driver's torso
    ctx.fillStyle=isPlayer?'#3b923e':color;roundedRect(-19,-76,38,28,10,isPlayer?'#438f3e':color,'#172019');
    // arms and gloves
    ctx.fillStyle=isPlayer?'#f0d7b4':'#ead9b9';ctx.beginPath();ctx.arc(-20,-63,7,0,Math.PI*2);ctx.arc(20,-63,7,0,Math.PI*2);ctx.fill();ctx.fillStyle='#f4f3e8';ctx.beginPath();ctx.arc(-20,-62,5,0,Math.PI*2);ctx.arc(20,-62,5,0,Math.PI*2);ctx.fill();
    // face and ears
    ctx.fillStyle='#f1d2ad';ctx.beginPath();ctx.ellipse(0,-84,20,19,0,0,Math.PI*2);ctx.fill();ctx.beginPath();ctx.arc(-18,-83,5,0,Math.PI*2);ctx.arc(18,-83,5,0,Math.PI*2);ctx.fill();
    // nose, eyes and recognizable plush moustache
    ctx.fillStyle='#fff';ctx.beginPath();ctx.ellipse(-7,-88,5,7,0,0,Math.PI*2);ctx.ellipse(7,-88,5,7,0,0,Math.PI*2);ctx.fill();ctx.fillStyle='#24281f';ctx.beginPath();ctx.arc(-6,-87,2,0,Math.PI*2);ctx.arc(6,-87,2,0,Math.PI*2);ctx.fill();
    ctx.fillStyle='#543c31';ctx.beginPath();ctx.ellipse(0,-76,13,5,0,0,Math.PI*2);ctx.fill();ctx.fillStyle='#f1d2ad';ctx.beginPath();ctx.arc(0,-81,5,0,Math.PI*2);ctx.fill();
    // green cap / racer helmet
    ctx.fillStyle=hat;ctx.beginPath();ctx.ellipse(0,-99,20,10,0,Math.PI,Math.PI*2);ctx.fill();ctx.fillStyle=hat;ctx.beginPath();ctx.ellipse(0,-94,22,4,0,0,Math.PI*2);ctx.fill();ctx.fillStyle='#f3f1df';ctx.beginPath();ctx.arc(0,-100,5,0,Math.PI*2);ctx.fill();ctx.fillStyle=hat;ctx.font='700 7px sans-serif';ctx.textAlign='center';ctx.fillText(name==='Luigi'?'L':name[0],0,-98.5);
    // speed glow while boosted
    if(isPlayer&&player.boost>0){ctx.strokeStyle=`rgba(190,255,109,${.35+Math.sin(now/40)*.2})`;ctx.lineWidth=4;ctx.beginPath();ctx.ellipse(0,-22,47,45,0,0,Math.PI*2);ctx.stroke()}
    ctx.restore();
  }
  function drawPickupCrates(now){for(const box of pickups){if(!box.alive)continue;let d=mod(box.distance-player.distance,LAP_LENGTH);if(d>MAX_AHEAD)continue;const p=project(d);const x=p.cx+box.lane*p.rw*.7,s=.25+p.t*.76,sz=20*s;ctx.save();ctx.translate(x,p.y-7*s);ctx.rotate(Math.sin(now/240+box.offset)*.11);ctx.shadowColor='#17211955';ctx.shadowBlur=12*s;ctx.fillStyle='#dce887';ctx.strokeStyle='#f8ffd0';ctx.lineWidth=2*s;ctx.beginPath();ctx.moveTo(0,-sz);ctx.lineTo(sz,0);ctx.lineTo(0,sz);ctx.lineTo(-sz,0);ctx.closePath();ctx.fill();ctx.stroke();ctx.shadowBlur=0;ctx.fillStyle='#578044';ctx.font=`700 ${Math.max(7,15*s)}px sans-serif`;ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText('?',0,0);ctx.restore()}}
  function drawRivals(){const sorted=[...rivals].sort((a,b)=>a.distance-b.distance);for(const rival of sorted){const d=rival.distance-player.distance;if(d<20||d>MAX_AHEAD)continue;const p=project(d),scale=.22+p.t*.9;const x=p.cx+rival.lane*p.rw*.68;drawKart(x,p.y+5*p.t,scale,rival.color,rival.helmet,rival.name,false,0)}}
  function drawSpeedLines(now){if(player.boost<=0&&player.speed<255)return;ctx.save();ctx.globalAlpha=player.boost>0?.23:.1;ctx.strokeStyle='#f7f6d9';ctx.lineWidth=2;for(let i=0;i<8;i++){const x=mod(i*173+now*.9,W),y=H*.35+mod(i*83+now*1.5,H*.55);ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x+(x<W/2?-1:1)*12,y+25);ctx.stroke()}ctx.restore()}
  function drawScene(now){
    drawTrack(now);drawPickupCrates(now);drawRivals();drawSpeedLines(now);
    const near=project(0),scale=clamp(Math.min(W/850,H/510),.63,1.12);let px=near.cx+player.lateral*near.rw*.7;const py=H*.845;
    if(player.spin>0){px+=Math.sin(now/45)*18*scale}
    if(Math.abs(player.lateral)>1.12){ctx.fillStyle='#d8efd1';ctx.font=`500 ${Math.max(11,13*scale)}px ${getComputedStyle(document.body).fontFamily}`;ctx.textAlign='center';ctx.fillText('OFF TRACK',px,H*.73)}
    drawKart(px,py,scale,'#438f3e','#28873f','Luigi',true,now);
    if(mode==='menu'){ctx.save();ctx.globalAlpha=.16;ctx.fillStyle='#d6f1c8';ctx.font=`700 ${Math.max(10,12*scale)}px sans-serif`;ctx.textAlign='center';ctx.fillText('▲',px,py-112*scale);ctx.restore()}
  }
  function drawHUD(){
    const all=[{name:'Luigi',distance:player.distance},...rivals].sort((a,b)=>b.distance-a.distance);const rank=all.findIndex(r=>r.name==='Luigi')+1;const suffix=rank===1?'ST':rank===2?'ND':rank===3?'RD':'TH';ui.position.innerHTML=`${rank}<sup>${suffix}</sup>`;ui.speed.textContent=String(Math.round(player.speed)).padStart(3,'0');ui.meter.style.width=`${clamp(player.speed/290*100,0,100)}%`;ui.lap.textContent=String(Math.min(LAPS,Math.floor(player.distance/LAP_LENGTH)+1));
    if(heldItem){ui.item.classList.add('visible');ui.itemIcon.textContent=heldItem.icon;ui.itemIcon.style.color=heldItem.color;ui.itemName.textContent=heldItem.name}else{ui.itemIcon.textContent='—';ui.itemName.textContent='EMPTY'}
  }
  function announce(text){ui.flash.textContent=text;ui.flash.classList.add('show');clearTimeout(flashTimer);flashTimer=setTimeout(()=>ui.flash.classList.remove('show'),1250)}
  function beep(freq=520,duration=.12,type='sine'){if(!soundOn)return;try{audio=audio||new(window.AudioContext||window.webkitAudioContext)();const osc=audio.createOscillator(),gain=audio.createGain();osc.type=type;osc.frequency.value=freq;gain.gain.setValueAtTime(.055,audio.currentTime);gain.gain.exponentialRampToValueAtTime(.001,audio.currentTime+duration);osc.connect(gain);gain.connect(audio.destination);osc.start();osc.stop(audio.currentTime+duration)}catch(_){}}
  function resetRace(){player.distance=0;player.lateral=0;player.speed=0;player.boost=0;player.spin=0;player.drift=0;heldItem=null;rivals[0].distance=105;rivals[1].distance=-75;rivals[2].distance=-230;rivals[0].speed=206;rivals[1].speed=198;rivals[2].speed=187;rivals.forEach(r=>r.stun=0);pickups.forEach(p=>p.alive=true);ui.finish.hidden=true;ui.pause.hidden=true;ui.intro.hidden=true;ui.hud.classList.add('visible');ui.item.classList.add('visible');mode='countdown';let n=3;ui.count.hidden=false;ui.count.querySelector('span').textContent=n;beep(440,.2);const timer=setInterval(()=>{if(mode!=='countdown'){clearInterval(timer);ui.count.hidden=true;return}n--;if(n===0){ui.count.querySelector('span').textContent='GO!';beep(880,.38,'triangle');setTimeout(()=>{if(mode==='countdown'){ui.count.hidden=true;mode='racing'}},420)}else{ui.count.querySelector('span').textContent=n;beep(440,.2)}if(n<0)clearInterval(timer)},720)}
  function useItem(){if(mode!=='racing'||!heldItem)return;const item=heldItem;heldItem=null;beep(610,.18,'triangle');if(item.name==='MUSHROOM'){player.boost=2.8;announce('MUSHROOM BOOST!')}else if(item.name==='GREEN SHELL'){const target=rivals.filter(r=>r.distance>player.distance&&r.distance-player.distance<1900).sort((a,b)=>a.distance-b.distance)[0];if(target){target.stun=2.3;target.speed*=.42;announce(`${target.name.toUpperCase()} SHELL-SHOCKED!`)}else{player.boost=1.5;announce('SHELL AWAY!')}}else{player.boost=1.1;announce('BANANA BOOST!')}}
  function finishRace(){mode='finished';ui.count.hidden=true;ui.finish.hidden=false;const rank=[{name:'Luigi',distance:player.distance},...rivals].sort((a,b)=>b.distance-a.distance).findIndex(r=>r.name==='Luigi')+1;const suffix=rank===1?'ST':rank===2?'ND':rank===3?'RD':'TH';$('finishPosition').textContent=`${rank}${suffix}`;$('finishTitle').innerHTML=rank===1?'RACE<br>COMPLETE<span class="period">.</span>':'NICE<br>DRIVING<span class="period">.</span>';$('finishMessage').textContent=rank===1?'That’s how you take the long way home.':'The podium’s just around the next corner. Run it back?';beep(rank===1?780:540,.4,'triangle')}
  function update(dt,now){if(mode==='racing'){const target=input.accelerate?280:0;player.speed+=(target-player.speed)*Math.min(1,dt*2.2);if(input.brake)player.speed-=180*dt;if(player.boost>0){player.speed=290;player.boost-=dt}if(player.spin>0)player.spin-=dt;const offTrack=Math.abs(player.lateral)>1.14,steer=(input.left?-1:0)+(input.right?1:0);player.lateral+=steer*dt*(.85+player.speed/280*.35)*(offTrack?.65:1);player.lateral=clamp(player.lateral,-1.55,1.55);if(offTrack)player.speed*=1-dt*.85;player.distance+=Math.max(0,player.speed)*dt*1.55;for(const r of rivals){if(r.stun>0){r.stun-=dt;r.speed=r.baseSpeed*.38}else r.speed=r.baseSpeed+Math.sin(now/1700+r.distance)*7;r.distance+=r.speed*dt*1.55;r.lane+=Math.sin(now/1100+r.distance*.002)*dt*.025;r.lane=clamp(r.lane,-.62,.62)}for(const p of pickups){const lapOffset=mod(p.distance-player.distance,LAP_LENGTH);if(p.alive&&lapOffset<22&&lapOffset>0&&Math.abs(player.lateral-p.lane)<.52){p.alive=false;heldItem=types[Math.floor(Math.random()*types.length)];announce('ITEM PICKUP');beep(720,.12,'triangle')}}for(const p of pickups){if(!p.alive&&mod(p.distance-player.distance,LAP_LENGTH)>100)p.alive=true}if(player.distance>=LAP_LENGTH*LAPS)finishRace()}}
  function frame(now){const dt=Math.min(.033,(now-previous)/1000||0);previous=now;update(dt,now);drawScene(now);drawHUD();requestAnimationFrame(frame)}
  function keyChange(e,down){const k=e.key.toLowerCase();if(['arrowleft','arrowright','arrowup','arrowdown',' ','w','a','s','d','shift','escape','f'].includes(k))e.preventDefault();if(k==='arrowleft'||k==='a')input.left=down;if(k==='arrowright'||k==='d')input.right=down;if(k==='arrowup'||k==='w'||k===' ')input.accelerate=down;if(k==='arrowdown'||k==='s')input.brake=down;if(k==='shift')input.drift=down;if(down&&k==='f')useItem();if(down&&k==='escape'){if(mode==='racing'){mode='paused';ui.pause.hidden=false}else if(mode==='paused'){mode='racing';ui.pause.hidden=true}}}
  window.addEventListener('keydown',e=>keyChange(e,true));window.addEventListener('keyup',e=>keyChange(e,false));window.addEventListener('blur',()=>{input.left=input.right=input.accelerate=input.brake=input.drift=false});
  $('playButton').addEventListener('click',resetRace);$('replayButton').addEventListener('click',resetRace);$('resumeButton').addEventListener('click',()=>{mode='racing';ui.pause.hidden=true});$('soundButton').addEventListener('click',()=>{soundOn=!soundOn;$('soundButton').querySelector('.sound-word').textContent=soundOn?'SOUND ON':'SOUND OFF';$('soundIcon').textContent=soundOn?'♫':'×';if(soundOn)beep()});$('mobileItem').addEventListener('click',useItem);
  document.querySelectorAll('[data-control]').forEach(b=>{const c=b.dataset.control;const set=(v)=>{input[c==='left'?'left':c==='right'?'right':'accelerate']=v};b.addEventListener('pointerdown',e=>{e.preventDefault();b.setPointerCapture(e.pointerId);set(true)});b.addEventListener('pointerup',()=>set(false));b.addEventListener('pointercancel',()=>set(false))});
  ui.intro.hidden=false;drawScene(0);requestAnimationFrame(frame);})();
