/* らくがきボール本体: シミュレーション・描画・UI(ブロックラボの改変版。単一ファイル)
   ブロックを置く代わりに、線を引く。引いた線はそのまま浮き上がって当たり判定のあるオブジェクトになる */
// gimmicks.js(ギミックの定義)と同じ場所(スクリプトの共通のスコープ)に置く。外側を { } で囲まないこと
/* ---------------- rules ---------------- */
const W=540,H=840,BR=9,RAILY=40,GOALY=780,DIVY=770,GY0=120,GYB=690;
const DT=1/240,SUB=4,PI=3.141592653589793;
/* 線:半径 LR の丸い棒をつないだもの。SEGL(px)ごとに区切り、区切りごとに耐久を持つ(爆発や大砲で一部だけ壊れる) */
const LR=4,SEGL=12,STROKE_MAX=2000;
const RS0={g:1500,eBlock:0.35,eWall:0.3,eBall:0.6,fr:0.02,airPct:0.05,vmax:900,inherit:150,drop:60,ink:300,lineHp:100,bump:600,gateM:3,canV:600,canBrk:3,tunV:500,boomV:450,boomR:60,dmgMax:60,dmgMin:30,stuckT:120,hitDmg:1,flare:1,sideG:.125,tunInk:200,gateLow:1/3,bumpJit:.1,canJit:.05,boomM:2};
const RS=Object.assign({stuckD:6,boomMax:5,push:300,life:1800},RS0);
const PARAMS=[['g','重力','',300,3000,50],['eBlock','玉と線の反発','',0,1,.05],['eWall','玉と外壁の反発','',0,1,.05],['eBall','玉同士の反発','',0,1,.05],['fr','衝突時の摩擦','',0,.3,.01],['airPct','空気抵抗','%',0,1,.01],['vmax','玉の最高速度','',300,1500,50],['inherit','発射台の横流れ','',0,400,10],['drop','発射の初速(下向き)','',0,400,10],['ink','1回に引ける線の長さ','px',60,1200,20],['lineHp','線の耐久(12pxごと)','',10,300,10],['bump','バンパーで弾く速さ','',200,1000,20],['gateM','ゲートの倍率','倍',2,5,1],['canV','大砲の弾の速さ','',200,1500,50],['canBrk','大砲の弾が壊す線の数(12pxごと)','個',1,30,1],['tunV','トンネルで運ぶ速さ','',200,1000,50],['boomV','爆発で飛ぶ速さ','',100,900,10],['boomR','爆風の半径','px',20,150,5],['dmgMax','爆風ダメージ(中心)','',0,200,5],['dmgMin','爆風ダメージ(端)','',0,200,5],['stuckT','停止とみなす時間','tick',30,240,10],['hitDmg','接触ダメージ','',0,20,1],['flare','盤面の下辺の幅(上辺の何倍)','倍',1,1.5,.05],['sideG','左右の端のやり直しゴールの幅(下辺の何分の1)','',0,.25,.025],['tunInk','トンネルの長さの上限(なぞった道のり)','px',60,1200,20],['gateLow','×3ゲートを置けない下側の範囲(盤面の高さの何倍)','倍',0,.6,.01],['bumpJit','バンパーで跳ね返る向きのブレ(0.1≒±6°)','',0,.5,.01],['canJit','大砲の撃ち出す向きのブレ(0.05≒±3°)','',0,.3,.01],['boomM','爆発で線を壊した玉の得点の倍率(1=なし)','倍',1,5,1]];
const air=()=>1-RS.airPct/100;
/* 盤面:上辺の幅 W、下辺の幅 W×flare(1なら長方形、1より大きいと台形)。
   下辺の左右の端 sideG ぶんは誰のものでもない「やり直しゴール」(入った玉はランダムな位置から打ち直し)。残りを人数で等分する */
const EXW=()=>(RS.flare-1)*W/2;                 // 下辺で左右それぞれに広がる幅
const xL=y=>-EXW()*y/H,xR=y=>W+EXW()*y/H;      // 高さ y での左右の壁の位置
const SG=()=>W*RS.flare*RS.sideG;               // やり直しゴール1つの幅
const goalW=N=>(W*RS.flare-2*SG())/N;           // 色のゴール1つの幅
const goalX=(N,i)=>-EXW()+SG()+i*goalW(N);      // i 番目のゴールの左端
const PC=['#ff4d6d','#3b8bff','#ffc21a','#22c47a','#ff8a2a','#a066ff'],PN=['赤','青','黄','緑','橙','紫'],NMAX=6;   // 最大6人
// バージョン表記。公開版は読み込みURLの ?v=コミットID も並べて出す
const VERSION='0.26.2',BUILD=((document.currentScript&&/[?&]v=(\w+)/.exec(document.currentScript.src))||[])[1]||'dev';
const STAMPS=['👍','😂','😮','😱','🔥','👏','🙏','💥','😭','🎉']; // 待ち時間に貼れる絵文字

/* ---------------- pieces(線とギミック) ---------------- */
/* 線   {id,kind:'line',owner,pts:[[x,y]...](整数), hp:[区切りごとの耐久](壊れた区切りは -999)}
   ギミック {id,kind,owner,x,y(整数),a:向き(R120 の番号、3°刻み),st:状態,hp}
   位置はグリッドに縛られず自由。向きは R120 の番号で持つ(三角関数を使わず決定論を保つため) */
/* ギミックの定義 GIM は src/gimmicks.js(1つのギミックの中身はそこに1か所でまとまっている) */
const GIM_KEYS=Object.keys(GIM);
const isLine=p=>p.kind==='line';
const nameOf=k=>k==='line'?'線':GIM[k]?GIM[k].name:k;
const A120=a=>((a|0)%120+120)%120;
const dirOf=a=>R120[A120(a)];
function initSt(kind,x,y,ex){const g=GIM[kind];return g.init?g.init(x,y,ex):{}}
/* 部品を作るだけ(番号は -1。盤面には足さない)。盤面に足すのは addPiece だけで、番号(通し番号 nextId)はそこで振る。
   作ったけれど置かなかった部品が番号を進めることはない(下書き・なぞり確認・CPU の候補・置けなかった行動)。w は互換のために残している引数で、使わない */
function addPiece(w,p){p.id=w.nextId++;w.pieces.push(p);return p}
const hpMax=k=>GIM[k]&&GIM[k].hp||100;
const noHurt=p=>!!(p.fix||GIM[p.kind]&&GIM[p.kind].inf);   // 耐久無限:中央のステージギミック(p.fix)か、種類ごとに壊れない物(GIM[k].inf。α・Ζ)   // ギミックの最大耐久(ふつうは100。トンネルは200)
function makePiece(w,kind,a,x,y,owner,ex){x=Math.round(+x||0);y=Math.round(+y||0);if(GIM[kind].stage)owner=-1;return{id:-1,kind,a:GIM[kind].rot?A120(a):0,x,y,owner,st:initSt(kind,x,y,ex),hp:hpMax(kind)}}
function makeLine(w,pts,owner){return{id:-1,kind:'line',owner,pts:pts.map(q=>[Math.round(+q[0]||0),Math.round(+q[1]||0)]),hp:pts.slice(1).map(()=>RS.lineHp)}}
function lenOf(pts){let s=0;for(let i=1;i<pts.length;i++){const dx=pts[i][0]-pts[i-1][0],dy=pts[i][1]-pts[i-1][1];s+=Math.sqrt(dx*dx+dy*dy)}return s}
/* 引いた跡を SEGL ごとの点に並べ直す(線を引く操作と、サンプル・ランダムの盤面で共通)。lim はこの線に使える長さの残り */
function strokeAdd(s,x,y,lim){
  let dx=x-s.fx,dy=y-s.fy,d=Math.sqrt(dx*dx+dy*dy);
  while(d>=SEGL){const nx=s.fx+dx/d*SEGL,ny=s.fy+dy/d*SEGL,q=[Math.round(nx),Math.round(ny)],l=s.pts[s.pts.length-1],ex=q[0]-l[0],ey=q[1]-l[1],sl=Math.sqrt(ex*ex+ey*ey);
    if(s.len+sl>lim)return true;s.pts.push(q);s.len+=sl;s.fx=nx;s.fy=ny;dx=x-s.fx;dy=y-s.fy;d=Math.sqrt(dx*dx+dy*dy)}
  return false}
function strokeEnd(s,x,y,lim){const l=s.pts[s.pts.length-1],q=[Math.round(x),Math.round(y)],dx=q[0]-l[0],dy=q[1]-l[1],d=Math.sqrt(dx*dx+dy*dy);if(d>=4&&d<=SEGL+2&&s.len+d<=lim){s.pts.push(q);s.len+=d}}
const strokeNew=(x,y)=>({pts:[[Math.round(x),Math.round(y)]],fx:x,fy:y,len:0});
function strokeOf(poly,lim){const s=strokeNew(poly[0][0],poly[0][1]);lim=lim||1e9;for(let i=1;i<poly.length;i++)if(strokeAdd(s,poly[i][0],poly[i][1],lim))break;const z=poly[poly.length-1];strokeEnd(s,z[0],z[1],lim);return s.pts}
// 線を引ける範囲に収める(線の太さぶん内側)
function clampPt(x,y){y=Math.max(GY0+LR+1,Math.min(GYB-LR-1,y));x=Math.max(xL(y)+LR+1,Math.min(xR(y)-LR-1,x));return[x,y]}

/* ---------------- geometry (deterministic: + - * / sqrt only) ---------------- */
function closest(px,py,ax,ay,bx,by){const dx=bx-ax,dy=by-ay,l2=dx*dx+dy*dy;let t=l2>0?((px-ax)*dx+(py-ay)*dy)/l2:0;t=t<0?0:t>1?1:t;return[ax+dx*t,ay+dy*t]}
function ptSeg(px,py,ax,ay,bx,by){const c=closest(px,py,ax,ay,bx,by),dx=px-c[0],dy=py-c[1];return Math.sqrt(dx*dx+dy*dy)}
function ptShape(x,y,s){if(s.k===0){const dx=x-s.x,dy=y-s.y;return Math.sqrt(dx*dx+dy*dy)-s.r}return ptSeg(x,y,s.ax,s.ay,s.bx,s.by)-s.r}
// 線分 a→b が当たり判定のどれかにさえぎられるか(skip の部品と仕切りは見ない)。風の届く・届かないに使う
function occluded(shapes,ax,ay,bx,by,skip){const x0=Math.min(ax,bx),x1=Math.max(ax,bx),y0=Math.min(ay,by),y1=Math.max(ay,by);
  for(const s of shapes){if(s.wall||s.pid===skip||s.x1<x0||s.x0>x1||s.y1<y0||s.y0>y1)continue;
    if(s.k===0?ptSeg(s.x,s.y,ax,ay,bx,by)<s.r:segSeg(ax,ay,bx,by,s.ax,s.ay,s.bx,s.by)<s.r)return true}
  return false}
const cross=(ax,ay,bx,by,px,py)=>(bx-ax)*(py-ay)-(by-ay)*(px-ax);
// 線分どうしの距離(交差していれば0)
function segSeg(ax,ay,bx,by,cx,cy,dx,dy){
  const d1=cross(cx,cy,dx,dy,ax,ay),d2=cross(cx,cy,dx,dy,bx,by),d3=cross(ax,ay,bx,by,cx,cy),d4=cross(ax,ay,bx,by,dx,dy);
  if(((d1>0&&d2<0)||(d1<0&&d2>0))&&((d3>0&&d4<0)||(d3<0&&d4>0)))return 0;
  return Math.min(ptSeg(ax,ay,cx,cy,dx,dy),ptSeg(bx,by,cx,cy,dx,dy),ptSeg(cx,cy,ax,ay,bx,by),ptSeg(dx,dy,ax,ay,bx,by))}
function C(x,y,r,o){const s={k:0,x,y,r,e:RS.eBlock};Object.assign(s,o);s.x0=x-r;s.x1=x+r;s.y0=y-r;s.y1=y+r;return s}
function S(ax,ay,bx,by,r,o){const s={k:1,ax,ay,bx,by,r,e:RS.eBlock};Object.assign(s,o);s.x0=Math.min(ax,bx)-r;s.x1=Math.max(ax,bx)+r;s.y0=Math.min(ay,by)-r;s.y1=Math.max(ay,by)+r;return s}
/* 占める場所(重なりと範囲の判定用):カプセル [ax,ay,bx,by,半径] の列 */
function fpOf(p){
  if(isLine(p)){const o=[];for(let i=0;i<p.hp.length;i++)if(p.hp[i]>0){const a=p.pts[i],b=p.pts[i+1];o.push([a[0],a[1],b[0],b[1],LR])}return o}
  const g=GIM[p.kind];return g&&g.fp?g.fp(p):[];
}
const capHit=(a,b)=>!(Math.min(a[0],a[2])-a[4]>Math.max(b[0],b[2])+b[4]||Math.max(a[0],a[2])+a[4]<Math.min(b[0],b[2])-b[4]||Math.min(a[1],a[3])-a[4]>Math.max(b[1],b[3])+b[4]||Math.max(a[1],a[3])+a[4]<Math.min(b[1],b[3])-b[4])&&segSeg(a[0],a[1],a[2],a[3],b[0],b[1],b[2],b[3])<a[4]+b[4];
function overlaps(p,q){const a=fpOf(p),b=fpOf(q);for(const x of a)for(const y of b)if(capHit(x,y))return true;return false}
const isHid=p=>!isLine(p)&&!!(GIM[p.kind]&&GIM[p.kind].hidden);
const blocks=(p,q)=>!isHid(p)&&!isHid(q)&&overlaps(p,q);   // 置く邪魔になるか(かくれ線は場所を明かさないよう、重なっても邪魔にしない)
const playKinds=w=>w.kinds||GIM_PLAY;   // 試合で置けるギミック(基本セットのみなら GIM_BASIC)
/* 同時配置で被ったあとの置き直し:w.excl={c:[除外する場所のカプセル],ban:{席:[もう置けない種類]}}。置き直しが終われば消す */
const EXCL_R=90;   // 被った場所のまわりを、これだけ広げて除外する
const banned=(w,seat,k)=>!!(w.excl&&w.excl.ban[seat]&&w.excl.ban[seat].includes(k));
const azHas=(w,seat,k)=>(k==='alpha'||k==='zeta')&&w.pieces.some(q=>q.kind===k&&q.owner===seat);   // α・Ζ は1人1つずつまで
const useKinds=(w,seat)=>playKinds(w).filter(k=>!banned(w,seat,k)&&!azHas(w,seat,k));   // その人がいま置けるギミック
const exclKey=w=>w.excl?JSON.stringify(w.excl):'';

function gimShapes(p){const g=GIM[p.kind];return g&&g.shapes?g.shapes(p):[]}   // ゲート・トンネルは当たり判定なし(通過で反応する)
/* 線の当たり判定:区切りごとの丸い棒。つなぎ目も丸いので玉は引っかからずに転がる */
function lineShapes(pieces){const out=[];for(const p of pieces){if(!isLine(p))continue;for(let i=0;i<p.hp.length;i++){if(p.hp[i]<=0)continue;const a=p.pts[i],b=p.pts[i+1];out.push(S(a[0],a[1],b[0],b[1],LR,{pid:p.id,ci:i}))}}return out}
function dividerShapes(N){const a=[],e=SG()>0?1:0;for(let i=1-e;i<N+e;i++){const bx=goalX(N,i);a.push(S(bx,DIVY,bx,H+20,2,{wall:1}))}return a}

/* ---------------- world ---------------- */
/* ゴールの並び:w.go があれば左から k 番目のゴールは席 w.go[k] のもの。なければ席の順をゴールのずらし shift だけ回す */
const gOwn=(w,s)=>w.go?w.go[s]:(s+w.shift)%w.N,gSlot=(w,seat)=>{for(let s=0;s<w.N;s++)if(gOwn(w,s)===seat)return s;return 0};
const validPerm=(o,N)=>Array.isArray(o)&&o.length===N&&[...o].sort((a,b)=>a-b).every((v,i)=>v===i)?o.map(v=>v|0):null;
function newWorld(N){return{N:N||2,shift:0,pieces:[],nextId:1,balls:[],tally:new Array(Math.max(4,N||2)).fill(0),ev:[],done:[],tick:0,shot:0,seed:12345,cs:null}}
/* 盤面の写し(CPU の先読み・検証用)。部品は中身まで丸ごと写す(ギミックの状態の中の配列も)。写した盤面をいじっても本物は変わらない
   (浅い写しだと、状態の中の配列を書き換えるギミックを足したとき、先読みが本物の盤面を書き換えて端末ごとにずれる) */
const dcopy=v=>Array.isArray(v)?v.map(dcopy):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).map(k=>[k,dcopy(v[k])])):v;
const copyPiece=dcopy;
function cloneWorld(w){return{lnc:w.lnc,rev:w.rev,azPt:w.azPt,gc:w.gc?w.gc.slice():undefined,N:w.N,shift:w.shift,go:w.go&&w.go.slice(),kinds:w.kinds&&w.kinds.slice(),excl:w.excl&&dcopy(w.excl),gb:w.gb,pieces:w.pieces.map(copyPiece),nextId:w.nextId,balls:[],tally:[...w.tally],ev:[],done:[],tick:w.tick|0,shot:0,seed:w.seed,cs:null}}   // ティック数も引き継ぐ(鬼の首の火の時刻を予測と同じにする)
const pById=(w,id)=>w.pieces.find(p=>p.id===id);
function rng(seed,a,b,c){let h=(seed^Math.imul(a|0,0x9E3779B1)^Math.imul(b|0,0x85EBCA77)^Math.imul(c|0,0xC2B2AE3D))|0;h=Math.imul(h^(h>>>16),0x7feb352d);h=Math.imul(h^(h>>>15),0x846ca68b);h^=h>>>16;return(h>>>0)/4294967296}
function addBall(w,x,y,vx,vy){const b={id:w.nextId++,x,y,vx,vy,age:0,boom:0,hs:0,hx:new Float64Array(241),hy:new Float64Array(241),pt:[],ct:[],got:[],bg:[],val:1,held:0,proj:0,tun:null,tn:0,nc:0,brk:0,dead:null};w.balls.push(b);return b}
/* 首振りの発射口と釘(w.lnc のとき。試合の初期):盤面の上に人数分の発射口が並び、それぞれ下向き ±LNC_A(R120 の番号。3°刻み)のあいだを
   一定の速さで首を振る(角度は盤面のティック数と発射口ごとのずれから決まる。三角関数は使わない)。玉は発射口の向きに LNC_V で撃ち出され、
   すぐ下の釘(PEGS)に当たって散らばる。w.lnc がない盤面は前のまま(レールの好きな位置から落とす) */
const LNC_A=15,LNC_P=150,LNC_V=320,LNC_Y=RAILY;
const lncX=(N,i)=>Math.round(W*(2*i+1)/(2*N));
function lncA(w,i){const off=Math.floor(rng(w.seed,23,i,0)*LNC_P),m=((w.tick|0)+off)%LNC_P,tri=m<LNC_P/2?m:LNC_P-m;return 30+Math.floor(tri*2*LNC_A/(LNC_P/2))-LNC_A}   // 30=真下。-A〜+A を往復
function lncVec(w,i){const d=dirOf(lncA(w,i));return[lncX(w.N,i)+Math.round(d[0]*12),LNC_Y+Math.round(d[1]*12),d[0]*LNC_V,d[1]*LNC_V]}   // 発射口 i から出る玉の位置と速さ
function fireL(w,i){const v=lncVec(w,i),b=addBall(w,v[0],v[1],v[2],v[3]);w.shot=b.id;return b}
// 釘:3段、横40pxおき(段ごとに20pxずらす)。壁や線との間に玉(直径18)が挟まらない位置だけ
const PEGS=(()=>{const a=[];[56,76,96].forEach((y,r)=>{for(let x=r%2?40:60;x<=W-40;x+=40)a.push(C(x,y,3,{peg:1}))});return a})();
// 試合の落下の予定:i 球目を t=i*gap に。首振りの発射口なら発射口 l を順に回す(始めの発射口は種から)。レールなら位置 s と向き d を種から
function dropQ(seed,ph,n,gap,N,lnc){const q=[],off=Math.floor(rng(seed,ph,0,3)*N);for(let i=0;i<n;i++)q.push(lnc?{t:i*gap,l:(i+off)%N}:{t:i*gap,s:Math.min(32,Math.floor(rng(seed,ph,i,1)*33)),d:rng(seed,ph,i,2)<.5?-1:1});return q}
const fireQ=(w,z)=>z.l!=null?fireL(w,z.l):fire(w,z.s,z.d);
const fireAny=(w,st,dr)=>w.lnc?fireL(w,st%w.N):fire(w,st,dr);   // CPU の試し打ち:首振りなら段の番号を発射口に読みかえる
// ラウンド(落下)の区切り:ギミックの round を配置順に呼ぶ(ボタン・カニが元に戻る)。落下の終わり endAll(試合・ラボ)と cpuDuel の落下のあとで呼ぶ。CPU の試し打ちは念のため始めにも呼ぶ
// 1人が試合で置けるギミックの総数(試合の流れのギミックの段階の回数の合計)と、そこから決まる α→Ζ の点(100÷総数を10の位で切り捨て。2つなら50、3つなら30、最低10)
const gimPer=()=>FLOW.reduce((n,f)=>n+(f.k==='place'&&f.what==='g'?(f.rounds|0):0),0);
const azPtOf=n=>n<=2?50:Math.max(10,Math.floor(100/n/10)*10);
function roundStart(w){for(const p of w.pieces){const g=GIM[p.kind];if(g&&g.round)g.round(w,p)}}
function fire(w,step,dir){const b=addBall(w,30+15*step,RAILY,dir*RS.inherit,RS.drop);w.shot=b.id;return b}
function inPlay(w){if(w.balls.length)return true;for(const p of w.pieces){const g=GIM[p.kind];if(g&&g.busy&&g.busy(p))return true}return false}   // 動いているギミック(掘っているドリル)があれば、玉がなくても盤面の時間を進める
function shapesNow(w){if(!w.cs)w.cs=lineShapes(w.pieces);const out=w.cs.slice();for(const p of w.pieces)if(!isLine(p))out.push(...gimShapes(p));if(w.lnc)out.push(...PEGS);return out.concat(dividerShapes(w.N))}
const ckey=s=>s.pid*4096+(s.ci!=null?s.ci:4095);
// 向きのブレ:速度 (vx,vy) に垂直な成分を (2u-1)×J だけ足して、元の速さに戻す(三角関数を使わない。u は rng から)
function jit(b,u,J){if(!(J>0))return;const L=Math.sqrt(b.vx*b.vx+b.vy*b.vy);if(L<1e-9)return;const e=(u*2-1)*J,x=b.vx-b.vy*e,y=b.vy+b.vx*e,L2=Math.sqrt(x*x+y*y);b.vx=x*L/L2;b.vy=y*L/L2}
function dmg(p,ci,v){if(ci!=null){if(p.hp[ci]>0)p.hp[ci]-=v}else p.hp-=v}
function hit(w,b,p,s,cx,cy){
  if(!s.nodmg&&!noHurt(p))dmg(p,s.ci,b.rock?RS.hitDmg*ROCK_DMG:RS.hitDmg);   // 大岩は玉より大きく削る   // nodmg:耐久をギミック自身が区切りごとに持つもの(蔦)
  const g=GIM[p.kind];if(g&&g.hit)g.hit(w,b,p,s);
  w.ev.push({t:'hit',pid:p.id,x:cx,v:Math.sqrt(b.vx*b.vx+b.vy*b.vy)});
}
const rb=b=>b.r||BR;   // 玉の半径(大岩だけ大きい)
function resolve(w,b,s){const br=rb(b);
  if(b.x+br<s.x0||b.x-br>s.x1||b.y+br<s.y0||b.y-br>s.y1)return;
  let cx,cy;if(s.k===0){cx=s.x;cy=s.y}else{const c=closest(b.x,b.y,s.ax,s.ay,s.bx,s.by);cx=c[0];cy=c[1]}
  const dx=b.x-cx,dy=b.y-cy,d2=dx*dx+dy*dy,R=s.r+br;if(d2>=R*R)return;
  const p=s.pid?pById(w,s.pid):null;
  {const g=p&&GIM[p.kind];if(g&&g.grab&&g.grab(w,b,p,cx,cy))return}   // つかむギミック(大砲)
  const d=Math.sqrt(d2);let nx=0,ny=-1;if(d>1e-9){nx=dx/d;ny=dy/d}
  b.x=cx+nx*R;b.y=cy+ny*R;
  if(s.bump){b.vx=nx*RS.bump;b.vy=ny*RS.bump;jit(b,rng(w.seed,b.id,b.age,71),RS.bumpJit)}
  else{const e=s.wall?RS.eWall:RS.eBlock;let rvx=b.vx,rvy=b.vy;const vn=rvx*nx+rvy*ny;
    if(vn<0){rvx-=(1+e)*vn*nx;rvy-=(1+e)*vn*ny;if(vn<-20){const v2=rvx*nx+rvy*ny,tx=rvx-v2*nx,ty=rvy-v2*ny;rvx-=tx*RS.fr;rvy-=ty*RS.fr}b.vx=rvx;b.vy=rvy}}
  if(p){const k=ckey(s);if(!b.ct.includes(k)){b.ct.push(k);if(!b.pt.includes(k))hit(w,b,p,s,cx,cy)}}
}
const free=b=>!b.held&&!b.tun&&!b.proj;
/* 一番深くめり込んでいる形を選ぶ。線は短い棒をつないだものなので、浅い順(配列順)に押し返すと
   となりの棒の丸い端に先に当たって横へはじかれる。深いものから1つずつ押し返せば、つなぎ目でもまっすぐ跳ねる */
function deepest(b,shapes){let best=null,bd=0;const br=rb(b);
  for(const s of shapes){if(b.x+br<s.x0||b.x-br>s.x1||b.y+br<s.y0||b.y-br>s.y1)continue;let cx,cy;if(s.k===0){cx=s.x;cy=s.y}else{const c=closest(b.x,b.y,s.ax,s.ay,s.bx,s.by);cx=c[0];cy=c[1]}
    const dx=b.x-cx,dy=b.y-cy,d2=dx*dx+dy*dy,R=s.r+br;if(d2>=R*R)continue;const pen=R-Math.sqrt(d2);if(pen>bd){bd=pen;best=s}}
  return best}
function collideBalls(w){const B=w.balls;for(let i=0;i<B.length;i++)for(let j=i+1;j<B.length;j++){const a=B[i],c=B[j];if(a.dead||c.dead||!free(a)||!free(c))continue;const dx=c.x-a.x,dy=c.y-a.y,d2=dx*dx+dy*dy;
  if(a.rock||c.rock){bigBalls(a,c,dx,dy,d2);continue}/* 大岩:大きさと重さを入れてぶつける */if(d2>=4*BR*BR||d2<1e-12)continue;const d=Math.sqrt(d2),nx=dx/d,ny=dy/d,o=(2*BR-d)/2;a.x-=nx*o;a.y-=ny*o;c.x+=nx*o;c.y+=ny*o;const vr=(c.vx-a.vx)*nx+(c.vy-a.vy)*ny;if(vr<0){const j2=-(1+RS.eBall)*vr/2;a.vx-=j2*nx;a.vy-=j2*ny;c.vx+=j2*nx;c.vy+=j2*ny}}}
function bigBalls(a,c,dx,dy,d2){const ra=rb(a),rc=rb(c),R=ra+rc;if(d2>=R*R||d2<1e-12)return;const ma=a.m||1,mc=c.m||1,d=Math.sqrt(d2),nx=dx/d,ny=dy/d,o=R-d;
  a.x-=nx*o*mc/(ma+mc);a.y-=ny*o*mc/(ma+mc);c.x+=nx*o*ma/(ma+mc);c.y+=ny*o*ma/(ma+mc);
  const vr=(c.vx-a.vx)*nx+(c.vy-a.vy)*ny;if(vr<0){const j=-(1+RS.eBall)*vr/(1/ma+1/mc);a.vx-=j/ma*nx;a.vy-=j/ma*ny;c.vx+=j/mc*nx;c.vy+=j/mc*ny}}
/* 大砲の弾:線は触れたそばから区切りごと壊して突き抜ける。それ以外(ギミック・仕切り・外壁)に当たったら普通の玉に戻る */
const CAN_GDMG=20;   // 大砲の弾がギミックに当たったときのダメージ(v0.26.0)
function projStep(w,b,shapes){
  for(const p of w.pieces){if(!isLine(p))continue;for(let i=0;i<p.hp.length;i++){if(p.hp[i]<=0)continue;const a=p.pts[i],c=p.pts[i+1],ex=b.x-a[0],ey=b.y-a[1];if(ex*ex+ey*ey>40*40)continue;
    if(ptSeg(b.x,b.y,a[0],a[1],c[0],c[1])<BR+LR){p.hp[i]=0;w.ev.push({t:'blast',x:(a[0]+c[0])/2,y:(a[1]+c[1])/2});if(++b.brk>=RS.canBrk){b.proj=0;return}}}}
  for(const s of shapes){if(s.ci!=null)continue;if(b.x+BR<s.x0||b.x-BR>s.x1||b.y+BR<s.y0||b.y-BR>s.y1)continue;if(s.pid===b.nc)continue;if(ptShape(b.x,b.y,s)<BR){
    if(s.pid){const q=pById(w,s.pid);if(q&&!isLine(q)&&!noHurt(q)&&!s.nodmg){q.hp-=CAN_GDMG;w.ev.push({t:'dmg',x:q.x,y:q.y,v:CAN_GDMG})}}   // 弾がギミックに当たると CAN_GDMG のダメージ(そのあとはふつうの玉)
    b.proj=0;return}}
  if(b.x<xL(b.y)+BR||b.x>xR(b.y)-BR||b.y<BR)b.proj=0;
}
/* 左右の壁(斜め)。内向きの法線 n に沿って押し戻し、法線方向の速さを反発係数で返す */
function sideWalls(b){
  const e=EXW(),L=Math.sqrt(H*H+e*e),nx=H/L,ny=e/L,BR=rb(b);
  let d=(b.x-xL(b.y))*nx;                         // 左の壁からの距離(n=(nx,ny))
  if(d<BR){b.x+=nx*(BR-d);b.y+=ny*(BR-d);const vn=b.vx*nx+b.vy*ny;if(vn<0){b.vx-=(1+RS.eWall)*vn*nx;b.vy-=(1+RS.eWall)*vn*ny}}
  d=(xR(b.y)-b.x)*nx;                             // 右の壁からの距離(n=(-nx,ny))
  if(d<BR){b.x-=nx*(BR-d);b.y+=ny*(BR-d);const vn=-b.vx*nx+b.vy*ny;if(vn<0){b.vx+=(1+RS.eWall)*vn*nx;b.vy-=(1+RS.eWall)*vn*ny}}
}
/* 通過で反応するギミック(ゲート・トンネル入口)。配置順に見て、pass が true を返したらそこまで */
function triggers(w,b,shapes){for(const p of w.pieces){const g=GIM[p.kind];if(g&&g.pass&&g.pass(w,b,p,shapes))return}}   // shapes:いまの当たり判定(風が障害物にさえぎられるかを見る)
function substep(w,shapes){
  for(const b of w.balls){
    if(b.dead||b.held)continue;
    if(b.tun){tunStep(w,b);continue}
    if(b.nc){const p=pById(w,b.nc);if(!p)b.nc=0;else{const dx=b.x-p.x,dy=b.y-p.y;const rr=CAN_R+BR+12;if(dx*dx+dy*dy>rr*rr)b.nc=0}}
    if(!b.proj)b.vy+=RS.g*DT;b.x+=b.vx*DT;b.y+=b.vy*DT;b.ct=[];
    if(b.proj)projStep(w,b,shapes);
    if(!b.proj)for(let pass=0;pass<4;pass++){const s=deepest(b,shapes);if(!s)break;resolve(w,b,s);if(b.dead||b.held)break}
    if(b.dead||b.held)continue;
    sideWalls(b);
    {const br=rb(b);if(b.y<br){b.y=br;if(b.vy<0)b.vy=-b.vy*RS.eWall}}
    b.pt=b.ct;
    if(!b.rock)triggers(w,b,shapes);   // 大岩はゲート・トンネル・コインなど通過で反応するものを素通りする
    if(b.dead)continue;   // 通過で消えた玉(鬼の首の火)
    if(b.y>GOALY&&SG()>0&&(b.x<goalX(w.N,0)||b.x>goalX(w.N,w.N))){if((b.rf|0)<RF_MAX&&!b.rock)refire(w,b);else{b.dead='side';w.ev.push({t:'vanish',x:b.x,y:b.y,why:'side'})}continue}
    if(b.y>GOALY){let i=Math.floor((b.x-goalX(w.N,0))/goalW(w.N));i=i<0?0:i>=w.N?w.N-1:i;const own=gOwn(w,i);
      if(b.rock){(w.gc||(w.gc=[]))[i]=w.tick+ROCK_CLOSE;w.ev.push({t:'gclose',i,p:own,x:b.x,y:GOALY});b.dead='goal';b.res='rock';continue}   // 大岩が入ったゴールはしばらく使えない
      if(w.gc&&w.gc[i]>w.tick){b.dead='closed';w.ev.push({t:'vanish',x:b.x,y:GOALY,why:'closed'});continue}   // 使えないゴールに入った玉は消える(点は入らない)
      w.tally[own]+=b.val;w.ev.push({t:'goal',p:own,v:b.val,x:b.x,y:GOALY,bid:b.id});b.dead='goal';b.res='g'+own}
  }
  collideBalls(w);
}
// やり直しゴールに入った玉:同じ玉を発射レールのランダムな位置(玉のIDと回数から決まる)に戻し、ふつうの発射と同じ速さで打ち直す。
// 倍率(val)と、通ったゲートの記録(got)はそのまま持ち越す。バンパーの記録(bg)は消すので、打ち直した玉はバンパーでもう一度点が入る
const RF_MAX=30;
function refire(w,b){
  if(w.lnc){const n=b.rf|0,i=Math.floor(rng(w.seed,b.id,n,61)*w.N),v=lncVec(w,i);   // 首振りの発射口のどれかから、いまの向きで打ち直す
    w.ev.push({t:'refire',x:b.x,y:GOALY,nx:v[0],ny:v[1],bid:b.id});resetBall(b,v[0],v[1],v[2],v[3],n);return}
  const n=b.rf|0,s=Math.min(32,Math.floor(rng(w.seed,b.id,n,61)*33)),d=rng(w.seed,b.id,n,62)<.5?-1:1,nx=30+15*s;
  w.ev.push({t:'refire',x:b.x,y:GOALY,nx,ny:RAILY,bid:b.id});
  resetBall(b,nx,RAILY,d*RS.inherit,RS.drop,n);
}
function resetBall(b,x,y,vx,vy,n){b.x=x;b.y=y;b.vx=vx;b.vy=vy;b.boom=0;b.age=0;b.hs=0;b.hx[0]=b.x;b.hy[0]=b.y;b.pt=[];b.ct=[];b.nc=0;b.brk=0;b.tn=0;b.proj=0;b.rf=n+1;b.bg=[];b.az=0;b.agz=null}   // α を通った記録はやり直しで消える
function explode(w,b){
  const R=RS.boomR,boomDmg=d=>Math.floor(RS.dmgMax-(RS.dmgMax-RS.dmgMin)*d/R);let broke=false;
  for(const p of w.pieces){
    if(isLine(p)){let best=null;for(let i=0;i<p.hp.length;i++){if(p.hp[i]<=0)continue;const a=p.pts[i],c=p.pts[i+1],ex=b.x-a[0],ey=b.y-a[1],lim=R+SEGL+LR+4;if(ex*ex+ey*ey>lim*lim)continue;
        const d=Math.max(0,ptSeg(b.x,b.y,a[0],a[1],c[0],c[1])-LR);if(d<=R){const v=boomDmg(d);if(p.hp[i]-v<=0)broke=true;p.hp[i]-=v;if(!best||v>best.v)best={t:'dmg',x:(a[0]+c[0])/2,y:(a[1]+c[1])/2,v}}}
      if(best)w.ev.push(best)}   /* 線は一番強く当たった所にだけダメージの数字を出す */
    else{if(noHurt(p))continue;   // 耐久無限(中央のステージギミック・α・Ζ)
      {const g=GIM[p.kind];if(g&&g.hurt){g.hurt(w,p,(x,y,m)=>{const dx=x-b.x,dy=y-b.y,d=Math.max(0,Math.sqrt(dx*dx+dy*dy)-m);return d<=R?boomDmg(d):0});continue}}   // 区切りごとに壊れるギミック(蔦)
      const sh=gimShapes(p);if(!sh.length)continue;let d=1e9;for(const s of sh)d=Math.min(d,Math.max(0,ptShape(b.x,b.y,s)));if(d<=R){const v=boomDmg(d);p.hp-=v;w.ev.push({t:'dmg',x:p.x,y:p.y,v})}}
  }
  // 爆発で線を壊した玉は得点の倍率が boomM 倍(1回の爆発につき1回。何区切り壊しても同じ)
  if(broke&&RS.boomM>1){b.val*=RS.boomM;w.ev.push({t:'boomx',x:b.x,y:b.y,v:b.val,m:RS.boomM})}
  for(const o of w.balls){if(o===b||o.dead||!free(o))continue;const dx=o.x-b.x,dy=o.y-b.y,d=Math.sqrt(dx*dx+dy*dy);if(d<R&&d>1e-9){o.vx+=dx/d*RS.push;o.vy+=dy/d*RS.push}}
  const u=rng(w.seed,b.id,b.age,b.boom),k=Math.min(24,Math.floor(u*25)),a=A25[k];
  b.vx=a[0]*RS.boomV;b.vy=-a[1]*RS.boomV;b.boom++;b.hs=b.age;
  w.ev.push({t:'boom',x:b.x,y:b.y,bid:b.id});
}
function tick(w){
  for(const p of w.pieces){const g=GIM[p.kind];if(g&&g.tick)g.tick(w,p)}   // 毎ティックの始めに動くギミック(大砲の発射)
  const ar=air();
  for(const b of w.balls){if(!free(b))continue;b.vx*=ar;b.vy*=ar;const v2=b.vx*b.vx+b.vy*b.vy;if(v2>RS.vmax*RS.vmax){const v=Math.sqrt(v2);b.vx=b.vx/v*RS.vmax;b.vy=b.vy/v*RS.vmax}}
  const shapes=shapesNow(w);
  for(let k=0;k<SUB;k++)substep(w,shapes);
  const T=Math.min(240,RS.stuckT|0);
  for(const b of w.balls){
    if(b.dead)continue;
    b.age++;const k=b.age%241;b.hx[k]=b.x;b.hy[k]=b.y;
    if(!free(b))b.hs=b.age;
    else if(b.age-b.hs>=T){const j=(b.age-T)%241,dx=b.x-b.hx[j],dy=b.y-b.hy[j];if(dx*dx+dy*dy<RS.stuckD*RS.stuckD){if(b.rock){b.dead='stuck';w.ev.push({t:'vanish',x:b.x,y:b.y,why:'rock'})}else if(b.boom<RS.boomMax)explode(w,b);else{b.dead='stuck';w.ev.push({t:'vanish',x:b.x,y:b.y,why:'stuck'})}}}
    if(!b.dead&&b.age>RS.life){b.dead='time';w.ev.push({t:'vanish',x:b.x,y:b.y,why:'time'})}
  }
  for(const b of w.balls)if(b.dead){const r=b.res||b.dead;w.done.push({id:b.id,res:r});if(b.id===w.shot)w.res=r}
  w.balls=w.balls.filter(b=>!b.dead);
  let ch=false;
  for(const p of w.pieces){
    if(isLine(p)){for(let i=0;i<p.hp.length;i++){const v=p.hp[i];if(v<=0&&v>-999){p.hp[i]=-999;ch=true;const a=p.pts[i],c=p.pts[i+1];w.ev.push({t:'break',x:(a[0]+c[0])/2,y:(a[1]+c[1])/2,p:p.owner,ln:1})}}} /* 線は区切りごとに欠けていく */
    else if(noHurt(p))p.hp=hpMax(p.kind);   /* 耐久無限:ほかの道で減っても元に戻す */
    else if(p.hp<=0){w.ev.push({t:'break',x:p.x,y:p.y,p:p.owner,big:1});const g=GIM[p.kind];if(g&&g.broke)g.broke(w,p)}   /* ピニャータは中身を出す */
  }
  const n0=w.pieces.length;w.pieces=w.pieces.filter(p=>isLine(p)?p.hp.some(v=>v>0):p.hp>0);
  if(ch||w.pieces.length!==n0){w.cs=null;for(const b of w.balls)if(b.held&&!pById(w,b.held))b.held=0}
  w.tick++;
}
function runShot(w,step,dir,maxT){fire(w,step,dir);w.res=null;let n=0;while(inPlay(w)&&n<(maxT||20000)){tick(w);n++;if(w.ev.length>300)w.ev.length=0;if(w.done.length>50)w.done.length=0}return w.res||'time'}

/* ---------------- placement ---------------- */
// ゴールを塞ぐ配置の禁止(初期はなし)。オンラインではホストの設定を全員で使う
let goalBlock=false;   // ラボの設定。試合では盤面が持つ w.gb を使う(端末の設定に左右されない)
const gbOf=w=>w.gb!=null?!!w.gb:goalBlock;
/* part:トンネルの入口だけを置こうとしているとき(出口の条件は見ない) */
function validate(w,c,part){
  const fp=fpOf(c);
  if(isLine(c)){if(c.pts.length<2)return'線が短すぎます';for(let i=1;i<c.pts.length;i++){const a=c.pts[i-1],b=c.pts[i],dx=b[0]-a[0],dy=b[1]-a[1];if(dx*dx+dy*dy>(SEGL+2)*(SEGL+2))return'線の形式が正しくありません'}}
  for(const k of fp)for(const[x,y]of[[k[0],k[1]],[k[2],k[3]]])if(y-k[4]<GY0-.01||y+k[4]>GYB+.01||x-k[4]<xL(y)-.01||x+k[4]>xR(y)+.01)return'盤面の外にはみ出します';
  for(const p of w.pieces){if(isLine(c)&&isLine(p))continue;if(blocks(c,p))return isLine(c)||isLine(p)?'線とギミックは重ねられません':'他のギミックと重なっています'}   /* 線どうしは重ねてよい */
  {const g=GIM[c.kind];if(g&&g.check){const e=g.check(c,part,w);if(e)return e}}
  if(w.excl&&!isLine(c)){if(banned(w,c.owner,c.kind))return'被ったギミックはもう置けません';for(const k of fp)for(const z of w.excl.c)if(capHit(k,z))return'被った場所(赤い所)には置けません'}
  if(gbOf(w)&&!part){const bad=reach(w,c);if(bad.length)return`${bad.join('・')}のゴールが塞がります`}
  return'';
}
const frac=v=>Math.abs(v-1/3)<.005?'1/3':Math.round(v*100)+'%'; // 割合の表示
function reach(w,cand){
  const ps=w.pieces.concat(cand?[cand]:[]);
  const shapes=lineShapes(ps).concat(...ps.filter(p=>!isLine(p)).map(gimShapes)).concat(dividerShapes(w.N));
  const X0=-Math.ceil(EXW()/15)*15,CW=Math.round((W-2*X0)/15),CH=56,free=new Uint8Array(CW*CH),seen=new Uint8Array(CW*CH),q=[];
  for(let j=0;j<CH;j++)for(let i=0;i<CW;i++){const x=X0+7.5+15*i,y=7.5+15*j;if(x<xL(y)+BR||x>xR(y)-BR)continue;
    let ok=true;for(const s of shapes){if(x+16<s.x0||x-16>s.x1||y+16<s.y0||y-16>s.y1)continue;if(ptShape(x,y,s)<BR-2){ok=false;break}}free[j*CW+i]=ok?1:0}
  for(let i=0;i<CW;i++){const k=2*CW+i;if(free[k]){seen[k]=1;q.push(k)}}
  while(q.length){const k=q.pop(),i=k%CW,j=(k-i)/CW;for(const[a,b2]of[[1,0],[-1,0],[0,1],[0,-1]]){const ni=i+a,nj=j+b2;if(ni<0||nj<0||ni>=CW||nj>=CH)continue;const nk=nj*CW+ni;if(free[nk]&&!seen[nk]){seen[nk]=1;q.push(nk)}}}
  const bad=[];
  for(let s=0;s<w.N;s++){let ok=false;for(let j=0;j<CH&&!ok;j++){const y=7.5+15*j;if(y<GOALY+6)continue;for(let i=0;i<CW;i++){const x=X0+7.5+15*i;if(x>goalX(w.N,s)&&x<goalX(w.N,s+1)&&seen[j*CW+i]){ok=true;break}}}if(!ok)bad.push(PN[(s+w.shift)%w.N])}
  return bad;
}

/* ---------------- hash & codes ---------------- */
const rsList=()=>PARAMS.map(p=>RS[p[0]]);
function hashOf(w){const s=JSON.stringify([w.N,w.shift,w.seed,rsList(),w.tally,w.pieces.map(p=>isLine(p)?[p.id,'line',p.owner,p.pts,p.hp]:[p.id,p.kind,p.a,p.x,p.y,p.owner,p.hp,Object.keys(p.st).sort().map(k=>p.st[k])].concat(p.fix?['fix']:[]))].concat(w.go?[w.go]:[]).concat(w.lnc?['lnc']:[]));let h=0x811c9dc5;for(let i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,0x01000193)>>>0}return h.toString(16).padStart(8,'0')}
/* 盤面コード:R1. + Base64URL(JSON)。線は ['line',持ち主,点の列,耐久の列]、ギミックは [種類,向き,x,y,持ち主,耐久,状態] */
function encode(w,aim){const o={v:1,N:w.N,sh:w.shift,sd:w.seed,rs:Object.fromEntries(PARAMS.map(p=>[p[0],RS[p[0]]])),t:w.tally,p:w.pieces.map(p=>isLine(p)?['line',p.owner,p.pts,p.hp]:[p.kind,p.a,p.x,p.y,p.owner,p.hp,p.st].concat(p.fix?[1]:[])),a:aim};if(w.go)o.go=w.go;if(w.lnc)o.ln=1;const b=new TextEncoder().encode(JSON.stringify(o));let s='';b.forEach(c=>s+=String.fromCharCode(c));return'R1.'+btoa(s).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'')}
function decode(str){str=str.trim();if(!str.startsWith('R1.'))throw new Error('R1. で始まるコードではありません');let s=str.slice(3).replace(/-/g,'+').replace(/_/g,'/');while(s.length%4)s+='=';const bin=atob(s),u=new Uint8Array(bin.length);for(let i=0;i<bin.length;i++)u[i]=bin.charCodeAt(i);const o=JSON.parse(new TextDecoder().decode(u));
  if(!(o.N>=2&&o.N<=NMAX&&o.N%1===0)||!Array.isArray(o.p))throw new Error('盤面の形式が正しくありません');
  const w=newWorld(o.N);w.shift=(o.sh|0)%o.N;w.seed=o.sd|0;{const g=validPerm(o.go,o.N);if(g)w.go=g}if(o.ln===1)w.lnc=1;if(Array.isArray(o.t))w.tally=w.tally.map((_,i)=>o.t[i]|0);
  let rs=null;if(o.rs&&typeof o.rs==='object'){rs={};for(const[k,,,mn,mx]of PARAMS){const v=+o.rs[k];if(isFinite(v))rs[k]=Math.max(mn,Math.min(mx,v))}}
  for(const q of o.p){if(!Array.isArray(q))continue;const ow=k=>Math.max(0,Math.min(o.N-1,k|0));
    if(q[0]==='line'){const pts=q[2];if(!Array.isArray(pts)||pts.length<2||pts.length>STROKE_MAX)continue;const p=makeLine(w,pts.map(z=>Array.isArray(z)?z:[0,0]),ow(q[1]));
      if(Array.isArray(q[3]))p.hp=p.hp.map((v,i)=>{const h=+q[3][i];return!isFinite(h)?v:h>0?Math.min(1000,h):-999});
      if(!p.hp.some(v=>v>0))continue;
      const fp=fpOf(p);if(fp.some(k=>!(k[1]>=GY0-5&&k[1]<=GYB+5)))continue;addPiece(w,p);continue}
    const[k,a,x,y,o2,hp,st,fx]=q;if(!GIM[k])continue;const p=makePiece(w,k,a|0,x,y,fx===1?-1:ow(o2),st&&typeof st==='object'?st:null);p.hp=Math.max(1,Math.min(hpMax(k),+hp||hpMax(k)));if(fx===1)p.fix=1;
    addPiece(w,p)}
  return{w,aim:Array.isArray(o.a)?o.a:null,rs};
}

/* ---------------- app state ---------------- */
let world=newWorld(2);
const ui={simG:true,coins:true,basic:false,cpuN:0,cpuLv:1,cpuTy:0,ord:[0,1],ordRnd:true,lOrd:[],lOrdRnd:true,balls:[15,30],tool:'pen',ang:0,canV:90,offTimer:true,owner:0,mode:'timing',sweepT:3,swStep:0,swDir:1,swAcc:0,pos:16,dir:1,guide:'none',speed:.5,restore:false,hover:null,touchPrev:null,ghosts:[],ver:0,bulk:null,bulkRunning:false,rndN:12,tab:'t',rdN:10,rdGap:18,winTab:'match',drag:null,stroke:null,draft:[],view:(()=>{try{return localStorage.getItem('tamatori-rakugaki-view')==='flat'?'flat':'persp'}catch(e){return'persp'}})()};
let undoS=[],redoS=[],live=null,vcache={key:'',msg:''};
/* 試合の流れ:what は置くもの(t=線/g=ギミック)、rounds は1人が引く回数(1回引くごとに次の人へ) */
const FLOW0=[{k:'place',what:'t',rounds:1},{k:'place',what:'g',rounds:1,sim:1},{k:'drop',n:15},{k:'place',what:'g',rounds:1,sim:1},{k:'place',what:'t',rounds:2},{k:'drop',n:30}];
const FLOW=FLOW0.map(f=>({...f}));   // 今の試合の流れ(試合の始めに setFlow で入れ替える。配列そのものは同じ物を使い続ける)
/* 試合の流れの文字列:lN=線を1人N回(1回ずつ交代)、gN=ギミックを1人N個、bN=玉をN球落とす。例 l1g1b15g1l2b30(標準)。
   空なら標準。最後は b で終える。書き方が正しくなければ null */
function parseFlow(str){if(typeof str!=='string')return null;const t=str.replace(/\s/g,'').toLowerCase();if(!t||t.length>60||!/^([lgb]\d{1,2})+$/.test(t))return null;const out=[];
  for(const m of t.matchAll(/([lgb])(\d{1,2})/g)){const n=+m[2];if(m[1]==='b'){if(n<1||n>60)return null;out.push({k:'drop',n})}else{if(n<1||n>5)return null;out.push(m[1]==='l'?{k:'place',what:'t',rounds:n}:{k:'place',what:'g',rounds:n,sim:1})}}
  return out.length<=16&&out[out.length-1].k==='drop'?out:null}
const flowStr=f=>f.map(x=>x.k==='drop'?'b'+x.n:(x.what==='t'?'l':'g')+x.rounds).join('');
const flowWords=f=>f.map(x=>x.k==='drop'?x.n+'球':(x.what==='t'?'線':'ギミック')+x.rounds+(x.what==='t'?'回':'個')).join(' → ');
function setFlow(f){FLOW.splice(0,FLOW.length,...(f||FLOW0).map(x=>({...x})));DROP1=FLOW.findIndex(x=>x.k==='drop')}
/* match:{ph:何番目の段階, order:置く順, turn:段階内の何手目, seed:試合の種, base:先手, gap:落とす間隔,
   dropping, done, net:オンラインか, me:自分の番号, names:表示名, acts:適用待ちの行動, gone:抜けた人, wait:自分の行動の返事待ち, lost:切断理由} */
let match=null;
const inMatch=()=>!!(match&&!match.done);
function snap(){return JSON.stringify({N:world.N,shift:world.shift,go:world.go||null,pieces:world.pieces,nextId:world.nextId,seed:world.seed})}
function restoreSnap(s){const o=JSON.parse(s);Object.assign(world,{N:o.N,shift:o.shift,go:o.go||undefined,pieces:o.pieces,nextId:o.nextId,seed:o.seed,cs:null});cancelPend();changed()}
function pushUndo(){undoS.push(snap());if(undoS.length>100)undoS.shift();redoS=[]}
function changed(){world.cs=null;ui.ver++;vcache.key='';ui.bulk=null;gcache.clear();drawBulk();refreshUI()}
/* サンプル盤面(テストの基準値にも使うので、三角関数や Math.random を使わず決める) */
function sampleBoard(N){
  const w=newWorld(N);
  const LS=[[0,[[60,190],[130,215],[200,200]]],[1,[[330,200],[400,235],[480,215]]],[2,[[100,430],[170,470],[250,460]]],[3,[[300,480],[380,525],[470,505]]],[1,[[40,610],[120,650]]],[0,[[400,640],[500,600]]],[2,[[230,380],[330,395]]]];
  for(const[ow,poly]of LS){const p=makeLine(w,strokeOf(poly),ow%N);if(!validate(w,p))addPiece(w,p)}
  const G=[['bumper',15,270,320,3],['gate',0,420,330,2],['tunnel',0,240,255,1,{pts:strokeOf([[240,255],[205,300],[230,340],[262,360]])}],['cannon',0,200,560,3,{a:75}],['bumper',0,330,620,1]];
  for(const[k,a,x,y,ow,ex]of G){const p=makePiece(w,k,a,x,y,ow%N,ex);if(!validate(w,p))addPiece(w,p)}
  w.pieces.filter(isLine).forEach((p,i)=>p.hp.forEach((v,j)=>{if((i+j)%4===0)p.hp[j]=40+((i*17+j*29)%50)}));
  return w;
}
/* ---- チュートリアル盤面 ----
   ルールと基本セットの動きを見せる盤面。shots は前のレールから落とす [段, 向き] の順(狙った所に必ず当たる)。lnc:1 なら首振りの発射口から順に落とす。
   n 球を every ティックおきに落とし、全部終わったら盤面を元に戻して、また始める(?tut=id で開くか、ラボの盤面タブから選ぶ) */
const L_=(w,ow,poly)=>{const p=makeLine(w,strokeOf(poly),ow);if(!validate(w,p))addPiece(w,p);else console.warn('tut line',poly,validate(w,p))};
const G_=(w,k,a,x,y,ow,ex)=>{const p=makePiece(w,k,a,x,y,ow,ex);const m=validate(w,p);if(!m)addPiece(w,p);else console.warn('tut gim',k,m)};
const TUTS=[
  {id:'line',sec:'rule',name:'線を引く',N:2,shots:[[24,-1],[16,-1],[31,-1],[17,-1]],every:40,
    build(w){L_(w,0,[[480,180],[200,280]])}},
  {id:'drop',sec:'rule',name:'玉を落とす',N:4,lnc:1,n:16,every:14,build(w){}},
  {id:'boom',sec:'rule',name:'止まった玉は爆発',N:2,shots:[[15,1]],every:60,
    build(w){L_(w,1,[[150,380],[200,440],[255,470]]);L_(w,1,[[355,380],[310,440],[262,470]]);L_(w,0,[[120,560],[260,600]]);L_(w,0,[[420,560],[290,600]])}},
  {id:'refire',sec:'rule',name:'やり直しゴール',N:2,shots:[[1,-1],[31,1]],every:50,
    build(w){L_(w,0,[[40,300],[110,330]]);L_(w,1,[[500,300],[430,330]])}},
  {id:'bumper',sec:'basic',name:'バンパー',N:2,shots:[[5,1],[27,-1],[7,1]],every:45,
    build(w){G_(w,'bumper',0,200,330,0);G_(w,'bumper',0,330,450,1);G_(w,'bumper',0,250,560,0)}},
  {id:'gate',sec:'basic',name:'×3ゲート',N:2,shots:[[5,1],[27,-1],[16,1]],every:45,
    build(w){G_(w,'gate',0,190,330,0);G_(w,'gate',0,350,330,1);L_(w,0,[[110,480],[220,530]]);L_(w,1,[[430,480],[320,530]])}},
  {id:'cannon',sec:'basic',name:'大砲',N:2,shots:[[5,1],[18,-1]],every:80,
    build(w){G_(w,'cannon',0,200,420,0,{a:100});L_(w,1,[[250,240],[420,240]])}},
  {id:'tunnel',sec:'basic',name:'トンネル',N:2,shots:[[5,1],[15,-1],[25,-1]],every:50,
    build(w){G_(w,'tunnel',0,180,300,1,{pts:strokeOf([[180,300],[240,350],[310,370],[335,405]])})}},
  {id:'setA',sec:'set',name:'はじいて、ふやす',N:2,lnc:1,n:12,every:20,
    build(w){G_(w,'bumper',0,150,260,0);G_(w,'bumper',0,390,260,1);G_(w,'gate',0,270,360,0);L_(w,0,[[80,420],[200,470]]);L_(w,1,[[460,420],[340,470]]);G_(w,'bumper',0,270,560,1);G_(w,'gate',15,130,360,1);G_(w,'gate',105,410,360,0)}},
  {id:'setB',sec:'set',name:'撃って、運ぶ',N:2,lnc:1,n:12,every:24,
    build(w){G_(w,'cannon',0,140,330,0,{a:70});G_(w,'cannon',0,400,330,1,{a:110});G_(w,'tunnel',0,270,240,1,{pts:strokeOf([[270,240],[220,295],[210,360],[225,405]])});L_(w,0,[[330,470],[440,520]]);L_(w,1,[[60,520],[150,560]])}},
  {id:'setC',sec:'set',name:'ぜんぶ入り',N:4,lnc:1,n:20,every:14,
    build(w){G_(w,'bumper',0,140,260,0);G_(w,'bumper',0,400,260,1);G_(w,'gate',0,270,330,2);G_(w,'cannon',0,120,480,3,{a:60});G_(w,'tunnel',0,420,400,2,{pts:strokeOf([[420,400],[460,470],[440,560]])});
      L_(w,0,[[220,440],[320,470]]);L_(w,1,[[60,620],[150,650]]);L_(w,3,[[480,630],[390,660]]);G_(w,'bumper',0,270,580,2)}},
];
const tutById=id=>TUTS.find(t=>t.id===id);
function tutWorld(t){const w=newWorld(t.N);w.seed=4242;if(t.lnc)w.lnc=1;t.build(w);return w}
/* デモ再生(ラボだけ。描画と同じ扱いで、盤面は毎回元の形から始める):tut={t,base,at}。at になったら1回分の玉を予定に入れ、終わったら少し待ってまた始める */
let tut=null;
function loadTut(id){const t=tutById(id);if(!t||match||live)return;tut={t,base:tutWorld(t),at:performance.now()+700};world=cloneWorld(tut.base);ui.ghosts=[];drawGhosts();clearPieceObjs();buildDividers();drawFace();showHome(null);openSheet(null);
  $('tutName').textContent='チュートリアル:'+t.name;$('tutBar').hidden=false;changed()}
function stopTut(){if(!tut)return;tut=null;$('tutBar').hidden=true}
function runTut(){if(!tut||match||live||performance.now()<tut.at)return;const t=tut.t;
  world=cloneWorld(tut.base);clearPieceObjs();changed();ensureLive();live.before=null;const n=t.shots?t.shots.length:(t.n||10),g=t.every||20;
  for(let i=0;i<n;i++)live.q.push(t.shots?{t:live.t+i*g,s:t.shots[i][0],d:t.shots[i][1]}:{t:live.t+i*g,l:i%world.N});tut.at=Infinity}
/* ランダム配置。R は 0〜1 を返す乱数(テストでは種から決まるものを渡す)。向きは D16 から選ぶ */
function randomInto(w,n,withG,R){
  const gk=GIM_PLAY,rx=()=>40+Math.floor(R()*(W-80)),ry=()=>GY0+20+Math.floor(R()*(GYB-GY0-40));let placed=0,tries=0;
  while(placed<n&&tries<n*60){tries++;let p;
    if(withG&&R()<.3){const kind=gk[Math.floor(R()*gk.length)],x=rx(),y=ry();
      const g=GIM[kind],ex=g.rnd?g.rnd(R,x,y):null;
      p=makePiece(w,kind,Math.floor(R()*120),x,y,Math.floor(R()*w.N),ex)}
    else{let cx=30+R()*(W-60),cy=GY0+20+R()*(GYB-GY0-40),k=Math.floor(R()*16);const poly=[[cx,cy]];
      for(let j=0;j<3;j++){k=(k+Math.floor(R()*5)+14)%16;const L=30+R()*70,d=D16[k];[cx,cy]=clampPt(cx+d[0]*L,cy+d[1]*L);poly.push([cx,cy])}
      p=makeLine(w,strokeOf(poly),Math.floor(R()*w.N))}
    if(!validate(w,p)){addPiece(w,p);placed++}}
  return placed;
}

/* ---------------- three.js ---------------- */
const view=document.getElementById('view');
const renderer=new THREE.WebGLRenderer({antialias:true,alpha:true});
renderer.setPixelRatio(Math.min(devicePixelRatio||1,2));renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFShadowMap;view.appendChild(renderer.domElement);
const scene=new THREE.Scene(),perspCam=new THREE.PerspectiveCamera(40,1,1,3000),orthoCam=new THREE.OrthographicCamera(-1,1,1,-1,1,3000);let camera=perspCam;
scene.add(new THREE.HemisphereLight(0xffffff,0xaebcff,1.1));
const sun=new THREE.DirectionalLight(0xffffff,1.6);sun.position.set(-30,45,90);sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);Object.assign(sun.shadow.camera,{left:-36,right:36,top:52,bottom:-52,near:10,far:250});sun.shadow.bias=-0.0006;scene.add(sun);scene.add(sun.target);
const grad=new THREE.DataTexture(new Uint8Array([95,185,255]),3,1,THREE.RedFormat);grad.minFilter=grad.magFilter=THREE.NearestFilter;grad.needsUpdate=true;
const toonC={};const toon=(c,o)=>{const k=c+(o?JSON.stringify(o):'');if(!o&&toonC[k])return toonC[k];const m=new THREE.MeshToonMaterial(Object.assign({color:c,gradientMap:grad},o||{}));if(!o)toonC[k]=m;return m};
const fresh=c=>new THREE.MeshToonMaterial({color:c,gradientMap:grad});
const olMat=new THREE.ShaderMaterial({uniforms:{t:{value:.13},c:{value:new THREE.Color('#1d2550')}},vertexShader:'uniform float t;void main(){vec3 p=position+normal*t;gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.0);}',fragmentShader:'uniform vec3 c;void main(){gl_FragColor=vec4(c,1.0);}',side:THREE.BackSide});
function M(geo,mat,ol){const m=new THREE.Mesh(geo,mat);m.castShadow=true;if(ol!==false)m.add(new THREE.Mesh(geo,olMat));return m}
const X=px=>(px-270)/10,Y=py=>(420-py)/10,DEP=2.4;
const gcache=new Map(),geoC={};
function capGeo(len,r){const k='c'+len.toFixed(2)+'_'+r;if(geoC[k])return geoC[k];const s=new THREE.Shape(),h=len/2;s.moveTo(-h,-r);s.lineTo(h,-r);s.absarc(h,0,r,-Math.PI/2,Math.PI/2,false);s.lineTo(-h,r);s.absarc(-h,0,r,Math.PI/2,Math.PI*1.5,false);const g=new THREE.ExtrudeGeometry(s,{depth:DEP-.3,bevelEnabled:true,bevelThickness:.15,bevelSize:.12,bevelSegments:2,curveSegments:10});g.translate(0,0,.15);return geoC[k]=g}
// 線の区切り1つ分の形。数が多いので、ふつうの丸い棒(capGeo)より頂点を減らして軽くする(長さは0.1px刻みで使い回す)
function segGeo(len){const r=(LR+1.5)/10,k='s'+len.toFixed(2);if(geoC[k])return geoC[k];const s=new THREE.Shape(),h=len/2;s.moveTo(-h,-r);s.lineTo(h,-r);s.absarc(h,0,r,-Math.PI/2,Math.PI/2,false);s.lineTo(-h,r);s.absarc(-h,0,r,Math.PI/2,Math.PI*1.5,false);const g=new THREE.ExtrudeGeometry(s,{depth:DEP-.3,bevelEnabled:true,bevelThickness:.15,bevelSize:.1,bevelSegments:1,curveSegments:3});g.translate(0,0,.15);return geoC[k]=g}
function cylGeo(r,h){const k='y'+r+'_'+h;if(geoC[k])return geoC[k];const g=new THREE.CylinderGeometry(r,r,h,24);g.rotateX(Math.PI/2);g.translate(0,0,h/2);return geoC[k]=g}
function boxGeo(sz,rad,dep){const k='b'+sz+'_'+rad+'_'+dep;if(geoC[k])return geoC[k];const s=new THREE.Shape(),h=sz/2,r=rad;s.moveTo(-h+r,-h);s.lineTo(h-r,-h);s.quadraticCurveTo(h,-h,h,-h+r);s.lineTo(h,h-r);s.quadraticCurveTo(h,h,h-r,h);s.lineTo(-h+r,h);s.quadraticCurveTo(-h,h,-h,h-r);s.lineTo(-h,-h+r);s.quadraticCurveTo(-h,-h,-h+r,-h);const g=new THREE.ExtrudeGeometry(s,{depth:dep,bevelEnabled:true,bevelThickness:.16,bevelSize:.14,bevelSegments:2,curveSegments:4});g.translate(0,0,.16);return geoC[k]=g}
const sphGeo=new THREE.SphereGeometry(.9,24,16),dotGeo=new THREE.SphereGeometry(.24,10,8);
function localCap(ax,ay,bx,by,r,mat,ol){const L=Math.sqrt((bx-ax)**2+(by-ay)**2)/10;const m=M(capGeo(L,r/10),mat,ol);m.position.set((ax+bx)/20,-(ay+by)/20,0);m.rotation.z=-Math.atan2(by-ay,bx-ax);return m}
const ballMat=toon('#e7edf8'),gold=toon('#ffcf3a'),white=toon('#ffffff'),navy=toon('#1d2550'),projMat=toon('#ff7a3d'),tunMat=toon('#e7edf8',{transparent:true,opacity:.35});
function ballMesh(){const m=M(sphGeo,ballMat);const s=new THREE.Mesh(dotGeo,new THREE.MeshBasicMaterial({color:0xffffff}));s.position.set(-.28,.34,.7);m.add(s);return m}
function arrowMesh(mat){const g=new THREE.ConeGeometry(.55,1.3,3);g.rotateZ(-Math.PI/2);return M(g,mat)}
const CHAR=new THREE.Color('#3b3046');
const ownCol=o=>o>=0?PC[o]:'#ffd23f';   // 持ち主の色(ステージギミックは金色)
function hpColor(owner,hp,max){return new THREE.Color(ownCol(owner)).lerp(CHAR,Math.min(1,Math.max(0,(max-hp)/max))*0.88)}

function textSprite(txt,col){const c=document.createElement('canvas');c.width=128;c.height=64;const g=c.getContext('2d');g.font='800 44px "M PLUS Rounded 1c",sans-serif';g.textAlign='center';g.textBaseline='middle';g.lineWidth=10;g.strokeStyle='#1d2550';g.lineJoin='round';g.strokeText(txt,64,34);g.fillStyle=col;g.fillText(txt,64,34);const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;return new THREE.Sprite(new THREE.SpriteMaterial({map:t,transparent:true,depthTest:false}))}
function buildPiece(p,ghost){
  const g=new THREE.Group(),base=ghost?toon(ghost,{transparent:true,opacity:.6}):null,ol=ghost?false:undefined;
  if(isLine(p)){ // 線:区切りごとの丸い棒をつないだ形を、1本の線につき1つの形にまとめて描く(数が増えても重くならないように)。盤面の座標のまま描く
    // 耐久の色は頂点ごとの色で区切りごとに変える。予測・下書きは半透明にすると重なりが縞になるので、白に寄せた不透明の色で描く
    g.position.set(X(0),Y(0),0);
    const pos=[],nor=[],col=[],rng=[];
    p.hp.forEach((v,i)=>{if(v<=0)return;const a=p.pts[i],b=p.pts[i+1],dx=b[0]-a[0],dy=b[1]-a[1],L=Math.sqrt(dx*dx+dy*dy)/10,r=-Math.atan2(dy,dx),c=Math.cos(r),sn=Math.sin(r),tx=(a[0]+b[0])/20,ty=-(a[1]+b[1])/20;
      const cg=segGeo(L),P=cg.attributes.position.array,N=cg.attributes.normal.array,st=pos.length/3;
      for(let k=0;k<P.length;k+=3){const x=P[k],y=P[k+1];pos.push(x*c-y*sn+tx,x*sn+y*c+ty,P[k+2]);const nx=N[k],ny=N[k+1];nor.push(nx*c-ny*sn,nx*sn+ny*c,N[k+2]);col.push(1,1,1)}
      rng.push([i,st,P.length/3])});
    const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));geo.setAttribute('normal',new THREE.Float32BufferAttribute(nor,3));
    const ca=new THREE.Float32BufferAttribute(col,3);geo.setAttribute('color',ca);
    const mat=ghost?toon('#'+new THREE.Color(ghost).lerp(new THREE.Color('#ffffff'),.45).getHexString()):new THREE.MeshToonMaterial({color:'#ffffff',gradientMap:grad,vertexColors:true});
    const m=M(geo,mat,ol);g.add(m);g.userData.geo=geo;
    const paint=()=>{for(const[i,st,n]of rng){const v=p.hp[i];if(v===undefined)continue;const c=hpColor(p.owner,v,RS.lineHp);for(let k=0;k<n;k++)ca.setXYZ(st+k,c.r,c.g,c.b)}ca.needsUpdate=true};
    let last='';return{g,upd:()=>{if(ghost)return;const k=p.hp.join(',');if(k!==last){last=k;paint()}}};
  }
  const cx=p.x,cy=p.y;g.position.set(X(cx),Y(cy),0);
  const mat=ghost?base:fresh(ownCol(p.owner)),add=m=>{g.add(m);return m},L=(x,y)=>[(x-cx)/10,-(y-cy)/10],d=dirOf(p.a),rz=-A120(p.a)*PI/60;
  // 占める場所を薄い台座で示す(ここには線もほかのギミックも置けない)
  for(const k of fpOf(p)){const t=add(localCap(k[0]-cx,k[1]-cy,k[2]-cx,k[3]-cy,k[4],ghost?base:toon('#f4e3b5'),false));t.scale.z=.06;t.receiveShadow=true;t.castShadow=false}
  const gv=GIM[p.kind]&&GIM[p.kind].view,upd=(gv&&gv({g,p,add,mat,ghost,base,ol,L,d,rz,cx,cy}))||(()=>{});
  return{g,upd:()=>{upd();if(!ghost&&mat.userData.hp!==p.hp){mat.userData.hp=p.hp;mat.color.copy(hpColor(p.owner,p.hp,hpMax(p.kind)))}}};
}

/* board */
const boardG=new THREE.Group();scene.add(boardG);
// 盤面の絵は下辺が最大(1.5倍)まで広がっても入る大きさで描き、台形の外は透明にする
const FOX=W*.25,faceCv=document.createElement('canvas');faceCv.width=(W+2*FOX)*2;faceCv.height=1680;
const faceTex=new THREE.CanvasTexture(faceCv);faceTex.colorSpace=THREE.SRGBColorSpace;faceTex.anisotropy=4;
const face=new THREE.Mesh(new THREE.PlaneGeometry((W+2*FOX)/10,84),new THREE.MeshToonMaterial({map:faceTex,gradientMap:grad,transparent:true,alphaTest:.5}));face.receiveShadow=true;boardG.add(face);
function drawFace(){
  const c=faceCv.getContext('2d');c.setTransform(1,0,0,1,0,0);c.clearRect(0,0,faceCv.width,faceCv.height);c.setTransform(2,0,0,2,2*FOX,0);
  const e=EXW(),x0=-e,x1=W+e;c.save();c.beginPath();c.moveTo(0,0);c.lineTo(W,0);c.lineTo(x1,H);c.lineTo(x0,H);c.closePath();c.clip();
  c.fillStyle='#fffdf4';c.fillRect(x0,0,x1-x0,H);
  c.fillStyle='#cdefff';c.fillRect(x0,0,x1-x0,90);c.fillStyle='#a9e2ff';c.fillRect(x0,86,x1-x0,4);
  c.strokeStyle='rgba(205,170,110,.5)';c.lineWidth=1;
  // 線を引ける範囲は方眼ノート風(30px の目。真ん中の縦線が軸)
  c.strokeStyle='rgba(90,150,220,.22)';c.lineWidth=1.5;for(let x=W/2-30*12;x<=x1;x+=30){c.beginPath();c.moveTo(x,GY0);c.lineTo(x,GYB);c.stroke()}for(let y=GY0;y<=GYB;y+=30){c.beginPath();c.moveTo(x0,y);c.lineTo(x1,y);c.stroke()}
  c.strokeStyle='rgba(255,95,158,.35)';c.lineWidth=3;c.setLineDash([10,8]);c.strokeRect(-EXW()*GY0/H,GY0,W+2*EXW()*GY0/H,GYB-GY0);c.setLineDash([]);
  {const g=GIM[ui.tool];if(g&&g.face)g.face(c,x0,x1,world,ui.owner)}   // 選んでいるギミックの置けない範囲など
  if(world.excl&&match){c.save();c.lineCap='round';   // 同時配置で被った場所(置き直しでは置けない)
    for(const[pass,col,dw]of[[0,'rgba(255,70,100,.22)',0],[1,'rgba(230,40,80,.75)',1]])for(const z of world.excl.c){c.strokeStyle=col;c.fillStyle=col;
      if(pass){c.lineWidth=3;c.setLineDash([8,6]);c.beginPath();const dx=z[2]-z[0],dy=z[3]-z[1],l=Math.hypot(dx,dy);if(l<1)c.arc(z[0],z[1],z[4],0,7);else{const a=Math.atan2(dy,dx);c.arc(z[0],z[1],z[4],a+Math.PI/2,a+Math.PI*1.5);c.arc(z[2],z[3],z[4],a-Math.PI/2,a+Math.PI/2);c.closePath()}c.stroke();c.setLineDash([])}
      else{c.beginPath();c.arc(z[0],z[1],z[4],0,7);c.fill();if(z[0]!==z[2]||z[1]!==z[3]){c.lineWidth=2*z[4];c.beginPath();c.moveTo(z[0],z[1]);c.lineTo(z[2],z[3]);c.stroke();c.beginPath();c.arc(z[2],z[3],z[4],0,7);c.fill()}}}
    c.restore()}
  c.fillStyle='rgba(255,95,158,.10)';c.fillRect(x0,GYB,x1-x0,764-GYB);
  c.strokeStyle='rgba(255,95,158,.25)';c.lineWidth=6;for(let i=x0-100;i<x1+100;i+=22){c.beginPath();c.moveTo(i,GYB);c.lineTo(i+74,764);c.stroke()}
  const sw=goalW(world.N),sg=SG();
  if(sg>0)for(const gx of[x0,x1-sg]){c.fillStyle='#8a91b8';c.fillRect(gx,764,sg,H-764);c.fillStyle='rgba(255,255,255,.25)';c.fillRect(gx,764,sg,10);
    c.fillStyle='#fff';c.strokeStyle='#1d2550';c.textAlign='center';c.textBaseline='middle';c.font='800 30px "M PLUS Rounded 1c",sans-serif';c.lineWidth=7;c.strokeText('↺',gx+sg/2,806);c.fillText('↺',gx+sg/2,806)}
  for(let s=0;s<world.N;s++){const o=gOwn(world,s),gx=goalX(world.N,s);c.fillStyle=PC[o];c.fillRect(gx,764,sw,H-764);c.fillStyle='rgba(255,255,255,.25)';c.fillRect(gx,764,sw,10);
    c.fillStyle='#fff';c.font='800 30px "M PLUS Rounded 1c",sans-serif';c.textAlign='center';c.textBaseline='middle';c.lineWidth=7;c.strokeStyle='#1d2550';const cx=gx+sw/2;c.font='800 20px "M PLUS Rounded 1c",sans-serif';c.lineWidth=6;const lab=match?pname(o):PN[o];let fs=20;c.font=`800 ${fs}px "M PLUS Rounded 1c",sans-serif`;while(fs>10&&c.measureText(lab).width>sw-14){fs--;c.font=`800 ${fs}px "M PLUS Rounded 1c",sans-serif`}c.strokeText(lab,cx,786);c.fillText(lab,cx,786);
    if(match&&match.done&&!match.lost&&winners().includes(o)){c.save();c.strokeStyle='#ffd23f';c.lineWidth=8;c.strokeRect(gx+5,768,sw-10,H-772);c.font='30px sans-serif';c.fillText('👑',gx+24,800);c.restore()}}
  c.restore();scoreKey=world.N+'|'+world.shift+'|'+world.go+'|'+RS.flare+'|'+RS.sideG+'|'+(GIM[ui.tool]&&GIM[ui.tool].faceKey?GIM[ui.tool].faceKey(world,ui.owner):0)+'|'+!!(match&&match.done)+'|'+(match?exclKey(world):'');faceTex.needsUpdate=true;
}
// 枠と裏板は台形。下辺の広さ(RS.flare)が変わったら作り直す
let frameG=new THREE.Group(),boardFlare=null;boardG.add(frameG);
function trapPts(off){const e=EXW()/10;return[[-27-off,42+off],[27+off,42+off],[27+e+off,-42-off],[-27-e-off,-42-off]]}
function trapShape(pts,sh){sh.moveTo(pts[0][0],pts[0][1]);for(let i=1;i<pts.length;i++)sh.lineTo(pts[i][0],pts[i][1]);sh.closePath();return sh}
function rebuildBoard(){
  boardG.remove(frameG);frameG.traverse(o=>{if(o.geometry)o.geometry.dispose()});frameG=new THREE.Group();boardG.add(frameG);boardFlare=RS.flare+'|'+RS.sideG;
  const s=trapShape(trapPts(3.5),new THREE.Shape());s.holes.push(trapShape(trapPts(0),new THREE.Path()));
  const fg=new THREE.ExtrudeGeometry(s,{depth:3.6,bevelEnabled:true,bevelThickness:.4,bevelSize:.4,bevelSegments:3});fg.translate(0,0,-.4);frameG.add(M(fg,toon('#ff7a3d')));
  const bg=new THREE.ExtrudeGeometry(trapShape(trapPts(5),new THREE.Shape()),{depth:1.2,bevelEnabled:false});bg.translate(0,0,-1.6);frameG.add(new THREE.Mesh(bg,toon('#d9541f')));
  drawFace();buildDividers();
}
const railM=M(new THREE.CylinderGeometry(.35,.35,54,12),toon('#3b6cff'));railM.rotation.z=Math.PI/2;railM.position.set(0,Y(RAILY)+1.6,2.8);boardG.add(railM);
let divG=new THREE.Group();boardG.add(divG);
function buildDividers(){boardG.remove(divG);divG=new THREE.Group();const e=SG()>0?1:0;for(let i=1-e;i<world.N+e;i++){const m=M(new THREE.BoxGeometry(.4,7.4,2.8),white);m.position.set(X(goalX(world.N,i)),Y((DIVY+H)/2),1.4);divG.add(m)}boardG.add(divG)}
const launcher=new THREE.Group();{const body=M(new THREE.CylinderGeometry(1.1,1.4,1.4,20),toon('#ffd23f'));body.rotation.x=Math.PI/2;body.position.z=2.8;launcher.add(body);const nose=M(new THREE.ConeGeometry(.7,1.8,16),toon('#ff5f9e'));nose.position.set(0,-1.5,2.8);nose.rotation.z=Math.PI;launcher.add(nose);const ar=M(new THREE.ConeGeometry(.55,1.2,3),toon('#3b6cff'));ar.position.set(1.9,0,2.8);ar.rotation.z=-Math.PI/2;launcher.add(ar);launcher.userData.ar=ar}
scene.add(launcher);
/* 首振りの発射口と釘の見た目(w.lnc のとき)。砲身の向きは落下中は盤面のティック数から(本当に撃つ向きと同じ)、それ以外は時計で飾りに振る */
let lncG=new THREE.Group(),lncKey='';const lncKick=[];scene.add(lncG);
const pegGeo=new THREE.CylinderGeometry(.3,.3,1.6,10),pegMat=toon('#e9ecf7'),pegHead=new THREE.SphereGeometry(.42,12,8);
function buildLnc(){const key=world.lnc?'1|'+world.N:'';if(key===lncKey)return;lncKey=key;scene.remove(lncG);lncG=new THREE.Group();scene.add(lncG);railM.visible=!world.lnc;if(!world.lnc)return;
  for(const p of PEGS){const g=M(pegGeo,pegMat);g.rotation.x=Math.PI/2;g.position.set(X(p.x),Y(p.y),.8);lncG.add(g);const h=M(pegHead,toon('#ffd23f'));h.position.set(X(p.x),Y(p.y),1.7);lncG.add(h)}
  const bar=M(new THREE.BoxGeometry(54,.9,.9),toon('#3b6cff'));bar.position.set(0,Y(LNC_Y)+1.9,2.6);lncG.add(bar);
  lncG.userData.guns=[];for(let i=0;i<world.N;i++){const g=new THREE.Group();g.position.set(X(lncX(world.N,i)),Y(LNC_Y),2.8);
    const body=M(new THREE.SphereGeometry(1.15,20,14),toon('#ffd23f'));g.add(body);const piv=new THREE.Group();g.add(piv);
    const brl=M(new THREE.CylinderGeometry(.55,.72,1.9,16),toon('#ff5f9e'));brl.position.y=-1.15;piv.add(brl);const rim=M(new THREE.TorusGeometry(.6,.16,8,18),white);rim.rotation.x=Math.PI/2;rim.position.y=-2.05;piv.add(rim);
    lncG.add(g);lncG.userData.guns.push({piv,brl,kick:0})}}
function lncAF(w,i,tf){const off=Math.floor(rng(w.seed,23,i,0)*LNC_P),m=((tf+off)%LNC_P+LNC_P)%LNC_P,tri=m<LNC_P/2?m:LNC_P-m;return 30+tri*2*LNC_A/(LNC_P/2)-LNC_A}   // 描画用:なめらかな角度
function runLnc(dt){buildLnc();if(!world.lnc)return;const tf=live?(world.tick|0)+Math.min(1,live.acc||0):performance.now()/1000*60;
  lncG.userData.guns.forEach((g,i)=>{const a=lncAF(world,i,tf);g.piv.rotation.z=-a*Math.PI/60+Math.PI/2;if(lncKick[i]){lncKick[i]=0;g.kick=1}g.kick=Math.max(0,g.kick-dt*6);g.brl.position.y=-1.15+g.kick*.5;g.brl.scale.set(1+g.kick*.25,1-g.kick*.2,1+g.kick*.25)})}

const pieceObjs=new Map(),ballObjs=new Map();
const guideG=new THREE.Group();scene.add(guideG);const ghostG=new THREE.Group();scene.add(ghostG);
let previewObj=null,previewKey='';const fx=[];
function thickLine(pts,color,op){const grp=new THREE.Group();if(!pts||pts.length<2)return grp;const path=new THREE.CurvePath();const v=pts.map(q=>new THREE.Vector3(X(q[0]),Y(q[1]),DEP+.9));for(let i=1;i<v.length;i++)path.add(new THREE.LineCurve3(v[i-1],v[i]));grp.add(new THREE.Mesh(new THREE.TubeGeometry(path,Math.min(600,v.length*2),.18,5,false),new THREE.MeshBasicMaterial({color,transparent:op<1,opacity:op})));return grp}
const dropObj=o=>{scene.remove(o.g);if(o.g.userData.geo)o.g.userData.geo.dispose()};   // 線の形は1本ごとに作るので捨てる
function clearPieceObjs(){for(const[,o]of pieceObjs)dropObj(o);pieceObjs.clear()}
/* かくれ線が見えるか:ラボと試合の後は全員。オンラインは置いた人だけ。1台の対戦は人が1人ならその人、複数なら置く手番のその人だけ */
function sees(p){if(!match||match.done)return true;if(match.net)return p.owner===match.me;
  const hs=[];for(let i=0;i<world.N;i++)if(!isCpu(i))hs.push(i);if(hs.length===1)return p.owner===hs[0];
  const f=FLOW[match.ph];return!!f&&f.k==='place'&&!isCpu(curPlayer())&&p.owner===curPlayer()}
function syncPieces(){
  const ids=new Set(world.pieces.map(p=>p.id));
  for(const[id,o]of pieceObjs)if(!ids.has(id)){dropObj(o);pieceObjs.delete(id)}
  for(const p of world.pieces){let o=pieceObjs.get(p.id);const sig=(isLine(p)?p.hp.filter(v=>v>0).length:0)+'|'+p.owner+'|'+p.kind;if(!o||o.sig!==sig){if(o)dropObj(o);o=buildPiece(p);o.sig=sig;scene.add(o.g);pieceObjs.set(p.id,o)}o.upd()}
}
/* 点の高い玉(FIRE_V 点以上)は燃える:玉のまわりの揺らめく光と、後ろへ流れて上る火の粉。描画だけ(シミュレーションには触れない) */
const FIRE_V=18,fireP=[];
const flameTex=(()=>{const c=document.createElement('canvas');c.width=c.height=64;const g=c.getContext('2d'),r=g.createRadialGradient(32,32,0,32,32,32);
  r.addColorStop(0,'rgba(255,250,200,1)');r.addColorStop(.3,'rgba(255,190,40,.95)');r.addColorStop(.6,'rgba(255,90,0,.7)');r.addColorStop(1,'rgba(220,20,0,0)');g.fillStyle=r;g.fillRect(0,0,64,64);return new THREE.CanvasTexture(c)})();
const fireMat=toon('#ff6a1a'),fireCol=[new THREE.Color('#fff4b0'),new THREE.Color('#ff8a1a'),new THREE.Color('#d61f00')];
function fireSpr(op){const s=new THREE.Sprite(new THREE.SpriteMaterial({map:flameTex,transparent:true,depthWrite:false,opacity:op}));s.renderOrder=6;return s}
function runFire(dt){
  for(const[,o]of ballObjs){if(!o.glow)continue;const p=o.m.position;o.fa=(o.fa||0)+dt;
    const fl=1+Math.sin(o.fa*31)*.12+Math.sin(o.fa*17+1)*.1;o.glow.position.set(p.x,p.y+.25,p.z+.6);o.glow.scale.set(4*fl,4.6*fl,1);
    // 火の粉:玉の進みと逆向きに少し流し、上へ上らせる
    o.facc=(o.facc||0)+dt*(juice?70:30);const tr=o.tr,a=tr[tr.length-1],b=tr[Math.max(0,tr.length-3)],vx=a&&b?(b.x-a.x)*3:0,vy=a&&b?(b.y-a.y)*3:0;
    while(o.facc>=1&&fireP.length<400){o.facc--;const s=fireSpr(.9),r=Math.random()*.5;s.position.set(p.x+(Math.random()-.5)*.9,p.y+(Math.random()-.5)*.9,p.z+.7);scene.add(s);
      fireP.push({s,t:0,d:.3+Math.random()*.3,vx:vx+(Math.random()-.5)*2,vy:vy+3+Math.random()*4,s0:1.8+r})}
    if(o.facc>=1)o.facc=0}
  for(let i=fireP.length-1;i>=0;i--){const f=fireP[i];f.t+=dt;const k=f.t/f.d;if(k>=1){scene.remove(f.s);f.s.material.dispose();fireP.splice(i,1);continue}
    f.s.position.x+=f.vx*dt;f.s.position.y+=f.vy*dt;f.vx*=.92;const sc=f.s0*(1-k*.75);f.s.scale.set(sc,sc*1.25,1);f.s.material.opacity=.9*(1-k);
    f.s.material.color.copy(k<.5?fireCol[0].clone().lerp(fireCol[1],k*2):fireCol[1].clone().lerp(fireCol[2],(k-.5)*2))}
}
const rockMat=toon('#9a9083');   // 大岩の色
/* 大岩で使えなくなったゴール:ふたをかぶせて、残りの時間で薄くする */
const gcG=new THREE.Group();scene.add(gcG);let gcKey='';
function syncGclose(){const gc=world.gc||[],k=gc.map((t,i)=>t>world.tick?i:'').join(',')+'|'+world.N;if(k===gcKey)return;gcKey=k;gcG.clear();
  gc.forEach((t,i)=>{if(!(t>world.tick)||i>=world.N)return;const gw=goalW(world.N),m=M(new THREE.BoxGeometry(gw/10-.4,1,1.2),toon('#6e6559'));m.position.set(X(goalX(world.N,i)+gw/2),Y(GOALY-4),1.4);gcG.add(m);
    const s=textSprite('✕','#ff5f6d');s.scale.set(3,1.5,1);s.position.set(X(goalX(world.N,i)+gw/2),Y(GOALY-4),3);s.renderOrder=9;s.material.depthTest=false;gcG.add(s)})}
/* α を通った玉:宇宙のグラデーション(紺 → 紫 → 桃色の星雲と星。ゆっくり流れる)と、α の持ち主の色(その人のゴールの色)の太い縁取り。描画だけ */
const spaceTex=(()=>{const c=document.createElement('canvas');c.width=256;c.height=128;const g=c.getContext('2d');const gr=g.createLinearGradient(0,0,0,128);
  gr.addColorStop(0,'#0b1040');gr.addColorStop(.45,'#3b1f86');gr.addColorStop(.75,'#9a2f9c');gr.addColorStop(1,'#ff79c6');g.fillStyle=gr;g.fillRect(0,0,256,128);
  for(const[x,y,r,cl]of[[60,50,40,'rgba(120,220,255,.35)'],[180,80,46,'rgba(255,120,220,.35)'],[250,30,30,'rgba(140,120,255,.4)'],[-6,30,30,'rgba(140,120,255,.4)']]){const q=g.createRadialGradient(x,y,0,x,y,r);q.addColorStop(0,cl);q.addColorStop(1,'rgba(0,0,0,0)');g.fillStyle=q;g.fillRect(0,0,256,128)}
  let h=7;const rnd=()=>(h=(h*16807)%2147483647)/2147483647;g.fillStyle='#fff';for(let i=0;i<70;i++){const r=rnd()<.15?1.8:.9;g.globalAlpha=.5+rnd()*.5;g.beginPath();g.arc(rnd()*256,rnd()*128,r,0,7);g.fill()}g.globalAlpha=1;
  const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;t.wrapS=THREE.RepeatWrapping;return t})();
const spaceMat=new THREE.MeshBasicMaterial({map:spaceTex});
const rimMats={},rimMat=(col,t)=>rimMats[col+t]||(rimMats[col+t]=(()=>{const m=olMat.clone();m.uniforms={t:{value:t},c:{value:new THREE.Color(col)}};return m})());
const azOwner=b=>{const a=b.az|0;for(let i=0;i<NMAX;i++)if(a&(1<<i))return i;return-1};
function syncBalls(){syncGclose();spaceTex.offset.x=performance.now()/1000*.06;
  const ids=new Set(world.balls.map(b=>b.id));
  for(const[id,o]of ballObjs)if(!ids.has(id)){if(o.halo){scene.remove(o.halo);o.halo.material.dispose()}scene.remove(o.m);scene.remove(o.t);if(o.lab)scene.remove(o.lab);if(o.glow){scene.remove(o.glow);o.glow.material.dispose()}ballObjs.delete(id)}
  for(const b of world.balls){let o=ballObjs.get(b.id);if(!o){const m=ballMesh();const t=new THREE.Line(new THREE.BufferGeometry(),new THREE.LineBasicMaterial({color:0xffffff}));o={m,t,tr:[],val:1,lab:null};scene.add(m);scene.add(t);ballObjs.set(b.id,o)}
    o.m.position.set(X(b.x),Y(b.y),b.tun?.3:b.rock?rb(b)/10+.3:1.2);const hot=b.val>=FIRE_V&&!b.tun;o.m.material=b.rock?rockMat:b.proj?projMat:b.tun?tunMat:hot?fireMat:b.val>1?gold:b.boom?toon(b.boom>2?'#ff8a8a':'#ffd0d0'):ballMat;o.m.scale.setScalar(b.rock?rb(b)/BR:b.proj?1.25:1);if(b.rock)o.m.rotation.set(b.y/20,b.x/20,0);
    if(b.val!==o.val){o.val=b.val;if(o.lab)scene.remove(o.lab);o.lab=null;if(b.val>1){o.lab=textSprite('×'+b.val,'#ffd23f');o.lab.scale.set(2.4,1.2,1);o.lab.renderOrder=9;o.lab.material.depthTest=false;scene.add(o.lab)}}
    {const az=b.rock||b.proj||b.tun?-1:azOwner(b);if(az>=0)o.m.material=spaceMat;   // α を通った玉は宇宙の模様
      if(az!==(o.az??-1)){o.az=az;if(o.rim){o.m.remove(o.rim);o.m.remove(o.rim2);o.rim=o.rim2=null}if(o.halo){scene.remove(o.halo);o.halo.material.dispose();o.halo=null}
        if(az>=0){o.rim=new THREE.Mesh(sphGeo,rimMat(PC[az],.36));o.rim2=new THREE.Mesh(sphGeo,rimMat('#1d2550',.48));o.m.add(o.rim);o.m.add(o.rim2);o.halo=pSpr(haloTex,PC[az],.8);o.halo.renderOrder=5;scene.add(o.halo)}}
      if(o.halo){const k=performance.now()/1000;o.halo.position.set(X(b.x),Y(b.y),1.2);const sc=3.4+Math.sin(k*7)*.4;o.halo.scale.set(sc,sc,1)}}   // 縁取りの外にゆらぐ輪(ゴールの色)
    if(hot&&!o.glow){o.glow=fireSpr(.95);scene.add(o.glow)}else if(!hot&&o.glow){scene.remove(o.glow);o.glow.material.dispose();o.glow=null}
    {const tc=b.proj?'#ff7a3d':hot?'#ff7a1a':'#ffffff';if(o.tc!==tc){o.tc=tc;o.t.material.color.set(tc)}if(b.proj&&live&&Math.random()<.45)sparks(b.x,b.y,Math.random()<.5?'#ffd23f':'#ff7a3d',1,5,1.6)}   // 大砲の弾は火花を散らして飛ぶ
    if(o.lab)o.lab.position.set(X(b.x),Y(b.y)+1.6,DEP+1.5);
    {const l=o.tr[o.tr.length-1];if(l&&Math.abs(l.y-Y(b.y))>20)o.tr.length=0}o.tr.push(new THREE.Vector3(X(b.x),Y(b.y),1.2));/* 打ち直し・吸い込みで大きく飛んだら尾を切る */if(o.tr.length>14)o.tr.shift();o.t.geometry.setFromPoints(o.tr)}
}
const starTex=(()=>{const c=document.createElement('canvas');c.width=c.height=128;const g=c.getContext('2d');g.translate(64,64);g.fillStyle='#ffd23f';g.strokeStyle='#1d2550';g.lineWidth=8;g.beginPath();for(let i=0;i<16;i++){const r=i%2?26:58,a=i*Math.PI/8;g.lineTo(Math.cos(a)*r,Math.sin(a)*r)}g.closePath();g.stroke();g.fill();g.fillStyle='#ff5f9e';g.beginPath();g.arc(0,0,18,0,7);g.fill();return new THREE.CanvasTexture(c)})();
const ringTex=(()=>{const c=document.createElement('canvas');c.width=c.height=128;const g=c.getContext('2d');g.strokeStyle='#ffffff';g.lineWidth=10;g.beginPath();g.arc(64,64,54,0,7);g.stroke();g.strokeStyle='#ff7a3d';g.lineWidth=4;g.beginPath();g.arc(64,64,48,0,7);g.stroke();return new THREE.CanvasTexture(c)})();
function boomOld(x,y){const s=new THREE.Sprite(new THREE.SpriteMaterial({map:starTex,transparent:true}));s.position.set(X(x),Y(y),DEP+2);scene.add(s);fx.push({o:s,t:0,d:.45,k:'boom'});const r=new THREE.Sprite(new THREE.SpriteMaterial({map:ringTex,transparent:true}));r.position.set(X(x),Y(y),DEP+1.5);scene.add(r);fx.push({o:r,t:0,d:.4,k:'ring',s:RS.boomR/10*2});debris(x,y,'#ffd23f',10)}   // 前の爆発(使わない。比べる用)
function debris(x,y,col,n){for(let i=0;i<n;i++){const m=M(new THREE.BoxGeometry(.6,.6,.6),toon(col));m.position.set(X(x),Y(y),DEP);scene.add(m);fx.push({o:m,t:0,d:.7,k:'deb',vx:(Math.random()-.5)*22,vy:Math.random()*18+4,vz:Math.random()*12})}}
/* ---- 基本セットの演出の部品(描画だけ。シミュレーションには触れない) ----
   紺の縁取りの白い絵を、スプライトの色で染めて使う(明るい盤面でも見える)。星の粒 sparks・広がる輪 halo・煙 puffs。
   数は PFX_MAX まで(多い試合でも重くしない)。演出を減らす設定(juice が切)では粒を半分にする */
const mkTex=f=>{const c=document.createElement('canvas');c.width=c.height=128;f(c.getContext('2d'));const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;return t};
const sparkTex=mkTex(g=>{g.translate(64,64);g.lineJoin='round';g.beginPath();for(let i=0;i<8;i++){const r=i%2?17:54,a=i*Math.PI/4-Math.PI/2;g.lineTo(Math.cos(a)*r,Math.sin(a)*r)}g.closePath();g.lineWidth=12;g.strokeStyle='#1d2550';g.stroke();g.fillStyle='#fff';g.fill()});
const haloTex=mkTex(g=>{g.beginPath();g.arc(64,64,48,0,7);g.lineWidth=24;g.strokeStyle='#1d2550';g.stroke();g.lineWidth=14;g.strokeStyle='#fff';g.stroke()});
const cloudTex=mkTex(g=>{const cs=[[64,72,30],[36,76,22],[92,76,22],[64,46,24]];g.fillStyle='#1d2550';for(const[x,y,r]of cs){g.beginPath();g.arc(x,y,r+6,0,7);g.fill()}g.fillStyle='#fff';for(const[x,y,r]of cs){g.beginPath();g.arc(x,y,r,0,7);g.fill()}});
// ×3ゲートの光の帯(斜めの縞が流れる)と、トンネルの入口の下向きの矢印(流れる)。全部のゲート・トンネルで1つを使い回す
const gateFlow=(()=>{const c=document.createElement('canvas');c.width=64;c.height=32;const g=c.getContext('2d');g.fillStyle='rgba(255,255,255,.85)';for(let x=-32;x<96;x+=32){g.beginPath();g.moveTo(x,32);g.lineTo(x+12,32);g.lineTo(x+28,0);g.lineTo(x+16,0);g.closePath();g.fill()}
  const t=new THREE.CanvasTexture(c);t.wrapS=t.wrapT=THREE.RepeatWrapping;t.repeat.set(4,1);return{tex:t,mat:new THREE.MeshBasicMaterial({map:t,transparent:true,depthWrite:false,opacity:.8})}})();
const tunChev=(()=>{const c=document.createElement('canvas');c.width=64;c.height=64;const g=c.getContext('2d');g.strokeStyle='rgba(159,216,255,.95)';g.lineWidth=9;g.lineCap='round';g.lineJoin='round';g.beginPath();g.moveTo(14,18);g.lineTo(32,40);g.lineTo(50,18);g.stroke();
  const t=new THREE.CanvasTexture(c);t.wrapS=t.wrapT=THREE.RepeatWrapping;t.repeat.set(3,1);return{tex:t,mat:new THREE.MeshBasicMaterial({map:t,transparent:true,depthWrite:false})}})();
const beadGeo=new THREE.SphereGeometry(.32,10,8),beadMat=new THREE.MeshBasicMaterial({color:'#f2fbff'});   // トンネルの中を流れる光の粒
const pfx=[],PFX_MAX=360;
function pSpr(tex,col,op){const s=new THREE.Sprite(new THREE.SpriteMaterial({map:tex,color:new THREE.Color(col),transparent:true,depthWrite:false,opacity:op??1}));s.renderOrder=8;return s}
function sparks(x,y,col,n,sp,z){n=juice?n:Math.ceil(n/2);for(let i=0;i<n&&pfx.length<PFX_MAX;i++){const a=Math.random()*Math.PI*2,v=(sp||14)*(.45+Math.random()*.7),s=pSpr(sparkTex,col);s.position.set(X(x),Y(y),z??DEP+1.6);s.material.rotation=Math.random()*3;scene.add(s);
  pfx.push({s,t:0,d:.45+Math.random()*.3,vx:Math.cos(a)*v,vy:Math.sin(a)*v,grav:-18,drag:.9,spin:(Math.random()-.5)*12,s0:2.2+Math.random()*1.2,s1:.3})}}
function halo(x,y,col,size,d,z){if(pfx.length>=PFX_MAX)return;const s=pSpr(haloTex,col);s.position.set(X(x),Y(y),z??DEP+1.2);scene.add(s);pfx.push({s,t:0,d:(d||.35)*1.3,vx:0,vy:0,s0:size*.4,s1:size*1.5,ease:1})}
// 煙:(dx,dy) は盤面の上向きが +y の向き。少し上へ上りながら広がって消える
function puffs(x,y,dx,dy,n){for(let i=0;i<n&&pfx.length<PFX_MAX;i++){const v=4+Math.random()*7,s=pSpr(cloudTex,'#ffffff',.95);s.position.set(X(x),Y(y),DEP+1.8);s.material.rotation=Math.random()*6;scene.add(s);
  pfx.push({s,t:0,d:.55+Math.random()*.35,vx:dx*v+(Math.random()-.5)*4,vy:dy*v+(Math.random()-.5)*4,grav:3,drag:.86,spin:(Math.random()-.5)*2,s0:1.8,s1:4.6+Math.random()*1.6,op:.95,ease:1})}}
function runPfx(dt){for(let i=pfx.length-1;i>=0;i--){const f=pfx[i];if(f.delay>0){f.delay-=dt;f.s.visible=false;continue}f.s.visible=true;f.t+=dt;const k=f.t/f.d;if(k>=1){scene.remove(f.s);f.s.material.dispose();pfx.splice(i,1);continue}
  if(f.drag){const m=Math.pow(f.drag,dt*60);f.vx*=m;f.vy*=m}f.vy+=(f.grav||0)*dt;f.s.position.x+=f.vx*dt;f.s.position.y+=f.vy*dt;
  const e=f.ease?1-(1-k)**3:f.ein?k*k:k,sc=f.s0+(f.s1-f.s0)*e;f.s.scale.set(sc,sc,1);f.s.material.opacity=(f.op??1)*(f.late?(k<.75?1:1-(k-.75)/.25):k<.6?1:1-(k-.6)/.4);if(f.spin)f.s.material.rotation+=f.spin*dt;
  if(f.cs){const c=f.cs,u=Math.min(.999,k*1.15)*(c.length-1),j=Math.floor(u);f.s.material.color.copy(c[j]).lerp(c[j+1],u-j)}}}   // 色を順に移す(火の玉:黄 → 橙 → 赤 → 煙の灰)
/* 線を引くときのインク:ペン先ににじむしみ(inkTex)と、速く引いたときに飛ぶしぶき(dotTex)。描画だけ */
const inkTex=mkTex(g=>{const gr=g.createRadialGradient(64,64,6,64,64,46);gr.addColorStop(0,'#fff');gr.addColorStop(.75,'#f4f4f4');gr.addColorStop(1,'#cfcfcf');g.fillStyle=gr;
  g.beginPath();for(let i=0;i<=24;i++){const a=i/24*Math.PI*2,r=34+Math.sin(i*2.7)*5+Math.cos(i*1.3)*4;g.lineTo(64+Math.cos(a)*r,64+Math.sin(a)*r)}g.closePath();g.fill();
  for(const[x,y,r]of[[108,40,7],[22,92,6],[100,104,5],[30,28,4],[116,74,3]]){g.beginPath();g.arc(x,y,r,0,7);g.fill()}});
const dotTex=mkTex(g=>{g.fillStyle='#fff';g.beginPath();g.arc(64,64,40,0,7);g.fill()});
const inkSt={x:0,y:0,t:0,acc:0};
function inkAt(x,y,col,big){if(pfx.length>=PFX_MAX)return;const s=pSpr(inkTex,col,.9);s.position.set(X(x),Y(y),DEP+.5);s.material.rotation=Math.random()*6;s.renderOrder=3;scene.add(s);
  pfx.push({s,t:0,d:big?.9:.7,vx:0,vy:0,s0:big?2:1.5,s1:(big?4.6:3.1)+Math.random()*.7,op:.8,ease:1})}
function inkDrops(x,y,col,dx,dy,n){if(!juice)return;for(let i=0;i<n&&pfx.length<PFX_MAX;i++){const v=6+Math.random()*10,s=pSpr(dotTex,col,.95),a=(Math.random()-.5)*2.2;s.position.set(X(x),Y(y),DEP+.6);s.renderOrder=3;scene.add(s);
  const c=Math.cos(a),sn=Math.sin(a);pfx.push({s,t:0,d:.3+Math.random()*.2,vx:(dx*c-dy*sn)*v,vy:(dx*sn+dy*c)*v,drag:.82,s0:.8+Math.random()*.4,s1:.3,op:.95})}}
// なぞった道のりごとに、しみ・しぶき・紙のこすれる音を出す(速さ 0〜1 で強さが変わる)
function inkTrail(x,y,col){const now=performance.now(),dx=x-inkSt.x,dy=y-inkSt.y,d=Math.sqrt(dx*dx+dy*dy),dt=Math.max(8,now-inkSt.t);if(d<1)return;
  const v=Math.min(1,d/dt/1.6);inkSt.x=x;inkSt.y=y;inkSt.t=now;inkSt.acc+=d;SFX.rub(.25+.75*v);
  if(inkSt.acc>=14){inkSt.acc=0;inkAt(x,y,col);SFX.play('scratch',{x,v});if(v>.45&&Math.random()<v)inkDrops(x,y,col,dx/d,-dy/d,1+Math.floor(Math.random()*2*v))}}
/* 爆発(v0.20.0 で作り直し。描画だけ):白い閃光 → ギザギザのマンガの爆発 → 火の玉が煙に変わりながら広がる → 衝撃の輪2重 → 火の粉・破片 → 盤面の焦げ跡 */
const burstTex=mkTex(g=>{g.translate(64,64);const sp=(R0,R1,n)=>{g.beginPath();for(let i=0;i<n*2;i++){const r=i%2?R0:R1*(.82+.18*Math.sin(i*2.3)),a=i*Math.PI/n;g.lineTo(Math.cos(a)*r,Math.sin(a)*r)}g.closePath()};
  sp(30,60,11);g.fillStyle='#1d2550';g.fill();sp(25,52,11);g.fillStyle='#ffd23f';g.fill();sp(14,32,9);g.fillStyle='#ff8a3d';g.fill();g.beginPath();g.arc(0,0,11,0,7);g.fillStyle='#fff6c8';g.fill()});
const fireTex=mkTex(g=>{const cs=[[64,66,30],[42,58,20],[86,58,20],[56,88,18],[80,86,16],[64,38,18]];g.fillStyle='#1d2550';for(const[x,y,r]of cs){g.beginPath();g.arc(x,y,r+5,0,7);g.fill()}
  g.fillStyle='#fff';for(const[x,y,r]of cs){g.beginPath();g.arc(x,y,r,0,7);g.fill()}g.fillStyle='rgba(255,255,255,.55)';g.beginPath();g.arc(54,52,10,0,7);g.fill()});
const scorchTex=mkTex(g=>{const gr=g.createRadialGradient(64,64,4,64,64,60);gr.addColorStop(0,'rgba(40,30,30,.85)');gr.addColorStop(.55,'rgba(60,45,40,.45)');gr.addColorStop(1,'rgba(60,45,40,0)');g.fillStyle=gr;
  g.beginPath();for(let i=0;i<=20;i++){const a=i/20*Math.PI*2,r=50+Math.sin(i*3.1)*9;g.lineTo(64+Math.cos(a)*r,64+Math.sin(a)*r)}g.closePath();g.fill()});
const FIRE_C=[new THREE.Color('#fff3a0'),new THREE.Color('#ffb02e'),new THREE.Color('#ff5a3c'),new THREE.Color('#8d8aa6')];
function boom(x,y){const R=RS.boomR/10,z=DEP+2;
  if(pfx.length<PFX_MAX){const f=pSpr(dotTex,'#ffffff',1);f.position.set(X(x),Y(y),z+.6);f.renderOrder=9;scene.add(f);pfx.push({s:f,t:0,d:.14,vx:0,vy:0,s0:R*1.2,s1:R*2.6,ease:1})}   // 閃光
  if(pfx.length<PFX_MAX){const b=pSpr(burstTex,'#ffffff',1);b.position.set(X(x),Y(y),z+.4);b.material.rotation=Math.random()*6;b.renderOrder=9;scene.add(b);pfx.push({s:b,t:0,d:.42,vx:0,vy:0,s0:R*.9,s1:R*3.2,ease:1,spin:(Math.random()<.5?-1:1)*2.2})}   // ギザギザ
  halo(x,y,'#fff1a8',R*1.8,.32,z+.2);if(pfx.length<PFX_MAX){const h=pSpr(haloTex,'#ff8a3d',1);h.position.set(X(x),Y(y),z+.1);scene.add(h);pfx.push({s:h,t:0,d:.5,delay:.08,vx:0,vy:0,s0:R*1,s1:R*3,ease:1})}   // 衝撃の輪2重
  const nf=juice?9:5;for(let i=0;i<nf&&pfx.length<PFX_MAX;i++){const a=i/nf*Math.PI*2+Math.random()*.5,v=R*(3.6+Math.random()*2.6),s=pSpr(fireTex,'#ffffff',1);s.position.set(X(x),Y(y),z+Math.random()*.3);s.material.rotation=Math.random()*6;scene.add(s);   // 火の玉 → 煙
    pfx.push({s,t:0,d:.75+Math.random()*.4,delay:Math.random()*.06,vx:Math.cos(a)*v,vy:Math.sin(a)*v+1.5,drag:.86,grav:5,spin:(Math.random()-.5)*3,s0:R*.6,s1:R*(1.5+Math.random()*.6),ease:1,cs:FIRE_C})}
  sparks(x,y,'#ffb02e',12,R*3.4,z+.5);sparks(x,y,'#fff3a0',6,R*2.2,z+.5);debris(x,y,'#3a3550',juice?6:3);
  {const sc=pSpr(scorchTex,'#ffffff',.9);sc.position.set(X(x),Y(y),DEP+.3);sc.material.rotation=Math.random()*6;sc.renderOrder=2;scene.add(sc);pfx.push({s:sc,t:0,d:2.4,vx:0,vy:0,s0:R*1.5,s1:R*1.8,op:.8,late:1})}   // 焦げ跡:ゆっくり消える
  addShake(SHK.norm*1.4,false)}
/* 吸い込み(ブラックホール):紫の輪が中心へ縮み、粒が渦を巻いて中心へ吸い込まれ、最後に小さく光る。描画だけ。k は大きさの倍率 */
function implode(x,y,col,k){k=k||1;const z=DEP+1.4;
  if(pfx.length<PFX_MAX){const h=pSpr(haloTex,col,.9);h.position.set(X(x),Y(y),z);scene.add(h);pfx.push({s:h,t:0,d:.55,vx:0,vy:0,s0:10*k,s1:.6,ein:1})}
  const n=juice?12:6;for(let i=0;i<n&&pfx.length<PFX_MAX;i++){const a=i/n*Math.PI*2+Math.random()*.4,r=(4.5+Math.random()*3)*k,d=.42+Math.random()*.18,s=pSpr(dotTex,i%2?col:'#e6dcff',.95);
    s.position.set(X(x)+Math.cos(a)*r,Y(y)+Math.sin(a)*r,z);scene.add(s);   // 中心へ向かいながら少し横へずれる(渦)
    pfx.push({s,t:0,d,vx:(-Math.cos(a)-Math.sin(a)*.5)*r/d,vy:(-Math.sin(a)+Math.cos(a)*.5)*r/d,s0:1.6*k,s1:.25,ein:1})}
  if(pfx.length<PFX_MAX){const f=pSpr(dotTex,'#ffffff',.9);f.position.set(X(x),Y(y),z+.2);scene.add(f);pfx.push({s:f,t:0,d:.25,delay:.45,vx:0,vy:0,s0:2.6*k,s1:.2})}}
function floaty(x,y,txt,col,small,op){op=op??1;const v=new THREE.Vector3(X(x),Y(y),DEP+1).project(camera);const r=view.getBoundingClientRect();const el=document.createElement('div');el.className='floaty';if(small)el.style.fontSize='16px';el.textContent=txt;el.style.color=col;el.style.left=((v.x+1)/2*r.width)+'px';el.style.top=((1-v.y)/2*r.height)+'px';view.parentElement.appendChild(el);const t0=performance.now();const an=()=>{const k=(performance.now()-t0)/900;if(k>=1){el.remove();return}el.style.transform=`translate(-50%,${-50-k*120}%)`;el.style.opacity=String(op*(1-k*k));requestAnimationFrame(an)};an()}
function runFx(dt){for(let i=fx.length-1;i>=0;i--){const f=fx[i];f.t+=dt;const k=f.t/f.d;if(k>=1){scene.remove(f.o);fx.splice(i,1);continue}
  if(f.k==='boom'){const s=1+k*9;f.o.scale.set(s,s,1);f.o.material.opacity=1-k;f.o.material.rotation=k*2}
  else if(f.k==='ring'){const s=f.s*(.3+.7*k);f.o.scale.set(s,s,1);f.o.material.opacity=1-k}
  else if(f.k==='beam'){const e=1-(1-k)**3;f.o.scale.set(f.w*(1-k*.6),f.h*e,1);f.o.position.y=Y(800)+f.h*e/2-2;f.o.material.opacity=.75*(1-k)}
  else{f.vy-=60*dt;f.o.position.x+=f.vx*dt;f.o.position.y+=f.vy*dt;f.o.position.z+=f.vz*dt;f.o.rotation.x+=dt*8;f.o.rotation.y+=dt*6;f.o.scale.setScalar(1-k)}}}
/* ---- ゴールの手応え(描画と音だけ。シミュレーションには触れない) ----
   止める:ゴールに入った瞬間、再生の時計を少し止める(ヒットストップ)。止めた分はあとで1.5倍速で取り返すので、落下全体の長さはほぼ変わらない。
   揺らす:画面を揺らす。ふつうは縦に小さく、×3以上は縦横に大きく。連鎖するほど強く。
   積み上がり:ゴールの中に入った分の玉が積もる(×3以上の得点は金色)。数字はカウントアップして跳ねる。
   連鎖音:同じ色のゴールに続けて入ると、音程が一段ずつ上がる。3連から「○連!」。
   演出はすべて全員の端末で同じきっかけで起きるので、オンラインでも再生の長さはそろう。 */
/* 早送り:再生中、盤面の玉の数が FF_T 秒変わらなければ ×2、そのあと FF_STEP 秒ごとに倍(最大 FF_MAX 倍)。数が変わったら ×1 に戻る。
   再生の速さだけを変え、結果は変わらない(同じティックを速く進めるだけ) */
const FF_T=2.5,FF_STEP=2,FF_MAX=8,FF_KEY='tamatori-rakugaki-ff';let ffOn=true;try{ffOn=localStorage.getItem(FF_KEY)!=='0'}catch(e){}
const ffMul=sec=>sec<FF_T?1:Math.min(FF_MAX,2**(Math.floor((sec-FF_T)/FF_STEP)+1));
const JUICE_KEY='tamatori-blocklab-juice';let juice=true;try{juice=localStorage.getItem(JUICE_KEY)!=='0'}catch(e){}
const HS={norm:.06,big:.15,chain:.006,cool:.16,repay:.5},SHK={norm:.42,big:1.15,chain:.04};   /* 秒・画面の揺れ幅(盤面の単位) */
const hs={stop:0,debt:0,cool:0},shake={a:0,t:0,big:false},chainS={};
function hitStop(sec,big){if(!juice||!live||ui.speed===0)return;if(!big&&hs.cool>0)return;const add=Math.max(0,sec-hs.stop);hs.stop+=add;hs.debt+=add;hs.cool=HS.cool}
function addShake(a,big){if(!juice)return;if(a>shake.a){shake.a=a;shake.t=0}shake.big=shake.big||big}
const goalG=new THREE.Group();scene.add(goalG);const pileGeo=new THREE.SphereGeometry(.6,14,10);let goalKey='',gslots=[];
function numTex(sl){const c=sl.cv,g=c.getContext('2d');g.clearRect(0,0,c.width,c.height);g.font='800 50px "M PLUS Rounded 1c",sans-serif';g.textAlign='center';g.textBaseline='middle';g.lineJoin='round';g.lineWidth=11;g.strokeStyle='#1d2550';const t=String(sl.shown);g.strokeText(t,64,34);g.fillStyle='#fff';g.fillText(t,64,34);sl.spr.material.map.needsUpdate=true}
function pileSpots(s){const N=world.N,sw=goalW(N),gx=goalX(N,s),cols=Math.max(3,Math.floor((sw-14)/11.5)),out=[];
  for(let row=0;row<4;row++){const n=cols-row;for(let i=0;i<n;i++){const j=(Math.sin(out.length*12.9898+s*7.1)*43758.5453)%1;out.push([gx+sw/2+(i-(n-1)/2)*11.5+(row%2?5.7:0)*0+j*1.6,828-row*10-Math.abs(j)*1.5])}}return out}
function buildGoals(){
  for(const sl of gslots){sl.spr.material.map.dispose();sl.spr.material.dispose()}goalG.clear();gslots=[];
  for(let s=0;s<world.N;s++){const o=gOwn(world,s),cv=document.createElement('canvas');cv.width=128;cv.height=64;const tex=new THREE.CanvasTexture(cv);tex.colorSpace=THREE.SRGBColorSpace;
    const spr=new THREE.Sprite(new THREE.SpriteMaterial({map:tex,transparent:true,depthTest:false}));spr.renderOrder=8;spr.position.set(X(goalX(world.N,s)+goalW(world.N)/2),Y(818),DEP+3);goalG.add(spr);
    const sl={s,o,cv,spr,shown:world.tally[o],acc:0,pop:0,spots:pileSpots(s),pile:[],q:[]};numTex(sl);gslots.push(sl)}
  goalKey=[world.N,world.shift,world.go,RS.flare,RS.sideG].join('|');
}
function addPile(sl,col){const k=sl.pile.length,p=sl.spots[k];if(!p)return;const m=new THREE.Mesh(pileGeo,col==='g'?gold:ballMat);m.position.set(X(p[0]),Y(772),1.7);m.userData={t:0,x:X(p[0]),y0:Y(772),y1:Y(p[1])};goalG.add(m);sl.pile.push(m)}
function syncGoals(dt){
  if(goalKey!==[world.N,world.shift,world.go,RS.flare,RS.sideG].join('|'))buildGoals();
  for(const sl of gslots){const tgt=world.tally[sl.o];
    if(tgt<sl.shown){sl.shown=tgt;numTex(sl);for(const m of sl.pile)goalG.remove(m);sl.pile=[];sl.q=[]}
    else if(tgt>sl.shown){sl.acc+=dt;if(!juice){sl.shown=tgt;numTex(sl)}else while(sl.acc>=.04&&sl.shown<tgt){sl.acc-=.04;sl.shown+=Math.max(1,Math.ceil((tgt-sl.shown)/5));sl.pop=1;numTex(sl)}}else sl.acc=0;
    const want=Math.min(sl.spots.length,sl.shown);while(sl.pile.length<want)addPile(sl,sl.q.shift());while(sl.pile.length>want)goalG.remove(sl.pile.pop());
    for(const m of sl.pile){const u=m.userData;if(u.t>=1)continue;u.t=juice?Math.min(1,u.t+dt/.24):1;const k=u.t,b=k<.7?(k/.7)**2:1-Math.sin((k-.7)/.3*Math.PI)*.18;m.position.y=u.y0+(u.y1-u.y0)*b}
    sl.pop=Math.max(0,sl.pop-dt*4.5);const e=sl.pop,sc=1+e*e*.75;sl.spr.scale.set(10.4*sc,5.2*sc*(1-e*.12),1)}
}
function beam(x,col,big){const m=new THREE.Mesh(new THREE.PlaneGeometry(1,1),new THREE.MeshBasicMaterial({color:col,transparent:true,opacity:.75,depthWrite:false}));m.position.set(X(x),Y(800),DEP+.5);m.renderOrder=4;scene.add(m);fx.push({o:m,t:0,d:big?.5:.32,k:'beam',w:big?7:4.2,h:big?46:22})}
function goalFx(e){
  const now=performance.now(),big=e.v>1,pc=chainS[e.p],c=pc&&now-pc.t<750?pc.n+1:1;chainS[e.p]={n:c,t:now};
  const sl=gslots.find(z=>z.o===e.p);if(sl)for(let i=0;i<e.v;i++)sl.q.push(big?'g':'w');
  floaty(e.x,e.y-20,'+'+e.v,PC[e.p]);if(c>=3)floaty(e.x,e.y-70,c+'連!','#ffd23f');
  debris(e.x,e.y,PC[e.p],juice?(big?26:10):(big?14:6));if(big&&juice)debris(e.x,e.y,'#ffd23f',14);
  SFX.play('goal',{p:e.p,x:e.x,big,chain:c});
  if(!juice)return;
  beam(e.x,PC[e.p],big);if(big)boom(e.x,e.y-10);
  const cc=Math.min(c,10);hitStop((big?HS.big:HS.norm)+cc*HS.chain,big);addShake((big?SHK.big:SHK.norm)+cc*SHK.chain,big);
}
const GFX={};for(const k in GIM)Object.assign(GFX,GIM[k].fx||{});
function consumeEvents(show){
  if(show)for(const e of world.ev){
    if(e.t==='score')floaty(e.x,e.y,'+'+e.v,PC[e.p]);
    else if(e.t==='goal')goalFx(e);
    else if(e.t==='boom'){boom(e.x,e.y);SFX.play('boom',{x:e.x})}
    else if(e.t==='dmg')floaty(e.x,e.y,String(e.v),'#ffffff',true);   // ダメージはマイナスを付けずに数字だけ
    else if(e.t==='break'){debris(e.x,e.y,e.p>=0?PC[e.p]:'#ffcf3a',e.big?16:e.ln?4:8);SFX.play('break',{x:e.x,big:e.big})}
    else if(e.t==='vanish'){floaty(e.x,e.y,e.why==='time'?'時間切れ':e.why==='closed'?'使用不可':e.why==='rock'?'ゴロン…':'消滅','#ffffff');SFX.play('vanish',{x:e.x})}
    else if(e.t==='hit'){const p=pById(world,e.pid),g=p&&GIM[p.kind];if(g&&g.hitFx)g.hitFx(p,e);else SFX.play('hit',{x:e.x,v:e.v})}
    else if(e.t==='boomx'){floaty(e.x,e.y-30,'×'+e.v,'#ffd23f');SFX.play('gate',{x:e.x,v:e.v})}
    else if(e.t==='refire'){floaty(e.x,e.y-16,'🔁','#8a91b8',true,.55);SFX.play('shoot',{x:e.nx})}   // やり直し:小さく薄い🔁だけ(目立ちすぎないように)
    else if(e.t==='blast'){debris(e.x,e.y,'#3b3046',8);SFX.play('break',{x:e.x,big:1})}
    else{const f=GFX[e.t];if(f)f(e)}   // ギミックの出来事の演出(gimmicks.js の fx)
  }
  world.ev.length=0;
}

/* guide: same simulation on a copy */
function curAim(){return ui.mode==='timing'?[ui.swStep,ui.swDir]:[ui.pos,ui.dir]}
function guideFor(step,dir){
  const key=step+'|'+dir+'|'+ui.guide;if(gcache.has(key))return gcache.get(key);
  const w=cloneWorld(world);w.pieces=w.pieces.filter(p=>!isHid(p)||p.st.seen||sees(p));const b=fire(w,step,dir);   // 見えないかくれ線は予測にも出さない
const paths=new Map([[b.id,[[b.x,b.y]]]]);let n=0,first=null;
  while(inPlay(w)&&n<RS.life+400){tick(w);n++;
    for(const e of w.ev)if(e.t==='refire'&&paths.has(e.bid)){const a=paths.get(e.bid);a.push([e.x,e.y]);paths.set(e.bid+':'+paths.size,a);paths.set(e.bid,[])}
    for(const q of w.balls){if(!paths.has(q.id))paths.set(q.id,[]);paths.get(q.id).push([q.x,q.y])}
    if(ui.guide==='first'){const q=w.balls.find(z=>z.id===b.id);if(!q||q.pt.length){first=q;break}}
    for(const e of w.ev)if((e.t==='goal'||e.t==='vanish')&&paths.has(e.bid))paths.get(e.bid).push([e.x,e.y]);w.ev.length=0;w.done.length=0}
  const r={paths,first,res:ui.guide==='full'?(w.res||'time'):null,bid:b.id};gcache.set(key,r);return r;
}
let guideKey='';
function showGuide(){
  if(ui.guide==='none'||live||world.lnc){if(guideKey){guideG.clear();guideKey=''}return}   // 首振りの発射口では予測線を出さない(撃つ向きが時間で変わる)
  const[st,dr]=curAim(),key=ui.ver+'|'+st+'|'+dr+'|'+ui.guide;if(key===guideKey)return;guideKey=key;guideG.clear();
  const g=guideFor(st,dr);
  if(ui.guide==='first'){guideG.add(thickLine(g.paths.get(g.bid),0x1d2550,1));if(g.first){const v=Math.sqrt(g.first.vx**2+g.first.vy**2)||1;guideG.add(thickLine([[g.first.x,g.first.y],[g.first.x+g.first.vx/v*40,g.first.y+g.first.vy/v*40]],0xff5f9e,1))}return}
  for(const[id,pts]of g.paths)guideG.add(thickLine(pts,id===g.bid?0x1d2550:0x3b6cff,id===g.bid?.85:.55));
  if(ui.mode==='pick')setStatus('この照準: '+resText(g.res),false,true);
}
const resText=r=>!r?'':r[0]==='g'?PN[+r.slice(1)]+'のゴール':r==='stuck'?'爆発しきって消滅':r==='side'?'やり直しが続いて消滅':'時間切れ';

/* shooting: balls can be fired while others are still falling */
function ensureLive(){if(!live){live={shots:new Map(),before:ui.restore?snap():null,q:[],t:0};guideG.clear();guideKey='';world.done.length=0}}
function fireNow(st,dr,l){const b=l!=null?fireL(world,l):fire(world,st,dr);SFX.play('shoot',{x:b.x});live.shots.set(b.id,{path:[[b.x,b.y]],step:st,dir:dr,l});if(l!=null)lncKick[l]=1;return b}
const liveBusy=()=>inPlay(world)||(live&&live.q.length>0);
function liveTick(){live.t++;while(live.q.length&&live.q[0].t<=live.t){const z=live.q.shift();fireNow(z.s,z.d,z.l)}tick(world);trackShots();if(match&&match.net&&match.dropping&&live.t%30===0)(match.tr||(match.tr=[])).push(ballSum(world))}   // オンラインは0.5秒ごとの玉の様子を覚える(同期ずれの調べ用)
function runInstant(){let n=0;while(liveBusy()&&n<40000){liveTick();n++;world.ev=world.ev.filter(e=>e.t==='boom'||e.t==='break'||e.t==='goal'||e.t==='blast')}consumeEvents(true);settleDone();endAll()}
function shoot(){
  if(ui.bulkRunning)return;
  if(match){matchDrop();return}
  if(ui.rdOn)return dropRandom();
  const[st,dr]=curAim();ensureLive();
  if(world.lnc){const l=ui.lncI=((ui.lncI|0)+1)%world.N;fireNow(0,0,l);if(ui.speed===0)runInstant();else setStatus(`発射! 発射口${l+1}(落下中 ${world.balls.length}球)`);refreshUI();return}   // 首振りの発射口:順に1つずつ
  fireNow(st,dr);
  if(ui.speed===0)runInstant();
  else setStatus(`発射! ${st+1}段目・${dr>0?'右':'左'}向き(落下中 ${world.balls.length}球)`);
  refreshUI();
}
function dropRandom(){
  if(ui.bulkRunning)return;ensureLive();const n=ui.rdN,g=ui.rdGap;
  for(let i=0;i<n;i++)live.q.push(world.lnc?{t:live.t+i*g,l:Math.floor(Math.random()*world.N)}:{t:live.t+i*g,s:Math.floor(Math.random()*33),d:Math.random()<.5?-1:1});
  live.q.sort((a,b)=>a.t-b.t);
  if(g===0){while(live.q.length&&live.q[0].t<=live.t){const z=live.q.shift();fireNow(z.s,z.d,z.l)}}
  if(ui.speed===0)runInstant();else setStatus(`ランダムな位置から${n}球を落とします`);
  refreshUI();
}
function trackShots(){for(const b of world.balls){const s=live.shots.get(b.id);if(!s)continue;const l=s.path[s.path.length-1];
  if(l&&Math.abs(l[1]-b.y)>300){ui.ghosts.push({pts:s.path,col:'#8a91b8'});if(ui.ghosts.length>5)ui.ghosts.shift();s.path=[]} // やり直しで上に戻ったら軌跡を分ける
  s.path.push([b.x,b.y])}}
function settleDone(){
  for(const d of world.done){const s=live&&live.shots.get(d.id);if(!s)continue;const col=d.res[0]==='g'?PC[+d.res.slice(1)]:'#8a91b8';
    ui.ghosts.push({pts:s.path,col});if(ui.ghosts.length>5)ui.ghosts.shift();live.shots.delete(d.id);
    setStatus((s.l!=null?`発射口${s.l+1} → `:`${s.step+1}段目・${s.dir>0?'右':'左'}向き → `)+(d.res[0]==='g'?PN[+d.res.slice(1)]+'のゴール!':resText(d.res)))}
  world.done.length=0;drawGhosts();
}
function endAll(){
  if(live.before){const t=[...world.tally];restoreSnap(live.before);world.tally=t}
  roundStart(world);   /* ラウンド(落下)の終わり:ボタン・カニを元に戻す(試合では全員が同じ順にここを通り、このあとのハッシュで答え合わせする) */
  live=null;if(tut)tut.at=performance.now()+1600;world.cs=null;ui.ver++;ui.bulk=null;gcache.clear();vcache.key='';drawBulk();refreshUI();
  if(match&&match.dropping){const ph=match.ph;
    if(match.net){const h=syncHash(world);match.mine={ph,h,h0:match.h0,s0:match.s0,s1:stateOf(world),tr:match.tr||[]};window.NET.hash(ph,h,match.h0,match.host?fullOf(world):null);if(match.host)(match.recs||(match.recs={}))[ph]=match.mine;if(!match.host&&!syncFix(ph))match.hold=ph}   // ゲストはホストの結果が届くまで次の行動を適用しない
    enterPhase(ph+1)}
}
function drawGhosts(){ghostG.clear();ui.ghosts.forEach((g,i)=>ghostG.add(thickLine(g.pts,new THREE.Color(g.col).getHex(),.25+.08*i)))}

/* bulk: 33 steps x 2 directions */
const bulkCv=document.getElementById('bulk'),bctx=bulkCv.getContext('2d');
function drawBulk(){
  bctx.fillStyle='#eef4ff';bctx.fillRect(0,0,330,80);
  if(ui.bulk){for(let d=0;d<2;d++)for(let s=0;s<33;s++){const r=ui.bulk[d*33+s];if(r==null)continue;bctx.fillStyle=r[0]==='g'?PC[+r.slice(1)]:'#3a3f5c';bctx.fillRect(s*10,6+d*36,10,30)}}
  bctx.strokeStyle='rgba(29,37,80,.18)';bctx.lineWidth=1;for(let s=0;s<=33;s++){bctx.beginPath();bctx.moveTo(s*10+.5,6);bctx.lineTo(s*10+.5,72);bctx.stroke()}
  const[st,dr]=curAim();bctx.strokeStyle='#1d2550';bctx.lineWidth=3;bctx.strokeRect(st*10+1.5,(dr>0?6:42)+1.5,7,27);bctx.lineWidth=1;
  if(!ui.bulk&&!ui.bulkRunning){bctx.fillStyle='#5a628c';bctx.textAlign='center';bctx.textBaseline='middle';bctx.font='800 14px "M PLUS Rounded 1c",sans-serif';bctx.fillText('「検証する」で66通りを計算',165,40)}
}
function runBulk(){
  if(live||ui.bulkRunning)return;ui.bulkRunning=true;ui.bulk=new Array(66).fill(null);const base=cloneWorld(world),ver=ui.ver;let i=0;$('bulkRun').disabled=true;
  const step=()=>{if(ui.ver!==ver){ui.bulkRunning=false;ui.bulk=null;$('bulkRun').disabled=false;drawBulk();return}
    const t0=performance.now();while(i<66&&performance.now()-t0<14){const d=i<33?1:-1,s=i%33;ui.bulk[i]=runShot(cloneWorld(base),s,d,RS.life+600);i++}
    $('progI').style.width=(i/66*100)+'%';drawBulk();
    if(i<66)requestAnimationFrame(step);else{ui.bulkRunning=false;$('bulkRun').disabled=false;const cnt={};ui.bulk.forEach(r=>{const k=r[0]==='g'?PN[+r.slice(1)]:'消滅';cnt[k]=(cnt[k]||0)+1});setStatus('検証完了: '+Object.entries(cnt).map(([k,v])=>k+' '+v).join(' / '));refreshUI()}};
  requestAnimationFrame(step);
}
bulkCv.addEventListener('click',e=>{const r=bulkCv.getBoundingClientRect();const s=Math.max(0,Math.min(32,Math.floor((e.clientX-r.left)/r.width*33))),y=(e.clientY-r.top)/r.height*80;ui.mode='pick';ui.pos=s;ui.dir=y<40?1:-1;if(ui.guide==='none')ui.guide='full';refreshUI();drawBulk()});

/* ---------------- UI ---------------- */
const $=id=>document.getElementById(id);
/* アイテム図鑑:線と、すべてのギミック(GIM の desc)。試合中に使えないもの(基本セットのみの試合など)は薄く出す */
function dexHTML(){const use=match?playKinds(world):null,tg=(t,c)=>`<span class="tag ${c||''}">${t}</span>`;
  const item=(k,name,desc,tags,off)=>`<div class="dexI${off?' off':''}">${icon(k)}<div><b>${name}</b>${tags.join('')}<p>${desc}</p></div></div>`;
  return item('pen','線',LINE_DESC,[tg('毎手番','y')],false)+GIM_KEYS.map(k=>{const g=GIM[k],t=[];
    if(GIM_BASIC.includes(k))t.push(tg('基本','y'));if(g.stage)t.push(tg('ステージ','y'));if(g.hidden)t.push(tg('見えない','p'));
    if(g.path)t.push(tg('なぞって引く'));else if(g.rot)t.push(tg('向きを回せる'));else if(g.aim)t.push(tg('撃つ向きを決める'));
    if(g.shapes)t.push(tg('当たる','m'));
    const off=!!use&&!g.stage&&!use.includes(k);if(off)t.push(tg('この試合では使えない'));
    return item(k,g.name,g.desc||'',t,off)}).join('')}
function icon(t){
  const c=PC[ui.owner],st='stroke="#1d2550" stroke-width="2.5"';
  return`<svg viewBox="0 0 40 40" aria-hidden="true">${{
    pen:`<path d="M7 31 Q13 10 21 21 T34 9" stroke="#1d2550" stroke-width="8" fill="none" stroke-linecap="round"/><path d="M7 31 Q13 10 21 21 T34 9" stroke="${c}" stroke-width="4" fill="none" stroke-linecap="round"/>`,
    erase:`<circle cx="18" cy="23" r="11" fill="#1d2550"/><path d="M25 15 Q29 8 34 9" stroke="#ff5f9e" stroke-width="3" fill="none"/><circle cx="34" cy="9" r="3.5" fill="#ffd23f" ${st}/>`}[t]||(GIM[t]&&GIM[t].icon?GIM[t].icon(c,st):'')}</svg>`;
}
/* 向き:バンパー・ゲート・トンネルは ui.ang(R120 の番号、0=横)、大砲は ui.canV(60=真左〜90=真上〜120=真右)。
   1目盛り=3°、ボタンとキーは5目盛り(15°)ずつ */
function rotate(d,steps){const g=GIM[ui.tool];if(!g)return;if(g.aim)ui.canV=Math.max(60,Math.min(120,ui.canV+d*(steps||5)));else if(g.rot)ui.ang=A120(ui.ang+d*(steps||5));else return;previewKey='';vcache.key='';refreshUI()}
/* メッセージのログ:お知らせ・置けない理由・端末で起きたエラー・同期ずれの中身を時刻つきでためる(メニューの「ログ」で見られる。最新 300 件) */
const msgLog=[];
function logMsg(m,k){const d=new Date(),t=[d.getHours(),d.getMinutes(),d.getSeconds()].map(v=>String(v).padStart(2,'0')).join(':');
  msgLog.push({t,m:String(m),k:k||'info'});if(msgLog.length>300)msgLog.shift();
  const pane=document.querySelector('.winBody>[data-s="log"]');if(pane&&!pane.hidden&&!$('win').hidden)renderLog();else if(k==='err'||k==='warn'){const b=document.querySelector('#wtabs [data-s="log"]');if(b)b.classList.add('alert')}}
function renderLog(){const el=document.getElementById('mLog');if(!el)return;el.innerHTML=msgLog.length?msgLog.slice().reverse().map(e=>`<div class="lg ${e.k}"><i>${e.t}</i>${esc(e.m)}</div>`).join(''):'<p class="note">まだありません</p>'}
addEventListener('error',e=>logMsg('エラー:'+(e.message||e)+(e.filename?` (${String(e.filename).split('/').pop().split('?')[0]}:${e.lineno})`:''),'err'));
addEventListener('unhandledrejection',e=>logMsg('エラー:'+((e.reason&&e.reason.message)||e.reason),'err'));
// 置けない理由などのエラーだけを短く表示する(通常の案内は出さない)
function setHint(m){const el=$('hint');el.textContent=m;el.hidden=!m}
let toastT=0;function setStatus(m,bad,soft){if(!bad||soft)return;logMsg(m,'bad');SFX.play('bad');const el=$('status');el.textContent=m;el.hidden=false;clearTimeout(toastT);toastT=setTimeout(()=>{el.hidden=true},1800)}
// 得点はゴールに描くので、得点・人数・ずらしが変わったときだけ盤面の絵を描き直す
let scoreKey='';function syncScores(){const k=world.N+'|'+world.shift+'|'+world.go+'|'+RS.flare+'|'+RS.sideG+'|'+(GIM[ui.tool]&&GIM[ui.tool].faceKey?GIM[ui.tool].faceKey(world,ui.owner):0)+'|'+!!(match&&match.done)+'|'+(match?exclKey(world):'');if(k!==scoreKey)drawFace()}
function buildParams(){$('params').innerHTML=PARAMS.map(([k,lab,unit,mn,mx,st])=>`<label class="rng"><span>${lab}</span><input type="range" data-k="${k}" min="${mn}" max="${mx}" step="${st}"><output data-o="${k}"></output></label>`).join('')}
function syncParams(){PARAMS.forEach(([k,,unit,,,st])=>{const i=document.querySelector(`#params input[data-k="${k}"]`),o=document.querySelector(`#params output[data-o="${k}"]`);if(!i)return;i.value=RS[k];const dp=String(st).includes('.')?String(st).split('.')[1].length:0;o.textContent=(+RS[k]).toFixed(dp)+(unit||'');o.style.color=RS[k]!==RS0[k]?'var(--pink)':''})}
const on2=(sel,f)=>document.querySelectorAll(sel).forEach(b=>b.classList.toggle('on',f(b.dataset.v)));
/* ---------------- 試合 ---------------- */
// 置く順:試合ごとに先手を種から決め、1回ずつ交代で引く・置く。1回目の落下より後は順番を逆にして、
// 「最初に置く人」と「落とす直前に最後に置く人」が前半と後半で入れ替わるようにする
let DROP1=FLOW.findIndex(f=>f.k==='drop');   // 最初の落下(このあとは置く順が逆)
function phaseOrder(ph){const N=world.N,o=match.ord0?match.ord0.slice():[...Array(N).keys()].map(i=>(match.base+i)%N);return ph>DROP1?o.reverse():o}
// 置く順の指定(席の並び)。正しい並べ替えでなければ null(=試合の種から決める)
const validOrd=validPerm;
const curPlayer=()=>match.order[match.turn%match.order.length];
const turnKey=()=>match.ph*100+match.turn+(match.rk|0)*10000;   // rk:同時配置の何回目の公開か(置き直し・2個目)   // 行動がどの手番のものか(時間切れのパスが二重に届いても次の人の番を飛ばさないように)
const TURN_SEC=30;
/* ---- 詳細ルール(試合を始める人=オフラインの人・オンラインのホストが決める。オンラインは start の cfg で全員に配る) ----
   tsec 持ち時間(秒、0=なし。オンラインはなしにできない)、gplus ギミックの手番だけ足す秒数、coins コインの数、ink 1回に引ける線の長さ、tunInk トンネルの長さ、gateM ×3ゲートの倍率、kinds 使えるギミック */
// 中央のステージギミックに選べる種類(持ち主がなくても意味のあるもの)
const MID_KINDS=['bumper','gate','cannon','fan','split','magnet','lowg','antig','oni','oneway','rock','seed'];
const midName=v=>v===''?'なし':v==='rnd'?'ランダム':GIM[v]?GIM[v].name:'なし';
const RULE0={tsec:30,gplus:10,coins:COIN_N,ink:300,tunInk:200,gateM:3,kinds:GIM_PLAY.slice(),flow:'',mid:'',rev:0},RULE_KEY='rakugaki-rule';
const RULE_OPT={tsec:[0,15,20,30,45,60,90],gplus:[0,5,10,15,20,30],coins:[0,1,2,3,4,5,6,8],ink:[150,200,250,300,400,500],tunInk:[150,200,250,300,400,600],gateM:[2,3,4,5],mid:['','rnd',...MID_KINDS],rev:[0,1]};
function loadRule(){let r={};try{r=JSON.parse(localStorage.getItem(RULE_KEY)||'{}')||{}}catch(e){}const o={...RULE0,kinds:RULE0.kinds.slice()};
  for(const k in RULE_OPT)if(RULE_OPT[k].includes(r[k]))o[k]=r[k];if(Array.isArray(r.kinds)){const ks=GIM_PLAY.filter(x=>r.kinds.includes(x));if(ks.length)o.kinds=ks}if(typeof r.flow==='string'&&r.flow.length<=60)o.flow=r.flow;return o}
const saveRule=()=>{try{localStorage.setItem(RULE_KEY,JSON.stringify(ui.rule))}catch(e){}};
const ruleRS=()=>({ink:ui.rule.ink,tunInk:ui.rule.tunInk,gateM:ui.rule.gateM});   // ルールで変える物理の値
ui.rule=loadRule();
let rsSave=null;const restoreRS=()=>{if(rsSave){Object.assign(RS,rsSave);rsSave=null}};
// 詳細ルールの中身。net=オンラインのロビー(持ち時間の「なし」は出さない)
function ruleHTML(net){const r=ui.rule,sel=(k,lab,fmt)=>`<label class="rrow"><span>${lab}</span><select data-r="${k}">${RULE_OPT[k].filter(v=>!(net&&k==='tsec'&&!v)).map(v=>`<option value="${v}"${v===(net&&k==='tsec'&&!r.tsec?TURN_SEC:r[k])?' selected':''}>${fmt(v)}</option>`).join('')}</select></label>`;
  return sel('tsec','持ち時間(線)',v=>v?v+'秒':'なし')+sel('gplus','ギミックは線より',v=>'+'+v+'秒')+sel('coins','コインの数(ステージ)',v=>v+'枚')+sel('ink','線のインク(1回)',v=>v+'px')+sel('tunInk','トンネルの長さ',v=>v+'px')+sel('gateM','×3ゲートの倍率',v=>'×'+v)+sel('rev','勝ち方',v=>v?'逆転(自分のゴールに入れない)':'ふつう(たくさん入れる)')+sel('mid','中央のギミック(ステージ)',midName)
    +`<label class="rrow"><span>試合の流れ</span><input data-r="flow" type="text" maxlength="60" autocomplete="off" spellcheck="false" placeholder="${flowStr(FLOW0)}" value="${esc(r.flow)}"></label><p class="rnote" data-fl>${flowNote(r.flow)}</p>`
    +`<div class="rrow"><span>使えるギミック</span></div><div class="rkinds">${GIM_PLAY.map(k=>`<button data-k="${k}" class="${r.kinds.includes(k)?'on':''}">${esc(GIM[k].name)}</button>`).join('')}<button class="q" data-set="all">全部</button><button class="q" data-set="basic">基本セット</button><button class="q" data-set="reset">初期に戻す</button></div>`}
// 試合の流れの欄の下の説明(読んだ結果か、書き方の案内)
function flowNote(str){const f=parseFlow(str);if(!String(str||'').trim())return`標準:${esc(flowWords(FLOW0))}<br>l=線の回数・g=ギミックの数・b=落とす玉の数(例 l1g1b15g1l2b30)。最後は b`;
  return f?esc(flowWords(f))+'<br>落とす玉の数はここで決まります(下の「落とす玉の数」は使いません)':'<b class="err">書き方が正しくありません</b>(例 l1g1b15g1l2b30。l・g は1〜5、b は1〜60、最後は b)'}
function syncRule(){for(const id of['hRule','lRule']){const el=$(id);if(el)el.innerHTML=ruleHTML(id==='lRule')}}
for(const id of['hRule','lRule']){const el=$(id);
  el.addEventListener('change',e=>{const t=e.target.closest('[data-r]');if(!t)return;const k=t.dataset.r;ui.rule[k]=k==='flow'?t.value.trim():k==='mid'?t.value:+t.value;saveRule();syncRule()});
  el.addEventListener('input',e=>{const t=e.target.closest('[data-r="flow"]');if(!t)return;ui.rule.flow=t.value.trim();saveRule();const n=el.querySelector('[data-fl]');if(n)n.innerHTML=flowNote(ui.rule.flow)});   // 打っている間は説明だけ書き換える(欄を作り直すと入力が途切れる)
  el.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;e.preventDefault();const r=ui.rule;
    if(b.dataset.k){const k=b.dataset.k,on=r.kinds.includes(k);if(on&&r.kinds.length<=1)return;r.kinds=on?r.kinds.filter(x=>x!==k):GIM_PLAY.filter(x=>x===k||r.kinds.includes(x))}   // 1つは残す
    else if(b.dataset.set==='all')r.kinds=GIM_PLAY.slice();else if(b.dataset.set==='basic')r.kinds=GIM_BASIC.slice();
    else if(b.dataset.set==='reset')ui.rule={...RULE0,kinds:RULE0.kinds.slice()};saveRule();syncRule()})}
// 試合のルールの要約(メニューの「試合」タブ)
function ruleText(cfg){const rs=cfg.rs||{},ks=Array.isArray(cfg.kinds)?GIM_PLAY.filter(x=>cfg.kinds.includes(x)):cfg.basic?GIM_BASIC:GIM_PLAY,t=cfg.tsec!=null?cfg.tsec|0:cfg.net||cfg.timer?TURN_SEC:0;
  const f=parseFlow(cfg.flow);
  return`流れ ${f?flowWords(f):'標準'}・持ち時間 ${t?`線${t}秒・ギミック${t+(cfg.gplus??RULE0.gplus)}秒`:'なし'}・コイン ${cfg.coins|0}枚・線のインク ${rs.ink??RS.ink}px・トンネル ${rs.tunInk??RS.tunInk}px・×3ゲートは ×${rs.gateM??RS.gateM}・勝ち方 ${cfg.rev?'逆転(少ない人の勝ち)':'ふつう'}・中央 ${midName(cfg.mid||'')}・使えるギミック:${ks.length>=GIM_PLAY.length?'全部':ks.map(k=>GIM[k].name).join('・')}`}
/* 同時配置(ギミックの段階):全員がこっそり置き場所を決め、そろったら一斉に公開。被った人どうしは置けない。
   オンラインは全員が同時に、1台のときは順番に(ほかの人には見せない)。match.plans[席]=置く内容(パスは null、未提出は undefined) */
const simPh=()=>inMatch()&&!!FLOW[match.ph].sim&&match.simG;
const planned=i=>!!match.plans&&match.plans[i]!==undefined;
const nPlanned=()=>{let n=0;for(let i=0;i<world.N;i++)if(planned(i))n++;return n};
const myTurn=()=>inMatch()&&FLOW[match.ph].k==='place'&&!match.wait&&(match.net?(simPh()?!planned(match.me):curPlayer()===match.me):!isCpu(curPlayer()));
const penPh=()=>inMatch()&&FLOW[match.ph].k==='place'&&FLOW[match.ph].what==='t';
const pname=i=>(match&&match.names?match.names[i]||PN[i]:PN[i])+(isCpu(i)?'(CPU)':'')+(match&&match.prev&&match.prev.includes(i)?'👑':''); // 前回の勝者に👑
const esc=t=>String(t).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
/* cfg:{N,seed,wseed,gap,rs?,net?,me?,names?}。オンラインではホストが決めて全員に配る */
// 落下の段階で落とす玉の数(試合の開始時にホストが決めた値。なければ FLOW の初期値)
function dropN(ph){const k=FLOW.slice(0,ph).filter(f=>f.k==='drop').length,v=match&&match.balls&&match.balls[k];return v>0?v:FLOW[ph].n}
let lastWin=null; // 前の試合の勝者 {net,N,ids}。メニューに戻ると消える
/* ステージのコイン:試合の種から n 枚を、重ならないように置く(全員で同じ位置) */
function placeCoins(w,seed,n){for(let i=0,k=0;i<n&&k<n*40;k++){const x=80+Math.floor(rng(seed,17,k,1)*(W-160)),y=GY0+80+Math.floor(rng(seed,17,k,2)*(GYB-GY0-200));
  const p=makePiece(w,'coin',0,x,y,-1);if(validate(w,p))continue;addPiece(w,p);i++}}
/* 中央のステージギミック:盤面の真ん中に、持ち主なし(-1)・耐久無限(fix)で1つ置く。'rnd' は試合の種から選ぶ。向きも種から */
function placeMid(w,seed,mid){let k=mid==='rnd'?MID_KINDS[Math.floor(rng(seed,19,0,0)*MID_KINDS.length)]:mid;if(!MID_KINDS.includes(k))return null;
  const p=makePiece(w,k,Math.floor(rng(seed,19,1,0)*120),W/2,Math.round((GY0+GYB)/2),-1);p.owner=-1;p.fix=1;return addPiece(w,p)}
function startMatch(N,cfg){
  if(live)return;stopTut();
  cfg=cfg||{N:N||world.N,seed:(Math.random()*2147483647)|0,wseed:(Math.random()*100000)|0,gap:ui.rdGap,timer:ui.offTimer,tsec:ui.rule.tsec,gplus:ui.rule.gplus,flow:ui.rule.flow,gb:goalBlock,balls:ui.balls.slice(),simG:ui.simG,coins:ui.coins?ui.rule.coins:0,mid:ui.rule.mid,rev:ui.rule.rev,kinds:ui.rule.kinds.slice(),rs:ruleRS(),cpuN:ui.cpuN,cpuLv:ui.cpuLv,cpuTy:ui.cpuTy,po:ui.ordRnd?null:ui.ord.slice()};
  if(cfg.rs){if(!rsSave)rsSave={...RS};Object.assign(RS,cfg.rs)}   // 試合のルールで変えた物理の値は、試合を抜けたら元に戻す(rsSave)
  setFlow(parseFlow(cfg.flow));   // 試合の流れ(指定がなければ標準)
  world=newWorld(cfg.N);world.seed=cfg.wseed;world.gb=cfg.gb!=null?!!cfg.gb:goalBlock;   /* ゴールを塞ぐ配置の禁止(オンラインはホストの設定)は盤面に持たせる */if(cfg.basic)world.kinds=GIM_BASIC;else if(Array.isArray(cfg.kinds)){const k=GIM_PLAY.filter(x=>cfg.kinds.includes(x));if(k.length&&k.length<GIM_PLAY.length)world.kinds=k}
  // オンラインの席(色と順番)は入った順ではなく、ホストが配る種 ord から並べ替える。seat[ネットの番号]=席。再戦のたびに引き直す
  const seat=[...Array(cfg.N).keys()];if(cfg.net&&cfg.ord!=null)for(let i=cfg.N-1;i>0;i--){const j=Math.floor(rng(cfg.ord,5,i,0)*(i+1));const t=seat[i];seat[i]=seat[j];seat[j]=t}
  const names=cfg.names?(()=>{const a=[];cfg.names.forEach((n,i)=>{a[seat[i]]=n});return a})():null;
  // 再戦なら前回の勝者(オンラインはネットの番号で覚えている)の名前に👑
  const prev=lastWin&&lastWin.net===!!cfg.net&&lastWin.N===cfg.N?lastWin.ids.map(id=>cfg.net?seat[id]:id):[];
  match={seat,host:!!cfg.net&&cfg.me===0,prev,ph:0,turn:0,order:[],seed:cfg.seed,base:Math.floor(rng(cfg.seed,7,0,0)*cfg.N),gap:cfg.gap,dropping:false,done:false,
    net:!!cfg.net,simG:cfg.net||cfg.simG==null?true:!!cfg.simG,gplus:Math.max(0,Math.min(60,(cfg.gplus??RULE0.gplus)|0)),plans:[],cpu:cfg.net?(()=>{const a=new Array(cfg.N).fill(false),nh=cfg.N-Math.max(0,cfg.cpuN|0);for(let i=nh;i<cfg.N;i++)a[seat[i]]=true;return a})():[...Array(cfg.N).keys()].map(i=>i>=cfg.N-Math.min(cfg.N-1,cfg.cpuN|0)),cpuLv:Math.max(0,Math.min(2,cfg.cpuLv|0)),cpuTy:[...Array(cfg.N).keys()].map(i=>(cfg.cpuTy|0)>=CPU_TY.length?Math.floor(rng(cfg.seed,11,i,0)*CPU_TY.length):Math.max(0,cfg.cpuTy|0)),cpuJ:null,pre:{},me:cfg.net?seat[cfg.me]:-1,names,acts:[],gone:[],wait:false,lost:'',limit:cfg.tsec!=null?Math.max(cfg.net?5:0,Math.min(300,cfg.tsec|0))||(cfg.net?TURN_SEC:0):cfg.net||cfg.timer?TURN_SEC:0,tStart:0,
    balls:(Array.isArray(cfg.balls)&&!parseFlow(cfg.flow)?cfg.balls:[]).slice(0,2).map(v=>Math.max(1,Math.min(60,v|0)))};
  {const po=validOrd(cfg.po,cfg.N);match.ord0=po&&(cfg.net?po.map(id=>seat[id]):po)}
  // ゴールの並びは置く順と同じ(左から1番目に置く人、2番目に置く人…)。席の順のままなら持たない(盤面のハッシュを変えない)
  {const g=phaseOrder(0);if(g.some((v,i)=>v!==i))world.go=g}
  world.lnc=1;if(cfg.rev)world.rev=1;world.azPt=azPtOf(gimPer());   /* α→Ζ の点:1人が置けるギミックの総数で決まる */   /* 試合はいつも首振りの発射口と釘(前のレールはラボの盤面タブでだけ切り替えられる) */   // 逆転モード:自分のゴールに入った点が少ない人の勝ち(勝ち方だけを変え、玉の動きは同じ)   // 発射:首振りの発射口と釘(0 なら前の動くレール)
  placeMid(world,cfg.seed,cfg.mid);   // 中央のステージギミック(コインより先に置く。コインはそこを避ける)
  placeCoins(world,cfg.seed,Math.max(0,Math.min(8,cfg.coins|0)));   // オンラインの指定はネットの番号の並びなので席に直す
  $('mRule').textContent=ruleText(cfg);
  $('winPop').hidden=true;ui.stamp=null;
  ui.ghosts=[];drawGhosts();clearPieceObjs();buildDividers();drawFace();openSheet(null);showHome(null);enterPhase(0);
}
function enterPhase(ph){
  match.ph=ph;match.dropping=false;undoS=[];redoS=[];cancelPend();clearDraft();
  if(ph>=FLOW.length){match.done=true;lastWin={net:match.net,N:world.N,ids:winners().map(s=>match.net?match.seat.indexOf(s):s)};ui.tool='aim';changed();drawFace();winFx();return}
  world.excl=undefined;match.round=0;match.redo=0;match.rk=0;
  const f=FLOW[ph];if(f.k==='place'){match.order=phaseOrder(ph);match.turn=0;match.plans=[];beginTurn()}else ui.tool='aim';
  cpuPrep();changed();
}
function beginTurn(){
  const f=FLOW[match.ph];ui.owner=simPh()&&match.net?match.me:curPlayer();ui.tab=f.what;cancelPend();clearDraft();ui.touchPrev=null;
  if(f.what==='t')ui.tool='pen';else{const ks=useKinds(world,ui.owner);if(!ks.includes(ui.tool))ui.tool=ks[0]||playKinds(world)[0]}previewKey='';
  match.tStart=performance.now();match.tickS=-1;turnFx();
}
function afterPlan(by){
  if(by===ui.owner){ui.pend=null;setHint('');ui.touchPrev=null}
  SFX.play('place',{x:W/2});
  if(nPlanned()>=world.N){resolvePlans();return}
  if(!match.net){match.turn++;beginTurn()}
  changed();
}
/* 同時配置の公開:ps=[{s:席,a:置く内容,p:パーツ}]。置き場所が少しでも重なった人どうしは置かない。残りを席の順に置く(順番が固定なので決定論)。
   groups は被った人の組(重なりでつながった人どうし) */
function simApply(w,ps){
  ps.sort((x,y)=>x.s-y.s);const n=ps.length,par=[...Array(n).keys()],root=i=>par[i]===i?i:(par[i]=root(par[i])),bad=new Set();
  for(let x=0;x<n;x++)for(let y=x+1;y<n;y++)if(blocks(ps[x].p,ps[y].p)){bad.add(x);bad.add(y);par[root(x)]=root(y)}
  const put=[],ng=[],clash=[],gm={};
  ps.forEach((q,k)=>{
    if(bad.has(k)){clash.push(q);(gm[root(k)]||(gm[root(k)]=[])).push(q);return}
    const p=makePiece(w,q.a[0],q.a[1],q.a[2],q.a[3],q.s,q.a[4]);
    if(validate(w,p)){ng.push(q);return}   /* 単独では置けても、ほかの人のと合わせるとゴールが塞がる等 */
    addPiece(w,p);put.push(q)});
  return{put,ng,clash,groups:Object.keys(gm).sort((a,b)=>a-b).map(k=>gm[k])}}
/* 被ったあとの置き直しの条件:被った置き場所を EXCL_R だけ広げて除外し、組の中で使われたギミックは組の全員がもう置けない(重ねて増える) */
function simExcl(w,groups){const o=w.excl||{c:[],ban:{}},c=o.c.slice(),ban={...o.ban};
  for(const g of groups){const ks=[...new Set(g.map(q=>q.a[0]))];
    for(const q of g){ban[q.s]=[...new Set([...(ban[q.s]||[]),...ks])];for(const z of fpOf(q.p))c.push([Math.round(z[0]),Math.round(z[1]),Math.round(z[2]),Math.round(z[3]),Math.round(z[4]+EXCL_R)])}}
  w.excl={c,ban}}
const SIM_REDO=2;   // 置き直しは2回まで(3回目も被ったら、その人たちはなし)
// 同時配置の1回分を始める:order の人だけが置く(ほかの人は済んだ扱い)
function simBegin(order){match.order=order;match.turn=0;match.plans=[];for(let i=0;i<world.N;i++)if(!order.includes(i))match.plans[i]=null;match.rk=(match.rk|0)+1;beginTurn()}
/* 全員の置き場所がそろったら公開。被った人は、被った場所(赤)と被ったギミックを除いて置き直す */
function resolvePlans(){
  const N=world.N,ps=[];
  for(let i=0;i<N;i++){const a=match.plans[i];if(!a)continue;ps.push({s:i,a,p:makePiece({nextId:-1},a[0],a[1],a[2],a[3],i,a[4])})}
  const r=simApply(world,ps),rv={clash:r.clash.map(q=>q.s),ng:r.ng.map(q=>q.s),put:r.put.map(q=>q.s)},R=match.reveals||(match.reveals={});
  if(!R[match.ph])R[match.ph]=rv;else(R[match.ph].more||(R[match.ph].more=[])).push(rv);   // 1回目の公開と、そのあとの置き直し・2個目
  const redo=r.groups.length&&match.redo<SIM_REDO;
  revealFx(r.clash,r.ng,redo);
  if(redo){simExcl(world,r.groups);match.redo++;const who=r.clash.map(q=>q.s);simBegin(phaseOrder(match.ph).filter(s=>who.includes(s)));changed();return}
  world.excl=undefined;match.redo=0;
  if(++match.round<FLOW[match.ph].rounds){simBegin(phaseOrder(match.ph));changed();return}   // 1人2個以上なら、もう一度みんなで
  enterPhase(match.ph+1);
}
function afterPlace(){
  if(++match.turn<match.order.length*FLOW[match.ph].rounds){beginTurn();changed();return}
  enterPhase(match.ph+1);
}
/* 線の手番で引いた線(下書き)。確定するまでは自分の画面だけにあり、まとめて1つの行動として送る */
function clearDraft(){ui.draft=[];ui.stroke=null;draftKey=''}
const draftLen=()=>ui.draft.reduce((s,p)=>s+lenOf(p),0);
const inkLeft=()=>Math.max(0,RS.ink-draftLen()-(ui.stroke?ui.stroke.len:0));
function commitDraft(){if(!penPh()||!myTurn()||live||!ui.draft.length)return;ui.stroke=null;act({k:'place',by:ui.owner,tk:turnKey(),p:['line',ui.draft.map(s=>s.map(q=>[q[0],q[1]]))]})}
/* 試合の行動 {k:'place',by,p:['line',[線の点の列...]] または [種類,向き,x,y,状態]} / {k:'pass',by} / {k:'drop',ph}。
   オフラインはその場で適用、オンラインはホストが順番を決めて全員に配り、全員が同じ順に適用する(行動だけを送る方式) */
function act(a){if(match&&match.net){match.wait=a.k!=='drop';window.NET.send(a);refreshUI();return}applyAct(a)}
function applyAct(a){
  if(!inMatch())return;const f=FLOW[match.ph];if(match.net&&a.by===match.me)match.wait=false;
  if(a.k==='place'||a.k==='pass'){if(f.k!=='place'||(a.tk!=null&&a.tk!==turnKey()))return;
    if(simPh()){if(!(a.by>=0&&a.by<world.N)||planned(a.by)||(!match.net&&a.by!==curPlayer()))return}else if(a.by!==curPlayer())return}
  if(a.k==='place'){if(!Array.isArray(a.p))return;
    if(f.what==='t'){ // 線:1本ずつ確かめ、合計の長さが1回に引ける長さ以内なら全部置く
      if(a.p[0]!=='line'||!Array.isArray(a.p[1])||!a.p[1].length||a.p[1].length>40)return;const ls=[];let ink=0;
      for(const s of a.p[1]){if(!Array.isArray(s)||s.length<2||s.length>400)return;const p=makeLine({nextId:-1},s.map(q=>Array.isArray(q)?q:[0,0]),a.by);if(validate(world,p))return;ink+=lenOf(p.pts);ls.push(p.pts)}
      if(ink>RS.ink+.5)return;
      let x=0;for(const pts of ls){addPiece(world,makeLine(null,pts,a.by));x=pts[0][0]}
      if(a.by===ui.owner)clearDraft();SFX.play('place',{x});changed();afterPlace()}
    else{const[kind,ang,x,y,ex]=a.p;if(!GIM[kind]||GIM[kind].stage||!playKinds(world).includes(kind))return;
      const p=makePiece(null,kind,ang|0,x,y,a.by,ex);if(validate(world,p)||!gReady(p))return;
      if(simPh()){match.plans[a.by]=[kind,p.a,p.x,p.y,{...p.st}];afterPlan(a.by);refreshUI();return}
      addPiece(world,p);if(a.by===ui.owner){ui.pend=null;setHint('');ui.touchPrev=null}SFX.play('place',{x:isHid(p)?W/2:p.x});changed();afterPlace()}}
  else if(a.k==='pass'){if(simPh()){match.plans[a.by]=null;afterPlan(a.by)}else{if(a.by===ui.owner)clearDraft();afterPlace()}}
  else if(a.k==='drop'){if(f.k!=='drop'||match.dropping||a.ph!==match.ph||(match.net&&!a.host))return;startDrop()}
  refreshUI();
}
// 届いた行動は、玉が落ちている間は待たせて順に適用する。ホストは抜けた人の番を自動でパスする
function pumpActs(){
  if(!match||live)return;
  while(match&&match.acts.length&&!live&&match.hold==null&&match.wq==null){const a=match.acts.shift();try{applyAct(a)}catch(e){console.error(e);logMsg('行動の適用中のエラー:'+String(e&&e.stack||e).split('\n').slice(0,3).join(' ← '),'err');notice('⚠ 内部エラー(同期ずれの原因になります):'+(e&&e.message||e))}afterAct(a)}
  if(!match)return;   // 端末だけで起きたエラーは画面に出す(知らせてもらう用)
  const ak=match.autoS||(match.autoS={});
  if(match.net&&window.NET.isHost&&simPh())for(let i=0;i<world.N;i++){const k=turnKey()+':'+i;if(match.gone[i]&&!planned(i)&&!ak[k]){ak[k]=1;window.NET.send({k:'pass',by:i,proxy:1,tk:turnKey()})}}
  if(match.net&&window.NET.isHost&&placePh()&&!simPh()&&match.gone[curPlayer()]){const k=match.ph+':'+match.turn;if(match.autoK!==k){match.autoK=k;window.NET.send({k:'pass',by:curPlayer(),proxy:1,tk:turnKey()})}}
}
const placePh=()=>inMatch()&&FLOW[match.ph].k==='place';
function matchPass(){if(!myTurn()||live)return;act({k:'pass',by:ui.owner,tk:turnKey()})}
/* ---- CPU(オフラインの対戦相手) ----
   ブロックラボの CPU と同じ考え方:置き方の候補をいくつか作り、それぞれの盤面で数球を試し打ちして
   「自分の得点 − ほかの人の平均」が一番よいものを選ぶ。試し打ちの位置は CPU が自分で引く(本番の落下の種は見ない=ズルをしない)。
   同時配置の段階でも、ほかの人の置き場所(match.plans)は見ず、置く前の盤面だけで考える。
   線は形が自由で総当たりできないので、玉の通り道(30px の升目で数える)を起点に「型」から候補を作り、
   よかった候補の端の点を少しずつ動かして良くなれば採る(山登り)。比べるときは毎回同じ試し打ちの球を使う。
   乱数は試合の種から作るので、同じ試合なら毎回同じ手になる。計算はフレームに分けて少しずつ進め、画面を止めない
   (1フレームに何ms使うかは考え終わる速さにだけ効き、結果は変えない)。
   c:候補の数 s:試し打ちの球数(1球ずつ) r:直す周回 m:1周で試す直し方の数 top:上位いくつからランダムに選ぶか(よわいほど雑)
   nd:試し打ちを「次に落ちる玉の数」の束にして本番と同じ間隔で続けて落とす(玉どうしの衝突・線の削れまで見る) k:その束の数
   b:(nd がないとき)続けて落とす束の球数 alt:同時配置でわざと2番目を選ぶ割合 */
const CPU_LV=[{name:'よわい',c:6,s:4,r:0,m:0,top:3},{name:'ふつう',c:12,s:6,r:2,m:5,top:1,alt:.3},{name:'つよい',c:12,nd:1,k:2,r:2,m:5,top:1}],CPU_MS=12,CPU_WAIT=900,CPU_DRAW=1100;
/* CPU のタイプ。点の付け方 = wm×自分 − wo×ほかの人の平均 − wl×首位の相手(ほかの人のうち今いちばん点が多い人)。
   L:線の型の出やすさ [誘導,折れ線,じょうご,横取り,分け引き,切断,邪魔]。G:ギミックを相手の通り道に置く割合 */
const CPU_TY=[
  {name:'バランス',wm:1,wo:1,wl:0,L:[30,18,15,10,12,10,5],G:.15},
  {name:'せめ',wm:1.2,wo:.6,wl:0,L:[38,22,18,8,14,0,0],G:0},
  {name:'じゃま',wm:.8,wo:.6,wl:.8,L:[10,8,6,16,8,32,20],G:.6}];
const HEAT=30,heatKey=(x,y)=>(Math.floor(x/HEAT)+10)*100+Math.floor(y/HEAT),heatPt=k=>[(Math.floor(k/100)-10)*HEAT+HEAT/2,k%100*HEAT+HEAT/2];
const isCpu=i=>!!(match&&match.cpu&&match.cpu[i]);
// 席 seat のゴールの中心(ゴールのずらし shift を考える)
function goalMid(w,seat){const s=gSlot(w,seat);return goalX(w.N,s)+goalW(w.N)/2}
/* 試し打ちの玉を本番と同じ間隔(18ティック)で続けて落とし、席ごとの増えた点を返す。
   E があれば玉の通り道を数える(heat:全部の玉、oh:ほかの人のゴールに入った玉の通り道=相手の道) */
function* cpuRun(w,shots,E){
  roundStart(w);   // 試し打ちは次の落下のまね:ボタンは元に戻った状態で測る
  const t0=w.tally.slice();let t=0,k=0;
  while((k<shots.length||inPlay(w))&&t<6000){while(k<shots.length&&k*18<=t){fireAny(w,shots[k][0],shots[k][1]);k++}tick(w);t++;
    if(E){for(const d of w.done){const pa=E.path.get(d.id);if(!pa)continue;E.path.delete(d.id);if(d.res[0]==='g'&&+d.res.slice(1)!==E.seat)for(const q of pa)E.oh.set(q,(E.oh.get(q)||0)+1)}
      if(!(t&3))for(const b of w.balls){if(b.y<GY0||b.y>GYB)continue;const q=heatKey(b.x,b.y);E.heat.set(q,(E.heat.get(q)||0)+1);let pa=E.path.get(b.id);if(!pa)E.path.set(b.id,pa=[]);if(pa[pa.length-1]!==q)pa.push(q)}}
    w.ev.length=0;w.done.length=0;if(!(t%120))yield}
  const g=[];for(let i=0;i<w.N;i++)g.push(w.tally[i]-t0[i]);return g;
}
/* 試し打ちの一式を測る。bs 球ずつの束にして、束ごとに別の盤面で続けて落とす(bs=1 なら1球ずつ) */
function* cpuEvalG(w,shots,bs,E){
  const g=new Array(w.N).fill(0);
  for(let i=0;i<shots.length;i+=bs){const r=yield* cpuRun(cloneWorld(w),shots.slice(i,i+bs),E);for(let j=0;j<w.N;j++)g[j]+=r[j];if(bs===1)yield}
  return g;
}
const cpuRay=(x,y,a,L,s)=>{const d=dirOf(a);return[Math.round(x+s*d[0]*L),Math.round(y+d[1]*L)]};
const cpuPickW=(Rn,ws)=>{let s=0;for(const v of ws)s+=v;let r=Rn()*s;for(let i=0;i<ws.length;i++){r-=ws[i];if(r<0)return i}return 0};
/* 線の候補:折れ線(制御点の列)をいくつか。実際の線は strokeOf で 12px ごとの点に並べ直し、インクの残りで切る */
function cpuLineCand(C){
  const{Rn,hot,ohot,roads,gx,w,seat,ty}=C,ink=RS.ink,h=hot.length?hot[Math.floor(Rn()*Rn()*hot.length)]:[W/2,GY0+Math.floor(Rn()*(GYB-GY0))];
  const toward=x=>gx>x+10?1:gx<x-10?-1:Rn()<.5?-1:1;let t=cpuPickW(Rn,w.rev?[40,25,20,0,15,0,0]:ty.L);   // 逆転モードは「横取り・切断・邪魔」を使わず、相手(gx)のゴールへ導く型だけ
  if(t===5&&!roads.length)t=ohot.length?6:0;if(t===6&&!ohot.length)t=0;
  if(t===0){// 誘導:通り道の少し上流から、自分のゴールの方へ下る1本
    const s=toward(h[0]),a=4+Math.floor(Rn()*10),L=ink*(.5+Rn()*.5),p0=cpuRay(h[0],h[1]-15,a,-L*(.15+Rn()*.25),s);return[[p0,cpuRay(p0[0],p0[1],a,L,s)]]}
  if(t===1){// 折れ線:ゆるく受けてから、急に落とす
    const s=toward(h[0]),a1=2+Math.floor(Rn()*8),a2=Math.min(28,a1+6+Math.floor(Rn()*12)),L=ink*(.6+Rn()*.4),f=.4+Rn()*.3,p0=cpuRay(h[0],h[1]-15,a1,-L*f*.3,s),p1=cpuRay(p0[0],p0[1],a1,L*f,s);
    return[[p0,p1,cpuRay(p1[0],p1[1],a2,L*(1-f),s)]]}
  if(t===2){// じょうご:2本のV字で通り道を集める(真ん中は玉が通れるだけ空ける)
    const L=ink*(.4+Rn()*.1),a=8+Math.floor(Rn()*12),vx=Math.round(h[0]+(gx-h[0])*(.15+Rn()*.35)),vy=Math.round(h[1]+30+Rn()*60),g=BR+5;
    return[[cpuRay(vx-g,vy,a,-L,1),[vx-g,vy]],[cpuRay(vx+g,vy,a,-L,-1),[vx+g,vy]]]}
  if(t===3&&w.N>1){// 横取り:相手のゴールの真上に、こちら向きの屋根
    const me=gSlot(w,seat);let o=Math.floor(Rn()*(w.N-1));if(o>=me)o++;
    const gw=goalW(w.N),ox=goalX(w.N,o)+gw/2,s=gx>ox?1:-1,a=4+Math.floor(Rn()*8),y=Math.round(GYB-15-Rn()*140),p0=[Math.round(ox-s*gw*.5),y];
    return[[p0,cpuRay(p0[0],p0[1],a,Math.min(ink,gw*(.9+Rn()*.4)),s)]]}
  if(t===5){// 切断:相手の道(ほかの人のゴールへ玉を運んでいる線)の途中を短く塞ぐ。1〜2か所、残りのインクで自分の誘導も引くことがある
    const out=[],k=Rn()<.35?2:1;for(let i=0;i<k;i++)out.push(cpuCut(C));
    if(Rn()<.5){const s=toward(h[0]),a=4+Math.floor(Rn()*10),L=ink*.6,p0=cpuRay(h[0],h[1]-15,a,-L*.2,s);out.push([p0,cpuRay(p0[0],p0[1],a,L,s)])}
    return out}
  if(t===6){// 邪魔:相手のゴールへ向かう玉の流れの途中に、こちら向きの短い板
    const q=ohot[Math.floor(Rn()*Rn()*ohot.length)],s=toward(q[0]),a=5+Math.floor(Rn()*12),L=50+Math.floor(Rn()*70),p0=cpuRay(q[0],q[1]-8,a,-L*(.3+Rn()*.3),s),out=[[p0,cpuRay(p0[0],p0[1],a,L,s)]];
    if(Rn()<.5){const r=ohot[Math.floor(Rn()*ohot.length)],s2=toward(r[0]),p2=cpuRay(r[0],r[1]-8,a,-L*.4,s2);out.push([p2,cpuRay(p2[0],p2[1],a,L,s2)])}
    return out}
  // 分け引き:インクを2〜3本に分けて、別々の通り道に
  const k=Rn()<.6?2:3,out=[];
  for(let i=0;i<k;i++){const q=hot.length?hot[Math.floor(Rn()*hot.length)]:h,s=toward(q[0]),a=3+Math.floor(Rn()*12),L=ink/k*(.8+Rn()*.2),p0=cpuRay(q[0],q[1]-15,a,-L*.2,s);out.push([p0,cpuRay(p0[0],p0[1],a,L,s)])}
  return out;
}
/* 相手の道の1点の少し上に置く短い線。堰(道に立てる壁。下は玉が通れない隙間)か、上流へ傾けた板(流れてきた玉を道からはじき出す) */
function cpuCut(C){
  const{Rn,roads}=C,r=roads[Math.floor(Rn()*Rn()*roads.length)],P=r.p.pts,a=P[r.i-1],b=P[r.i+1];
  let dx=b[0]-a[0],dy=b[1]-a[1];const l=Math.sqrt(dx*dx+dy*dy)||1;dx/=l;dy/=l;if(dy<0){dx=-dx;dy=-dy}   // 道の下り向き
  let nx=-dy,ny=dx;if(ny>0){nx=-nx;ny=-ny}   // 道の上側
  const off=LR*2+4+Math.floor(Rn()*6),L=28+Math.floor(Rn()*52),s0=[P[r.i][0]+nx*off,P[r.i][1]+ny*off];
  const e=Rn()<.45?[s0[0]+nx*L,s0[1]+ny*L]:[s0[0]-dx*L*.7+nx*L*.7,s0[1]-dy*L*.7+ny*L*.7];
  return[[Math.round(s0[0]),Math.round(s0[1])],[Math.round(e[0]),Math.round(e[1])]];
}
function cpuLineMut(C,c){
  const{Rn}=C,n=c.map(p=>p.map(q=>q.slice())),p=n[Math.floor(Rn()*n.length)],d=12+Math.floor(Rn()*19),j=()=>Math.floor(Rn()*(2*d+1))-d;
  if(Rn()<.3){const dx=j(),dy=j();for(const q of p){q[0]+=dx;q[1]+=dy}}   // 1本まるごと動かす
  else{const q=p[Math.floor(Rn()*p.length)];q[0]+=j();q[1]+=j()}             // 端の点・折れ目を1つ動かす
  return n;
}
// 候補 → 実際に引く線(点の列)。範囲の外の点は内側に寄せる(範囲は凸なので、寄せた点を結んだ線も範囲に収まる)
function cpuStrokes(c){const out=[];let left=RS.ink;
  for(const poly of c){if(left<SEGL*2)break;const pts=strokeOf(poly.map(q=>{const z=clampPt(q[0],q[1]);return[Math.round(z[0]),Math.round(z[1])]}),left);if(pts.length<2)continue;out.push(pts);left-=lenOf(pts)}
  return out}
/* ギミックの候補 [種類,向き,x,y,ex](行動の p と同じ形)。タイプによっては相手の通り道(道の線の少し上)に置いて流れを壊す */
// 最後のギミックの手番か:この段階のあとにギミックの段階がなく、この段階の最後の回(1人1個の段階なら常に最後)
function cpuLastG(ph){if(FLOW.slice(ph+1).some(f=>f.k==='place'&&f.what==='g'))return false;const f=FLOW[ph];if(!f||(f.rounds|0)<=1)return true;return!!(match&&match.ph===ph&&(match.round|0)>=f.rounds-1)}
function cpuGimCand(C){
  const{Rn,hot,ohot,roads,gx,w,ty}=C;let gk=useKinds(w,C.seat);if(!gk.length)return[playKinds(w)[0],0,0,0,null];
  /* α・Ζ は2つそろって初めて点になる:片方を置いていたら、もう片方を優先して選ぶ。最後のギミックの手番では、相方のない α・Ζ を新しく選ばない */
  const mine=k=>w.pieces.some(p=>p.kind===k&&p.owner===C.seat),hasA=mine('alpha'),hasZ=mine('zeta');
  if(C.lastG){gk=gk.filter(k=>!(k==='alpha'&&!hasZ)&&!(k==='zeta'&&!hasA));if(!gk.length)return[playKinds(w)[0],0,0,0,null]}   // 残りが相方のない α・Ζ だけなら置かない(置けない候補を返す)
  const pair=hasA&&!hasZ?'zeta':hasZ&&!hasA?'alpha':null;
  const kind=pair&&gk.includes(pair)&&Rn()<.85?pair:gk[Math.floor(Rn()*gk.length)];let h;
  if(Rn()<ty.G&&(ohot.length||roads.length)){if(roads.length&&(!ohot.length||Rn()<.5)){const r=roads[Math.floor(Rn()*Rn()*roads.length)],q=r.p.pts[r.i];h=[q[0],q[1]-BR-14]}else h=ohot[Math.floor(Rn()*Rn()*ohot.length)]}
  else h=hot.length?hot[Math.floor(Rn()*Rn()*hot.length)]:[W/2,300];
  const x=Math.round(h[0]+Math.floor(Rn()*31)-15),y=Math.round(h[1]+Math.floor(Rn()*31)-15),a=5*Math.floor(Rn()*24);let ex=null;
  let ctl=null;const cc=GIM[kind].cpu&&GIM[kind].cpu.cand;if(cc){const r=cc(C,x,y,Rn);ex=r.ex;ctl=r.ctl||null}   // ギミックごとの候補の形(gimmicks.js の cpu)
  return ctl?[kind,0,x,y,ex,ctl]:[kind,a,x,y,ex];
}
function cpuGimMut(C,c){
  const{Rn}=C,[k,a,x,y,ex]=c,n=[k,a,x,y,ex?{...ex}:null],d=6+Math.floor(Rn()*19),j=()=>Math.floor(Rn()*(2*d+1))-d,r=Rn();
  const gc=GIM[k].cpu;if(gc&&gc.mut)return gc.mut(C,c,Rn,j,r);   // 直し方をまるごと決めるギミック(トンネル)
  if(r<.45){n[2]+=j();n[3]+=j()}   // 動かす
  else if(r<.75&&GIM[k].rot)n[1]=A120(a+(Rn()<.5?-1:1)*(1+Math.floor(Rn()*5)));                   // 3〜15°回す
  else if(gc&&gc.tweak)gc.tweak(n,Rn);   // ギミックごとの直し方(大砲の撃つ向き)
  else{n[2]+=j();n[3]+=j()}
  return n;
}
// 候補を盤面 w に置くパーツにする。置けなければ null
function cpuBuild(w,what,c,seat){
  if(what==='t'){const ss=cpuStrokes(c);if(!ss.length)return null;const ps=[];for(const pts of ss){const p=makeLine({nextId:-1},pts,seat);if(validate(w,p))return null;ps.push(p)}return ps}
  const[k,a,x,y,ex]=c,p=makePiece({nextId:-1},k,a,x,y,seat,ex);if(validate(w,p)||!gReady(p))return null;return[p];
}
/* 試し打ちの位置:bs 球の束ごとに、レール全体へ均等に散らして順番を混ぜる(偏ると、たまたまの当たり外れで候補を選んでしまう) */
function cpuShots(Rn,n,bs,o){const out=[];
  for(let i=0;i<n;i+=bs){const m=Math.min(bs,n-i),c=[];for(let j=0;j<m;j++)c.push([Math.min(32,Math.floor((j+o+Rn()*(1-o))*33/m)),(j+i)&1?(o?-1:1):(o?1:-1)]);
    if(m>1)for(let j=c.length-1;j>0;j--){const q=Math.floor(Rn()*(j+1)),x=c[q];c[q]=c[j];c[j]=x}out.push(...c)}
  return out}
/* 考える本体は2つに分かれる。
   cpuGen:候補を作って測り、直す(先読みでほかの人の番の間に進めておける)。結果は状態 S。
   cpuFin:上位を別の試し打ちで測り直し、選ぶ/パスする。
   sk:乱数の種 [試合の種, 段階, 手番]。nd:次に落ちる玉の数。seeds:先読みで見つけた候補(盤面が変わったので測り直して混ぜる) */
function* cpuGen(base,seat,lvI,tyI,what,sk,nd,seeds){
  const lv=CPU_LV[lvI],ty=CPU_TY[tyI]||CPU_TY[0];let z=Math.floor(rng(sk[0],600+sk[1],sk[2]+(seeds?1000:0),seat)*2147483645)+1;const Rn=()=>{z=(z*16807)%2147483647;return z/2147483647};
  const n1=lv.nd?Math.max(8,Math.min(30,nd||15)):lv.s,nS=lv.nd?n1*lv.k:lv.s,bs=lv.nd?n1:(lv.b||1);
  const shots=cpuShots(Rn,nS,bs,0),N=base.N;
  // 逆転モード(base.rev):首位は点がいちばん少ない相手。点の付け方は向きを逆にする(自分に入るのは悪く、ほかの人・首位に入るのは良い)
  const rev=!!base.rev,sg=rev?-1:1;let lead=-1;for(let i=0;i<N;i++)if(i!==seat&&(lead<0||(rev?base.tally[i]<base.tally[lead]:base.tally[i]>base.tally[lead])))lead=i;
  const val=g=>{let ot=0;for(let i=0;i<N;i++)if(i!==seat)ot+=g[i];return sg*(ty.wm*g[seat]-ty.wo*ot/Math.max(1,N-1)-(lead<0?0:ty.wl*g[lead]))};
  const E={heat:new Map(),oh:new Map(),path:new Map(),seat};const b0=val(yield* cpuEvalG(base,shots,bs,E));
  const top=(m,n)=>[...m.entries()].sort((a,b)=>b[1]-a[1]||a[0]-b[0]).slice(0,n);
  const hot=top(E.heat,40).map(e=>heatPt(e[0])),ohot=top(E.oh,30).map(e=>heatPt(e[0]));
  // 相手の道:ほかの人の線のうち、ほかの人のゴールに入った玉がよく通った点(端は除く)
  const roads=[];for(const p of base.pieces){if(!isLine(p)||p.owner===seat)continue;for(let i=1;i<p.pts.length-1;i++){const v=E.oh.get(heatKey(p.pts[i][0],p.pts[i][1]-BR));if(v)roads.push({p,i,v})}}
  roads.sort((a,b)=>b.v-a.v||a.p.id-b.p.id||a.i-b.i);roads.length=Math.min(roads.length,30);
  const C={w:base,seat,Rn,hot,ohot,roads,gx:goalMid(base,rev?(lead>=0?lead:(seat+1)%N):seat),ty,lv,lastG:cpuLastG(sk[1])}   /* 逆転モードは相手(首位)のゴールへ導く線を作る */,make=what==='t'?cpuLineCand:cpuGimCand,mut=what==='t'?cpuLineMut:cpuGimMut,seen=new Set(),sc=[];
  function* score(c){const ps=cpuBuild(base,what,c,seat);if(!ps)return;const key=JSON.stringify(c);if(seen.has(key))return;seen.add(key);
    const wb=cloneWorld(base);for(const p of ps)addPiece(wb,p);const v=val(yield* cpuEvalG(wb,shots,bs,null));sc.push({v,c})}
  if(seeds)for(const c of seeds)yield* score(c);
  const nc=seeds?sc.length+Math.ceil(lv.c/2):lv.c;
  for(let tries=0;sc.length<nc&&tries<lv.c*30;tries++){yield* score(make(C));if(!(tries&7))yield}
  sc.sort((a,b)=>b.v-a.v);
  for(let r=0;r<lv.r&&sc.length;r++){const best=sc[0].c;for(let k=0;k<lv.m;k++){let n=0;while(n<10){const before=sc.length;yield* score(mut(C,best));n++;if(sc.length>before)break}}sc.sort((a,b)=>b.v-a.v)}
  return{base,seat,what,lv,Rn,val,nS,bs,b0,sc,key:hashOf(base)+exclKey(base)};
}
function* cpuFin(S,sim){
  const{base,seat,what,lv,Rn,val,sc}=S;let b0=S.b0;
  if(!sc.length)return null;
  /* 測り直し:上位いくつかと「置かない」を、別の試し打ち(位置をずらした同じ数の球)でもう一度測って合算する。
     同じ球だけで直し続けると、その球にだけ都合のよい形を選んでしまう(合わせ込み)ため */
  if(lv.top===1){const sh2=cpuShots(Rn,S.nS,S.bs,.5);
    b0+=val(yield* cpuEvalG(base,sh2,S.bs,null));
    const top=sc.slice(0,3);for(const e of top){const wb=cloneWorld(base);for(const p of cpuBuild(base,what,e.c,seat))addPiece(wb,p);e.v+=val(yield* cpuEvalG(wb,sh2,S.bs,null))}
    sc.length=top.length;sc.sort((a,b)=>b.v-a.v)}
  // 同時配置では、ほかの人と被りにくいよう、ときどき2番目を選ぶ(lv.alt の割合)
  const k=sim&&lv.top===1&&sc.length>1&&lv.alt&&Rn()<lv.alt?1:Math.floor(Rn()*Math.min(lv.top,sc.length)),pick=sc[k];
  if(lv.top===1&&pick.v<b0)return null;   /* 置くと損なら(ふつう以上は)パス */
  return what==='t'?['line',cpuStrokes(pick.c)]:pick.c.slice(0,5);
}
/* 先読み:ほかの人の番や玉が落ちている間に cpuGen を進めておく仕事。J={g,res}。番が来たら残りを最後まで進めてから使う
   (どこまで進んでいたかで結果が変わらないように、先読みを始める時点=盤面は段階の始めに決まっている) */
function* cpuFinish(J){while(J.res===undefined){const r=J.g.next();if(r.done)J.res=r.value;else yield}return J.res}
/* 結果は行動の p(['line',[点の列...]] / [種類,向き,x,y,ex])、置かないなら null。o:{ty:タイプ,nd:次に落ちる玉の数,pre:先読みの仕事}
   先読みした盤面がいまと同じなら、その続きから(すぐ終わる)。違えば、先読みの上位を今の盤面で測り直して新しい候補と競わせる */
function* cpuThink(base,seat,lvI,what,sk,sim,o){o=o||{};let S=null,seeds=null;
  if(o.pre){const P=yield* cpuFinish(o.pre);if(P&&P.key===hashOf(base)+exclKey(base))S=P;else if(P)seeds=P.sc.slice(0,6).map(e=>e.c)}
  o.how=S?'pre':seeds?'seeds':'new';   // どの道で考えたか(確かめ用)
  if(!S)S=yield* cpuGen(base,seat,lvI,o.ty|0,what,sk,o.nd,seeds);
  return yield* cpuFin(S,sim);
}
// その場で最後まで考えた結果を返す(テスト・強さの比べ合い用)
const cpuRunAll=g=>{let r;do r=g.next();while(!r.done);return r.value};
function cpuThinkNow(w,seat,lvI,what,sk,sim,o){return cpuRunAll(cpuThink(w,seat,lvI,what,sk||[1,0,0],sim,o))}
// 段階 ph のあとで最初に落ちる玉の数(ballsOf(k)=k 回目の落下の玉の数)
function nextDrop(ph,ballsOf){let k=0;for(let i=0;i<FLOW.length;i++){if(FLOW[i].k!=='drop')continue;if(i>ph)return ballsOf(k,i);k++}return 15}
/* 先読みの仕事を作る段階:置く段階に入ったときはその段階、落下に入ったときは次の置く段階(玉が落ちている間に考えておく)。
   その段階の CPU の手番ごとに、いまの盤面の写しから cpuGen を始める。add(手番, 席) が呼ばれる */
function cpuPrePh(ph){const P=FLOW[ph]&&FLOW[ph].k==='place'?ph:FLOW[ph+1]&&FLOW[ph+1].k==='place'?ph+1:-1;return P}
/* 試合中の CPU:フレームごとに CPU_MS だけ考え、考え終わって CPU_WAIT 経ったら行動を出す。線は引く様子を見せてから確定する。
   手が空いているフレームでは、先読みの仕事を進める */
let cpuShow=null;   // 引いている途中に見せる線(描画だけ)
function cpuPrep(){
  // オンラインの CPU はホストが考える
  if(!match||(match.net&&!match.host)||!match.cpu.some(x=>x))return;const pre=match.pre||(match.pre={});for(const k in pre)if(+k.split(':')[0]<match.ph)delete pre[k];   // 済んだ段階の先読みは捨てる
  const P=cpuPrePh(match.ph);if(P<0)return;
  const ord=phaseOrder(P),n=ord.length*FLOW[P].rounds,nd=nextDrop(P,(k,i)=>dropN(i));
  for(let t=0;t<n;t++){const s=ord[t%ord.length],key=P+':'+t;if(!isCpu(s)||pre[key])continue;
    pre[key]={g:cpuGen(cloneWorld(world),s,match.cpuLv,match.cpuTy[s],FLOW[P].what,[match.seed,P,t],nd,null),res:undefined}}
}
// CPU の手番の番号(先読みの仕事と乱数の種の番号)。同時配置では「何個目 × 人数 + 段階の順での位置」(置き直しでも同じ人は同じ番号)
// いま考える CPU の席(なければ -1)。オンラインの同時配置は、まだ決めていない CPU を順に
function cpuWho(){if(match.net&&simPh()){for(const s of match.order)if(isCpu(s)&&!planned(s))return s;return-1}const c=curPlayer();return isCpu(c)&&!(simPh()&&planned(c))?c:-1}
function cpuTi(who){if(!simPh())return match.turn;const o=phaseOrder(match.ph);return(match.round|0)*o.length+o.indexOf(who)}
function cpuStep(t){
  const end=performance.now()+(live?4:CPU_MS),runPre=()=>{if(!match||!match.pre)return;for(const k in match.pre){const J=match.pre[k];while(J.res===undefined&&performance.now()<end){const r=J.g.next();if(r.done)J.res=r.value}}};
  const who=inMatch()&&(!match.net||match.host)&&placePh()&&!live?cpuWho():-1;
  if(who<0){if(match)match.cpuJ=null;if(cpuShow){cpuShow=null;draftKey=''}if(inMatch()&&(!match.net||match.host))runPre();return}
  const k=turnKey()+':'+who,f=FLOW[match.ph];
  if(!match.cpuJ||match.cpuJ.k!==k){const sim=simPh(),ti=cpuTi(who),pk=match.ph+':'+ti,pre=match.pre&&match.pre[pk],o={ty:match.cpuTy[who],nd:nextDrop(match.ph,(k2,i)=>dropN(i)),pre};
    match.cpuJ={k,o,pk,g:cpuThink(cloneWorld(world),who,match.cpuLv,f.what,[match.seed,match.ph,ti+100*(match.redo|0)],sim,o),t0:t,res:undefined,sent:false,d0:0}}
  const J=match.cpuJ;
  if(J.res===undefined){while(performance.now()<end){const r=J.g.next();if(r.done){J.res=r.value;J.tr=t;break}}}
  if(J.res!==undefined)runPre();
  // ギミックを先読みで決めてあったら、番が来たらすぐ置く(考えている間をつくらない)
  if(J.res===undefined||J.sent||t-J.t0<(f.what==='g'&&J.o.how==='pre'?0:CPU_WAIT))return;
  if(J.res&&J.res[0]==='line'){   // 線は、なぞるように少しずつ見せる
    if(!J.d0)J.d0=t;const all=J.res[1],tot=all.reduce((s,p)=>s+p.length,0),u=Math.min(1,(t-J.d0)/CPU_DRAW);let n=Math.ceil(tot*u);
    cpuShow=[];for(const p of all){if(n<=0)break;cpuShow.push(p.slice(0,Math.max(1,n)));n-=p.length}
    if(u<1)return;cpuShow=null;draftKey=''}
  J.sent=true;if(match.pre&&!simPh())delete match.pre[J.pk];   // 同時配置の先読みは、置き直しの候補にも使うので段階の終わりまで残す
  const a=J.res?{k:'place',by:who,tk:turnKey(),p:J.res}:{k:'pass',by:who,tk:turnKey()};
  if(match.net){a.proxy=1;window.NET.send(a)}else act(a);   // オンラインはホストが CPU の代わりに送る(自分の返事待ちにはしない)
  match.cpuLast={who,how:J.o.how,tr:J.tr,ts:t};   // 確かめ用:考え終わった時刻と置いた時刻
  if(!J.res)notice(pname(who)+'はパスしました');
}
/* CPU どうしの試合を画面なしで最後まで進め、得点を返す(強さの比べ合い用。本番の試合と同じ流れ・同じ落とし方・同じ先読み)
   lvs[席]=強さ。opt:{tys:[席]=タイプ, ord:置く順(席の並び。ゴールも左からこの順), pre:false で先読みなし, balls, gap} */
function cpuDuel(seed,lvs,opt){const F0=FLOW.map(x=>({...x}));setFlow(parseFlow(opt&&opt.flow));try{return cpuDuel0(seed,lvs,opt)}finally{setFlow(F0)}}   // 流れ opt.flow を指定できる(終わったら元に戻す)
function cpuDuel0(seed,lvs,opt){
  opt=opt||{};const N=lvs.length,w=newWorld(N);w.seed=Math.floor(rng(seed,9,0,0)*100000);if(opt.basic)w.kinds=GIM_BASIC;else if(Array.isArray(opt.kinds))w.kinds=GIM_PLAY.filter(k=>opt.kinds.includes(k));if(opt.out)opt.out.w=w;   /* opt.kinds:使えるギミック、opt.out:終わった盤面を受け取る(確かめ用) */placeCoins(w,seed,opt.coins??COIN_N);const b=Math.floor(rng(seed,7,0,0)*N),gap=opt.gap??18,balls=opt.balls||(parseFlow(opt.flow)?[]:[15,30]),tys=opt.tys||[],usePre=opt.pre!==false;let di=0;
  const ord0=Array.isArray(opt.ord)&&opt.ord.length===N?opt.ord.slice():[...Array(N).keys()].map(i=>(b+i)%N),ordOf=ph=>ph>DROP1?ord0.slice().reverse():ord0.slice();
  if(ord0.some((v,i)=>v!==i))w.go=ord0.slice();   // ゴールの並びは置く順と同じ
  if(opt.lnc!==false)w.lnc=1;if(opt.rev)w.rev=1;w.azPt=azPtOf(gimPer());   // opt.rev:逆転モード   // 発射は首振りの発射口と釘(opt.lnc:false で前のレール)
  const ballsOf=(k,i)=>balls[k]||FLOW[i].n,pre={};
  const prep=ph=>{if(!usePre)return;const P=cpuPrePh(ph);if(P<0)return;const ord=ordOf(P),n=ord.length*FLOW[P].rounds,nd=nextDrop(P,ballsOf);
    for(let t=0;t<n;t++){const s=ord[t%ord.length],key=P+':'+t;if(pre[key])continue;pre[key]={g:cpuGen(cloneWorld(w),s,lvs[s],tys[s]|0,FLOW[P].what,[seed,P,t],nd,null),res:undefined}}};
  const think=(ph,t,s,sim,rd)=>{const o={ty:tys[s]|0,nd:nextDrop(ph,ballsOf),pre:pre[ph+':'+t]},t0=performance.now(),r=cpuThinkNow(w,s,lvs[s],FLOW[ph].what,[seed,ph,t+100*(rd|0)],sim,o);if(opt.log)opt.log.push([ph,t,s,o.how,Math.round(performance.now()-t0)]);return r};
  for(let ph=0;ph<FLOW.length;ph++){const f=FLOW[ph];prep(ph);
    if(f.k==='drop'){const n=balls[di++]||f.n,q=dropQ(seed,ph,n,gap,N,!!w.lnc);
      let t=0,k=0;while((k<q.length||inPlay(w))&&t<60000){while(k<q.length&&q[k].t<=t){fireQ(w,q[k]);k++}tick(w);t++;w.ev.length=0;w.done.length=0}roundStart(w);continue}   // ラウンドの終わりにボタン・カニを戻す
    const ord=ordOf(ph);
    if(f.sim&&opt.simG!==false){   // 同時配置(試合と同じく、被ったら赤い所と被ったギミックを避けて置き直し)
      for(let r=0;r<f.rounds;r++){let who=ord.slice();w.excl=undefined;
        for(let rd=0;;rd++){const ps=[];who.forEach(s=>{const a=think(ph,r*ord.length+ord.indexOf(s),s,true,rd);if(a)ps.push({s,a,p:makePiece({nextId:-1},a[0],a[1],a[2],a[3],s,a[4])})});
          const q=simApply(w,ps);if(!q.groups.length||rd>=SIM_REDO)break;simExcl(w,q.groups);const c=q.clash.map(x=>x.s);who=ord.filter(s=>c.includes(s))}}
      w.excl=undefined;continue}
    for(let turn=0;turn<ord.length*f.rounds;turn++){const s=ord[turn%ord.length],a=think(ph,turn,s,false);if(!a)continue;
      if(f.what==='t')for(const pts of a[1])addPiece(w,makeLine(null,pts,s));else addPiece(w,makePiece(null,a[0],a[1],a[2],a[3],s,a[4]))}
  }
  return w.tally.slice(0,N);
}
// 玉を落とすのはホストだけ(オフラインは誰でも)
const canDrop=()=>!match.net||match.host;
function matchDrop(){if(!inMatch()||FLOW[match.ph].k!=='drop'||match.dropping||live||!canDrop())return;act({k:'drop',ph:match.ph,by:match.net?match.me:0})}
function startDrop(){
  match.dropping=true;cancelPend();if(match.net){match.h0=syncHash(world);match.s0=stateOf(world);match.tr=[]}   // 落とす前の盤面のハッシュ(同期ずれのとき、置いた時点でずれていたかを見分ける)
  ensureLive();live.before=null;const n=dropN(match.ph),g=match.gap;
  // 落とす位置は試合の種から決める(同じ種なら同じ位置。行動ログからの再現にも使える)
  for(const z of dropQ(match.seed,match.ph,n,g,world.N,!!world.lnc)){z.t+=live.t;live.q.push(z)}
  if(g===0){while(live.q.length&&live.q[0].t<=live.t){const z=live.q.shift();fireNow(z.s,z.d,z.l)}}
  if(ui.speed===0)runInstant();
}
function exitMatch(){if(live)return;restoreRS();lastWin=null;$('winPop').hidden=true;ui.stamp=null;if(match&&match.net)window.NET.leave();match=null;cancelPend();clearDraft();ui.tool='pen';ui.tab='t';drawFace();changed()}
function renderBanner(){
  const el=$('banner');if(!match){if(!el.hidden){el.hidden=true;fit()}return}
  const dot=i=>`<b class="dot" style="--c:${PC[i]}"></b>`;let h;
  if(match.lost)h=`<b>${esc(match.lost)}</b><button class="btn y" data-a="home">メニューへ</button>`;
  else if(match.done){const t=world.tally.slice(0,world.N),mx=Math.max(...t),win=t.map((v,i)=>v===mx?i:-1).filter(i=>i>=0);
    const again=!match.net||(window.NET.isHost&&window.NET.online+match.cpu.filter(Boolean).length>=2)?'<button class="btn y" data-a="again">もう一度</button>':'';
    h=`<span class="big">${win.length>1?'引き分け!':dot(win[0])+esc(pname(win[0]))+'の勝ち!'}</span><span class="sc">${t.map((v,i)=>dot(i)+v).join(' ')}</span>${again}<button class="btn" data-a="home">メニューへ</button>`}
  else{const f=FLOW[match.ph];
    const tmr=match.limit?'<span class="tm" id="tm"><i></i><b></b></span>':'',pass='<button class="btn" data-a="pass">パス</button>';
    if(f.k==='place'&&simPh()){const ds=[...Array(world.N).keys()].map(i=>`<b class="dot${planned(i)?'':' off'}" style="--c:${PC[i]}"></b>`).join('');
      if(match.net){const mine=!planned(match.me);h=`<b>${mine?(match.redo?'置き直し':'同時にギミック'):'公開待ち'}</b><span class="dots">${ds}</span>${mine?tmr+pass:''}`}
      else{const who=curPlayer(),cp=isCpu(who);h=`${dot(who)}<b>${esc(pname(who))}の番</b><span>${cp?'考え中…':match.redo?'置き直し':'ギミック'}</span>${cp?'':tmr+pass}`}}
    else if(f.k==='place'){const who=curPlayer(),mine=!match.net||who===match.me,k=Math.floor(match.turn/match.order.length)+1;
      const cp=isCpu(who);h=`${dot(who)}<b>${match.net&&mine?'あなた':esc(pname(who))}の番</b><span>${cp?'考え中…':(f.what==='t'?'線を引く':'ギミック')+(f.rounds>1?` ${k}/${f.rounds}`:'')}</span>${match.limit&&!cp?'<span class="tm" id="tm"><i></i><b></b></span>':''}${mine&&!cp?'<button class="btn" data-a="pass">パス</button>':''}`}
    else{const n=dropN(match.ph);h=`<b>${match.dropping?n+'球 落下中…':'ランダムに'+n+'球'}</b>${match.dropping||canDrop()?'':'<span>ホストが落とします</span>'}`}}
  if(el.innerHTML!==h){el.innerHTML=h;el.hidden=false;fit()}
}
// 手番が始まったときの演出(描画側のみ)。オンラインでは自分の番を大きく知らせる
function turnFx(){
  const sim=simPh(),who=sim&&match.net?match.me:curPlayer(),mine=match.net&&who===match.me,el=$('turnPop');
  const re=sim&&match.redo>0,sub=isCpu(who)?'考え中…':re?'赤い所と被ったギミックは使えません':sim?(match.net?'被ったら、赤い所を避けて置き直し':'ほかの人は見ないでね'):match.limit?`${turnLim()}秒`:'';
  el.innerHTML=`<b class="dot" style="--c:${PC[who]}"></b>${re&&match.net?'置き直し!':sim&&match.net?'みんな同時にギミック!':mine?'あなたの番!':esc(pname(who))+'の番'}${sub?`<small>${sub}</small>`:''}`;
  el.style.setProperty('--c',PC[who]);el.className='turnPop'+(mine?' mine':'');void el.offsetWidth;el.classList.add('go');el.hidden=false;
  SFX.play(mine||!match.net?'myturn':'turn');if(mine&&navigator.vibrate)try{navigator.vibrate(60)}catch(e){}
}
// いまの手番の持ち時間(ギミックの手番は線より gplus 秒長い)
const turnLim=()=>match.limit?match.limit+(FLOW[match.ph].what==='g'?match.gplus|0:0):0;
// 持ち時間:帯に残り秒と減っていくバーを出し、残り5秒からは赤く点滅して音で知らせる。0秒で自動的にパス
/* 時間切れのときにギミックを置く場所:画面に出ている仮の置き場所(なぞっている道の先・スマホの仮置き・マウスの位置)。
   置けるときだけ、置く行動の中身を返す(ふつうに置くときと同じ行動で送るので、オンラインでも全員の結果はそろう) */
function timeoutCand(){if(!GIM[ui.tool]||penPh()||!myTurn())return null;
  const tz=isPathTool()&&ui.tpath&&ui.tpath.length>1?ui.tpath[ui.tpath.length-1]:null,q=tz?{x:tz[0],y:tz[1]}:ui.touchPrev||ui.hover;
  if(!q||q.y<GY0-30||q.y>GYB+30||(isPathTool()&&!tz))return null;const[x,y]=rpt(q);if(checkAt(x,y))return null;
  const cd=candidate(x,y);if(validate(world,cd)||!gReady(cd))return null;return[cd.kind,cd.a,cd.x,cd.y,cd.st]}
function turnTimer(){
  if(!inMatch()||!match.limit||FLOW[match.ph].k!=='place'||live||((!match.net||!simPh())&&isCpu(curPlayer())))return;
  const L=turnLim(),rem=L-(performance.now()-match.tStart)/1000,sim=simPh(),who=sim&&match.net?match.me:curPlayer(),mine=!match.net||(sim?!planned(match.me):who===match.me);
  const el=$('tm');if(el){const s=Math.max(0,Math.ceil(rem));el.querySelector('b').textContent=s;el.querySelector('i').style.width=Math.max(0,rem/L*100)+'%';el.classList.toggle('hurry',rem<=5)}
  const sec=Math.ceil(rem);if(rem<=5&&rem>0&&sec!==match.tickS){match.tickS=sec;if(mine)SFX.play('tick',{v:sec})}
  const k=turnKey();
  if(rem<=0&&mine&&match.toK!==k&&!match.wait){match.toK=k;const tp=timeoutCand();cancelPend();ui.touchPrev=null;SFX.play('timeup');ui.stroke=null;
    if(penPh()&&ui.draft.length){notice('時間切れ!引いた線で確定します');commitDraft()}
    else if(tp){notice('時間切れ!いまの位置に置きます');act({k:'place',by:who,tk:k,p:tp})}   // ギミックの手番は、仮置き・マウスの位置・なぞっている道に置けるならそこに置く
    else{notice('時間切れ!パスします');act({k:'pass',by:who,tk:k})}}  // 線の手番は、引いてあった線で確定する
  // 応答のない人(画面を閉じた・止まった)の番は、ホストが少し待ってから代わりにパスする
  if(match.net&&window.NET.isHost&&sim&&rem<=-12){const ak=match.autoS||(match.autoS={});for(let i=0;i<world.N;i++)if(i!==match.me&&!planned(i)&&!ak[k+':'+i]){ak[k+':'+i]=1;window.NET.send({k:'pass',by:i,proxy:1,tk:k})}}
  else if(match.net&&window.NET.isHost&&!mine&&rem<=-12&&match.hostK!==k){match.hostK=k;window.NET.send({k:'pass',by:who,proxy:1,tk:k})}
}
// 勝者の演出:順位表のカード、紙吹雪、勝った色のゴールを金色で囲む(描画側のみ)
const winners=()=>{const t=world.tally.slice(0,world.N),mx=world.rev?Math.min(...t):Math.max(...t);return t.map((v,i)=>v===mx?i:-1).filter(i=>i>=0)};   // 逆転モード(world.rev)は点がいちばん少ない人の勝ち
/* 勝利のトロフィー:別の小さい three.js の画面に、金色のトゥーンのトロフィー(紺の輪郭、勝った色の帯と台)を作り、
   上から回りながら落ちてきて弾み、そのあとくるくる回り続ける。きらめきが時々走る。WebGL が使えなければ絵文字のまま */
const trophy=(()=>{let R=null,sc,cam,g,band,plinth,glint,t0=0,ang=0,lastT=0,raf=0;
  function build(){const el=$('crown');try{R=new THREE.WebGLRenderer({alpha:true,antialias:true})}catch(e){R=null;return false}
    R.setPixelRatio(Math.min(2,devicePixelRatio||1));R.setSize(170,170,false);R.outputColorSpace=THREE.SRGBColorSpace;el.appendChild(R.domElement);el.classList.add('c3');
    sc=new THREE.Scene();sc.add(new THREE.HemisphereLight(0xffffff,0x8090c0,1.1));const dl=new THREE.DirectionalLight(0xffffff,2.2);dl.position.set(3,5,6);sc.add(dl);
    cam=new THREE.PerspectiveCamera(30,1,.1,50);cam.position.set(0,.5,8.6);cam.lookAt(0,.15,0);
    const gold=toon('#ffc93a'),gold2=toon('#ffe07a');g=new THREE.Group();sc.add(g);
    const prof=[[0,.35],[.68,.46],[.86,.95],[.92,1.45],[1.02,1.5],[1.07,1.46],[.98,.92],[.8,.38],[.45,.04],[0,0]].reverse().map(p=>new THREE.Vector2(p[0],p[1]));   // 下から上へ(外側の面が表になる向き)
    const cup=M(new THREE.LatheGeometry(prof,40),gold);cup.position.y=-.05;g.add(cup);
    band=new THREE.Mesh(new THREE.TorusGeometry(.95,.09,10,40),toon('#ff4d6d'));band.rotation.x=Math.PI/2;band.position.y=.95;g.add(band);
    for(const s of[-1,1]){const h=M(new THREE.TorusGeometry(.34,.09,12,32),gold);h.position.set(s*1.08,.92,0);h.scale.set(1,1.25,1);g.add(h)}   // 取っ手:完全な輪をカップに半分めり込ませる(弧だと向きによって欠けて見える)
    const knob=M(new THREE.SphereGeometry(.2,16,12),gold2);knob.position.y=-.12;g.add(knob);
    const stem=M(new THREE.CylinderGeometry(.13,.2,.5,16),gold);stem.position.y=-.42;g.add(stem);
    const base=M(new THREE.CylinderGeometry(.55,.68,.2,28),gold);base.position.y=-.72;g.add(base);
    plinth=M(new THREE.BoxGeometry(1.25,.42,1.25),toon('#3b8bff'));plinth.position.y=-1.03;g.add(plinth);
    const star=M(new THREE.OctahedronGeometry(.16,0),gold2);star.position.set(0,-1.03,.64);star.scale.set(1,1,.35);g.add(star);
    glint=new THREE.Sprite(new THREE.SpriteMaterial({map:sparkTex,color:0xffffff,transparent:true,depthTest:false,opacity:0}));glint.scale.set(.7,.7,1);sc.add(glint);return true}
  function loop(t){if($('winPop').hidden){raf=0;return}raf=requestAnimationFrame(loop);const dt=Math.min(.05,(t-lastT)/1000||0);lastT=t;const k=(t-t0)/1000;
    // 落ちてくる(0.25秒から0.85秒、最後に弾む)。回る速さは速いところから、くるくる一定の速さへ
    const u=Math.max(0,Math.min(1,(k-.25)/.6)),bo=u<1?1-Math.pow(1-u,3):1,bounce=u>=1?Math.exp(-(k-.85)*6)*Math.sin((k-.85)*16)*.18:0;
    g.position.y=(1-bo)*4.2+bounce+(u>=1?Math.sin(k*2.4)*.06:0);const s=.3+.7*bo;g.scale.setScalar(s);
    ang+=dt*(2.4+14*Math.exp(-Math.max(0,k-.25)*2.2));g.rotation.y=ang;g.rotation.z=Math.sin(k*1.7)*.06;
    const gk=(k*.8)%1.6;glint.material.opacity=gk<.35?Math.sin(gk/.35*Math.PI):0;glint.position.set(-.55+gk*.9,1.1+gk*.2,1.2);glint.material.rotation=k*3;
    R.render(sc,cam)}
  return{show(col,base){if(!R&&!build())return;band.material=toon(col);plinth.material=toon(base||col);ang=0;t0=lastT=performance.now();if(!raf)raf=requestAnimationFrame(loop)}}})();
function winFx(){
  const t=world.tally.slice(0,world.N),win=winners(),me=match.net?match.me:-1,iWon=win.includes(me)&&win.length===1;
  const order=[...t.keys()].sort((a,b)=>(world.rev?t[a]-t[b]:t[b]-t[a])||a-b);/* 逆転モードは少ない順 */let rank=0,prev=null;
  const rows=order.map((i,k)=>{if(t[i]!==prev){rank=k+1;prev=t[i]}return`<li class="${win.includes(i)?'w':''}"><span class="rk">${rank}位</span><b class="dot" style="--c:${PC[i]}"></b><span class="nm">${esc(pname(i))}${i===me?'(あなた)':''}</span><span class="pt">${t[i]}</span></li>`}).join('');
  const title=win.length>1?'引き分け!':iWon?'あなたの勝ち!':`${esc(pname(win[0]))}の勝ち!`;
  const card=$('winPop'),wt=card.querySelector('.wtitle');card.style.setProperty('--c',PC[win[0]]);
  // 題字は1文字ずつ弾ませて出す
  wt.innerHTML=[...title.replace(/&[^;]+;/g,m=>({'&amp;':'&','&lt;':'<','&gt;':'>','&quot;':'"','&#39;':"'"}[m]||m))].map((c,k)=>`<span class="ch" style="animation-delay:${.35+k*.06}s">${esc(c)}</span>`).join('');
  wt.style.setProperty('--c',PC[win[0]]);card.querySelector('.rank').innerHTML=rows;
  card.querySelectorAll('.rank li').forEach((li,k)=>li.style.animationDelay=(.9+k*.15)+'s');
  card.classList.toggle('lose',match.net&&!win.includes(me));
  // 紙吹雪:左右の下から打ち上げる2発と、上から降るもの
  const cf=$('confetti');cf.innerHTML='';const cols=win.length>1?PC.slice(0,world.N):[PC[win[0]],'#ffd23f','#ffffff','#ff5f9e'];
  const piece=(k,cls)=>{const e=document.createElement('i');e.className=cls;e.style.background=cols[k%cols.length];e.style.setProperty('--r',(Math.random()*1080-540)+'deg');if(k%5===0)e.style.borderRadius='50%';cf.appendChild(e);return e};
  for(let k=0;k<70;k++){const e=piece(k,'');e.style.left=Math.random()*100+'%';e.style.animationDelay=(.5+Math.random()*1.6)+'s';e.style.animationDuration=(2.4+Math.random()*1.8)+'s';e.style.setProperty('--x',(Math.random()*120-60)+'px')}
  for(const side of[0,1])for(let k=0;k<45;k++){const e=piece(k,'pop'),wv=k<22?0:1;e.style[side?'right':'left']='-10px';
    e.style.setProperty('--dx',((side?-1:1)*(80+Math.random()*innerWidth*.55))+'px');e.style.setProperty('--dy',(-(innerHeight*.45+Math.random()*innerHeight*.4))+'px');
    e.style.animationDelay=(.15+wv*.9+Math.random()*.15)+'s';e.style.animationDuration=(2+Math.random()*1.2)+'s'}
  card.hidden=false;card.classList.remove('go');void card.offsetWidth;card.classList.add('go');
  try{trophy.show(match.net&&!win.includes(me)?'#9aa0b5':PC[win[0]],win.length>1?'#1d2550':null)}catch(e){}   // 回るトロフィー(引き分けは紺の台)
  // 得点は0から数え上げる
  const pts=[...card.querySelectorAll('.rank .pt')],goal=order.map(i=>t[i]),t0=performance.now()+900;pts.forEach(e=>e.textContent='0');
  (function count(now){const u=Math.max(0,Math.min(1,(now-t0)/1100)),k=1-(1-u)*(1-u)*(1-u);pts.forEach((e,i)=>e.textContent=Math.round(goal[i]*k));if(u<1&&!card.hidden)requestAnimationFrame(count)})(performance.now());
  // 盤面でも、勝った色のゴールから花火を何発か上げて揺らす
  addShake(.7,true);
  for(let k=0;k<6;k++)setTimeout(()=>{if(!match||!match.done)return;for(const w of win){const x=goalMid(world,w)+(Math.random()-.5)*goalW(world.N)*.7;debris(x,GOALY-10,PC[w],10);debris(x,GOALY-10,'#ffd23f',6)}if(k===2)addShake(.45,true)},250+k*320);
  SFX.play('win');if(iWon&&navigator.vibrate)try{navigator.vibrate([60,40,120])}catch(e){}
}
function refreshUI(){
  const tb=t=>`<button class="tool${t===ui.tool?' on':''}${GIM[t]?' g':''}" data-t="${t}">${icon(t)}${t==='erase'?'消す':t==='pen'?'ペン':GIM[t].name}</button>`;
  const mt=!!match,pen=penPh()&&myTurn(),gimT=placePh()&&!penPh()&&myTurn();
  $('tools').innerHTML=(ui.tab==='g'?(match?useKinds(world,ui.owner):GIM_KEYS):['pen']).map(tb).join('')+(match?'':tb('erase'));
  // 試合では、選ぶ物があるとき(自分のギミックの手番)だけ道具の列を出す。ペン・ギミックの切り替えと色はラボだけ
  // 試合では、道具の帯は自分のギミックの手番だけ出す(ペンの手番・ほかの人の番・落とす段階は、上の帯と最下部の進みの帯で足りる)
  $('palette').hidden=mt&&!gimT;$('tabSeg').hidden=$('owners').hidden=mt;syncMInfo();
  $('owners').innerHTML=[...Array(world.N).keys()].map(i=>`<button class="${i===ui.owner?'on':''}" style="--c:${PC[i]}" data-o="${i}" aria-label="${PN[i]}"${match&&i!==ui.owner?' disabled':''}>${PN[i]}</button>`).join('');
  on2('#tabSeg button',v=>v===ui.tab);
  const on=on2;
  on('#modeSeg button',v=>v===ui.mode);on('#sweepSeg button',v=>+v===ui.sweepT);on('#dirSeg button',v=>+v===ui.dir);on('#guideSeg button',v=>v===ui.guide);on('#speedSeg button',v=>+v===ui.speed);on('#nSeg button',v=>+v===world.N);on('#rndSeg button',v=>+v===ui.rndN);
  $('timingBox').hidden=ui.mode!=='timing';$('pickBox').hidden=ui.mode!=='pick';
  $('pos').value=ui.pos;$('posO').textContent=`${ui.pos+1}段目`;
  $('shiftSeg').innerHTML=[...Array(world.N).keys()].map(i=>`<button data-v="${i}" class="${i===world.shift?'on':''}">${i}</button>`).join('');
  $('legend').innerHTML=[...Array(world.N).keys()].map(i=>`<span style="--c:${PC[i]}">${PN[i]}</span>`).join('')+'<span style="--c:#3a3f5c">消滅</span>';
  $('seedTxt').textContent='シード '+world.seed;syncParams();
  syncScores();$('hashTxt').textContent='盤面ハッシュ #'+hashOf(world);
  $('restore').checked=ui.restore;$('goalBlk').checked=gbOf(world);$('lncOn').checked=!!world.lnc;$('undo').disabled=match?!ui.draft.length:!undoS.length;$('undo').hidden=mt&&!pen;$('redo').disabled=!redoS.length;
  $('inkOk').hidden=!pen;$('inkOk').disabled=!ui.draft.length||!!live;
  const dropPh=inMatch()&&FLOW[match.ph].k==='drop';$('fabShoot').disabled=ui.bulkRunning;$('fabShoot').hidden=mt&&!(dropPh&&!match.dropping&&canDrop());$('fabShoot').textContent=match?(dropPh?`落とす!×${dropN(match.ph)}`:'撃つ!'):ui.rdOn?`撃つ!×${ui.rdN}`:'撃つ!';$('rdOn').checked=!!ui.rdOn;
  $('placeBtn').disabled=!(ui.touchPrev&&placing()&&GIM[ui.tool])||!!live;$('placeBtn').classList.toggle('need',isPathTool()&&!!ui.tpath&&ui.tpath.length>1&&!ui.tdrag);$('placeBtn').hidden=!(placing()&&GIM[ui.tool])||(mt&&!gimT);
  const rt=placing()&&!!GIM[ui.tool]&&!!(GIM[ui.tool].rot||GIM[ui.tool].aim);$('rotL').hidden=$('rotR').hidden=!rt;$('rdNO').textContent=ui.rdN+'球';$('rdN').value=ui.rdN;on2('#rdGapSeg button',v=>+v===ui.rdGap);document.querySelectorAll('#wtabs button').forEach(b=>b.classList.toggle('on',b.dataset.s===sheetOpen));
  // 試合では、発射・検証のタブと盤面タブのラボ用の操作を出さない
  for(const k of['shoot','bulk'])document.querySelector(`#wtabs [data-s="${k}"]`).hidden=mt;$('labBoard').hidden=mt;
  if(mt&&(ui.winTab==='shoot'||ui.winTab==='bulk')){ui.winTab='match';if(sheetOpen)openSheet('match')}
  renderSaves();renderBanner();renderFlow();renderStampUI();syncInk();syncAgroup();
}
/* 最下部の進みの帯:試合の全段階を並べ、済んだ段階は薄く、いまの段階は大きくして手番の順(色の丸)を出す */
function renderFlow(){{const rb=$('revBadge'),on=!!match&&!!world.rev;if(rb.hidden===on)rb.hidden=!on}const el=$('flow');if(!match){if(!el.hidden){el.hidden=true;fit()}return}
  const cur=match.done?FLOW.length:match.ph;
  const h=FLOW.map((f,i)=>{const lb=f.k==='drop'?`落とす ${dropN(i)}球`:(f.what==='t'?'線':'ギミック')+(f.rounds>1?`×${f.rounds}`:''),sl=f.k==='drop'?`▼${dropN(i)}`:(f.what==='t'?'線':'ギミ')+(f.rounds>1?`×${f.rounds}`:'');let od='';
    if(i===cur&&f.k==='place'){const ord=match.order,tot=ord.length*f.rounds;
      if(simPh())od=ord.map(s=>`<b class="${planned(s)?'past':(match.net?s===match.me:s===curPlayer())?'cur':''}" style="--c:${PC[s]}"></b>`).join('');
      else od=[...Array(tot).keys()].map(t=>`<b class="${t<match.turn?'past':t===match.turn?'cur':''}" style="--c:${PC[ord[t%ord.length]]}"></b>`+(f.rounds>1&&(t+1)%ord.length===0&&t<tot-1?'<em>›</em>':'')).join('');
      od=`<span class="od">${od}</span>`}
    return`<div class="st${i<cur?' done':i===cur?' now':''}" title="${lb}"><span class="lb">${lb}</span><span class="sl">${sl}</span>${od}</div>`}).join('');
  if(el.innerHTML!==h){el.innerHTML=h;if(el.hidden){el.hidden=false;fit()}}}
// 下の操作の枠は、中のボタンが全部隠れたら枠ごと隠す
let agKey='';
function syncAgroup(){const g=document.querySelector('.agroup'),ac=document.querySelector('.actions');g.hidden=![...g.children].some(b=>!b.hidden);ac.hidden=g.hidden&&$('fabShoot').hidden;
  const k=[...document.querySelectorAll('#bottom [id]')].map(e=>e.hidden?0:1).join('');if(k!==agKey){agKey=k;fit()}}
// 自分のギミックの手番に、道具の帯へ出す一言と、選んでいるギミックの説明
function syncMInfo(){const el=$('mInfo'),show=placePh()&&!penPh()&&myTurn();el.hidden=!show;if(!show)return;
  const t=match.wait?'送信中…':GIM[ui.tool]?(GIM[ui.tool].hint||`${esc(nameOf(ui.tool))}:置く場所をタップ`):'置くギミックを選ぶ';
  const d=!match.wait&&GIM[ui.tool]&&GIM[ui.tool].desc;   // 選んでいるギミックの説明(図鑑と同じ文)を小さく2行まで
  const h=`<span class="t">${t}</span>${d?`<span class="d">${esc(d)}</span>`:''}`;el.classList.toggle('two',!!d);if(el.innerHTML!==h)el.innerHTML=h}
/* インクの残り(線の手番だけ)。引いている間は毎フレーム更新する */
let inkKey='';
function syncInk(){const show=penPh()&&myTurn(),left=show?inkLeft():0,k=show+'|'+Math.round(left)+'|'+ui.owner;if(k===inkKey)return;inkKey=k;const el=$('inkRow');if(el.hidden===show){el.hidden=!show;fit()}if(!show)return;
  el.style.setProperty('--pc',PC[ui.owner]);   // インクは自分の色(自分のゴールの色)
  $('inkI').style.width=(left/RS.ink*100)+'%';$('inkT').textContent=`のこり ${Math.round(left)}px`;$('inkRow').classList.toggle('empty',left<SEGL)}
function pickTool(t){if(inMatch()&&FLOW[match.ph].k==='place'&&(FLOW[match.ph].what==='t'?t!=='pen':!GIM[t]))return;ui.tool=ui.tool===t&&!inMatch()?'aim':t;ui.touchPrev=null;previewKey='';cancelPend();refreshUI();setStatus(ui.tool==='aim'?'発射モード':ui.tool==='erase'?'消す線・ギミックをクリック':ui.tool==='pen'?'ドラッグで線を引く':`${nameOf(t)}:置く場所をクリック`)}
function gridChanged(){clearPieceObjs();if(previewObj){scene.remove(previewObj.g);previewObj=null}previewKey='';drawFace()}
$('tools').addEventListener('click',e=>{const b=e.target.closest('.tool');if(b)pickTool(b.dataset.t)});
$('tabSeg').onclick=e=>{const v=e.target.dataset.v;if(v&&!match){ui.tab=v;if(v==='t'&&GIM[ui.tool])ui.tool='pen';else if(v==='g'&&!GIM[ui.tool])ui.tool=GIM_KEYS[0];cancelPend();previewKey='';refreshUI();drawFace();$('tools').scrollLeft=0}};
$('rdN').oninput=e=>{ui.rdN=+e.target.value;refreshUI()};
$('rdGapSeg').onclick=e=>{const v=e.target.dataset.v;if(v!=null){ui.rdGap=+v;refreshUI()}};
$('rdOn').onchange=e=>{ui.rdOn=e.target.checked;refreshUI()};
$('owners').addEventListener('click',e=>{const b=e.target.closest('button');if(b&&!match){ui.owner=+b.dataset.o;previewKey='';draftKey='';refreshUI()}});
$('rotL').onclick=()=>rotate(-1);$('rotR').onclick=()=>rotate(1);
// 回転ボタンを押し続けると3°ずつ細かく回る
for(const[id,d]of[['rotL',-1],['rotR',1]]){let t1=0,t2=0;const stop=()=>{clearTimeout(t1);clearInterval(t2)};
  $(id).addEventListener('pointerdown',()=>{stop();if(!GIM[ui.tool])return;t1=setTimeout(()=>{t2=setInterval(()=>rotate(d,1),60)},380)});
  for(const ev of['pointerup','pointerleave','pointercancel'])$(id).addEventListener(ev,stop)}
$('modeSeg').onclick=e=>{const v=e.target.dataset.v;if(v){ui.mode=v;refreshUI();drawBulk()}};
$('sweepSeg').onclick=e=>{const v=+e.target.dataset.v;if(v){ui.sweepT=v;refreshUI()}};
$('dirSeg').onclick=e=>{const v=+e.target.dataset.v;if(v){ui.dir=v;refreshUI();drawBulk()}};
$('pos').oninput=e=>{ui.pos=+e.target.value;refreshUI();drawBulk()};
$('fabShoot').onclick=shoot;
$('guideSeg').onclick=e=>{const v=e.target.dataset.v;if(v){ui.guide=v;gcache.clear();guideKey='';refreshUI()}};
$('speedSeg').onclick=e=>{const v=e.target.dataset.v;if(v!=null){ui.speed=+v;refreshUI()}};
$('restore').onchange=e=>{ui.restore=e.target.checked};
$('clrGhost').onclick=()=>{ui.ghosts=[];drawGhosts()};
$('bulkRun').onclick=runBulk;
buildParams();
$('params').addEventListener('input',e=>{const k=e.target.dataset.k;if(!k)return;if(match&&match.net&&inMatch()){syncParams();return setStatus('オンライン対戦中は変えられません',true)}RS[k]=+e.target.value;changed()});
$('paramReset').onclick=()=>{if(match&&match.net&&inMatch())return setStatus('オンライン対戦中は変えられません',true);Object.assign(RS,RS0);changed();setStatus('物理定数を初期値に戻しました')};
$('seedB').onclick=()=>{world.seed=(Math.imul(world.seed^0x5bd1e995,0x01000193)>>>0)%100000;changed()};
$('nSeg').onclick=e=>{const v=+e.target.dataset.v;if(!v||v===world.N||live)return;pushUndo();world.N=v;while(world.tally.length<v)world.tally.push(0);world.shift=0;world.go=undefined;world.pieces.forEach(p=>{if(p.owner>=v)p.owner%=v});if(ui.owner>=v)ui.owner=0;clearPieceObjs();buildDividers();drawFace();changed()};
$('shiftSeg').onclick=e=>{const v=e.target.dataset.v;if(v==null||live)return;world.shift=+v;world.go=undefined;drawFace();changed()};
$('resetSt').onclick=()=>{if(live)return;pushUndo();world.pieces.forEach(p=>{const g=GIM[p.kind];if(g&&g.reset)g.reset(p)});changed()};
$('resetTally').onclick=()=>{world.tally=world.tally.map(()=>0);refreshUI()};
$('repair').onclick=()=>{if(live)return;pushUndo();world.pieces.forEach(p=>{if(isLine(p))p.hp=p.hp.map(v=>v>0?RS.lineHp:v);else p.hp=hpMax(p.kind)});changed();setStatus('耐久を全回復しました(壊れた所は戻りません)')};
$('clearAll').onclick=()=>{if(live)return;pushUndo();world.pieces=[];changed();setStatus('盤面を空にしました(取り消しで戻せます)')};
$('tutStop').onclick=()=>{stopTut();refreshUI()};
$('tutList').innerHTML=TUTS.map(t=>`<button class="btn" data-tut="${t.id}">${esc(t.name)}</button>`).join('');
$('tutList').onclick=e=>{const b=e.target.closest('[data-tut]');if(b)loadTut(b.dataset.tut)};
$('sample').onclick=()=>{if(live)return;pushUndo();const s=sampleBoard(world.N);world.pieces=s.pieces;world.nextId=s.nextId;changed()};
$('lncOn').onchange=e=>{if(match||live){e.target.checked=!!world.lnc;return setStatus('試合中・落下中は変えられません',true)}pushUndo();if(e.target.checked)world.lnc=1;else delete world.lnc;changed()};   // ラボ:発射の方式
$('goalBlk').onchange=e=>{if(match&&match.net&&inMatch()){e.target.checked=gbOf(world);return setStatus('オンライン対戦中は変えられません',true)}goalBlock=e.target.checked;if(world.gb!=null)world.gb=goalBlock;changed()};
$('rndSeg').onclick=e=>{const v=+e.target.dataset.v;if(v){ui.rndN=v;refreshUI()}};
$('rndB').onclick=()=>{if(live)return;pushUndo();world.pieces=[];const n=randomInto(world,ui.rndN,$('rndG').checked,Math.random);changed();setStatus(`ランダムに${n}個置きました(取り消しで戻せます)`)};
// 試合で線を引いている間の取り消しは、最後に引いた1本を消す(確定前の下書きだけ)
$('undo').onclick=()=>{if(match){if(penPh()&&myTurn()&&ui.draft.length){ui.draft.pop();draftKey='';refreshUI()}return}if(!undoS.length||live)return;redoS.push(snap());restoreSnap(undoS.pop());buildDividers();drawFace()};
$('redo').onclick=()=>{if(!redoS.length||live)return;undoS.push(snap());restoreSnap(redoS.pop());buildDividers();drawFace()};
$('inkOk').onclick=commitDraft;
$('exportB').onclick=()=>{$('code').value=encode(world,[ui.pos,ui.dir]);$('code').select();$('codeMsg').textContent='書き出しました。コピーして共有できます。';try{navigator.clipboard&&navigator.clipboard.writeText($('code').value).then(()=>{$('codeMsg').textContent='書き出して、クリップボードにコピーしました。'},()=>{})}catch(e){}};
$('importB').onclick=()=>{if(live)return;try{const{w,aim,rs}=decode($('code').value);pushUndo();world=w;if(rs)Object.assign(RS,rs);if(aim){ui.pos=Math.max(0,Math.min(32,aim[0]|0));ui.dir=aim[1]<0?-1:1}gridChanged();buildDividers();drawFace();changed();$('codeMsg').textContent='読み込みました。ハッシュ #'+hashOf(world)}catch(err){$('codeMsg').textContent='読み込めませんでした:'+err.message}};
const SKEY='tamatori-rakugaki-saves';
function loadSaves(){try{return JSON.parse(localStorage.getItem(SKEY)||'[]')}catch(e){return[]}}
function renderSaves(){const s=loadSaves();$('saves').innerHTML=s.length?s.map((o,i)=>`<div><span></span><button class="btn" data-l="${i}">開く</button><button class="btn" data-d="${i}">削除</button></div>`).join(''):'<p class="note" style="margin:0">まだ保存はありません。</p>';$('saves').querySelectorAll('span').forEach((el,i)=>el.textContent=s[i].n)}
$('saveB').onclick=()=>{const n=$('saveName').value.trim()||('盤面 '+new Date().toLocaleString('ja-JP'));const s=loadSaves();s.unshift({n,c:encode(world,[ui.pos,ui.dir])});try{localStorage.setItem(SKEY,JSON.stringify(s.slice(0,20)));$('saveName').value='';setStatus('保存しました')}catch(e){setStatus('このブラウザでは保存できません',true)}renderSaves()};
$('saves').onclick=e=>{const b=e.target.closest('button');if(!b)return;const s=loadSaves();if(b.dataset.l!=null){$('code').value=s[+b.dataset.l].c;$('importB').onclick()}else if(b.dataset.d!=null){s.splice(+b.dataset.d,1);try{localStorage.setItem(SKEY,JSON.stringify(s))}catch(e){}renderSaves()}};
$('placeBtn').onclick=()=>{if(ui.touchPrev)tryPlace(Math.round(ui.touchPrev.x),Math.round(ui.touchPrev.y))};
// 試合中は盤面を作り替える操作を止める
for(const id of['nSeg','shiftSeg','resetSt','resetTally','repair','clearAll','sample','rndB','importB','bulkRun','seedB']){const f=$(id).onclick;$(id).onclick=e=>{if(inMatch())return setStatus('試合中はできません',true);return f(e)}}
$('banner').onclick=e=>{const b=e.target.closest('button');if(!b)return;const a=b.dataset.a;if(a==='pass')matchPass();else if(a==='drop')matchDrop();else if(a==='again')again();else if(a==='home')goHome()};
$('mHome').onclick=()=>goHome();
// 😀ボタンで絵文字の列を開き、選ぶと閉じてスタンプ待ちになる(ボタンに選んだ絵文字が出る)。✕でやめる
$('stampPal').innerHTML=STAMPS.map(e=>`<button>${e}</button>`).join('')+'<button class="x" aria-label="スタンプをやめる">✕</button>';
$('stampB').onclick=()=>{$('stampPal').hidden=!$('stampPal').hidden;refreshUI()};
$('stampPal').onclick=e=>{const b=e.target.closest('button');if(!b)return;ui.stamp=b.classList.contains('x')?null:b.textContent;$('stampPal').hidden=true;
  if(ui.stamp)setStatus(canStamp()?'盤面をタップしてスタンプ':'自分の番が終わったら盤面に貼れます');refreshUI()};
$('winOk').onclick=()=>{$('winPop').hidden=true};

/* ---------------- メインメニュー・オンライン ---------------- */
const LSN='tamatori-rakugaki-name',LSC='tamatori-rakugaki-code';
let homeN=2,lobby=null;   // lobby:{names,me,host}
function showHome(scr){$('home').hidden=!scr;if(!scr)return;stopTut();if(scr==='dex')$('hDex').innerHTML=dexHTML();openSheet(null);document.querySelectorAll('#home [data-h]').forEach(el=>el.hidden=el.dataset.h!==scr);
  if(scr==='on'){try{$('hName').value=$('hName').value||localStorage.getItem(LSN)||'';$('hCode').value=$('hCode').value||localStorage.getItem(LSC)||''}catch(e){}$('hJoin').disabled=false}
  syncCpuSel()}
function notice(m){logMsg(m,/^⚠/.test(m)?'warn':'info');const el=$('status');el.textContent=m;el.hidden=false;clearTimeout(toastT);toastT=setTimeout(()=>{el.hidden=true},2600)}
function goHome(){
  if(live)return setStatus('玉が落ち終わるまで待ってください',true);
  if(match&&match.net&&inMatch()&&!confirm('オンライン対戦から抜けますか?'))return;
  if(match)exitMatch();if(lobby){window.NET.leave();lobby=null}showHome('top');
}
function again(){if(!match)return;if(!match.net)return startMatch(world.N);if(window.NET.isHost)netStart()}
function netStart(){window.NET.start({ver:window.NET.ver,cpuN:ui.lCpuN|0,cpuLv:ui.cpuLv,cpuTy:ui.cpuTy,gplus:ui.rule.gplus,flow:ui.rule.flow,coins:ui.coins?ui.rule.coins:0,mid:ui.rule.mid,rev:ui.rule.rev,tsec:ui.rule.tsec||TURN_SEC,kinds:ui.rule.kinds.slice(),po:ui.lOrdRnd?null:ui.lOrd.slice(),ord:(Math.random()*2147483647)|0,balls:ui.balls.slice(),seed:(Math.random()*2147483647)|0,wseed:(Math.random()*100000)|0,gap:ui.rdGap,gb:goalBlock,rs:{...Object.fromEntries(PARAMS.map(p=>[p[0],RS[p[0]]])),...ruleRS()}})}
function renderLobby(){if(!lobby)return;const L=lobby;$('lCode').textContent=window.NET.code;
  ui.lCpuN=L.host?Math.max(0,Math.min(ui.lCpuN|0,NMAX-L.names.length)):0;const all=L.names.concat([...Array(ui.lCpuN).keys()].map(k=>'CPU'+(k+1))),n=all.length;
  $('lCount').textContent=`${L.names.length}人${ui.lCpuN?`+CPU${ui.lCpuN}`:''} / 最大${NMAX}人`;
  $('lList').innerHTML=all.map((nm,i)=>`<li><b class="dot" style="--c:#c9cfe6"></b><span>${esc(nm)}</span>${i===0?'<em>ホスト</em>':''}${i===L.me?'<em class="me">あなた</em>':''}${i>=L.names.length?'<em>CPU</em>':''}</li>`).join('');
  $('lCpuSeg').innerHTML=[...Array(NMAX).keys()].map(v=>`<button data-v="${v}" class="${v===ui.lCpuN?'on':''}"${L.names.length+v>NMAX?' disabled':''}>${v?v+'人':'なし'}</button>`).join('');
  on2('#lLvSeg button',x=>+x===ui.cpuLv);on2('#lTySeg button',x=>+x===ui.cpuTy);$('lLvSeg').hidden=$('lTySeg').hidden=!ui.lCpuN;
  $('lStart').hidden=!L.host;$('lBalls').hidden=!L.host;$('lStart').disabled=n<2;$('lMsg').textContent=(L.host?(n<2?'2人以上(CPU を入れても可)で開始できます':'そろったら「開始する」'):'ホストの開始を待っています…')+(L.host&&!ui.lOrdRnd?'(色は開始時にランダムで決まります)':'(色と順番は開始時にランダムで決まります)');
  if(L.host){if(ui.lOrd.length!==n){ui.lOrd=idOrd(n);ordSel=null}const lab=i=>({c:'#c9cfe6',n:all[i]||'?'});renderOrd('lOrd',ui.lOrd,ui.lOrdRnd,lab)}}
const netH={
  lobby(names,me,host){lobby={names,me,host};if(!match||match.done||match.lost){if(match)exitMatchQuiet();showHome('lobby');renderLobby()}},
  start(cfg){if(cfg.ver&&cfg.ver!==window.NET.ver){window.NET.leave();lobby=null;showHome('on');$('hMsg').textContent=`ホストとゲームの版が違います(ホスト ${cfg.ver}/あなた ${window.NET.ver})。ページを再読み込みしてください`;return}
    lobby=lobby||{names:cfg.names,me:cfg.me,host:cfg.me===0};if(match&&live)return;match=null;startMatch(0,cfg);notice(`対戦開始!あなたは${PN[match.me]}です`)},
  // 届いた行動の by はネットの番号(ホストが付ける)なので席に直す。ホストの代わりのパス(proxy)は最初から席。落とせるのはホストだけなので host を覚えておく
  act(a){if(match&&match.net){a.host=a.by===0&&!a.proxy;if(!a.proxy)a.by=match.seat[a.by]??a.by;match.acts.push(a)}},
  left(i){if(lobby&&lobby.names)notice(`${lobby.names[i]||PN[i]}が抜けました`);if(match&&match.net){match.gone[match.seat[i]??i]=true;refreshUI()}},
  closed(m){if(match&&match.net&&!match.done){match.lost=m;refreshUI()}else if(!$('home').hidden||lobby){lobby=null;showHome('on');$('hMsg').textContent=m}else notice(m)},
  error(m){lobby=null;showHome('on');$('hMsg').textContent=m;$('hJoin').disabled=false},
  cursor(i,c){if(match&&match.net)match.rc={i:match.seat[i]??i,c}},
  stamp(i,st){if(match&&match.net)showStamp(st,match.seat[i]??i)},
  // ホスト:ゲスト i の落下の結果が違った(ゲストの側でホストの結果にそろえる)。pre は落とす前の盤面から違っていたか
  desync(i,pre){if(!match||!match.net)return;const s=match.seat[i]??i;notice(`⚠ ${pname(s)}の端末で同期ずれ(${pre?'置いた盤面':'玉の動き'})。ホストの結果にそろえました`)},
  // ホスト:ずれたゲストの中身。自分の同じ落下の記録と比べ、何が違ったかを出す(window.__syncDiag にも残す)
  diag(i,d){if(!match||!match.net||!d)return;if(d.q!=null){const who=pname(match.seat[i]??i),msg='行動'+d.q+'のあとに違った:'+(d.msg||'?');(window.__syncDiag||(window.__syncDiag=[])).push({who,q:d.q,msg});logMsg(`同期ずれの中身(${who}・${msg})`,'err');notice(`⚠ ${who}の端末のずれ:${msg}`);return}
    const m=match.recs&&match.recs[d.ph];if(!m)return;const who=pname(match.seat[i]??i);
    let msg;if(d.h0!==m.h0){const df=stDiff(d.s0,m.s0);msg='落とす前から違う:'+(df.slice(0,3).join('、')||'?')}
    else{let k=0;while(k<m.tr.length&&k<d.tr.length&&m.tr[k]===d.tr[k])k++;msg='落下の '+(k*.5).toFixed(1)+'秒目から玉の動きが違う';if(k>=m.tr.length||k>=d.tr.length)msg+='(記録の長さ '+m.tr.length+'/'+d.tr.length+')'}
    (window.__syncDiag||(window.__syncDiag=[])).push({who,ph:d.ph,msg,guest:d,host:m});{const df=stDiff(d.s1,m.s1);console.warn('同期ずれの調べ:',who,'落下',d.ph,msg,df);logMsg(`同期ずれの中身(${who}・落下${d.ph}):落とす前 ${stDiff(d.s0,m.s0).join(' / ')||'同じ'} | 落下後 ${df.join(' / ')||'同じ'}`,'err')}
    notice(`⚠ ${who}の端末のずれ:${msg}`)},
  // ゲスト:ホストの行動ごとの状態。待っている行動の分なら比べる
  chk(q,h,st){if(!match||!match.net||match.host)return;(match.ck||(match.ck={}))[q]={h,s:st};if(match.wq===q)chkFix()},
  // ゲスト:ホストの落下の結果。まだ自分の落下が終わっていなければ、終わったときに比べる
  sync(ph,h,h0,st){if(!match||!match.net||match.host)return;(match.hs||(match.hs={}))[ph]={h,h0,s:st};
    if(match.hold===ph){const r=syncFix(ph);if(r){match.hold=null;if(r===2)enterPhase(match.ph)}}}   // そろえたあとの盤面で今の段階を始め直す(手番の順や置けるギミックをそろえる)
};
/* ---- 同期ずれの手当て(オンライン) ----
   落下が終わるたびにホストが盤面の中身(stateOf)を配る。ゲストは自分の結果のハッシュと比べ、違っていればホストの中身に置き換える。
   ホストの中身は次の段階の行動より先に届く(ホストが配る順)。ゲストは届くまで次の行動を適用しない(match.hold)ので、置き換えても行動は失われない */
const stateOf=w=>({p:w.pieces.map(p=>{const{_f,...q}=p;return JSON.parse(JSON.stringify(q))}),n:w.nextId,t:w.tally.slice(),k:w.tick,gc:w.gc?w.gc.slice():null,x:w.excl?JSON.parse(JSON.stringify(w.excl)):null});
/* 状態全体(オンラインの照合用)。hashOf(golden 用)に入らない通し番号・ティック数・閉じたゴール・被った場所・ゴールを塞ぐ禁止・試合の進み(段階・手番・同時配置の中身)まで入れる。
   同時配置の中身 plans は「未提出(undefined)」と「パス(null)」を区別したいので 0 / 1 / [中身] に直す */
const progOf=()=>match?{ph:match.ph,tn:match.turn,o:match.order.slice(),rk:match.rk|0,rd:match.round|0,re:match.redo|0,pl:Array.from({length:world.N},(_,i)=>{const v=match.plans[i];return v===undefined?0:v===null?1:[JSON.parse(JSON.stringify(v))]})}:null;
const fullOf=w=>({s:stateOf(w),N:w.N,sh:w.shift,sd:w.seed,go:w.go||null,ks:w.kinds||null,gb:gbOf(w)?1:0,rs:rsList(),fl:FLOW,m:progOf()});
// キーを並べ替えて文字にする(作られた順に左右されない)。配列の穴は null
const canon=v=>Array.isArray(v)?'['+Array.from(v,canon).join(',')+']':v&&typeof v==='object'?'{'+Object.keys(v).filter(k=>v[k]!==undefined).sort().map(k=>JSON.stringify(k)+':'+canon(v[k])).join(',')+'}':JSON.stringify(v===undefined?null:v);
const fnv=t=>{let h=0x811c9dc5;for(let i=0;i<t.length;i++){h^=t.charCodeAt(i);h=Math.imul(h,0x01000193)>>>0}return h.toString(16).padStart(8,'0')};
const syncHash=w=>fnv(canon(fullOf(w)));
// ホストの状態全体 f で、こちらの盤面と試合の進みを置き換える
function applyFull(f){const s=f.s;
  world.pieces=s.p;world.nextId=s.n;world.tally=s.t;world.tick=s.k;world.gc=s.gc||undefined;world.excl=s.x||undefined;world.gb=!!f.gb;world.balls=[];world.cs=null;
  if(Array.isArray(f.rs))PARAMS.forEach((p,i)=>{const v=+f.rs[i];if(isFinite(v))RS[p[0]]=v});
  if(f.m&&canon(f.m)!==canon(progOf())){const m=f.m;Object.assign(match,{ph:m.ph,turn:m.tn,order:m.o,rk:m.rk,round:m.rd,redo:m.re,dropping:false,plans:m.pl.map(v=>v===0?undefined:v===1?null:v[0])});
    if(match.ph>=FLOW.length)enterPhase(match.ph);else if(FLOW[match.ph].k==='place')beginTurn();else ui.tool='aim'}
  clearPieceObjs();changed();drawFace();ui.ghosts=[];drawGhosts();refreshUI()}
// 落下 ph のホストの結果が届いていれば比べて、違えばそろえる。まだ届いていなければ 0、同じなら 1、そろえたら 2
function syncFix(ph){const z=match.hs&&match.hs[ph],m=match.mine;if(!z||!m||m.ph!==ph)return 0;delete match.hs[ph];
  if(z.h!==m.h&&z.s){const pre=z.h0!==m.h0;
    {const df=stDiff(m.s1,z.s.s);console.warn('同期ずれ:落下',ph,pre?'(落とす前の盤面から違っていた)':'(落下中に分かれた)','ホスト',z.h,'こちら',m.h,df);logMsg(`同期ずれの中身(落下${ph}・${pre?'落とす前から':'落下中に'}違った。落下後のこちら/ホスト):${df.join(' / ')||'?'}`,'err')}
    window.NET.diag({ph,h0:m.h0,h:m.h,s0:m.s0,s1:m.s1,tr:m.tr});   // ホストで何が違ったかを調べられるよう、こちらの中身を送る
    applyFull(z.s);
    match.fixed=(match.fixed||0)+1;
    notice('⚠ 同期ずれ('+(pre?'置いた盤面':'玉の動き')+')があったので、ホストの結果にそろえました'+(syncHash(world)===z.h?'':'(そろえきれませんでした)'));return 2}
  return 1}
/* 行動ごとの照合:ホストは行動(番号 q)を適用するたびに、状態全体のハッシュと中身を配る。ゲストは同じ行動を適用したら、ホストの分が届くまで次の行動を待ち(match.wq)、
   違っていればその場でホストの状態にそろえる。置いた盤面のずれは、次の落下を待たずに1手で直る。落とす行動(drop)は落下の終わりの照合(syncFix)に任せる */
function afterAct(a){if(!match||!match.net||a.q==null||a.k==='drop')return;const h=syncHash(world);
  if(match.host){window.NET.chk(a.q,h,fullOf(world));return}
  match.wq=a.q;match.wh=h;match.ws=stateOf(world);chkFix()}
function chkFix(){const q=match.wq,z=match.ck&&match.ck[q];if(q==null||!z)return;delete match.ck[q];match.wq=null;
  if(z.h===match.wh)return;
  const df=stDiff(match.ws,z.s.s),pg=canon(z.s.m)!==canon(progOf()),msg=(df.slice(0,4).join('、')||'')+(pg?(df.length?'、':'')+'試合の進み':'');
  console.warn('同期ずれ:行動',q,df);logMsg(`同期ずれの中身(行動${q}のあと。こちら/ホスト):${df.join(' / ')||''}${pg?' 試合の進みが違う':''}`,'err');
  window.NET.diag({q,msg});
  applyFull(z.s);match.fixed=(match.fixed||0)+1;
  notice('⚠ 同期ずれ(置いた盤面)があったので、ホストの盤面にそろえました'+(syncHash(world)===z.h?'':'(そろえきれませんでした)'))}
// 玉の様子のハッシュ(0.5秒ごと。同期ずれのとき、どこから分かれたかを見る)
const ballSum=w=>{const t=JSON.stringify([w.balls.map(b=>[b.id,b.x,b.y,b.vx,b.vy]),w.tally]);let h=0x811c9dc5;for(let i=0;i<t.length;i++){h^=t.charCodeAt(i);h=Math.imul(h,0x01000193)>>>0}return h.toString(36)};
// 2つの盤面の中身 a(こちら)と b(ホスト)の違い(調べる用)
function stDiff(a,b){const out=[];if(!a||!b)return out;if(a.t.join()!==b.t.join())out.push('点 '+a.t.join()+'/'+b.t.join());if(a.n!==b.n)out.push('nextId '+a.n+'/'+b.n);if(a.k!==b.k)out.push('tick '+a.k+'/'+b.k);
  const A=new Map(a.p.map(p=>[p.id,p])),B=new Map(b.p.map(p=>[p.id,p]));
  for(const[id,p]of A){const q=B.get(id);if(!q)out.push('ゲストだけ '+id+' '+p.kind);else{const ks=Object.keys({...p,...q}).filter(k=>JSON.stringify(p[k])!==JSON.stringify(q[k]));if(ks.length)out.push('違う '+id+' '+p.kind+'('+ks.join(',')+')')}}
  for(const[id,q]of B)if(!A.has(id))out.push('ホストだけ '+id+' '+q.kind);return out}
function exitMatchQuiet(){restoreRS();lastWin=null;$('winPop').hidden=true;ui.stamp=null;match=null;cancelPend();clearDraft();ui.tool='pen';ui.tab='t';drawFace();changed()}
$('home').addEventListener('click',e=>{const b=e.target.closest('[data-go]');if(!b)return;const g=b.dataset.go;
  if(g==='lab'){showHome(null);if(match)exitMatch();refreshUI();setStatus('ラボ:自由に線を引いて試せます')}else showHome(g)});
$('lCpuSeg').onclick=e=>{const b=e.target.closest('button');if(b&&!b.disabled){ui.lCpuN=+b.dataset.v;renderLobby()}};
$('lLvSeg').onclick=e=>{const v=e.target.dataset.v;if(v!=null){ui.cpuLv=+v;renderLobby()}};
$('lTySeg').onclick=e=>{const v=e.target.dataset.v;if(v!=null){ui.cpuTy=+v;renderLobby()}};
$('hNSeg').onclick=e=>{const v=+e.target.dataset.v;if(v){homeN=v;syncCpuSel()}};
$('hCpuSeg').onclick=e=>{const v=e.target.dataset.v;if(v!=null&&!e.target.disabled){ui.cpuN=+v;syncCpuSel()}};
$('hLvSeg').onclick=e=>{const v=e.target.dataset.v;if(v!=null){ui.cpuLv=+v;syncCpuSel()}};
$('hTySeg').onclick=e=>{const v=e.target.dataset.v;if(v!=null){ui.cpuTy=+v;syncCpuSel()}};
/* 置く順の指定(オフラインは席、ロビーはネットの番号の並び)。「ランダムに決める」を外すと並びが出て、タップした2人を入れ替える */
let ordSel=null;
function renderOrd(id,arr,rnd,lab,note){const el=$(id);
  el.innerHTML=`<label class="sw"><input type="checkbox" data-r${rnd?' checked':''}><i></i>ランダムに決める</label>`+(rnd?'':`<div class="ordList">${arr.map((v,k)=>{const L=lab(v);return`<button data-k="${k}" class="${ordSel&&ordSel.id===id&&ordSel.k===k?'sel':''}"><small>${k+1}</small><b class="dot" style="--c:${L.c}"></b><span>${esc(L.n)}</span></button>`}).join('<i class="arr">›</i>')}</div><p class="note">${note||'タップした2人の順番を入れ替えます'}</p>`)}
function ordUI(id,key,rkey,re){const el=$(id);
  el.addEventListener('change',e=>{if(e.target.matches('[data-r]')){ui[rkey]=e.target.checked;ordSel=null;re()}});
  el.addEventListener('click',e=>{const b=e.target.closest('button[data-k]');if(!b)return;const k=+b.dataset.k,a=ui[key];
    if(!ordSel||ordSel.id!==id)ordSel={id,k};else{if(ordSel.k!==k){const t=a[k];a[k]=a[ordSel.k];a[ordSel.k]=t}ordSel=null}re()})}
const idOrd=n=>[...Array(n).keys()];
ordUI('hOrd','ord','ordRnd',()=>syncCpuSel());
ordUI('lOrd','lOrd','lOrdRnd',()=>renderLobby());
// CPU は最大で人数−1(1人は人が遊ぶ)。強さは CPU がいるときだけ選べる
function syncCpuSel(){ui.cpuN=Math.min(ui.cpuN,homeN-1);on2('#hNSeg button',x=>+x===homeN);on2('#hCpuSeg button',x=>+x===ui.cpuN);on2('#hLvSeg button',x=>+x===ui.cpuLv);on2('#hTySeg button',x=>+x===ui.cpuTy);
  document.querySelectorAll('#hCpuSeg button').forEach(b=>{b.disabled=+b.dataset.v>homeN-1});$('hLvSeg').hidden=$('hTySeg').hidden=!ui.cpuN;
  if(ui.ord.length!==homeN){ui.ord=idOrd(homeN);ordSel=null}
  const lab=i=>({c:PC[i],n:PN[i]+(i>=homeN-ui.cpuN?'(CPU)':'')});renderOrd('hOrd',ui.ord,ui.ordRnd,lab)}
syncCpuSel();
// 落とす玉の数の選択(オフラインの設定画面とロビーのホスト用。どちらも ui.balls を共有)
{const opts=[3,5,8,10,12,15,20,25,30,40,50].map(v=>`<option value="${v}">${v}球</option>`).join('');
  for(const id of['hB1','hB2','lB1','lB2']){const el=$(id);el.innerHTML=opts;el.onchange=()=>{const k=id.endsWith('1')?0:1;ui.balls[k]=+el.value;syncBallSel()}}}
$('hSimG').onchange=e=>{ui.simG=e.target.checked};   // オンラインはいつも同時
syncRule();
function syncBallSel(){$('hB1').value=$('lB1').value=ui.balls[0];$('hB2').value=$('lB2').value=ui.balls[1]}
syncBallSel();
window.NET.ver=VERSION+(BUILD!=='dev'?'-'+BUILD:'');   // オンラインで版をそろえる(違う版の人は部屋に入れない)
$('verT').textContent=$('verM').textContent=`v${VERSION}`+(BUILD!=='dev'?` (${BUILD})`:'');
$('hOffStart').onclick=()=>{if(match)exitMatch();ui.simG=$('hSimG').checked;startMatch(homeN)};
$('hCode').oninput=e=>{e.target.value=e.target.value.replace(/\D/g,'').slice(0,4)};
$('hJoin').onclick=()=>{const name=$('hName').value.trim().slice(0,10),code=$('hCode').value.trim();
  if(!name){$('hMsg').textContent='表示名を入れてください';return}if(!/^\d{4}$/.test(code)){$('hMsg').textContent='部屋コードは4桁の数字です';return}
  try{localStorage.setItem(LSN,name);localStorage.setItem(LSC,code)}catch(e){}
  $('hMsg').textContent='接続中…';$('hJoin').disabled=true;window.NET.join(code,name,netH)};
$('lStart').onclick=()=>{if(lobby&&lobby.host&&lobby.names.length>=2)netStart()};
$('lLeave').onclick=()=>{window.NET.leave();lobby=null;showHome('on');$('hMsg').textContent=''};

/* pointer */
const ray=new THREE.Raycaster(),plane=new THREE.Plane(new THREE.Vector3(0,0,1),-1.2),tmpV=new THREE.Vector3();
function toBoard(e){const r=renderer.domElement.getBoundingClientRect();ray.setFromCamera(new THREE.Vector2((e.clientX-r.left)/r.width*2-1,-(e.clientY-r.top)/r.height*2+1),camera);if(!ray.ray.intersectPlane(plane,tmpV))return null;return{x:tmpV.x*10+270,y:420-tmpV.y*10}}
// 指した所にある線・ギミック(消す・耐久の表示用)。線は区切りの番号も返す
function pieceAt(q){let best=null,bd=6;for(const p of world.pieces){if(isHid(p)&&!p.st.seen&&!sees(p))continue;if(isLine(p)){for(let i=0;i<p.hp.length;i++){if(p.hp[i]<=0)continue;const a=p.pts[i],b=p.pts[i+1],d=ptSeg(q.x,q.y,a[0],a[1],b[0],b[1])-LR;if(d<bd){bd=d;best={p,i}}}}else for(const k of fpOf(p)){const d=ptSeg(q.x,q.y,k[0],k[1],k[2],k[3])-k[4];if(d<bd){bd=d;best={p,i:null}}}}return best}
/* トンネルはインクの線のように一筆でなぞって引く:押した所が入口、離した所が出口。向き・形は自由で、長さ(tunInk)だけ決まっている。
   なぞっている道は ui.tdrag(線と同じ 12px ごとの点)、引き終えた道は ui.tpath。マウスは離すと置く。スマホは離したあと「ここに置く」で確定(なぞり直してもよい) */
const tpKey=()=>ui.tpath&&ui.tpath.length?ui.tpath.length+':'+ui.tpath[ui.tpath.length-1].join('/'):'';
const rpt=q=>[Math.round(Math.max(-200,Math.min(W+200,q.x))),Math.round(Math.max(GY0-40,Math.min(GYB+40,q.y)))];
// 置こうとしているもの c={k:種類,a:向き,ca:大砲の向き,x,y,p:トンネルの道}から候補を作る(自分のプレビューと、オンラインで相手の位置を見せるのに使う)
function candOf(w,c,owner){
  const g=GIM[c.k];if(g.path){if(!(Array.isArray(c.p)&&c.p.length>1))return makePiece(w,c.k,c.a,c.x,c.y,owner,null);const ex=g.intent(c);return makePiece(w,c.k,0,ex.pts[0][0],ex.pts[0][1],owner,ex)}   // なぞって置くもの:道の始まりが置く位置
  return makePiece(w,c.k,c.a,c.x,c.y,owner,g.intent?g.intent(c):null);
}
const pathOf=t=>GIM[t]&&GIM[t].path||null,isPathTool=()=>!!pathOf(ui.tool);
const pathCand=pts=>candOf({nextId:-1},{k:ui.tool,a:ui.ang,ca:ui.canV,x:pts[0][0],y:pts[0][1],p:pts},ui.owner);   // なぞっている道で置いたときの候補(確かめるだけなので盤面の ID の番号は使わない。使うと玉の ID がずれて同期ずれになる)   // なぞって置くギミック(トンネル)
const curIntent=(x,y)=>({k:ui.tool,a:ui.ang,ca:ui.canV,x,y,p:isPathTool()&&ui.tpath&&ui.tpath.length>1?ui.tpath.map(q=>[q[0],q[1]]):null});
function candidate(x,y){return candOf({nextId:-1},curIntent(x,y),ui.owner)}
function checkAt(x,y){const key=[ui.ver,ui.tool,ui.ang,ui.canV,x,y,tpKey()].join(',');if(vcache.key!==key){vcache.key=key;
  vcache.msg=validate(world,candidate(x,y),isPathTool()&&!(ui.tpath&&ui.tpath.length>1))}return vcache.msg}
function cancelPend(){if(!ui.pend&&!ui.tpath&&!ui.tdrag)return;ui.pend=null;ui.tpath=null;ui.tdrag=null;vcache.key='';previewKey='';setHint('')}
function tryPlace(x,y){if(live){setStatus('玉が落ち終わるまで置けません',true);return}if(match&&!myTurn()){setStatus(match.wait?'送信中です':simPh()?'置き場所は決定済みです。公開を待っています':'相手の番です',true);return}if(!GIM[ui.tool])return;const msg=checkAt(x,y);if(msg){setStatus('置けません:'+msg,true);return}
  if(isPathTool()&&!(ui.tpath&&ui.tpath.length>1)){setStatus(pathOf(ui.tool).short,true);return}
  const cd=candidate(x,y);
  if(match){ui.pend=null;ui.tpath=null;setHint('');ui.touchPrev=null;act({k:'place',by:ui.owner,tk:turnKey(),p:[cd.kind,cd.a,cd.x,cd.y,cd.st]});return}
  pushUndo();addPiece(world,cd);ui.pend=null;ui.tpath=null;setHint('');ui.touchPrev=null;changed();SFX.play('place',{x})}
const placing=()=>(ui.tool==='pen'||!!GIM[ui.tool])&&(!match||myTurn());
/* 線を引く:押してからなぞった跡を SEGL ごとの点にする。試合では1回に引ける長さ(インク)まで。ラボではなぞり終えたらすぐ置く */
const strokeLim=()=>match?Math.max(0,RS.ink-draftLen()):STROKE_MAX;
function startStroke(q){const[x,y]=clampPt(q.x,q.y);ui.stroke=strokeNew(x,y);ui.stroke.full=false;ui.stroke.bad='';draftKey='';
  Object.assign(inkSt,{x,y,t:performance.now(),acc:0});inkAt(x,y,PC[ui.owner],true);SFX.play('penDown',{x})}
function moveStroke(q){const s=ui.stroke;if(s.stop)return;const[x,y]=clampPt(q.x,q.y),n=s.pts.length;
  if(strokeAdd(s,x,y,strokeLim())&&!s.full){s.full=true;setStatus(match?'インクがなくなりました':'1本の線はここまでです',true)}
  if(s.pts.length!==n){s.bad=s.pts.length>1?validate(world,makeLine({nextId:-1},s.pts,ui.owner)):'';
    if(s.bad&&n>1&&stopAt(s,n,pts=>validate(world,makeLine({nextId:-1},pts,ui.owner))))s.bad='';draftKey=''}
  if(!s.stop&&!s.full)inkTrail(x,y,s.bad?'#9aa0b5':PC[ui.owner])}   // インクのしみと紙のこすれる音(描画だけ。置けない所は灰色)
/* なぞっている途中で置けなくなったら(ほかのギミックに重なる・ゴールを塞ぐなど)、置ける最後の点で止める。n は今回の動きの前の点の数(そこまでは置けた)。
   止めたら true(そのあとは伸ばさない)。最初の区切りから置けないときは止めない(灰色のまま) */
const gimHit=c=>world.pieces.some(p=>!isLine(p)&&blocks(c,p));   // ギミックどうしの重なり
function stopAt(s,n,err){let k=s.pts.length;while(k>n&&err(s.pts.slice(0,k)))k--;if(k===s.pts.length)return false;if(k<2&&err(s.pts.slice(0,Math.max(k,2))))return false;
  s.pts.length=k;s.len=lenOf(s.pts);const z=s.pts[k-1];s.fx=z[0];s.fy=z[1];s.stop=true;return true}
function endStroke(q){const s=ui.stroke;ui.stroke=null;draftKey='';if(!s)return;SFX.rub(0);SFX.play('penUp',{x:s.fx});if(q&&!s.stop){const[x,y]=clampPt(q.x,q.y),n=s.pts.length;strokeEnd(s,x,y,strokeLim());if(s.pts.length>n&&n>1&&validate(world,makeLine({nextId:-1},s.pts,ui.owner)))s.pts.length=n}   // 離した所の最後の点で置けなくなるなら、その点は足さない
  if(s.pts.length<2)return;const p=makeLine({nextId:-1},s.pts,ui.owner),m=validate(world,p);if(m){setStatus('引けません:'+m,true);return}
  if(match){if(!penPh()||!myTurn())return;ui.draft.push(p.pts);SFX.play('place',{x:p.pts[0][0]});refreshUI();return}
  pushUndo();addPiece(world,makeLine(null,p.pts,ui.owner));changed();SFX.play('place',{x:p.pts[0][0]})}
function setTouchPrev(x,y){ui.touchPrev={x,y}}
renderer.domElement.addEventListener('pointerdown',e=>{if(tut&&!live)stopTut();if(!placing()||live)return;const q=toBoard(e);if(!q)return;
  if(ui.tool==='pen'){if(e.pointerType==='mouse'&&e.button!==0)return;if(q.y<GY0-40||q.y>GYB+40)return;startStroke(q);try{renderer.domElement.setPointerCapture(e.pointerId)}catch(err){}return}
  if(isPathTool()){if(e.pointerType==='mouse'&&e.button!==0)return;if(q.y<GY0-30||q.y>GYB+30)return;const c=clampPt(q.x,q.y),x=Math.round(c[0]),y=Math.round(c[1]),m=validate(world,makePiece({nextId:-1},ui.tool,0,x,y,ui.owner),true);
    if(m){setStatus('置けません:'+m,true);return}ui.tdrag=strokeNew(x,y);ui.tdrag.full=false;ui.tpath=ui.tdrag.pts;ui.touchPrev=null;ui.hover=q;vcache.key='';previewKey='';setHint(pathOf(ui.tool).start);
    try{renderer.domElement.setPointerCapture(e.pointerId)}catch(err){}refreshUI();return}
  if(e.pointerType==='mouse')return;
  ui.drag={sx:q.x,sy:q.y,bx:ui.touchPrev?ui.touchPrev.x:q.x,by:ui.touchPrev?ui.touchPrev.y:q.y,moved:false,had:!!ui.touchPrev};
  if(!ui.touchPrev){setTouchPrev(q.x,q.y);refreshUI()}try{renderer.domElement.setPointerCapture(e.pointerId)}catch(err){}});
/* なぞって置くギミック(トンネル)のなぞり終わり。q は最後の位置(なければここまでの道で終える)。
   マウスはそのまま置く行動を送り、指は仮置きにして「ここに置く」を待つ(どちらも盤面は書き換えず、行動か下書きで送る) */
function endTdrag(q,mouse){const st=ui.tdrag;ui.tdrag=null;const pg=pathOf(ui.tool)||{ink:()=>0,min:0,short:''};if(q&&!st.stop){const[x,y]=clampPt(q.x,q.y),n=st.pts.length;strokeEnd(st,x,y,pg.ink());if(st.pts.length>n&&n>1&&validate(world,pathCand(st.pts),true))st.pts.length=n}ui.tpath=st.pts;setHint('');
  if(st.len<pg.min){cancelPend();refreshUI();setStatus(pg.short,true);return}
  const z=st.pts[st.pts.length-1],m=checkAt(z[0],z[1]);
  if(mouse&&m){cancelPend();refreshUI();setStatus('置けません:'+m,true);return}
  setTouchPrev(z[0],z[1]);refreshUI();setStatus(m?'置けません:'+m:'「ここに置く」で置く(なぞり直してもOK)',!!m)}   // マウスでも指でも、仮置きにして決定ボタンで置く
/* 線・トンネルをなぞっている途中で、指が画面の下の端まで来たら、そこで引き終える(盤面の端ぎりぎりの点まで)。
   画面の外へ出ると指の情報が途切れて(pointercancel)、引いた分が消えてしまうため */
const EDGE_PX=6;
function edgeEnd(e){if(!(ui.stroke||ui.tdrag)||e.clientY<innerHeight-EDGE_PX)return false;const q=toBoard(e);
  if(ui.stroke){if(q)moveStroke(q);endStroke(q)}else endTdrag(q,e.pointerType==='mouse');return true}
renderer.domElement.addEventListener('pointermove',e=>{if(edgeEnd(e))return;const q=toBoard(e);
  if(ui.stroke){if(q)moveStroke(q);return}
  if(ui.tdrag){if(q&&!ui.tdrag.stop){const[x,y]=clampPt(q.x,q.y);const pg=pathOf(ui.tool),td=ui.tdrag,n=td.pts.length;if(pg&&strokeAdd(td,x,y,pg.ink())&&!td.full){td.full=true;setStatus(pg.full(pg.ink()),true)}
    if(td.pts.length!==n&&n>=1)stopAt(td,Math.max(n,2),pts=>pts.length>1&&gimHit(pathCand(pts)));   // ほかのギミックに重なる直前で止める(線との重なりやはみ出しでは止めず、そのまま伸ばせる)
    ui.tpath=td.pts;ui.hover=q}return}
  if(e.pointerType==='mouse'){ui.hover=q;if(!(isPathTool()&&ui.tpath&&ui.tpath.length>1))ui.touchPrev=null;return}   // なぞって置くギミックの仮置き中は、マウスを動かしても消さない
  const d=ui.drag;if(!d||!q)return;const dx=q.x-d.sx,dy=q.y-d.sy;if(!d.moved&&dx*dx+dy*dy<64)return;d.moved=true;
  const x=Math.max(2,Math.min(W-2,d.bx+dx)),y=Math.max(GY0-30,Math.min(GYB+30,d.by+dy));const old=ui.touchPrev;setTouchPrev(x,y);
  if(!old||Math.round(old.x)!==Math.round(x)||Math.round(old.y)!==Math.round(y)){const m=checkAt(Math.round(x),Math.round(y));setStatus(m?'置けません:'+m:'「ここに置く」で確定',!!m);refreshUI()}});
renderer.domElement.addEventListener('pointerleave',()=>{ui.hover=null});
renderer.domElement.addEventListener('pointercancel',e=>{if(ui.stroke)endStroke(null);if(ui.tdrag)endTdrag(null,e.pointerType==='mouse');ui.drag=null});   // 画面の外へ出たなどで途切れたら、そこまでで引き終える
renderer.domElement.addEventListener('pointerup',e=>{const q=toBoard(e);
  if(ui.stroke){endStroke(q);return}
  if(ui.tdrag){endTdrag(q,e.pointerType==='mouse');return}
  if(!q)return;
  if(ui.stamp&&canStamp()){placeStamp(q);return}
  if(ui.tool==='erase'){if(live)return;const h=pieceAt(q);if(h){pushUndo();world.pieces=world.pieces.filter(z=>z!==h.p);changed();SFX.play('erase',{x:q.x})}return}
  if(!placing()||ui.tool==='pen')return;
  if(q.y<GY0-30||q.y>GYB+30)return;const[x,y]=rpt(q);
  if(e.pointerType==='mouse')return tryPlace(x,y);
  const d=ui.drag;ui.drag=null;if(d&&d.moved)return;
  if(d&&d.had){setTouchPrev(q.x,q.y)}
  refreshUI();const tp=ui.touchPrev;const m=checkAt(Math.round(tp.x),Math.round(tp.y));setStatus(m?'置けません:'+m:'ドラッグで位置調整、「ここに置く」で確定',!!m)});
let wheelAcc=0;
renderer.domElement.addEventListener('wheel',e=>{if(!placing()||!GIM[ui.tool])return;e.preventDefault();
  wheelAcc+=e.deltaY;while(Math.abs(wheelAcc)>=25){const d=Math.sign(wheelAcc);wheelAcc-=d*25;rotate(d,1)}},{passive:false});   // ホイール1目盛り(約100)で12°
addEventListener('keydown',e=>{if(e.target.closest('input,textarea'))return;const k=e.key;
  if((e.ctrlKey||e.metaKey)&&k.toLowerCase()==='z'){e.preventDefault();(e.shiftKey?$('redo'):$('undo')).onclick();return}
  if(k==='r'||k==='R')rotate(1);else if(k==='e'||k==='E')rotate(-1);
  else if(k===' '){e.preventDefault();shoot()}
  else if(k==='Enter'&&penPh()){e.preventDefault();commitDraft()}
  else if(ui.mode==='pick'&&(k==='ArrowLeft'||k==='ArrowRight')){ui.pos=Math.max(0,Math.min(32,ui.pos+(k==='ArrowLeft'?-1:1)));refreshUI();drawBulk()}
  else if(ui.mode==='pick'&&(k==='ArrowUp'||k==='ArrowDown')){e.preventDefault();ui.dir=-ui.dir;refreshUI();drawBulk()}
  else if(k==='v'||k==='V')setView(ui.view==='flat'?'persp':'flat');
  else if(k==='Escape'){if(sheetOpen)openSheet(null);else if(ui.pend||ui.tpath){cancelPend();refreshUI()}else if(!inMatch())pickTool('aim')}});

function updatePreview(){
  const tz=isPathTool()&&ui.tpath&&ui.tpath.length>1?ui.tpath[ui.tpath.length-1]:null,q=tz?{x:tz[0],y:tz[1]}:ui.touchPrev?{x:ui.touchPrev.x,y:ui.touchPrev.y}:ui.hover;
  if(!placing()||!GIM[ui.tool]||!q||q.y<GY0-30||q.y>GYB+30||live){if(previewObj){scene.remove(previewObj.g);previewObj=null;previewKey=''}return}
  const[x,y]=rpt(q),msg=checkAt(x,y),key=[ui.tool,ui.ang,ui.canV,x,y,ui.owner,tpKey(),!!msg].join(',');
  if(key===previewKey)return;previewKey=key;if(previewObj)scene.remove(previewObj.g);
  const cd=candidate(x,y);previewObj=buildPiece(cd,msg?'#6e7391':PC[ui.owner]); // 置けないときは灰色(赤は赤チームの色と紛らわしいので使わない)
  previewObj.upd();previewObj.g.position.z+=.05;addAim(previewObj,cd);onTop(previewObj.g);
  scene.add(previewObj.g);
  if(!ui.touchPrev)setStatus(msg?msg:'ここに置けます',!!msg,true);
}
/* 引いている途中の線と、確定前の下書きの線を半透明で見せる(引けない所にかかった線は灰色) */
let draftObj=null,draftKey='';
/* 確定前の線は、盤面にペンで描いたように平らに見せる(影なし・浮かせない)。確定すると立体の線になって浮き上がる。
   区切りごとの丸い棒(カプセル)の形を盤面のすぐ上に並べ、1つの形にまとめて描く */
function inkShapes(pts){const r=LR/10,out=[];
  for(let i=1;i<pts.length;i++){const ax=X(pts[i-1][0]),ay=Y(pts[i-1][1]),bx=X(pts[i][0]),by=Y(pts[i][1]),an=Math.atan2(by-ay,bx-ax),nx=-Math.sin(an)*r,ny=Math.cos(an)*r,sh=new THREE.Shape();
    sh.moveTo(ax+nx,ay+ny);sh.lineTo(bx+nx,by+ny);sh.absarc(bx,by,r,an+Math.PI/2,an-Math.PI/2,true);sh.lineTo(ax-nx,ay-ny);sh.absarc(ax,ay,r,an-Math.PI/2,an-Math.PI*1.5,true);out.push(sh)}
  return out}
function lineGhost(list,owner,badLast){const g=new THREE.Group();
  list.forEach((pts,i)=>{if(pts.length<2)return;const col=badLast&&i===list.length-1?'#6e7391':PC[owner];
    const m=new THREE.Mesh(new THREE.ShapeGeometry(inkShapes(pts),3),new THREE.MeshBasicMaterial({color:col,side:THREE.DoubleSide,transparent:true,opacity:.92,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2}));
    m.position.z=.02;m.castShadow=m.receiveShadow=false;g.add(m)});
  g.traverse(o=>{o.renderOrder=3});return g}
function showDraft(){
  const s=ui.stroke,k=ui.draft.length+'|'+(s?s.pts.length+'|'+!!s.bad:'-')+'|'+ui.owner+'|'+ui.ver+'|'+(cpuShow?cpuShow.reduce((n,p)=>n+p.length,0):'');
  if(k===draftKey)return;draftKey=k;if(draftObj){scene.remove(draftObj);draftObj.traverse(o=>{if(o.geometry)o.geometry.dispose();if(o.material)o.material.dispose()});draftObj=null}
  const list=ui.draft.slice();if(s)list.push(s.pts);if(cpuShow)list.push(...cpuShow.filter(p=>p.length>1));if(!list.length)return;
  draftObj=lineGhost(list,ui.owner,!!(s&&s.bad));scene.add(draftObj);
}
// 大砲は撃つ向きを矢印で見せる
function addAim(obj,cd){const g=GIM[cd.kind];if(g&&g.aimView)g.aimView(obj,cd)}
/* オンライン:手番の人が置こうとしている位置(線の手番では引いている線)を0.5秒ごとに送り、ほかの人の画面にその人の色の半透明で出す(描画だけで、試合の状態には関わらない) */
let curSentT=0,curSent='',remoteObj=null,remoteKey='';
function sendCursor(now){
  if(!match||!match.net||!myTurn()||simPh()||now<curSentT)return;curSentT=now+500;
  const q=ui.touchPrev?{x:ui.touchPrev.x,y:ui.touchPrev.y}:ui.hover;let c=null;
  if(penPh()){const L=ui.draft.slice();if(ui.stroke&&ui.stroke.pts.length>1)L.push(ui.stroke.pts.slice());if(L.length)c={k:'line',L,tk:turnKey()}}
  else if(placing()&&GIM[ui.tool]&&q&&q.y>=GY0-30&&q.y<=GYB+30){const[x,y]=rpt(q);c=curIntent(x,y);c.tk=turnKey()}
  const k=JSON.stringify(c);if(k===curSent)return;curSent=k;window.NET.cursor(c);
}
/* 同時配置で自分が決めた置き場所を、公開まで半透明で見せる(オンラインのみ。1台のときは秘密にする) */
let planObj=null,planKey='';
function showPlan(){
  const a=match&&match.net&&simPh()&&match.plans?match.plans[match.me]:null,key=a?JSON.stringify(a):'';if(key===planKey)return;planKey=key;
  if(planObj){scene.remove(planObj.g);planObj=null}if(!a)return;
  try{const cd=makePiece({nextId:-1},a[0],a[1],a[2],a[3],match.me,a[4]);planObj=buildPiece(cd,PC[match.me]);planObj.upd();planObj.g.position.z+=.04;addAim(planObj,cd);scene.add(planObj.g)}catch(e){planObj=null}
}
/* 公開の演出:被って置けなかった置き場所を灰色で少しだけ見せる */
function revealFx(clash,ng,redo){const bad=clash.concat(ng);
  if(clash.length&&redo){notice(clash.map(q=>pname(q.s)).join('・')+':置き場所が被った!赤い所と被ったギミックを避けて置き直し');SFX.play('timeup')}
  else if(bad.length){notice(bad.map(q=>pname(q.s)).join('・')+':置き場所が被って配置なし');SFX.play('timeup')}else notice('ギミックを一斉に公開!');
  for(const q of bad){try{const o=buildPiece(q.p,'#6e7391');o.upd();o.g.position.z+=.06;onTop(o.g);scene.add(o.g);setTimeout(()=>scene.remove(o.g),2600)}catch(e){}}
}
function showRemote(){
  const rc=match&&match.net&&inMatch()&&!myTurn()&&!simPh()&&match.rc,ok=rc&&rc.c&&rc.c.tk===turnKey()&&rc.i===curPlayer()&&!live;
  const key=ok?JSON.stringify(rc.c):'';if(key===remoteKey)return;remoteKey=key;
  if(remoteObj){scene.remove(remoteObj.g);remoteObj=null}if(!ok)return;
  try{if(rc.c.k==='line'){if(!Array.isArray(rc.c.L))return;const L=rc.c.L.filter(s=>Array.isArray(s)&&s.length>1&&s.length<400).slice(0,40).map(s=>s.map(q=>[+q[0]||0,+q[1]||0]));remoteObj={g:lineGhost(L,rc.i,false)};scene.add(remoteObj.g);return}
    if(!GIM[rc.c.k])return;const cd=candOf({nextId:-1},rc.c,rc.i);remoteObj=buildPiece(cd,PC[rc.i]);remoteObj.upd();remoteObj.g.position.z+=.05;addAim(remoteObj,cd);onTop(remoteObj.g);scene.add(remoteObj.g)}catch(e){remoteObj=null}
}
let hoverInfoT=0;
function hoverInfo(){if(placing()||live||!ui.hover||performance.now()<hoverInfoT)return;hoverInfoT=performance.now()+120;const h=pieceAt(ui.hover);if(!h)return;const p=h.p;setStatus(isLine(p)?`線(${PN[p.owner]}) 耐久 ${p.hp[h.i]}/${RS.lineHp}`:`${nameOf(p.kind)}(${p.owner>=0?PN[p.owner]:'ステージ'}) 耐久 ${noHurt(p)?'無限':p.hp+'/'+hpMax(p.kind)}`,false,true)}
/* スタンプ:自分が置く番でない間(相手の番・落下中・試合後)、盤面をタップした所に絵文字を貼る。オンラインでは全員に見える。描画だけ */
const stamps=[];const onTop=g=>g.traverse(o=>{o.renderOrder=10}); // 予測の表示はスタンプより手前
let stampT=0;
const canStamp=()=>!!match&&!match.lost&&!myTurn();
// 絵文字だけを描き、貼った人の色を後ろにぼかして光らせる(白い丸はなし)
function stampTex(e,col){const c=document.createElement('canvas');c.width=c.height=128;const g=c.getContext('2d');
  g.font='84px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';g.textAlign='center';g.textBaseline='middle';g.shadowColor=col;g.shadowBlur=16;g.fillText(e,64,70);g.shadowBlur=0;g.fillText(e,64,70);const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;return t}
function showStamp(st,who){
  if(!st||!STAMPS.includes(st.e)||!(st.x>=-800&&st.x<=W+800&&st.y>=-600&&st.y<=H+600))return; // 盤面の外にも貼れる
  const sp=new THREE.Sprite(new THREE.SpriteMaterial({map:stampTex(st.e,who>=0?PC[who]:'#ffd23f'),transparent:true,depthTest:false,depthWrite:false}));sp.renderOrder=5; // 盤面やブロックの上、置こうとしているブロックの予測(onTop)の下
  sp.position.set(X(st.x),Y(st.y),7);sp.scale.setScalar(.01);scene.add(sp);stamps.push({sp,t:0});if(stamps.length>24){const o=stamps.shift();scene.remove(o.sp)}
  SFX.play('stamp',{x:st.x});
}
function runStamps(dt){for(let i=stamps.length-1;i>=0;i--){const o=stamps[i];o.t+=dt;const t=o.t;
  const k=t<.18?t/.18*1.25:t<.3?1.25-(t-.18)/.12*.25:1;o.sp.scale.setScalar(Math.max(.01,k*8.5));o.sp.position.z=7+t*.8;
  o.sp.material.opacity=t<3?1:Math.max(0,1-(t-3)/.8);if(t>3.8){scene.remove(o.sp);o.sp.material.map.dispose();o.sp.material.dispose();stamps.splice(i,1)}}}
function placeStamp(q){
  const now=performance.now();if(now<stampT)return;stampT=now+600;
  const st={x:Math.round(q.x),y:Math.round(q.y),e:ui.stamp};const me=match.net?match.me:-1;showStamp(st,me);if(match.net)window.NET.stamp(st);
}
function renderStampUI(){const on=!!match&&!match.lost;$('stampB').hidden=!on;if(!on){$('stampPal').hidden=true;ui.stamp=null}
  $('stampB').textContent=ui.stamp||'😀';$('stampB').classList.toggle('y',!!ui.stamp||!$('stampPal').hidden);$('stampPal').querySelectorAll('button').forEach(b=>b.classList.toggle('on',b.textContent===ui.stamp))}

/* layout & menus */
function fitPts(){const e=EXW()/10,a=[];for(const sx of[-1,1])for(const y of[-46,46])for(const z of[0,3.6])a.push(new THREE.Vector3(sx*(31+(y<0?e:0)),y,z));return a}
function fit(){const r=view.getBoundingClientRect(),w=r.width,h=r.height;if(!w||!h)return;renderer.setSize(w,h,false);
  const narrow=w<=700,sh=$('win'),open=!sh.hidden,bot=$('bottom').offsetHeight+4;
  document.documentElement.style.setProperty('--bot',bot+'px');
  const tp=$('top'),top=Math.max(narrow&&!document.body.classList.contains('rec')?54:8,tp.offsetHeight?tp.offsetHeight+18:8),right=open&&!narrow?sh.offsetWidth+24:0,ax0=10,ax1=w-right-10,ay0=top,ay1=h-bot,aw=Math.max(160,ax1-ax0),ah=Math.max(120,ay1-ay0),tx=(ax0+ax1)/2,ty=(ay0+ay1)/2;
  if(ui.view==='flat'){camera=orthoCam;const s=Math.min(aw/(62+EXW()/5),ah/92),hw=w/2/s,hh=h/2/s;Object.assign(orthoCam,{left:-hw,right:hw,top:hh,bottom:-hh});orthoCam.position.set(0,0,400);orthoCam.lookAt(0,0,0);orthoCam.setViewOffset(w,h,w/2-tx,h/2-ty,w,h);orthoCam.updateProjectionMatrix();return}
  camera=perspCam;perspCam.aspect=w/h;perspCam.clearViewOffset();
  const el=-22*Math.PI/180;let d=160,bb=null;
  for(let k=0;k<7;k++){perspCam.position.set(0,Math.sin(el)*d,Math.cos(el)*d);perspCam.lookAt(0,2,0);perspCam.updateProjectionMatrix();perspCam.updateMatrixWorld();
    let x0=1e9,x1=-1e9,y0=1e9,y1=-1e9;for(const p of fitPts()){const v=p.clone().project(perspCam);const px=(v.x+1)/2*w,py=(1-v.y)/2*h;x0=Math.min(x0,px);x1=Math.max(x1,px);y0=Math.min(y0,py);y1=Math.max(y1,py)}
    bb=[x0,x1,y0,y1];if(k<6)d*=Math.max((x1-x0)/aw,(y1-y0)/ah)}
  perspCam.setViewOffset(w,h,(bb[0]+bb[1])/2-tx,(bb[2]+bb[3])/2-ty,w,h);perspCam.updateProjectionMatrix()}
function setView(v){ui.view=v;try{localStorage.setItem('tamatori-blocklab-view',v)}catch(e){}on2('#viewSeg button',x=>x===v);fit()}
$('ffOn').checked=ffOn;$('ffOn').onchange=e=>{ffOn=e.target.checked;try{localStorage.setItem(FF_KEY,ffOn?'1':'0')}catch(err){}};
$('juiceOn').checked=juice;$('juiceOn').onchange=e=>{juice=e.target.checked;try{localStorage.setItem(JUICE_KEY,juice?'1':'0')}catch(err){}};
$('sndOn').checked=SFX.on;$('sndOn').onchange=e=>{SFX.setOn(e.target.checked);if(e.target.checked)SFX.play('place')};
$('viewSeg').onclick=e=>{const v=e.target.dataset.v;if(v)setView(v)};
// ダブルタップ・ピンチでの拡大を防ぐ(iOS Safari は user-scalable=no を無視するため)
for(const ev of['dblclick','gesturestart'])document.addEventListener(ev,e=>e.preventDefault(),{passive:false});
let sheetOpen=null;
function openSheet(s){sheetOpen=s;if(s==='dex')$('mDex').innerHTML=dexHTML();if(s==='log'){renderLog();const b=document.querySelector('#wtabs [data-s="log"]');if(b)b.classList.remove('alert')}$('win').hidden=!sheetOpen;if(s)ui.winTab=s;document.querySelectorAll('.winBody>[data-s]').forEach(el=>el.hidden=el.dataset.s!==sheetOpen);document.querySelectorAll('#wtabs button').forEach(b=>b.classList.toggle('on',b.dataset.s===sheetOpen));$('menuB').classList.toggle('y',!!sheetOpen);fit();if(sheetOpen==='bulk')drawBulk()}
$('menuB').onclick=()=>openSheet(sheetOpen?null:ui.winTab);
// ログのコピー(版と端末の情報をつけて。知らせてもらう用)と消去
$('logCopy').onclick=()=>{const t=`らくがきボール ${VERSION}-${BUILD} / ${navigator.userAgent}\n`+msgLog.map(e=>`${e.t} [${e.k}] ${e.m}`).join('\n');
  const done=()=>notice('ログをコピーしました'),alt=()=>{const ta=document.createElement('textarea');ta.value=t;document.body.appendChild(ta);ta.select();try{document.execCommand('copy');done()}catch(e){}ta.remove()};
  if(navigator.clipboard&&navigator.clipboard.writeText)navigator.clipboard.writeText(t).then(done,alt);else alt()};
$('logClear').onclick=()=>{msgLog.length=0;renderLog()};$('winClose').onclick=()=>openSheet(null);
$('wtabs').addEventListener('click',e=>{const b=e.target.closest('button');if(b)openSheet(b.dataset.s)});
new ResizeObserver(fit).observe(view);new ResizeObserver(fit).observe($('bottom'));new ResizeObserver(fit).observe($('banner'));


/* main loop */
let last=performance.now(),chipT=0;
const LIVE_MAX=240,LIVE_FX=8;
/* 最後の1個のスローモーション(描画だけ。再生の速さを変えるだけで結果は変わらない):
   試合の落下で、もう落とす玉がなく、残りの玉が1個だけで、それがゴールの近くまで下りてきたら、再生を SLOW_R 倍に落とし、玉のまわり以外を暗くする */
const SLOW_R=.35,slow={k:0,hold:0,shown:false};
function slowWant(){if(!live||!match||!match.dropping||live.q.length||world.balls.length!==1)return null;const b=world.balls[0];
  if(b.dead||b.held||b.tun||b.vy<=0||b.y<GOALY-70||b.y>GOALY+10)return null;for(const p of world.pieces){const g=GIM[p.kind];if(g&&g.busy&&g.busy(p))return null}return b}
function runSlow(raw){const b=slowWant();if(b){if(slow.hold<=0&&slow.k<.05)SFX.play('slow',{x:b.x});slow.hold=.1}else slow.hold-=raw;const tg=slow.hold>0?1:0;slow.k+=(tg-slow.k)*Math.min(1,raw*(tg?10:9));if(slow.k<.005)slow.k=0;
  const el=$('slowfx'),on=slow.k>.02;if(on!==slow.shown){slow.shown=on;el.hidden=!on}if(!on)return;el.style.opacity=String(Math.min(1,slow.k*1.2));
  if(b){const o=ballObjs.get(b.id);const v=(o&&o.m?o.m.position.clone():new THREE.Vector3(X(b.x),Y(b.y),DEP)).project(camera),r=view.getBoundingClientRect();el.style.setProperty('--x',((v.x+1)/2*r.width)+'px');el.style.setProperty('--y',((1-v.y)/2*r.height)+'px')}}
function frame(t){
  requestAnimationFrame(frame);   // 先に次を予約し、途中で例外が出ても描画が止まらないようにする
  const raw=Math.max(0,(t-last)/1000),dt=Math.min(.05,raw);last=t;
  /* 玉は経過時間で進める(1ティック=1/60秒×速度)。描画の回数(モニターの Hz や処理の重さ)では再生の長さが変わらない。
     重くて遅れた分・ウィンドウが隠れて止まっていた分は、1回の描画で最大 LIVE_MAX ティックずつ追いつく(追いつき中は演出を省く) */
  if(live){let rt=Math.min(120,raw);hs.cool-=raw;runSlow(raw);
    if(hs.stop>0){const u=Math.min(hs.stop,rt);hs.stop-=u;rt-=u}else if(hs.debt>0){const ex=Math.min(hs.debt,rt*HS.repay);hs.debt-=ex;rt+=ex}   /* 止めた分は1.5倍速で取り返す */
    const nb=world.balls.length;if(nb!==live.nb){live.nb=nb;live.still=0}else live.still=(live.still||0)+raw;
    live.ff=ffOn&&ui.speed>0&&slow.k<.01?ffMul(live.still):1;
    live.acc=(live.acc||0)+rt*60*(ui.speed||1)*live.ff*(1-slow.k*(1-SLOW_R));/* スローモーション中は再生をゆっくりにする(結果は変わらない) */const n=Math.min(LIVE_MAX,Math.floor(live.acc)),fx=n<=LIVE_FX;
    for(let i=0;i<n&&liveBusy();i++){live.acc--;liveTick();consumeEvents(fx);if(world.done.length)settleDone()}
    if(!liveBusy())endAll();else if(t>chipT){chipT=t+150;syncScores()}}
  else{hs.stop=hs.debt=0;runSlow(raw)}
  {const f=live&&live.ff>1?live.ff:1,el=$('ffb'),h=f>1?'⏩ 早送り ×'+f:'';if(el.textContent!==h){el.textContent=h;el.hidden=!h}}   // 早送り中の印
  if(ui.mode==='timing'){ui.swAcc+=dt*60;let moved=false;while(ui.swAcc>=ui.sweepT){ui.swAcc-=ui.sweepT;ui.swStep+=ui.swDir;if(ui.swStep>32){ui.swStep=31;ui.swDir=-1}else if(ui.swStep<0){ui.swStep=1;ui.swDir=1}moved=true}if(moved&&sheetOpen==='bulk')drawBulk()}
  if(boardFlare!==RS.flare+'|'+RS.sideG){rebuildBoard();fit()}
  if(match){pumpActs();turnTimer();cpuStep(t)}
  syncPieces();syncBalls();
  for(const p of world.pieces)if(p._f>0)p._f=Math.max(0,p._f-dt*5);
  runTut();runLnc(dt);launcher.visible=!match&&!world.lnc&&!tut;const[st,dr]=curAim();launcher.position.set(X(30+15*st),Y(RAILY),0);const ar=launcher.userData.ar;ar.position.x=dr>0?1.9:-1.9;ar.rotation.z=dr>0?-Math.PI/2:Math.PI/2;
  updatePreview();showDraft();syncInk();sendCursor(t);showRemote();showPlan();runStamps(dt);hoverInfo();showGuide();runFx(dt);runFire(dt);runPfx(dt);syncGoals(dt);
  let sx=0,sy=0;if(shake.a>.01){shake.t+=dt;const r=.85+Math.random()*.3;sy=Math.sin(shake.t*78)*shake.a*r;sx=shake.big?Math.sin(shake.t*61+1.3)*shake.a*.8*r:0;shake.a*=Math.exp(-dt*(shake.big?8:12));if(shake.a<=.01)shake.big=false}
  camera.position.x+=sx;camera.position.y+=sy;renderer.render(scene,camera);camera.position.x-=sx;camera.position.y-=sy;
}
function start(d){
  if(d&&d.code){try{const r=decode(d.code);world=r.w;if(r.rs)Object.assign(RS,r.rs)}catch(e){world=sampleBoard(4)}}else{world=newWorld(2);world.lnc=1}   // ラボも初めは首振りの発射口と釘
  buildDividers();drawFace();setView(ui.view);if(!(d&&d.code))showHome('top');refreshUI();drawBulk();
  if(document.fonts&&document.fonts.ready)document.fonts.ready.then(()=>{drawFace();drawBulk()});
  requestAnimationFrame(frame);
}
window.__lab={roundStart,winners:()=>winners(),implodeFx:(x,y)=>implode(x,y,"#7b5cff"),goalX:(N,i)=>goalX(N,i),TUTS,tutWorld,boomFx:(x,y)=>boom(x,y),fireL,lncA,PEGS,exitMatch,syncHash,fullOf,addPiece,put:(w,...ps)=>{for(const p of ps)addPiece(w,p)},inPlay,isCpu,turnKey,turnLim,simApply,useKinds,cpuTi,get goals(){return gslots.map(z=>[z.o,z.shown,z.pile.length,z.spots.length])},setJuice(v){juice=!!v},get world(){return world},set world(v){world=v},get match(){return match},get stamps(){return stamps.length},get ballObjs(){return ballObjs.size},get pieceObjs(){return pieceObjs.size},proj(x,y,z){const v=new THREE.Vector3(X(x),Y(y),z||0).project(camera),r=renderer.domElement.getBoundingClientRect();return[r.left+(v.x+1)/2*r.width,r.top+(1-v.y)/2*r.height]},setView,dropN,hashOf,runShot,tick,addBall,cloneWorld,validate,overlaps,fpOf,sampleBoard,randomInto,newWorld,makePiece,makeLine,strokeOf,lenOf,encode,decode,ui,RS,RS0,shoot,changed,tryPlace,startMatch,matchPass,matchDrop,commitDraft,pickTool,FLOW,applyAct,cpuThinkNow,cpuGen,refire,gOwn,FIRE_V,ffMul,setFF(v){ffOn=!!v},get ff(){return live?live.ff||1:1},get fireN(){return fireP.length},cpuDuel,CPU_LV,CPU_TY,phaseOrder,GIM,lineGhost,sees,curPlayer:()=>curPlayer(),showHome:x=>showHome(x)};
{const q=new URLSearchParams(location.search);if(q.get('rec'))document.body.classList.add('rec');start({});if(q.get('tut'))loadTut(q.get('tut'))}   // ?tut=id でチュートリアル盤面、&rec=1 で録画用(操作を隠す)
