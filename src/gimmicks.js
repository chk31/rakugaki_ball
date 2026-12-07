/* ---------------- ギミックの定義 ----------------
   1つのギミックの中身(当たり判定・動き・置ける条件・見た目・アイコン・CPU)は、ここの1か所にまとめる。
   新しいギミックは GIM に1つ足せば、道具の一覧・配置・試合・オンライン・CPU・盤面コード・ランダム配置に出る。
   main.js より先に読み込む。中の関数は呼ばれたときに main.js の道具(dirOf・S・C・RS・THREE の部品など)を使う。

   シミュレーション側のフック(決定論のルールを守る:四則演算と sqrt/floor/min/max/abs、角度は R120、乱数は rng)
     name            表示名
     rot / aim       向きを回せる(ui.ang) / 撃つ向きを決める(ui.canV)
     path            なぞって置く(ui.tpath)。{ink()長さの上限, min 最短, start/short 案内, full(n) 上限の知らせ}
     init(x,y,ex)    状態 st の初期値。ex は行動・盤面コードで送る追加の値(省略可)
     fp(p)           占める場所:カプセル [ax,ay,bx,by,半径] の列(重なり・範囲の判定)
     shapes(p)       当たり判定の形(C/S、{pid} を付ける)。なければ当たらない(通過で反応するものなど)
     grab(w,b,p,cx,cy) 形に触れた玉をつかむなら true(はね返さない)
     hit(w,b,p)      形に当たったとき(得点など)
     pass(w,b,p)     通過の判定。毎サブステップ、玉ごとに盤面の配置順で呼ぶ。true を返すとそれ以降のギミックは見ない
     tick(w,p)       毎ティックの始め(配置順)
     check(c,part)   置けない理由(なければ '')。part は形がまだそろっていない途中の確認
     ready(p)        置ける形がそろっているか(トンネルの出口など)
     reset(p)        状態を戻す(ラボの「状態リセット」)
     rnd(R,x,y)      ランダム配置での ex(R を呼ぶ回数・順を変えると、同じ種でも盤面が変わる)
   操作・描画側のフック(自由に書いてよい。シミュレーションの状態は書き換えない)
     intent(c)       置く操作 c={k,a,ca,x,y,p} → ex
     view(v)         3D の見た目。v={p,add,mat,ghost,base,ol,L,d,rz,cx,cy}(ol は輪郭線の指定。M(geo,mat,ol) に渡す)。毎フレームの更新関数を返す(なければ何もしない)
     aimView(obj,cd) 置く前に向きなどを見せる
     face(c,x0,x1) / faceKey() そのギミックを選んでいる間、盤面の絵に描き足す(置けない範囲など)と、描き直すきっかけの値
     icon(c,st)      道具ボタンの絵(SVG の中身)。c は持ち主の色
     hint            自分の手番のひとこと(省略時は「○○:置く場所をタップ」)
     hitFx(p,e)      形に当たったときの音・演出(省略時はふつうの当たり音)
     fx              {出来事の名前:(e)=>演出}。sim が w.ev に積んだ出来事を描画側で受ける
   CPU のフック(省略可)
     cpu.cand(C,x,y,Rn)  候補の {ex, ctl}(ctl は直すときに使う形の元)
     cpu.mut(C,c,Rn,j)   直し方をまるごと決める(トンネル)
     cpu.tweak(n,Rn)     直し方の一つ(大砲の撃つ向き)
   その他
     stage           ステージギミック:プレイヤーは置けない(試合の始めに盤面が置く)。持ち主は -1(だれのものでもない)。ラボでは置ける
*/
const BUMP_H=12,GATE_H=16,TUN_H=16,CAN_R=15,CAN_HOLD=12,TUN_MIN=40,TUN_MAX=8;
const FAN_R=13,FAN_L=160,FAN_W=28,FAN_A=2600;              // 送風機:本体の半径、風の届く長さ・半幅、風の強さ(px/s²。重力1500より強い)
const SPLIT_V=160,SPLIT_MAX=120;                           // 分裂ゲート:左右に分ける速さ、盤面の玉の数の上限(これ以上は割れない)
const BH_R=95,BH_A=3200,BH_DRAG=.985,BH_CORE=20,BH_FP=22,BH_MAX=3;   // ブラックホール:引き寄せる半径と強さ、中での減速(毎サブステップ)、吸い込む半径、占める半径、1つの玉が吸い込まれる回数の上限
const COIN_R=12,COIN_V=15,COIN_N=3;                        // コイン:半径、玉に足す点、試合で最初に置く数
/* 大砲の向き:R120 の番号。上半分(0=右、60=左、90=真上、60〜119 と 0)だけに丸める */
const canA=a=>{a=A120(a);return a===0||a>=60?a:a<30?0:60};
const hasExit=p=>p.st.pts.length>1;   // トンネルの道に出口があるか
/* トンネルの通り道の条件:向き・形の制限はなく、なぞった道のりの長さ(tunInk まで)だけ。
   道は盤面の範囲の中、点は 12px ごと(線と同じ)、道のりは TUN_MIN 以上で、入口と出口の口は重ならないこと */
function tunErr(p){const P=p.st.pts;if(P.length<2)return'出口がありません';
  if(P[0][0]!==p.x||P[0][1]!==p.y||P[P.length-1][0]!==p.st.x2||P[P.length-1][1]!==p.st.y2)return'トンネルの形式が正しくありません';
  for(let i=1;i<P.length;i++){const dx=P[i][0]-P[i-1][0],dy=P[i][1]-P[i-1][1];if(dx*dx+dy*dy>(SEGL+2)*(SEGL+2))return'トンネルの形式が正しくありません'}
  for(const q of P){const c=clampPt(q[0],q[1]);if(Math.abs(c[0]-q[0])>1||Math.abs(c[1]-q[1])>1)return'盤面の外にはみ出します'}
  const L=lenOf(P);if(L>RS.tunInk+.5)return`トンネルが長すぎます(${RS.tunInk}pxまで)`;if(L<TUN_MIN)return'トンネルが短すぎます';
  if(Math.abs(p.st.y2-p.y)<18&&Math.abs(p.st.x2-p.x)<2*TUN_H+18)return'入口と出口の口が重なっています';
  return''}
/* トンネルの中:道のり d を毎サブステップ tunV ずつ進め、道の上の位置(+入ったときの横のずれ)に置く。出口に着いたら下向きに出す */
function tunStep(w,b){const p=pById(w,b.tun.id);if(!p){b.tun=null;return}
  const P=p.st.pts;b.tun.d+=RS.tunV*DT;let d=b.tun.d;
  for(let i=1;i<P.length;i++){const dx=P[i][0]-P[i-1][0],dy=P[i][1]-P[i-1][1],l=Math.sqrt(dx*dx+dy*dy);if(d<=l&&l>0){b.x=P[i-1][0]+dx*d/l+b.tun.off;b.y=P[i-1][1]+dy*d/l;return}d-=l}
  b.x=p.st.x2+b.tun.off;b.y=p.st.y2;b.tun=null;b.vx=0;b.vy=RS.tunV*.5;b.hs=b.age;w.ev.push({t:'tunOut',x:b.x,y:b.y})}   /* 出口は下向きの口 */
// トンネルの候補の折れ線(制御点)→ 通り道(12px ごとの点、長さの上限まで)
function cpuTunPts(ctl){return strokeOf(ctl.map((q,i)=>{if(!i)return[q[0],q[1]];const z=clampPt(q[0],q[1]);return[Math.round(z[0]),Math.round(z[1])]}),RS.tunInk)}

const GIM={
  /* バンパー:四角い台。当たった玉を強くはじき(形の bump)、玉1つにつき1回、置いた人に玉の点が入る(打ち直した玉はもう一度) */
  bumper:{name:'バンパー',rot:1,
    fp:p=>[[p.x,p.y,p.x,p.y,BUMP_H*1.42+3]],
    shapes(p){const x=p.x,y=p.y,d=dirOf(p.a),h=BUMP_H,o={pid:p.id,bump:1},c=[[-h,-h],[h,-h],[h,h],[-h,h]].map(([u,v])=>[x+d[0]*u-d[1]*v,y+d[1]*u+d[0]*v]);return c.map((q,i)=>{const r=c[(i+1)%4];return S(q[0],q[1],r[0],r[1],3,o)})},
    hit(w,b,p){if(!b.bg.includes(p.id)){b.bg.push(p.id);w.tally[p.owner]+=b.val;w.ev.push({t:'score',p:p.owner,v:b.val,x:p.x,y:p.y-24})}},   // ×3ゲートの倍率も効く
    view({ol,p,add,mat,ghost,rz}){const b=add(M(boxGeo(2.4,.55,1.9),mat,ol));b.rotation.z=rz;const t=add(M(new THREE.TorusGeometry(.7,.25,10,20),ghost?mat:white,ol));t.position.z=2.3;return()=>{const s=1+(p._f||0)*.35;t.scale.set(s,s,1)}},
    hitFx(p,e){p._f=1;SFX.play('bumper',{x:e.x,v:e.v})},
    icon:(c,st)=>`<rect x="8" y="8" width="24" height="24" rx="5" fill="${c}" ${st}/><circle cx="20" cy="20" r="5" fill="#fff" ${st}/>`},

  /* ×3ゲート:当たり判定なし。玉が棒の上を通ると、その玉の点が gateM 倍(1つのゲートにつき1回、打ち直しても持ち越す) */
  gate:{name:'×3ゲート',rot:1,
    fp(p){const d=dirOf(p.a),x=p.x,y=p.y;return[[x-d[0]*GATE_H,y-d[1]*GATE_H,x+d[0]*GATE_H,y+d[1]*GATE_H,8]]},
    pass(w,b,p){if(b.got.includes(p.id))return false;const d=dirOf(p.a);if(ptSeg(b.x,b.y,p.x-d[0]*GATE_H,p.y-d[1]*GATE_H,p.x+d[0]*GATE_H,p.y+d[1]*GATE_H)<12){b.got.push(p.id);b.val*=RS.gateM;w.ev.push({t:'gate',x:p.x,y:p.y,v:b.val})}return false},
    faceKey:()=>RS.gateLow,
    face(c,x0,x1){if(!(RS.gateLow>0&&H*(1-RS.gateLow)<GYB))return;const y=H*(1-RS.gateLow); // ×3ゲートを選んでいる間だけ、置けない範囲を示す
      c.fillStyle='rgba(29,37,80,.13)';c.fillRect(x0,y,x1-x0,GYB-y);c.strokeStyle='rgba(29,37,80,.55)';c.lineWidth=3;c.setLineDash([12,8]);c.beginPath();c.moveTo(x0,y);c.lineTo(x1,y);c.stroke();c.setLineDash([]);
      c.fillStyle='rgba(29,37,80,.7)';c.font='800 22px "M PLUS Rounded 1c",sans-serif';c.textAlign='center';c.textBaseline='middle';c.fillText('×3ゲートはここに置けません',W/2,(y+GYB)/2)},
    check(c){if(RS.gateLow>0){const fp=fpOf(c),lim=H*(1-RS.gateLow);if(fp[0][1]>lim||fp[0][3]>lim)return'×3ゲートは盤面の下'+frac(RS.gateLow)+'に置けません'}return''},
    view({ol,add,mat,ghost,base,L,d,cx,cy}){ // 2本の柱と光の帯、倍率の札
      const e=[L(cx-d[0]*GATE_H,cy-d[1]*GATE_H),L(cx+d[0]*GATE_H,cy+d[1]*GATE_H)],dx=e[1][0]-e[0][0],dy=e[1][1]-e[0][1],Ln=Math.sqrt(dx*dx+dy*dy)||1,ux=dx/Ln,uy=dy/Ln,ex0=e[0][0]-ux*.3,ey0=e[0][1]-uy*.3,ex1=e[1][0]+ux*.3,ey1=e[1][1]+uy*.3;
      for(const[px,py]of[[ex0,ey0],[ex1,ey1]]){const c=add(M(cylGeo(.38,DEP+.6),mat,ol));c.position.set(px,py,0)}
      const band=add(localCap(ex0*10,-ey0*10,ex1*10,-ey1*10,4,ghost?base:toon('#ffd23f',{transparent:true,opacity:.55}),false));band.position.z=.3;
      const tag=add(textSprite('×'+RS.gateM,'#ffd23f'));tag.position.set(0,0,DEP+1.4);tag.scale.set(2.6,1.3,1)},
    fx:{gate(e){floaty(e.x,e.y-16,'×'+e.v,'#ffd23f');SFX.play('gate',{x:e.x,v:e.v})}},
    icon:(c,st)=>`<rect x="4" y="9" width="5" height="22" rx="2" fill="${c}" ${st}/><rect x="31" y="9" width="5" height="22" rx="2" fill="${c}" ${st}/><rect x="9" y="16" width="22" height="8" rx="3" fill="#ffd23f" ${st}/><text x="20" y="23" font-size="9" font-weight="800" text-anchor="middle" fill="#1d2550">×3</text>`},

  /* トンネル:インクの線のように一筆でなぞって置く(向き・形は自由、長さ tunInk まで)。
     入口は上向きの口で、上から落ちてきた玉だけが入る。道に沿って運び、出口(下向きの口)から真下へ出す。1つの玉は TUN_MAX 回まで */
  tunnel:{name:'トンネル',hint:'トンネル:入口から出口までなぞる(向きは自由)',
    init(x,y,ex){ // 通り道 pts(入口 x,y から出口 x2,y2 まで、12px ごとの整数の点)。pts がなく出口だけある古い形は、まっすぐの道にする
      let pts=ex&&Array.isArray(ex.pts)?ex.pts.slice(0,400).map(q=>Array.isArray(q)?[Math.round(+q[0]||0),Math.round(+q[1]||0)]:[x,y]):null;
      if(!pts&&ex&&ex.x2!=null&&(Math.round(+ex.x2||0)!==x||Math.round(+ex.y2||0)!==y))pts=strokeOf([[x,y],[Math.round(+ex.x2||0),Math.round(+ex.y2||0)]]);
      if(!pts||!pts.length)pts=[[x,y]];const e=pts[pts.length-1];return{x2:e[0],y2:e[1],pts}},
    fp(p){const x=p.x,y=p.y,o=[[x-TUN_H,y,x+TUN_H,y,9]];if(hasExit(p)){const e=p.st;o.push([e.x2-TUN_H,e.y2,e.x2+TUN_H,e.y2,9])}return o},   // 口は入口・出口とも横向き(入口は上向き、出口は下向きに開く)
    pass(w,b,p){
      if(!(hasExit(p)&&b.vy>0&&(b.tn|0)<TUN_MAX&&b.y<=p.y+4&&b.y>=p.y-12&&b.x>=p.x-TUN_H-4&&b.x<=p.x+TUN_H+4))return false;
      // 口のどこで入ったか(横のずれ off)を保ったまま、なぞった道に沿って運ぶ(tunStep)
      const off=Math.max(-TUN_H,Math.min(TUN_H,b.x-p.x));b.x=p.x+off;b.y=p.y;b.vx=0;b.vy=0;b.proj=0;b.tn=(b.tn|0)+1;b.tun={id:p.id,d:0,off};b.hs=b.age;w.ev.push({t:'tunIn',x:b.x,y:b.y});return true},
    check:(c,part)=>part?'':tunErr(c),
    path:{ink:()=>RS.tunInk,min:TUN_MIN,start:'出口までなぞってください(向きは自由)',short:'トンネルは、入口から出口までなぞって引きます',full:n=>`トンネルの長さはここまで(${n}px)`},
    ready:hasExit,
    rnd:(R,x,y)=>({pts:strokeOf([[x,y],clampPt(x+Math.floor(R()*121)-60,y+Math.floor(R()*121)-30),clampPt(x+Math.floor(R()*201)-100,y+40+Math.floor(R()*160))].map(q=>[Math.round(q[0]),Math.round(q[1])]),RS.tunInk)}),
    intent:c=>({pts:c.p.slice(0,400).map(q=>Array.isArray(q)?[Math.round(+q[0]||0),Math.round(+q[1]||0)]:[0,0])}),
    view({ol,p,add,mat,ghost,base,L,cx,cy}){ // 入口(上向きの口)と出口(下向きの口)の枠、なぞった道に沿った透明な管
      const frame=(ex,ey,down)=>{const a=L(ex-TUN_H,ey),b2=L(ex+TUN_H,ey);const hole=add(localCap(a[0]*10,-a[1]*10,b2[0]*10,-b2[1]*10,8,ghost?base:navy,false));hole.scale.z=.25;const rim=add(localCap(a[0]*10,-a[1]*10,b2[0]*10,-b2[1]*10,10.5,mat,ol));rim.scale.z=.18;rim.position.z=-.05;
        if(down){const ar=add(arrowMesh(ghost?mat:white)),c=L(ex,ey);ar.position.set(c[0],c[1],1.2);ar.rotation.z=-Math.PI/2;ar.scale.setScalar(.7)}};   // 出口には下向きの矢印
      frame(cx,cy,false);
      if(hasExit(p)){frame(p.st.x2,p.st.y2,true);
        const P=p.st.pts,path=new THREE.CurvePath(),v=P.map(q=>{const c=L(q[0],q[1]);return new THREE.Vector3(c[0],c[1],1.2)});for(let i=1;i<v.length;i++)path.add(new THREE.LineCurve3(v[i-1],v[i]));
        const tube=add(new THREE.Mesh(new THREE.TubeGeometry(path,Math.min(400,v.length*3),1.25,8,false),ghost?base:new THREE.MeshToonMaterial({color:'#9fd8ff',gradientMap:grad,transparent:true,opacity:.3,depthWrite:false})));tube.castShadow=false}},
    fx:{tunIn:e=>SFX.play('tunIn',{x:e.x}),tunOut:e=>SFX.play('tunOut',{x:e.x})},
    icon:c=>`<rect x="7" y="4" width="26" height="9" rx="4.5" fill="#1d2550" stroke="${c}" stroke-width="3"/><rect x="13" y="13" width="14" height="14" fill="#9fd8ff" opacity=".7"/><rect x="7" y="27" width="26" height="9" rx="4.5" fill="#1d2550" stroke="${c}" stroke-width="3"/><path d="M20 16 V25 M16 21 L20 25 L24 21" stroke="#1d2550" stroke-width="2.5" fill="none" stroke-linecap="round"/>`,
    cpu:{
      cand(C,x,y,Rn){// 入口はよく通る場所、出口は自分のゴールの方へ。途中の折れ目は自由(向きの制限はない)
        const{gx,w}=C,tx=gx+(Rn()-.5)*goalW(w.N)*.6,ty2=y+60+Rn()*240,mx=(x+tx)/2+(Rn()-.5)*160,my=(y+ty2)/2+(Rn()-.5)*120,ctl=[[x,y],[mx,my],[tx,ty2]];return{ex:{pts:cpuTunPts(ctl)},ctl}},
      mut(C,c,Rn,j,r){const ctl=c[5].map(q=>q.slice());if(r<.4){const dx=j(),dy=j();for(const q of ctl){q[0]+=dx;q[1]+=dy}}else{const q=ctl[1+Math.floor(Rn()*2)];q[0]+=j()*2;q[1]+=j()*2}   // 形ごと動かす/折れ目か出口を動かす
        ctl[0]=[Math.round(ctl[0][0]),Math.round(ctl[0][1])];return['tunnel',0,ctl[0][0],ctl[0][1],{pts:cpuTunPts(ctl)},ctl]}}},

  /* 大砲:触れた玉を込め(grab)、CAN_HOLD ティック後に決めた向きへ弾として撃ち出す。弾は線を canBrk 区切りまで壊して突き抜ける */
  cannon:{name:'大砲',aim:1,
    init:(x,y,ex)=>({a:canA(ex&&ex.a!=null?ex.a:90),load:0,t:0}),
    fp:p=>[[p.x,p.y,p.x,p.y,CAN_R+2]],
    shapes:p=>[C(p.x,p.y,CAN_R,{pid:p.id,can:1})],
    // 空いていれば玉を込める(撃ち出した直後の玉は込めない)
    grab(w,b,p,cx,cy){if(p.st.load!==0||b.nc===p.id)return false;b.held=p.id;b.x=cx;b.y=cy;b.vx=0;b.vy=0;b.hs=b.age;p.st.load=1;p.st.t=CAN_HOLD;w.ev.push({t:'canIn',x:cx,y:cy});return true},
    // 込めてから CAN_HOLD ティック後に、決めた向きへ撃ち出す
    tick(w,p){if(!p.st.load)return;if(--p.st.t>0)return;p.st.load=0;
      const b=w.balls.find(q=>q.held===p.id&&!q.dead);if(!b)return;const x=p.x,y=p.y,q=R120[p.st.a],o=CAN_R+BR+3;
      b.held=0;b.x=x+q[0]*o;b.y=y+q[1]*o;b.vx=q[0]*RS.canV;b.vy=q[1]*RS.canV;jit(b,rng(w.seed,b.id,b.age,72),RS.canJit);b.proj=1;b.brk=0;b.nc=p.id;b.hs=b.age;w.ev.push({t:'canFire',x,y,a:p.st.a})},
    reset(p){p.st.load=0;p.st.t=0},
    rnd:R=>({a:60+Math.floor(R()*61)}),
    intent:c=>({a:c.ca%120}),
    view({ol,p,add,mat,ghost}){ // 台座と砲身。玉が入ると砲身が膨らむ
      const R=CAN_R/10;add(M(cylGeo(R,1.2),mat,ol));const piv=add(new THREE.Group());piv.position.z=1.6;
      const barrel=localCap(0,0,R*10+13,0,6.5,ghost?mat:navy,ol);piv.add(barrel);const mz=M(new THREE.TorusGeometry(.55,.2,8,16),ghost?mat:white,ol);mz.rotation.y=Math.PI/2;mz.position.set(R+1.3,0,1.2);piv.add(mz);
      const dome=add(M(new THREE.SphereGeometry(R*.55,18,12),ghost?mat:white,ol));dome.position.z=1.4;
      return()=>{piv.rotation.z=-p.st.a*Math.PI/60;const k=p.st.load?1+.25*Math.sin(performance.now()/40):1;piv.scale.set(1,k,k)}},
    aimView(obj,cd){ // 撃つ向きを矢印で見せる
      const cx=cd.x,cy=cd.y,d=R120[cd.st.a],e=[cx+d[0]*150,cy+d[1]*150],n=[-d[1],d[0]],h=18;
      const ar=new THREE.Group(),gp=obj.g.position;ar.position.set(-gp.x,-gp.y,0);   // 線は盤面の座標で描くので、ギミックの置き位置のぶんを打ち消す
      ar.add(thickLine([[cx+d[0]*34,cy+d[1]*34],e],0x1d2550,.9));
      ar.add(thickLine([[e[0]-d[0]*h+n[0]*h*.7,e[1]-d[1]*h+n[1]*h*.7],e,[e[0]-d[0]*h-n[0]*h*.7,e[1]-d[1]*h-n[1]*h*.7]],0x1d2550,.9));obj.g.add(ar)},
    fx:{canIn:e=>SFX.play('canIn',{x:e.x}),canFire(e){const q=R120[e.a];boom(e.x+q[0]*34,e.y+q[1]*34);SFX.play('canFire',{x:e.x})}},
    icon:(c,st)=>`<circle cx="15" cy="22" r="10" fill="${c}" ${st}/><rect x="15" y="17" width="20" height="10" rx="4" fill="#1d2550"/><circle cx="15" cy="22" r="4" fill="#fff" ${st}/>`,
    cpu:{cand:(C,x,y,Rn)=>({ex:{a:[0,60,70,80,90,100,110][Math.floor(Rn()*7)]}}),tweak(n,Rn){n[4].a=canA(n[4].a+(Rn()<.5?-1:1)*(3+Math.floor(Rn()*8)))}}},

  /* 送風機:向いている方向へ、帯の中の玉を押し続ける(玉の速さに毎サブステップ FAN_A×DT を足す)。本体には当たる */
  fan:{name:'送風機',rot:1,
    fp:p=>[[p.x,p.y,p.x,p.y,FAN_R+3]],
    shapes:p=>[C(p.x,p.y,FAN_R,{pid:p.id})],
    pass(w,b,p){if(b.proj)return false;const d=dirOf(p.a);if(inBand(b,p,d,FAN_L,FAN_W)){b.vx+=d[0]*FAN_A*DT;b.vy+=d[1]*FAN_A*DT}return false},
    view({ol,p,add,mat,ghost,base,rz}){ // 台と回る羽根、風の帯(流れる縞)
      add(M(cylGeo(FAN_R/10,1.4),mat,ol));const piv=add(new THREE.Group());piv.position.z=1.9;piv.rotation.z=rz;
      const hub=new THREE.Group();hub.rotation.y=Math.PI/2;piv.add(hub);
      for(let i=0;i<3;i++){const bl=M(boxGeo(.35,1.1,.12),ghost?mat:white,ol);bl.position.set(0,.55,0);const arm=new THREE.Group();arm.rotation.z=i*Math.PI*2/3;arm.add(bl);hub.add(arm)}
      const zone=new THREE.Mesh(new THREE.PlaneGeometry(FAN_L/10,FAN_W*2/10),ghost?base:new THREE.MeshBasicMaterial({color:'#bfe9ff',transparent:true,opacity:.28,depthWrite:false}));zone.position.set(FAN_L/20,0,.08);piv.add(zone);
      const st=[];for(let i=0;i<4;i++){const m=new THREE.Mesh(new THREE.PlaneGeometry(1.6,.18),ghost?base:new THREE.MeshBasicMaterial({color:'#ffffff',transparent:true,opacity:.8,depthWrite:false}));m.position.set(0,(i-1.5)*1.2,.1);piv.add(m);st.push(m)}
      return()=>{const t=performance.now()/1000;hub.rotation.x=t*14;st.forEach((m,i)=>{const u=((t*1.2+i*.37)%1);m.position.x=1.2+u*(FAN_L/10-1.6);if(!ghost)m.material.opacity=.8*(1-u)})}},
    icon:(c,st)=>`<circle cx="12" cy="20" r="8" fill="${c}" ${st}/><path d="M12 13 L14 20 L12 27 L10 20 Z" fill="#fff" ${st}/><path d="M22 14 H35 M22 20 H37 M22 26 H35" stroke="#5aa9e6" stroke-width="3" stroke-linecap="round"/>`},

  /* 分裂ゲート:当たり判定なし。玉が棒の上を通ると、同じ点の玉が2つに割れ、棒の向きに左右へ分かれる(1つのゲートにつき1回) */
  split:{name:'分裂ゲート',rot:1,
    fp(p){const d=dirOf(p.a),x=p.x,y=p.y;return[[x-d[0]*GATE_H,y-d[1]*GATE_H,x+d[0]*GATE_H,y+d[1]*GATE_H,8]]},
    pass(w,b,p){if(b.got.includes(p.id))return false;const d=dirOf(p.a);
      if(ptSeg(b.x,b.y,p.x-d[0]*GATE_H,p.y-d[1]*GATE_H,p.x+d[0]*GATE_H,p.y+d[1]*GATE_H)>=12)return false;
      b.got.push(p.id);if(w.balls.length>=SPLIT_MAX)return false;
      const c=addBall(w,b.x,b.y,b.vx+d[0]*SPLIT_V,b.vy+d[1]*SPLIT_V);c.val=b.val;c.got=b.got.slice();c.bg=b.bg.slice();c.rf=b.rf|0;c.tn=b.tn|0;c.bh=b.bh|0;
      b.vx-=d[0]*SPLIT_V;b.vy-=d[1]*SPLIT_V;w.ev.push({t:'split',x:p.x,y:p.y});return false},
    view({ol,add,mat,ghost,base,L,d,cx,cy}){ // 2本の柱と、緑の帯
      const e=[L(cx-d[0]*GATE_H,cy-d[1]*GATE_H),L(cx+d[0]*GATE_H,cy+d[1]*GATE_H)];
      for(const[px,py]of e){const c=add(M(cylGeo(.38,DEP+.6),mat,ol));c.position.set(px,py,0)}
      const band=add(localCap(e[0][0]*10,-e[0][1]*10,e[1][0]*10,-e[1][1]*10,4,ghost?base:toon('#7ee0c3',{transparent:true,opacity:.6}),false));band.position.z=.3;
      const tag=add(textSprite('分裂','#7ee0c3'));tag.position.set(0,0,DEP+1.4);tag.scale.set(2.6,1.3,1)},
    fx:{split(e){floaty(e.x,e.y-16,'分裂!','#2fbf8f');SFX.play('gate',{x:e.x,v:2})}},
    icon:(c,st)=>`<rect x="4" y="9" width="5" height="22" rx="2" fill="${c}" ${st}/><rect x="31" y="9" width="5" height="22" rx="2" fill="${c}" ${st}/><path d="M20 30 V21 M20 21 L13 12 M20 21 L27 12" stroke="#1d2550" stroke-width="3" fill="none" stroke-linecap="round"/><circle cx="13" cy="11" r="3" fill="#7ee0c3" ${st}/><circle cx="27" cy="11" r="3" fill="#7ee0c3" ${st}/>`},

  /* ブラックホール:半径 BH_R の中の玉を中心へ引き寄せる(少し減速させるので渦を巻いて落ちる)。中心(BH_CORE)まで来た玉は、置いた人のゴールの真上(発射レールの高さ)から落とし直す。
     1つの玉は BH_MAX 回まで(それ以降は引き寄せるだけ)。当たり判定なし */
  hole:{name:'ブラックホール',
    fp:p=>[[p.x,p.y,p.x,p.y,BH_FP]],
    pass(w,b,p){if(b.proj)return false;const dx=p.x-b.x,dy=p.y-b.y,d2=dx*dx+dy*dy;if(d2>=BH_R*BH_R)return false;const d=Math.sqrt(d2);
      if(d<BH_CORE&&(b.bh|0)<BH_MAX){const nx=Math.round(goalMid(w,p.owner));w.ev.push({t:'hole',x:p.x,y:p.y,nx,ny:RAILY,p:p.owner});
        b.x=nx;b.y=RAILY;b.vx=0;b.vy=RS.drop;b.bh=(b.bh|0)+1;b.hs=b.age;b.pt=[];b.ct=[];return true}
      if(d>1e-9){const k=BH_A*DT*(1-d/BH_R);b.vx=b.vx*BH_DRAG+dx/d*k;b.vy=b.vy*BH_DRAG+dy/d*k}return false},   // 引き寄せながら少しずつ減速させ、渦を巻いて落ちていくように
    view({ol,p,add,ghost,base}){ // 黒い穴と、回る降着円盤
      const core=add(M(new THREE.SphereGeometry(1.5,20,14),ghost?base:toon('#140f2a'),ol));core.position.z=.6;core.scale.z=.35;
      const ring=add(new THREE.Mesh(new THREE.RingGeometry(1.8,BH_R/10,48,1),ghost?base:new THREE.MeshBasicMaterial({color:'#7b5cff',transparent:true,opacity:.16,depthWrite:false,side:THREE.DoubleSide})));ring.position.z=.06;
      const disk=add(new THREE.Mesh(new THREE.TorusGeometry(2.3,.32,8,40),ghost?base:toon(p.owner>=0?PC[p.owner]:'#7b5cff')));disk.position.z=.8;
      const arms=[];for(let i=0;i<3;i++){const a=add(new THREE.Mesh(new THREE.TorusGeometry(3.6+i*1.6,.08,4,40,Math.PI*.7),ghost?base:new THREE.MeshBasicMaterial({color:'#b9a6ff',transparent:true,opacity:.6})));a.position.z=.3;arms.push(a)}
      return()=>{const t=performance.now()/1000;disk.rotation.z=t*3;arms.forEach((a,i)=>{a.rotation.z=-t*(1.6-i*.35)+i*2})}},
    fx:{hole(e){boom(e.x,e.y);floaty(e.nx,e.ny+24,'↓','#7b5cff');SFX.play('tunIn',{x:e.x})}},
    icon:(c,st)=>`<circle cx="20" cy="20" r="15" fill="#7b5cff" opacity=".25"/><path d="M20 6 A14 14 0 0 1 34 20" stroke="${c}" stroke-width="3" fill="none"/><path d="M20 34 A14 14 0 0 1 6 20" stroke="${c}" stroke-width="3" fill="none"/><circle cx="20" cy="20" r="8" fill="#140f2a" ${st}/>`},

  /* コイン(ステージギミック):試合の始めに盤面が置く。最初に触れた玉の点に COIN_V を足して消える。当たり判定なし */
  coin:{name:'コイン',stage:1,
    fp:p=>[[p.x,p.y,p.x,p.y,COIN_R+2]],
    pass(w,b,p){if(p.hp<=0)return false;const dx=b.x-p.x,dy=b.y-p.y,r=COIN_R+BR;if(dx*dx+dy*dy>=r*r)return false;
      b.val+=COIN_V;p.hp=0;w.ev.push({t:'coin',x:p.x,y:p.y,v:b.val});return false},
    view({ol,add,ghost,base}){ // 金色の円盤が回る
      const piv=add(new THREE.Group());piv.position.z=1.8;const c=M(new THREE.CylinderGeometry(COIN_R/10,COIN_R/10,.35,28),ghost?base:toon('#ffd23f'),ol);c.rotation.x=Math.PI/2;piv.add(c);
      const tag=add(textSprite('+'+COIN_V,'#ffd23f'));tag.position.set(0,0,DEP+1.6);tag.scale.set(2.2,1.1,1);
      return()=>{piv.rotation.z=performance.now()/1000*3}},
    fx:{coin(e){floaty(e.x,e.y-16,'+'+COIN_V+'!','#ffb800');debris(e.x,e.y,'#ffd23f',12);SFX.play('gate',{x:e.x,v:e.v})}},
    icon:()=>`<circle cx="20" cy="20" r="14" fill="#ffd23f" stroke="#1d2550" stroke-width="2.5"/><circle cx="20" cy="20" r="9" fill="none" stroke="#e0a800" stroke-width="2.5"/><text x="20" y="25" font-size="12" font-weight="800" text-anchor="middle" fill="#1d2550">+</text>`}
};
/* 範囲に力をかけるギミックの共通部分:玉が向き d の帯(長さ L、半幅 hw)の中にいるか */
const inBand=(b,p,d,L,hw)=>{const rx=b.x-p.x,ry=b.y-p.y,u=rx*d[0]+ry*d[1],v=-rx*d[1]+ry*d[0];return u>0&&u<L&&v<hw&&v>-hw};
// ギミックの共通の入口(定義にないフックは何もしない)
const gReady=p=>{const g=GIM[p.kind];return!g||!g.ready||g.ready(p)};
const GIM_PLAY=Object.keys(GIM).filter(k=>!GIM[k].stage);   // プレイヤーが置けるギミック
