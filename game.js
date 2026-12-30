(() => {
  'use strict';
  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  const radar = document.getElementById('radar');
  const rctx = radar.getContext('2d');
  const $ = (id) => document.getElementById(id);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const rand = (a, b) => a + Math.random() * (b - a);
  let W = 0, H = 0, DPR = 1, started = false, paused = false, finished = false;
  let time = 0, clock = 0, last = performance.now(), possession = 54, toastTimer = 0, flashTimer = 0;
  let homeScore = 0, awayScore = 0, cameraShake = 0, crowdTime = 0;
  const keys = Object.create(null);
  const input = { x: 0, z: 0, sprint: false };
  const pitch = { left: -18, right: 18, back: -36, goal: 50 };
  const player = { x: 0, y: 0, z: -22, vx: 0, vz: 0, facing: 0, stamina: 100, anim: 0, color: '#c8ff3d', team: 'home', number: 9, hasBall: true };
  const teammates = [
    { x: -8, z: -10, vx: 0, vz: 0, color: '#d8ff75', team: 'home', number: 7, phase: 0.7 },
    { x: 8, z: -4, vx: 0, vz: 0, color: '#d8ff75', team: 'home', number: 11, phase: 1.8 },
    { x: -10, z: 14, vx: 0, vz: 0, color: '#d8ff75', team: 'home', number: 6, phase: 2.7 },
    { x: 9, z: 25, vx: 0, vz: 0, color: '#d8ff75', team: 'home', number: 10, phase: 3.4 },
  ];
  const opponents = [
    { x: -5, z: 2, vx: 0, vz: 0, color: '#e94948', team: 'away', number: 4, phase: 0.3 },
    { x: 5, z: 10, vx: 0, vz: 0, color: '#e94948', team: 'away', number: 5, phase: 1.6 },
    { x: -3, z: 25, vx: 0, vz: 0, color: '#e94948', team: 'away', number: 2, phase: 2.9 },
    { x: 3, z: 43, vx: 0, vz: 0, color: '#f2f0e8', team: 'away', number: 1, phase: 4.2, keeper: true },
  ];
  const ball = { x: 0, y: .28, z: -21, vx: 0, vy: 0, vz: 0, rolling: true, owner: player };
  const camera = { x: 0, y: 8, z: -33, shake: 0 };
  let joyActive = false, joyCenter = { x: 0, y: 0 }, joyPointer = null;

  function resize() {
    DPR = Math.min(window.devicePixelRatio || 1, 2);
    W = window.innerWidth;
    H = window.innerHeight;
    canvas.width = Math.round(W * DPR); canvas.height = Math.round(H * DPR);
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  }
  window.addEventListener('resize', resize); resize();
  function norm3(v) { const m = Math.hypot(v.x, v.y, v.z) || 1; return { x: v.x / m, y: v.y / m, z: v.z / m }; }
  let camBasis = null;
  function updateCamera(dt) {
    const desired = { x: player.x * .72, y: 8.3, z: player.z - 10.5 };
    camera.x = lerp(camera.x, desired.x, 1 - Math.exp(-dt * 3.8));
    camera.y = lerp(camera.y, desired.y, 1 - Math.exp(-dt * 2.5));
    camera.z = lerp(camera.z, desired.z, 1 - Math.exp(-dt * 3.8));
    const target = { x: player.x * .35, y: 0.8, z: player.z + 7.3 };
    const forward = norm3({ x: target.x - camera.x, y: target.y - camera.y, z: target.z - camera.z });
    const right = norm3({ x: forward.z, y: 0, z: -forward.x });
    const up = norm3({ x: right.y * forward.z - right.z * forward.y, y: right.z * forward.x - right.x * forward.z, z: right.x * forward.y - right.y * forward.x });
    camBasis = { forward, right, up };
  }
  function project(p) {
    const dx = p.x - camera.x, dy = p.y - camera.y, dz = p.z - camera.z;
    const b = camBasis;
    const depth = dx * b.forward.x + dy * b.forward.y + dz * b.forward.z;
    if (depth < .28) return null;
    const focal = Math.min(W, H) * .83;
    const scale = focal / depth;
    return { x: W * .5 + (dx * b.right.x + dy * b.right.y + dz * b.right.z) * scale, y: H * .49 - (dx * b.up.x + dy * b.up.y + dz * b.up.z) * scale, scale, depth };
  }
  function pathWorld(points, close = false) {
    const ps = points.map(project); if (ps.some(p => !p)) return false;
    ctx.beginPath(); ctx.moveTo(ps[0].x, ps[0].y); for (let i = 1; i < ps.length; i++) ctx.lineTo(ps[i].x, ps[i].y); if (close) ctx.closePath(); return true;
  }
  function lineWorld(a, b, color, width = 1, alpha = 1) {
    const p = project(a), q = project(b); if (!p || !q) return;
    ctx.globalAlpha = alpha; ctx.strokeStyle = color; ctx.lineWidth = Math.max(.55, width * (p.scale + q.scale) / 2); ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(q.x, q.y); ctx.stroke(); ctx.globalAlpha = 1;
  }
  function drawStadium() {
    const horizon = H * .18;
    const grad = ctx.createLinearGradient(0, 0, 0, H * .56); grad.addColorStop(0, '#071713'); grad.addColorStop(.55, '#102f25'); grad.addColorStop(1, '#285a3c');
    ctx.fillStyle = grad; ctx.fillRect(0, 0, W, H);
    // Far stands behind the pitch, built as curved tiers and a lively crowd.
    const standTop = horizon + H * .015;
    const standGrad = ctx.createLinearGradient(0, standTop, 0, H * .43); standGrad.addColorStop(0, '#152921'); standGrad.addColorStop(.35, '#314139'); standGrad.addColorStop(1, '#182821');
    ctx.fillStyle = standGrad; ctx.beginPath(); ctx.moveTo(-W * .15, standTop + 22); ctx.quadraticCurveTo(W * .5, standTop - H * .06, W * 1.15, standTop + 22); ctx.lineTo(W * 1.12, H * .44); ctx.quadraticCurveTo(W * .5, H * .34, -W * .12, H * .44); ctx.closePath(); ctx.fill();
    for (let tier = 0; tier < 7; tier++) {
      let yy = standTop + 26 + tier * H * .033;
      ctx.strokeStyle = tier % 2 ? '#82908720' : '#c1c9bd16'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(-W * .08, yy + H * .018); ctx.quadraticCurveTo(W * .5, yy - H * .04, W * 1.08, yy + H * .018); ctx.stroke();
      ctx.fillStyle = tier % 2 ? '#101d18a8' : '#c5d0c125'; ctx.fillRect(0, yy, W, 2);
    }
    let seed = 134; const random = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
    const crowdColors = ['#d4d7c8', '#8ba79a', '#b5c3b9', '#637f74', '#c4aa7a', '#eee9d9', '#91a5a0'];
    for (let i = 0; i < Math.min(1150, W * .85); i++) {
      const x = random() * W, y = standTop + 25 + random() * H * .2;
      ctx.globalAlpha = .23 + random() * .52; ctx.fillStyle = crowdColors[(random() * crowdColors.length) | 0];
      const r = 1 + random() * (W < 600 ? .8 : 1.6); ctx.fillRect(x, y, r, r * 1.7);
    }
    ctx.globalAlpha = 1;
    // floodlights and haze glow
    for (let side = 0; side < 2; side++) {
      const x = side ? W * .9 : W * .1, y = H * .1;
      const glow = ctx.createRadialGradient(x, y, 2, x, y, W * .14); glow.addColorStop(0, '#f4ffe38c'); glow.addColorStop(1, '#c6ff3d00'); ctx.fillStyle = glow; ctx.fillRect(x - W * .14, y - W * .14, W * .28, W * .28);
      ctx.fillStyle = '#fffde4'; for (let k = -2; k <= 2; k++) { ctx.beginPath(); ctx.arc(x + k * 8, y, 2, 0, Math.PI * 2); ctx.fill(); }
    }
    const haze = ctx.createLinearGradient(0, H * .24, 0, H * .49); haze.addColorStop(0, '#cbf1d000'); haze.addColorStop(1, '#b8e3b50b'); ctx.fillStyle = haze; ctx.fillRect(0, H * .2, W, H * .3);
  }
  function drawGoal(z, facing = 1) {
    const half = 3.8, height = 2.35, depth = 2.8;
    const backZ = z + facing * depth;
    const corners = [
      [-half, 0, z], [half, 0, z], [-half, height, z], [half, height, z],
      [-half, 0, backZ], [half, 0, backZ], [-half, height, backZ], [half, height, backZ]
    ];
    const pts = corners.map(([x,y,d]) => project({x, y, z:d}));
    if (pts.some(p => !p)) return;

    // Subtle net volume.  Depth is visible without visually flipping the frame.
    ctx.save();
    ctx.fillStyle = '#eaf2df18';
    ctx.beginPath();
    ctx.moveTo(pts[2].x, pts[2].y);
    ctx.lineTo(pts[3].x, pts[3].y);
    ctx.lineTo(pts[7].x, pts[7].y);
    ctx.lineTo(pts[6].x, pts[6].y);
    ctx.closePath();
    ctx.fill();

    // Horizontal and vertical net lines, clipped to the goal mouth and back plane.
    ctx.beginPath();
    for (let row = 0; row <= 7; row++) {
      const t = row / 7;
      const y = lerp(0, height, t);
      for (const side of [-1, 1]) {
        const front = project({x: -half * side, y, z});
        const back = project({x: -half * side, y, z:backZ});
        if (front && back) { ctx.moveTo(front.x, front.y); ctx.lineTo(back.x, back.y); }
      }
    }
    for (let col = 0; col <= 10; col++) {
      const t = col / 10;
      const x = lerp(-half, half, t);
      const topFront = project({x, y:height, z});
      const topBack = project({x, y:height, z:backZ});
      const bottomFront = project({x, y:0, z});
      const bottomBack = project({x, y:0, z:backZ});
      if (topFront && topBack) { ctx.moveTo(topFront.x, topFront.y); ctx.lineTo(topBack.x, topBack.y); }
      if (bottomFront && bottomBack) { ctx.moveTo(bottomFront.x, bottomFront.y); ctx.lineTo(bottomBack.x, bottomBack.y); }
    }
    ctx.strokeStyle = '#eef5e785';
    ctx.lineWidth = 0.75;
    ctx.stroke();

    // Transverse net mesh gives the goal an actual mesh appearance.
    ctx.beginPath();
    for (let i = 0; i <= 12; i++) {
      const t = i / 12;
      const xFront = lerp(-half, half, t);
      const xBack = lerp(-half, half, t);
      const frontTop = project({x:xFront, y:height, z});
      const backBottom = project({x:xBack, y:0, z:backZ});
      if (frontTop && backBottom) { ctx.moveTo(frontTop.x, frontTop.y); ctx.lineTo(backBottom.x, backBottom.y); }
    }
    ctx.strokeStyle = '#eef5e744';
    ctx.lineWidth = 0.55;
    ctx.stroke();

    // Solid white goal frame, drawn last so it is always crisp and upright.
    ctx.strokeStyle = '#f7f8ef';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    [[2,3],[0,2],[1,3],[0,1],[2,6],[3,7],[6,7],[4,6],[5,7]].forEach(([a,b]) => {
      ctx.moveTo(pts[a].x, pts[a].y);
      ctx.lineTo(pts[b].x, pts[b].y);
    });
    ctx.stroke();
    ctx.restore();
  }
  function drawPitch() {
    const corners = [{x:pitch.left,y:0,z:pitch.back},{x:pitch.right,y:0,z:pitch.back},{x:pitch.right,y:0,z:pitch.goal},{x:pitch.left,y:0,z:pitch.goal}];
    if (pathWorld(corners,true)) { const g=ctx.createLinearGradient(0,H*.3,0,H);g.addColorStop(0,'#42764b');g.addColorStop(.28,'#347245');g.addColorStop(1,'#225f37');ctx.fillStyle=g;ctx.fill(); }
    // Broad mown stripes add scale and depth.
    for(let i=0;i<9;i++){let z=pitch.back+(pitch.goal-pitch.back)*i/9,z2=pitch.back+(pitch.goal-pitch.back)*(i+1)/9;if(i%2===0&&pathWorld([{x:pitch.left,y:0,z},{x:pitch.right,y:0,z},{x:pitch.right,y:0,z:z2},{x:pitch.left,y:0,z:z2}],true)){ctx.fillStyle='#b9e46d08';ctx.fill();}}
    ctx.lineCap='round';
    const line='#f2f5e1b5';
    lineWorld({x:-18,y:.04,z:-36},{x:18,y:.04,z:-36},line,.14,.7);lineWorld({x:-18,y:.04,z:50},{x:18,y:.04,z:50},line,.14,.8);lineWorld({x:-18,y:.04,z:-36},{x:-18,y:.04,z:50},line,.14,.8);lineWorld({x:18,y:.04,z:-36},{x:18,y:.04,z:50},line,.14,.8);
    lineWorld({x:-18,y:.04,z:7},{x:18,y:.04,z:7},line,.12,.65);
    // center circle
    const circle=[];for(let i=0;i<=56;i++){let a=i/56*Math.PI*2;circle.push({x:Math.cos(a)*7,y:.04,z:7+Math.sin(a)*7});}for(let i=1;i<circle.length;i++)lineWorld(circle[i-1],circle[i],line,.12,.55);
    const box=(x1,x2,z1,z2)=>{lineWorld({x:x1,y:.04,z:z1},{x:x2,y:.04,z:z1},line,.12,.75);lineWorld({x:x2,y:.04,z:z1},{x:x2,y:.04,z:z2},line,.12,.75);lineWorld({x:x2,y:.04,z:z2},{x:x1,y:.04,z:z2},line,.12,.75);lineWorld({x:x1,y:.04,z:z2},{x:x1,y:.04,z:z1},line,.12,.75);};
    box(-9,9,38,50);box(-15,15,28,50);box(-9,9,-36,-24);box(-15,15,-36,-14);
    const spot=project({x:0,y:.05,z:41});if(spot){ctx.fillStyle='#f0f3db';ctx.beginPath();ctx.arc(spot.x,spot.y,Math.max(1.2,spot.scale*.09),0,Math.PI*2);ctx.fill();}
    drawGoal(50,1);drawGoal(-36,-1);
    // Touchline sponsor ribbons
    for(const side of [-1,1]){
      const p1=project({x:side*18.6,y:.15,z:-24}),p2=project({x:side*18.6,y:.15,z:42});if(p1&&p2){ctx.strokeStyle='#d5f48055';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(p1.x,p1.y);ctx.lineTo(p2.x,p2.y);ctx.stroke();}
    }
  }
  function drawShadow(x,z,rx=.42,ry=.19,alpha=.27) { const p=project({x,y:.04,z});if(!p)return;ctx.fillStyle=`rgba(0,0,0,${alpha})`;ctx.beginPath();ctx.ellipse(p.x,p.y,Math.max(1,rx*p.scale),Math.max(.7,ry*p.scale),0,0,Math.PI*2);ctx.fill(); }
  function stroke3(a,b,color,width,cap='round'){const p=project(a),q=project(b);if(!p||!q)return;ctx.strokeStyle=color;ctx.lineWidth=Math.max(.7,width*(p.scale+q.scale)/2);ctx.lineCap=cap;ctx.beginPath();ctx.moveTo(p.x,p.y);ctx.lineTo(q.x,q.y);ctx.stroke();}
  function drawPlayer(obj, isControlled=false) {
    const bob=Math.sin(obj.anim||time*5)*.045, x=obj.x,z=obj.z, run=obj.anim||time*4;
    drawShadow(x,z,isControlled?.53:.43,.21,.3);
    const torso={x,y:1.04+bob,z},neck={x,y:1.57+bob,z},head={x,y:1.78+bob,z};
    const px=project(torso), ph=project(head), pf=project({x,y:0,z});if(!px||!ph||!pf)return;
    const scale=px.scale;
    if(isControlled){ctx.fillStyle='#c8ff3d';ctx.globalAlpha=.88;ctx.beginPath();ctx.ellipse(pf.x,pf.y-4*scale,Math.max(3,scale*.18),Math.max(2,scale*.07),0,0,Math.PI*2);ctx.fill();ctx.globalAlpha=1;}
    // Facing direction and alternating stride
    const fx=Math.sin(obj.facing||0),fz=Math.cos(obj.facing||0),sx=fz,sz=-fx;
    const stride=Math.sin(run*1.6)*.24, lift=Math.max(0,Math.cos(run*1.6))*.09;
    const shoulder={x:x+sx*.2,y:1.43+bob,z:z+sz*.2}, hip={x,y:.86+bob,z};
    // legs
    const lFoot={x:x-sx*.14+fx*stride,y:.12+lift,z:z-sz*.14+fz*stride},rFoot={x:x+sx*.14-fx*stride,y:.12+Math.max(0,Math.cos(run*1.6+Math.PI))*.09,z:z+sz*.14-fz*stride};
    const lKnee={x:lerp(x-sx*.1,lFoot.x,.5),y:.52+bob,z:lerp(z-sz*.1,lFoot.z,.5)},rKnee={x:lerp(x+sx*.1,rFoot.x,.5),y:.52+bob,z:lerp(z+sz*.1,rFoot.z,.5)};
    stroke3(hip,lKnee,'#18241e',.27);stroke3(lKnee,lFoot,'#d7ded6',.22);stroke3(hip,rKnee,'#18241e',.27);stroke3(rKnee,rFoot,'#d7ded6',.22);
    stroke3(lFoot,{x:lFoot.x+fx*.13,y:.1,z:lFoot.z+fz*.13},'#111914',.29);stroke3(rFoot,{x:rFoot.x+fx*.13,y:.1,z:rFoot.z+fz*.13},'#111914',.29);
    // shorts and body
    const shorts={x,y:.83+bob,z};stroke3(shorts,hip,'#17251e',.43);
    const leftArm={x:x-sx*.38,y:1.14+bob,z:z-sz*.38},rightArm={x:x+sx*.38,y:1.14+bob,z:z+sz*.38};
    const swing=Math.sin(run*1.6+Math.PI)*.15;
    stroke3(shoulder,{x:leftArm.x+fx*swing,y:leftArm.y,z:leftArm.z+fz*swing},obj.skin||'#a96f4a',.19);
    stroke3(shoulder,{x:rightArm.x-fx*swing,y:rightArm.y,z:rightArm.z-fz*swing},obj.skin||'#a96f4a',.19);
    stroke3({x:x-sx*.2,y:1.07+bob,z:z-sz*.2},{x:x+sx*.2,y:1.07+bob,z:z+sz*.2},obj.color,.57);
    stroke3({x:x-sx*.2,y:1.4+bob,z:z-sz*.2},{x:x+sx*.2,y:1.4+bob,z:z+sz*.2},obj.color,.56);
    // jersey shoulder/sleeves
    stroke3({x:x-sx*.2,y:1.4+bob,z:z-sz*.2},leftArm,obj.color,.22);stroke3({x:x+sx*.2,y:1.4+bob,z:z+sz*.2},rightArm,obj.color,.22);
    // head and hair cap
    ctx.fillStyle=obj.skin||'#b47c58';ctx.beginPath();ctx.arc(ph.x,ph.y,Math.max(1.5,scale*.15),0,Math.PI*2);ctx.fill();
    ctx.fillStyle='#20231f';ctx.beginPath();ctx.arc(ph.x,ph.y-scale*.035,Math.max(1.4,scale*.155),Math.PI,Math.PI*2);ctx.fill();
    if(isControlled){ctx.fillStyle='#fff';ctx.font=`800 ${Math.max(7,scale*.15)}px DM Sans`;ctx.textAlign='center';ctx.fillText('9',px.x,px.y+scale*.17);}
    if(obj.keeper){ctx.fillStyle='#f1f3eb';ctx.font=`800 ${Math.max(6,scale*.12)}px DM Sans`;ctx.textAlign='center';ctx.fillText('1',px.x,px.y+scale*.17);}
  }
  function drawBall() {
    const p=project({x:ball.x,y:ball.y,z:ball.z}), ground=project({x:ball.x,y:0,z:ball.z}); if(!p||!ground)return;
    ctx.fillStyle='#050c08a8';ctx.beginPath();ctx.ellipse(ground.x,ground.y,Math.max(2,p.scale*.18),Math.max(1, p.scale*.07),0,0,Math.PI*2);ctx.fill();
    const r=Math.max(2.2,p.scale*.145);ctx.fillStyle='#f2f3e8';ctx.beginPath();ctx.arc(p.x,p.y,r,0,Math.PI*2);ctx.fill();ctx.strokeStyle='#1b2822';ctx.lineWidth=Math.max(.6,r*.12);ctx.stroke();
    ctx.fillStyle='#26332c';for(let i=0;i<5;i++){let a=i/5*Math.PI*2+time*ball.vz*.025;ctx.beginPath();ctx.arc(p.x+Math.cos(a)*r*.52,p.y+Math.sin(a)*r*.52,r*.2,0,Math.PI*2);ctx.fill();}
    if(ball.owner===player){ctx.strokeStyle='#c8ff3d88';ctx.lineWidth=1;ctx.beginPath();ctx.arc(p.x,p.y,r+3+Math.sin(time*8)*1.5,0,Math.PI*2);ctx.stroke();}
  }
  function drawAtmosphere() { // subtle floating pitch-light motes and lower depth fade
    const g=ctx.createLinearGradient(0,H*.72,0,H);g.addColorStop(0,'#102b1b00');g.addColorStop(1,'#06130e38');ctx.fillStyle=g;ctx.fillRect(0,H*.7,W,H*.3);
  }
  function render() {
    ctx.clearRect(0,0,W,H);drawStadium();updateCamera(1/60);drawPitch();
    const everyone=[...teammates,...opponents,player].sort((a,b)=>a.z-b.z);
    for(const p of everyone)drawPlayer(p,p===player);
    drawBall();drawAtmosphere();drawRadar();updateTag();
  }
  function drawRadar(){
    const w=radar.width,h=radar.height; rctx.clearRect(0,0,w,h);rctx.fillStyle='#0f3524';rctx.fillRect(0,0,w,h);
    rctx.strokeStyle='#deebd566';rctx.lineWidth=1;rctx.strokeRect(9,8,w-18,h-16);rctx.beginPath();rctx.moveTo(9,h/2);rctx.lineTo(w-9,h/2);rctx.stroke();rctx.beginPath();rctx.arc(w/2,h/2,18,0,Math.PI*2);rctx.stroke();
    const dot=(o,c)=>{const x=9+(o.x+18)/36*(w-18),y=h-8-(o.z+36)/86*(h-16);rctx.fillStyle=c;rctx.beginPath();rctx.arc(x,y,o===player?3.5:2.7,0,Math.PI*2);rctx.fill();if(o===player){rctx.strokeStyle='#d7ff70';rctx.lineWidth=1;rctx.beginPath();rctx.arc(x,y,6,0,Math.PI*2);rctx.stroke();}};
    teammates.forEach(o=>dot(o,'#ddff8b'));opponents.forEach(o=>dot(o,o.keeper?'#f1f1e8':'#fa5f5a'));dot(player,'#c8ff3d');
    const bx=9+(ball.x+18)/36*(w-18),by=h-8-(ball.z+36)/86*(h-16);rctx.fillStyle='#fff';rctx.beginPath();rctx.arc(bx,by,2,0,Math.PI*2);rctx.fill();
  }
  function updateTag(){const p=project({x:player.x,y:2.25,z:player.z});const tag=$('playerTag');if(p){tag.style.left=`${p.x/W*100}%`;tag.style.top=`${p.y/H*100}%`;tag.classList.add('on');}else tag.classList.remove('on');}
  function setToast(text){const t=$('toast');t.textContent=text;t.classList.add('show');toastTimer=1.35;}
  function goal(home){if(home){homeScore++;$('homeScore').textContent=homeScore;}else{awayScore++;$('awayScore').textContent=awayScore;}cameraShake=.55;setToast(home?'GOOOAL!':'THEY SCORE!');kickoffFlash();resetPositions();}
  function kickoffFlash(){const f=$('kickoffFlash');f.classList.add('show');flashTimer=.7;}
  function resetPositions(){player.x=0;player.z=-22;player.facing=0;player.vx=player.vz=0;player.hasBall=true;ball.owner=player;ball.x=player.x;ball.z=player.z+1;ball.y=.28;ball.vx=ball.vy=ball.vz=0;teammates.forEach((p,i)=>{p.x=[-8,8,-10,9][i];p.z=[-10,-4,14,25][i];});opponents.forEach((p,i)=>{p.x=[-5,5,-3,3][i];p.z=[2,10,25,43][i];});}
  function nearestTeammate(){return teammates.slice().sort((a,b)=>Math.hypot(a.x-player.x,a.z-player.z)-Math.hypot(b.x-player.x,b.z-player.z))[0];}
  function kick(kind){if(!started||paused||finished)return;
    if(kind==='shoot'){
      if(ball.owner!==player && Math.hypot(ball.x-player.x,ball.z-player.z)>1.65){setToast('GET TO THE BALL');return;}
      if(ball.owner&&ball.owner!==player)ball.owner.hasBall=false;
      ball.owner=null;player.hasBall=false;
      const power=player.z>27?23:27;const aimX=clamp(-player.x*.16,-2.8,2.8);
      ball.x=player.x+Math.sin(player.facing)*.4;ball.z=player.z+1.05;ball.y=.34;ball.vx=aimX*.32+Math.sin(player.facing)*4;ball.vy=player.z>35?4.6:6.4;ball.vz=power;
      setToast(player.z>28?'STRIKE!':'LONG SHOT!');cameraShake=.15;
    }else{
      const mate=nearestTeammate();if(ball.owner!==player&&Math.hypot(ball.x-player.x,ball.z-player.z)>1.65){setToast('GET TO THE BALL');return;}
      if(ball.owner&&ball.owner!==player)ball.owner.hasBall=false;
      ball.owner=null;player.hasBall=false;const dx=mate.x-player.x,dz=mate.z-player.z,dist=Math.hypot(dx,dz)||1;
      ball.x=player.x;ball.z=player.z+.75;ball.y=.32;ball.vx=dx/dist*11;ball.vz=dz/dist*11+2;ball.vy=2.3;setToast('NICE PASS!');
    }
  }
  function movePlayer(dt){
    let mx=input.x,mz=input.z;
    if(keys.KeyA||keys.ArrowLeft)mx-=1;if(keys.KeyD||keys.ArrowRight)mx+=1;if(keys.KeyW||keys.ArrowUp)mz+=1;if(keys.KeyS||keys.ArrowDown)mz-=1;
    const mag=Math.hypot(mx,mz);if(mag>1){mx/=mag;mz/=mag;}
    const sprint=(input.sprint||keys.ShiftLeft||keys.ShiftRight)&&player.stamina>0&&mag>.1;const speed=sprint?10.7:7.15;
    player.stamina=clamp(player.stamina+(sprint?-24:13)*dt,0,100);
    player.vx=lerp(player.vx,mx*speed,1-Math.exp(-dt*9));player.vz=lerp(player.vz,mz*speed,1-Math.exp(-dt*9));
    player.x=clamp(player.x+player.vx*dt,-16.9,16.9);player.z=clamp(player.z+player.vz*dt,-33,49.5);
    if(mag>.08)player.facing=Math.atan2(mx,mz);player.anim+=dt*(mag>.1?(sprint?13:9):2);
    if(ball.owner===player){ball.x=player.x+Math.sin(player.facing)*.55;ball.z=player.z+Math.cos(player.facing)*.75;ball.y=.3+Math.max(0,Math.sin(time*10))*.07;}
  }
  function moveAI(dt){
    opponents.forEach((o,i)=>{
      let tx, tz;
      if(ball.owner===player||ball.owner===null){tx=ball.x+(i%2?1.6:-1.6);tz=ball.z+(i===2?3:-2);}
      else{tx=player.x+(i%2?1.4:-1.4);tz=player.z-1;}
      if(o.keeper){tx=clamp(ball.x*.28,-3.3,3.3);tz=43.2;}
      const dx=tx-o.x,dz=tz-o.z,d=Math.hypot(dx,dz)||1,sp=o.keeper?3.4: (i===0?4.1:3.3);
      o.vx=lerp(o.vx,dx/d*sp,1-Math.exp(-dt*2));o.vz=lerp(o.vz,dz/d*sp,1-Math.exp(-dt*2));
      o.x=clamp(o.x+o.vx*dt,-16,16);o.z=clamp(o.z+o.vz*dt,o.keeper?40:-32,o.keeper?48:46);o.facing=Math.atan2(o.vx,o.vz);o.anim+=dt*6;
      if(!o.keeper&&ball.owner===player&&Math.hypot(o.x-player.x,o.z-player.z)<.95&&Math.random()<dt*.55){ball.owner=o;o.hasBall=true;player.hasBall=false;setToast('BALL LOST');}
      if(ball.owner===o){o.hasBall=true;ball.x=o.x;ball.z=o.z-.6;ball.y=.3;if(o.z<player.z-1){ball.owner=player;o.hasBall=false;player.hasBall=true;setToast('WIN IT BACK!');}}
    });
    teammates.forEach((o,i)=>{let tx=[-8,8,-10,9][i]+Math.sin(time*.4+i)*1.5,tz=[-10,-4,14,25][i]+Math.sin(time*.55+i)*2;if(ball.owner===player){tz+=clamp((player.z-tz)*.12,-4,5);}else if(ball.owner===o){tx=clamp(o.x*.6,-3,3);tz=Math.min(48,o.z+4);}
      const dx=tx-o.x,dz=tz-o.z,d=Math.hypot(dx,dz)||1;o.vx=lerp(o.vx,dx/d*2.4,1-Math.exp(-dt));o.vz=lerp(o.vz,dz/d*2.4,1-Math.exp(-dt));o.x=clamp(o.x+o.vx*dt,-16,16);o.z=clamp(o.z+o.vz*dt,-32,45);o.facing=Math.atan2(o.vx,o.vz);o.anim+=dt*5;
    });
  }
  function physics(dt){
    if(ball.owner)return;
    ball.x+=ball.vx*dt;ball.z+=ball.vz*dt;ball.y+=ball.vy*dt;ball.vy-=14*dt;
    if(ball.y<.23){ball.y=.23;if(ball.vy< -1.4)ball.vy*=-.34;else ball.vy=0;ball.vx*=Math.pow(.985,dt*60);ball.vz*=Math.pow(.984,dt*60);}
    ball.vx*=Math.pow(.996,dt*60);ball.vz*=Math.pow(.997,dt*60);
    if(Math.abs(ball.x)>17){ball.x=clamp(ball.x,-17,17);ball.vx*=-.55;}
    if(ball.z>50.2){if(Math.abs(ball.x)<3.8&&ball.y<2.5)goal(true);else{ball.z=50.1;ball.vz*=-.5;}}
    if(ball.z<-36.2){ball.z=-36.1;ball.vz*=-.55;}
    const dist=Math.hypot(ball.x-player.x,ball.z-player.z);
    if(dist<1.05&&ball.y<1.1){ball.owner=player;player.hasBall=true;setToast('BALL CONTROL');}
    if(Math.abs(ball.vx)+Math.abs(ball.vz)<.6&&ball.y<.3){ball.owner=player;player.hasBall=true;}
  }
  function update(dt){time+=dt;crowdTime+=dt;if(!started||paused||finished)return;
    clock+=dt;const shown=Math.floor(clock);$('clock').textContent=`${String(Math.floor(shown/60)).padStart(2,'0')}:${String(shown%60).padStart(2,'0')}`;
    if(clock>=90){finishMatch();return;}
    movePlayer(dt);moveAI(dt);physics(dt);
    possession=lerp(possession,ball.owner===player?Math.min(67,54+Math.max(0,player.z)*.18):48,dt*.1);$('possession').textContent=`${Math.round(possession)}%`;
    $('possession').parentElement.querySelector('.possession-track i').style.width=`${possession}%`;
    if(toastTimer>0){toastTimer-=dt;if(toastTimer<=0)$('toast').classList.remove('show');}
    if(flashTimer>0){flashTimer-=dt;if(flashTimer<=0)$('kickoffFlash').classList.remove('show');}
  }
  function finishMatch(){finished=true;$('finalHome').textContent=homeScore;$('finalAway').textContent=awayScore;$('resultTitle').textContent=homeScore>awayScore?'VICTORY.':homeScore<awayScore?'NEXT TIME.':'DEAD EVEN.';$('resultCopy').textContent=homeScore>awayScore?'A performance to remember. The crowd is on its feet.':homeScore<awayScore?'The whistle goes. There is always another match.':'A hard-fought draw. Nothing between the sides.';$('resultOverlay').classList.remove('hidden');}
  function startMatch(){started=true;paused=false;finished=false;clock=0;homeScore=awayScore=0;$('homeScore').textContent='0';$('awayScore').textContent='0';$('clock').textContent='00:00';$('startOverlay').classList.add('hidden');$('resultOverlay').classList.add('hidden');$('pauseOverlay').classList.add('hidden');$('pauseBtn').classList.remove('hidden');resetPositions();kickoffFlash();}
  function loop(now){const dt=Math.min(.035,(now-last)/1000||0);last=now;update(dt);render();requestAnimationFrame(loop);}requestAnimationFrame(loop);
  window.addEventListener('keydown',e=>{if(['Space','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.code))e.preventDefault();keys[e.code]=true;if(e.code==='Space'&&!e.repeat)kick('shoot');if(e.code==='KeyE'&&!e.repeat)kick('pass');if(e.code==='Escape'&&started)togglePause();});
  window.addEventListener('keyup',e=>{keys[e.code]=false;});
  $('playBtn').addEventListener('click',startMatch);$('againBtn').addEventListener('click',startMatch);
  function togglePause(){if(!started||finished)return;paused=!paused;$('pauseOverlay').classList.toggle('hidden',!paused);}
  $('pauseBtn').addEventListener('click',togglePause);$('resumeBtn').addEventListener('click',togglePause);
  $('soundBtn').addEventListener('click',()=>{$('soundBtn').classList.toggle('muted');$('soundBtn').textContent=$('soundBtn').classList.contains('muted')?'×':'♪';});
  document.querySelectorAll('.action-btn').forEach(btn=>{const action=btn.dataset.action;const down=e=>{e.preventDefault();if(action==='pass')kick('pass');else if(action==='shoot')kick('shoot');else input.sprint=true;};const up=()=>{if(action==='sprint')input.sprint=false;};btn.addEventListener('pointerdown',down);btn.addEventListener('pointerup',up);btn.addEventListener('pointercancel',up);btn.addEventListener('pointerleave',up);});
  const zone=$('stickZone'),knob=$('stickKnob');zone.addEventListener('pointerdown',e=>{e.preventDefault();joyActive=true;joyPointer=e.pointerId;zone.setPointerCapture(e.pointerId);const r=zone.getBoundingClientRect();joyCenter={x:r.left+r.width/2,y:r.top+r.height/2};moveJoy(e);});
  zone.addEventListener('pointermove',e=>{if(joyActive&&e.pointerId===joyPointer)moveJoy(e);});
  function moveJoy(e){let dx=e.clientX-joyCenter.x,dy=e.clientY-joyCenter.y;const max=34,d=Math.hypot(dx,dy);if(d>max){dx=dx/d*max;dy=dy/d*max;}knob.style.transform=`translate(${dx}px,${dy}px)`;input.x=dx/max;input.z=-dy/max;}
  function endJoy(){joyActive=false;input.x=input.z=0;knob.style.transform='translate(0,0)';}zone.addEventListener('pointerup',endJoy);zone.addEventListener('pointercancel',endJoy);
})();
