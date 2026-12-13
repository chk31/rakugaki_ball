/* ---------------- ギミックの定義 ----------------
   1つのギミックの中身(当たり判定・動き・置ける条件・見た目・アイコン・CPU)は、ここの1か所にまとめる。
   新しいギミックは GIM に1つ足せば、道具の一覧・配置・試合・オンライン・CPU・盤面コード・ランダム配置に出る。
   main.js より先に読み込む。中の関数は呼ばれたときに main.js の道具(dirOf・S・C・RS・THREE の部品など)を使う。

   シミュレーション側のフック(決定論のルールを守る:四則演算と sqrt/floor/min/max/abs、角度は R120、乱数は rng)
     name            表示名
     desc            説明(アイテム図鑑と、選んだときのカードに出す。1〜2文)
     rot / aim       向きを回せる(ui.ang) / 撃つ向きを決める(ui.canV)
     path            なぞって置く(ui.tpath)。{ink()長さの上限, min 最短, start/short 案内, full(n) 上限の知らせ}
     init(x,y,ex)    状態 st の初期値。ex は行動・盤面コードで送る追加の値(省略可)
     fp(p)           占める場所:カプセル [ax,ay,bx,by,半径] の列(重なり・範囲の判定)
     shapes(p)       当たり判定の形(C/S、{pid} を付ける)。なければ当たらない(通過で反応するものなど)
     grab(w,b,p,cx,cy) 形に触れた玉をつかむなら true(はね返さない)
     hit(w,b,p,s)    形に当たったとき(得点など)。s は当たった形(区切りごとに耐久を持つものは s に印を付けておく)
     hp              最大耐久(なければ100)
     inf             1 なら耐久無限(玉・爆発・火で減らない。α・Ζ)
     hurt(w,p,at)    爆発・火・ドリルなどの範囲のダメージを自分で受ける(at(x,y,太さ)=その点へのダメージ)。ないときは中心で受けて耐久が減る
     broke(w,p)      壊れたとき(耐久が0以下になったティックの終わり、取り除く前)。玉やギミックを足してよい
     pass(w,b,p,sh)  通過の判定(sh はいまの当たり判定)。毎サブステップ、玉ごとに盤面の配置順で呼ぶ。true を返すとそれ以降のギミックは見ない
     tick(w,p)       毎ティックの始め(配置順)
     round(w,p)      ラウンド(玉を落とす段階)の終わり(roundStart。ボタン・カニを元に戻す)
     check(c,part)   置けない理由(なければ '')。part は形がまだそろっていない途中の確認
     ready(p)        置ける形がそろっているか(トンネルの出口など)
     reset(p)        状態を戻す(ラボの「状態リセット」)
     rnd(R,x,y)      ランダム配置での ex(R を呼ぶ回数・順を変えると、同じ種でも盤面が変わる)
   操作・描画側のフック(自由に書いてよい。シミュレーションの状態は書き換えない)
     intent(c)       置く操作 c={k,a,ca,x,y,p} → ex
     view(v)         3D の見た目。v={g,p,add,mat,ghost,base,ol,L,d,rz,cx,cy}(g はこのギミックの3Dのまとまり)(ol は輪郭線の指定。M(geo,mat,ol) に渡す)。毎フレームの更新関数を返す(なければ何もしない)
     aimView(obj,cd) 置く前に向きなどを見せる
     face(c,x0,x1,w,me) / faceKey(w,me) そのギミックを選んでいる間、盤面の絵に描き足す(置けない範囲など)と、描き直すきっかけの値。
                     w は盤面、me は置く人(大域の world・ui を見ずに、渡された物だけを見る)
     icon(c,st)      道具ボタンの絵(SVG の中身)。c は持ち主の色
     hint            自分の手番のひとこと(省略時は「○○:置く場所をタップ」)
     hitFx(p,e)      形に当たったときの音・演出(省略時はふつうの当たり音)
     fx              {出来事の名前:(e)=>演出}。sim が w.ev に積んだ出来事を描画側で受ける
   CPU のフック(省略可)
     cpu.cand(C,x,y,Rn)  候補の {ex, ctl}(ctl は直すときに使う形の元)
     cpu.mut(C,c,Rn,j)   直し方をまるごと決める(トンネル)
     cpu.tweak(n,Rn)     直し方の一つ(大砲の撃つ向き)
   その他
     hidden          置いた人にしか見えない(見えるかどうかは view が sees(p) で決める)。重なりの判定に入らない
     stage           ステージギミック:プレイヤーは置けない(試合の始めに盤面が置く)。持ち主は -1(だれのものでもない)。ラボでは置ける
*/
const GATE_UP=60;                                          // ×3ゲートを置けない範囲の上の線を、盤面の下 gateLow の位置からさらに上げる量(マス2つ=60px)
const gateLim=()=>H*(1-RS.gateLow)-GATE_UP;                 // これより下(y が大きい側)には×3ゲートを置けない
const BUMP_H=12,GATE_H=16,TUN_H=16,CAN_R=15,CAN_HOLD=12,TUN_MIN=40,TUN_MAX=8;
const FAN_R=13,FAN_L=260,FAN_W=44,FAN_A=4200;              // 送風機:本体の半径、風の届く長さ・半幅、風の強さ(px/s²。重力1500よりずっと強い)
const SPLIT_V=160,SPLIT_MAX=120;                           // 分裂ゲート:左右に分ける速さ、盤面の玉の数の上限(これ以上は割れない)
const BH_R=110,BH_A=5600,BH_DRAG=.985,BH_CORE=34,BH_FP=22,BH_MAX=3,BH_STAY=240,BH_VK=.2,BH_VMAX=3,BH_BOOM=20;   /* v0.25.2 で爆発までの数 50→20 */   // …、点1つごとに強くなる割合と上限(倍)、何個吸い込んだら爆発するか
   // ブラックホール:引き寄せる半径と強さ、中での減速(毎サブステップ)、吸い込む半径、占める半径、1つの玉が吸い込まれる回数の上限、引力圏に続けてこれだけいたら吸い込む(サブステップ=1秒)
const COIN_R=12,COIN_V=5,COIN_N=3;                        // コイン:半径、玉に足す点、試合で最初に置く数
const HID_INK=200,HID_MIN=24;                              // かくれ線:引ける長さの上限と最短(px)
/* かくれ線の形の条件:点は 12px ごと(線と同じ)、盤面の範囲の中、道のりは HID_MIN〜HID_INK、始点は置く位置 */
function hidErr(p){const P=p.st.pts;if(P.length<2)return'線が短すぎます';if(P[0][0]!==p.x||P[0][1]!==p.y)return'線の形式が正しくありません';
  for(let i=1;i<P.length;i++){const dx=P[i][0]-P[i-1][0],dy=P[i][1]-P[i-1][1];if(dx*dx+dy*dy>(SEGL+2)*(SEGL+2))return'線の形式が正しくありません'}
  for(const q of P){const c=clampPt(q[0],q[1]);if(Math.abs(c[0]-q[0])>1||Math.abs(c[1]-q[1])>1)return'盤面の外にはみ出します'}
  const L=lenOf(P);if(L>HID_INK+.5)return`かくれ線が長すぎます(${HID_INK}pxまで)`;if(L<HID_MIN)return'線が短すぎます';return''}
const hidPts=ctl=>strokeOf(ctl.map((q,i)=>{const z=i?clampPt(q[0],q[1]):q;return[Math.round(z[0]),Math.round(z[1])]}),HID_INK);   // CPU の折れ線 → 12px ごとの点
const MAG_B=12,MAG_R=144,MAG_A=2400;   /* v0.24.0 で届く半径 120→144(1.2倍) */                       // 磁石:本体の半径、届く半径、強さ(中心で。離れるほど弱い)
const LG_R=80,LG_K=.7,LG_FP=10;                            // 低重力エリア:円の半径、弱める割合(重力の7割を打ち消す)、占める半径(中心の印だけ)
const PIN_R=20,PIN_HIT=9,PIN_B=8,PIN_V=380,PIN_C=3,PIN_CR=46;   // ピニャータ:半径、当たるたびに減る耐久(ふつうの1と合わせて10)、出る玉の数・速さ、出るコインの数・距離
const ONI_B=18,ONI_T=150,ONI_ON=50,ONI_L=150,ONI_W=18;     // 鬼の首:頭の半径、火を吹く周期と長さ(ティック)、火の長さ・半幅
const oniOn=t=>t%ONI_T>=ONI_T-ONI_ON;                      // 盤面のティック数 t のとき、火を吹いているか
const ONI_DMG=1;                                           // 鬼の首の火:火の中の線(区切りごと)とギミックに、毎ティックこれだけダメージ(1回の火で50)
/* 火の帯に入っている線の区切り・ギミックを焼く。線は区切りの両端と真ん中、ギミックは中心で見る(太さのぶん帯を広げる)。自分自身と、当たり判定のないギミックは焼かない */
// 火炎放射器の炎の模様(横に流す)。描画だけ。初めて使うときに作る
let flameTexOniC=null;const flameTexOniGet=()=>{if(flameTexOniC)return flameTexOniC;const c=document.createElement('canvas');c.width=256;c.height=64;const g=c.getContext('2d');
  for(let i=0;i<40;i++){const x=Math.random()*256,y=32+(Math.random()-.5)*44,r=8+Math.random()*16,gr=g.createRadialGradient(x,y,0,x,y,r);gr.addColorStop(0,'rgba(255,240,170,.9)');gr.addColorStop(.5,'rgba(255,140,40,.55)');gr.addColorStop(1,'rgba(255,60,20,0)');g.fillStyle=gr;g.fillRect(x-r,y-r,r*2,r*2)}
  const t=new THREE.CanvasTexture(c);t.wrapS=THREE.RepeatWrapping;t.colorSpace=THREE.SRGBColorSpace;return flameTexOniC=t};
Object.defineProperty(globalThis,'flameTexOni',{get:flameTexOniGet});
function oniBurn(w,p){const d=dirOf(p.a),pt={x:0,y:0};wreck(w,p,(x,y,m)=>{pt.x=x;pt.y=y;return inBand(pt,p,d,ONI_L,ONI_W+m)?ONI_DMG:0})}
const OW_H=26,OW_T=4;                                      // 一方通行の柵:長さの半分、柵の太さ(半分)
const AG_R=80,AG_K=1.8,AG_T=120;   /* AG_T:玉がそのゾーンに入ってから効く長さ(ティック。2秒)。過ぎるとそのゾーンはその玉に効かない */                                    // 反重力ゾーン:円の半径、上向きの力(重力の何倍。1より大きいと正味で上向き)
const BTN_R=14,UFO_MIN=5,UFO_MAX=10,DR_W=18,DR_V=2;               // ボタン(UFO・ドリル)の半径、UFO で降る玉の数、ドリルの穴の幅の半分(18=玉の直径。穴の幅は玉2つ分の36px。BR は main.js にあるのでここでは数で書く)、ドリルが進む速さ(px/ティック)
const VINE_R=BH_R,VINE_HP=20,VINE_SPD=.2,VINE_B=8,VSEED=0x5eed;   // 草の種:蔦の広がる半径(ブラックホールと同じ)、区切りの耐久、伸びる速さ(px/ティック)、枝の数、形を決める種
const VINE_GMAX=Math.ceil(VINE_R/VINE_SPD);                  // 伸びきるまでのティック数
const vineR=p=>Math.min(VINE_R,p.st.g*VINE_SPD);            // 今の蔦の届く半径
/* 蔦の形:中心から VINE_B 本の枝を、12px ごとに少しずつ曲げながら VINE_R まで伸ばす(位置だけから決まる。盤面の外へ出たら止める)。
   区切りは [ax,ay,bx,by,中心からの距離](距離が今の半径以下になったら生える) */
/* 蔦の形(v0.24.0 から網目):中心を通る、ひし形の網(1辺 約31px。玉が通れるすき間が少し残る)。網の点は位置から決まる乱数で少しずらす。
   区切りは [ax,ay,bx,by,中心から遠い方の端までの距離](距離が今の半径以下になったら生える)。半径 VINE_R の外と、盤面の外の点は使わない */
const VINE_H=22,VINE_N=6;
function vineGen(x,y){const node=(i,j)=>{const nx=x+(i-j)*VINE_H+(i||j?Math.floor(rng(VSEED,x+i*7,y+j*13,1)*7)-3:0),ny=y+(i+j)*VINE_H+(i||j?Math.floor(rng(VSEED,x+i*7,y+j*13,2)*7)-3:0),dx=nx-x,dy=ny-y,dd=Math.sqrt(dx*dx+dy*dy);
    if(dd>VINE_R)return null;const c=clampPt(nx,ny);if(Math.abs(c[0]-nx)>1||Math.abs(c[1]-ny)>1)return null;return[nx,ny,dd]};
  const P={},seg=[];for(let i=-VINE_N;i<=VINE_N;i++)for(let j=-VINE_N;j<=VINE_N;j++)P[i+','+j]=node(i,j);
  for(let i=-VINE_N;i<=VINE_N;i++)for(let j=-VINE_N;j<=VINE_N;j++){const a=P[i+','+j];if(!a)continue;for(const[di,dj]of[[1,0],[0,1]]){const b=P[(i+di)+','+(j+dj)];if(b)seg.push([a[0],a[1],b[0],b[1],Math.round(Math.max(a[2],b[2]))])}}
  return seg}
function vineGenOld(x,y){const seg=[];for(let k=0;k<VINE_B;k++){let a=Math.floor(k*120/VINE_B+rng(VSEED,x,y,k)*8),px=x,py=y;
  for(let s=0;s<16;s++){a+=Math.floor(rng(VSEED,x*31+k,y,s)*7)-3;const d=dirOf(a),nx=Math.round(px+d[0]*SEGL),ny=Math.round(py+d[1]*SEGL),dx=nx-x,dy=ny-y,dd=Math.sqrt(dx*dx+dy*dy);
    if(dd>VINE_R)break;const c=clampPt(nx,ny);if(Math.abs(c[0]-nx)>1||Math.abs(c[1]-ny)>1)break;seg.push([px,py,nx,ny,Math.round(dd)]);px=nx;py=ny}}return seg}
/* まわりを壊す共通の道具:at(x,y,太さ) がその点へのダメージ(0 なら届かない)。線は区切りの両端と真ん中、当たり判定のあるギミックは中心で見る。
   区切りごとに壊れるギミック(蔦)は自分の hurt で受ける。self は壊さない */
function wreck(w,self,at){for(const q of w.pieces){if(q===self||noHurt(q))continue;
  if(isLine(q)){for(let i=0;i<q.hp.length;i++){if(q.hp[i]<=0)continue;const a=q.pts[i],c=q.pts[i+1],v=Math.max(at(a[0],a[1],LR),at(c[0],c[1],LR),at((a[0]+c[0])/2,(a[1]+c[1])/2,LR));if(v>0)q.hp[i]-=v}}
  else{const g=GIM[q.kind];if(g&&g.hurt)g.hurt(w,q,at);else if(gimShapes(q).length){const v=at(q.x,q.y,12);if(v>0)q.hp-=v}}}}
/* 大砲の向き:R120 の番号。上半分(0=右、60=左、90=真上、60〜119 と 0)だけに丸める */
const canA=a=>{a=A120(a);return a===0||a>=60?a:a<30?0:60};
const hasExit=p=>p.st.pts.length>1;   // トンネルの道に出口があるか
const ROCK_R=15,ROCK_RR=20,ROCK_M=6,ROCK_DMG=10,ROCK_V=160,ROCK_T=1080,ROCK_CLOSE=300;   // 大岩シューターの半径、大岩の半径(玉は9)・重さ(玉の6倍)・当たったときの削り(玉の10倍)・出す速さ、18秒ごと、ゴールを止める5秒
const AZ_PT=50,AZ_D=195;   /* v0.26.0 で離す距離 150→195(1.3倍)。点は盤面の azPt(1人のギミックの総数から。なければ AZ_PT) */   // α→Ζ の順に同じ玉が触れたときの点、同じ人の α と Ζ を離す距離(中心どうし)
// 同じ人のもう片方(α なら Ζ)が近すぎないか
const azOne=(w,c)=>w&&w.pieces.some(q=>q.kind===c.kind&&q.owner===c.owner&&q!==c)?(c.kind==='alpha'?'α':'Ζ')+' は1人1つまでです':'';   // α・Ζ は1人それぞれ1つまで
const azNear=(w,c,other)=>!!w&&w.pieces.some(q=>q.kind===other&&q.owner===c.owner&&(q.x-c.x)*(q.x-c.x)+(q.y-c.y)*(q.y-c.y)<AZ_D*AZ_D);
// α・Ζ を選んでいる間、自分のもう片方のまわりの置けない円を描く
function azFace(other){return(c,x0,x1,w,me)=>{if(!w)return;for(const q of w.pieces){if(q.kind!==other||q.owner!==me)continue;
  c.fillStyle='rgba(29,37,80,.10)';c.strokeStyle='rgba(29,37,80,.5)';c.lineWidth=3;c.setLineDash([10,7]);c.beginPath();c.arc(q.x,q.y,AZ_D,0,7);c.fill();c.stroke();c.setLineDash([])}}}
const azKey=other=>(w,me)=>!w?'':w.pieces.filter(q=>q.kind===other&&q.owner===me).map(q=>q.x+','+q.y).join(';')+'|'+me;
// α・Ζ の見た目:バンパーの台に、文字の札
function azView(ch,col){return({ol,p,add,mat,ghost,rz})=>{const b=add(M(boxGeo(2.4,.55,1.9),mat,ol));b.rotation.z=rz;const s=textSprite(ch,col);s.scale.set(4.6,2.3,1);s.position.z=3;s.renderOrder=3;add(s);return()=>{const k=1+(p._f||0)*.35;s.scale.set(4.6*k,2.3*k,1)}}}
/* トンネルの通り道の条件:向き・形の制限はなく、なぞった道のりの長さ(tunInk まで)だけ。
   道は盤面の範囲の中、点は 12px ごと(線と同じ)、道のりは TUN_MIN 以上で、入口と出口の口は重ならないこと */
function tunErr(p){const P=p.st.pts;if(P.length<2)return'出口がありません';
  if(P[0][0]!==p.x||P[0][1]!==p.y||P[P.length-1][0]!==p.st.x2||P[P.length-1][1]!==p.st.y2)return'トンネルの形式が正しくありません';
  for(let i=1;i<P.length;i++){const dx=P[i][0]-P[i-1][0],dy=P[i][1]-P[i-1][1];if(dx*dx+dy*dy>(SEGL+2)*(SEGL+2))return'トンネルの形式が正しくありません'}
  for(const q of P){const c=clampPt(q[0],q[1]);if(Math.abs(c[0]-q[0])>1||Math.abs(c[1]-q[1])>1)return'盤面の外にはみ出します'}
  const L=lenOf(P);if(L>RS.tunInk+.5)return`トンネルが長すぎます(${RS.tunInk}pxまで)`;if(L<TUN_MIN)return'トンネルが短すぎます';
  if(Math.abs(p.st.y2-p.y)<18&&Math.abs(p.st.x2-p.x)<2*TUN_H+18)return'入口と出口の口が重なっています';
  if(p.st.y2<=p.y)return'出口は入口より下にしてください';   // v0.26.0:出口は入口より下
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
  bumper:{name:'バンパー',desc:'当たった玉を強くはじく。はじいた玉1つにつき1回、その玉の点が置いた人に入る(やり直しゴールから打ち直した玉はもう一度)。',rot:1,
    fp:p=>[[p.x,p.y,p.x,p.y,BUMP_H*1.42+3]],
    shapes(p){const x=p.x,y=p.y,d=dirOf(p.a),h=BUMP_H,o={pid:p.id,bump:1},c=[[-h,-h],[h,-h],[h,h],[-h,h]].map(([u,v])=>[x+d[0]*u-d[1]*v,y+d[1]*u+d[0]*v]);return c.map((q,i)=>{const r=c[(i+1)%4];return S(q[0],q[1],r[0],r[1],3,o)})},
    hit(w,b,p){if(p.owner>=0&&!b.rock&&!b.bg.includes(p.id)){b.bg.push(p.id);w.tally[p.owner]+=b.val;w.ev.push({t:'score',p:p.owner,v:b.val,x:p.x,y:p.y-24})}},   // ×3ゲートの倍率も効く
    view({ol,p,add,mat,ghost,rz}){ // 台(角に金の鋲)と、白い輪・金の芯の頭。当たると頭が沈んで輪が広がり、芯が光る
      const b=add(M(boxGeo(2.4,.55,1.9),mat,ol));b.rotation.z=rz;
      if(!ghost){const c=Math.cos(rz),sn=Math.sin(rz);for(const[u,v]of[[-.82,-.82],[.82,-.82],[.82,.82],[-.82,.82]]){const k=add(M(dotGeo,gold));k.position.set(u*c-v*sn,u*sn+v*c,2.02);k.scale.setScalar(1.15)}}
      const cap=add(new THREE.Group());cap.position.z=1.95;
      const t=M(new THREE.TorusGeometry(.7,.25,10,24),ghost?mat:white,ol);t.position.z=.35;cap.add(t);
      const cm=ghost?mat:fresh('#ffd23f'),core=M(new THREE.SphereGeometry(.44,18,12),cm,ol);core.scale.z=.6;core.position.z=.32;cap.add(core);
      return()=>{const f=p._f||0,s=1+f*.4;t.scale.set(s,s,1);cap.scale.z=1-f*.45;if(!ghost)cm.emissive.setRGB(f*.9,f*.6,f*.15)}},
    hitFx(p,e){p._f=1;SFX.play('bumper',{x:e.x,v:e.v});const c=ownCol(p.owner);halo(p.x,p.y,c,5.5,.3);sparks(p.x,p.y,c,Math.min(9,3+Math.floor((e.v||0)/150)),16)},
    icon:(c,st)=>`<rect x="8" y="8" width="24" height="24" rx="5" fill="${c}" ${st}/><circle cx="20" cy="20" r="5" fill="#fff" ${st}/>`},

  /* ×3ゲート:当たり判定なし。玉が棒の上を通ると、その玉の点が gateM 倍(1つのゲートにつき1回、打ち直しても持ち越す) */
  gate:{name:'×3ゲート',desc:'棒の上を通った玉の点が3倍になる(1つのゲートで1回)。当たり判定はない。盤面の下の方(点線より下)には置けない。',rot:1,
    fp(p){const d=dirOf(p.a),x=p.x,y=p.y;return[[x-d[0]*GATE_H,y-d[1]*GATE_H,x+d[0]*GATE_H,y+d[1]*GATE_H,8]]},
    pass(w,b,p){if(b.got.includes(p.id))return false;const d=dirOf(p.a);if(ptSeg(b.x,b.y,p.x-d[0]*GATE_H,p.y-d[1]*GATE_H,p.x+d[0]*GATE_H,p.y+d[1]*GATE_H)<12){b.got.push(p.id);b.val*=RS.gateM;w.ev.push({t:'gate',x:p.x,y:p.y,v:b.val})}return false},
    faceKey:()=>RS.gateLow,
    face(c,x0,x1){if(!(RS.gateLow>0&&gateLim()<GYB))return;const y=gateLim(); // ×3ゲートを選んでいる間だけ、置けない範囲を示す
      c.fillStyle='rgba(29,37,80,.13)';c.fillRect(x0,y,x1-x0,GYB-y);c.strokeStyle='rgba(29,37,80,.55)';c.lineWidth=3;c.setLineDash([12,8]);c.beginPath();c.moveTo(x0,y);c.lineTo(x1,y);c.stroke();c.setLineDash([]);
      c.fillStyle='rgba(29,37,80,.7)';c.font='800 22px "M PLUS Rounded 1c",sans-serif';c.textAlign='center';c.textBaseline='middle';c.fillText('×3ゲートはここに置けません',W/2,(y+GYB)/2)},
    check(c){if(RS.gateLow>0){const fp=fpOf(c),lim=gateLim();if(fp[0][1]>lim||fp[0][3]>lim)return'×3ゲートは点線より下に置けません'}return''},
    view({ol,p,add,mat,ghost,base,L,d,cx,cy}){ // 2本の柱と光の帯、倍率の札
      const e=[L(cx-d[0]*GATE_H,cy-d[1]*GATE_H),L(cx+d[0]*GATE_H,cy+d[1]*GATE_H)],dx=e[1][0]-e[0][0],dy=e[1][1]-e[0][1],Ln=Math.sqrt(dx*dx+dy*dy)||1,ux=dx/Ln,uy=dy/Ln,ex0=e[0][0]-ux*.3,ey0=e[0][1]-uy*.3,ex1=e[1][0]+ux*.3,ey1=e[1][1]+uy*.3;
      for(const[px,py]of[[ex0,ey0],[ex1,ey1]]){const c=add(M(cylGeo(.38,DEP+.6),mat,ol));c.position.set(px,py,0);if(!ghost){const k=add(M(new THREE.SphereGeometry(.52,16,10),gold,ol));k.position.set(px,py,DEP+.8)}}   // 柱の頭は金の玉
      const bm=ghost?base:toon('#ffd23f',{transparent:true,opacity:.55}),band=add(localCap(ex0*10,-ey0*10,ex1*10,-ey1*10,4,bm,false));band.position.z=.3;
      let flow=null;if(!ghost){flow=add(new THREE.Mesh(new THREE.PlaneGeometry(Ln+.5,.62),gateFlow.mat));flow.position.set((ex0+ex1)/2,(ey0+ey1)/2,DEP+.45);flow.rotation.z=Math.atan2(dy,dx);flow.renderOrder=2}   // 流れる光の縞
      const tag=add(textSprite('×'+RS.gateM,'#ffd23f'));tag.position.set(0,0,DEP+1.4);tag.scale.set(2.6,1.3,1);
      return()=>{if(ghost)return;const t=performance.now()/1000,f=p._f||0,s=1+f*.6;gateFlow.tex.offset.x=-(t*.9%1);
        tag.position.z=DEP+1.4+Math.sin(t*2.6+cx*.05)*.18;tag.scale.set(2.6*s,1.3*s,1);bm.opacity=.55+f*.4;bm.emissive.setRGB(f*.8,f*.6,0)}},   // 札はふわふわ浮く。玉が通ると光る
    fx:{gate(e){floaty(e.x,e.y-16,'×'+e.v,'#ffd23f');SFX.play('gate',{x:e.x,v:e.v});halo(e.x,e.y,'#ffd23f',6.5,.4);
      const g=world.pieces.find(q=>q.kind==='gate'&&q.x===e.x&&q.y===e.y);if(g){g._f=1;const d=dirOf(g.a);for(const k of[-1,-.5,0,.5,1])sparks(g.x+d[0]*GATE_H*k,g.y+d[1]*GATE_H*k,k?'#ffd23f':'#ffffff',2,12)}}},
    icon:(c,st)=>`<rect x="4" y="9" width="5" height="22" rx="2" fill="${c}" ${st}/><rect x="31" y="9" width="5" height="22" rx="2" fill="${c}" ${st}/><rect x="9" y="16" width="22" height="8" rx="3" fill="#ffd23f" ${st}/><text x="20" y="23" font-size="9" font-weight="800" text-anchor="middle" fill="#1d2550">×3</text>`},

  /* トンネル:インクの線のように一筆でなぞって置く(向き・形は自由、長さ tunInk まで)。
     入口は上向きの口で、上から落ちてきた玉だけが入る。道に沿って運び、出口(下向きの口)から真下へ出す。1つの玉は TUN_MAX 回まで */
  tunnel:{name:'トンネル',desc:'入口から出口まで、道をなぞって引く(初期は200pxまで)。出口は入口より下にする。上から入った玉を道に沿って運び、出口から真下へ出す。耐久は入口と出口で共有の200(爆発はどちらの口に当たっても同じ耐久を削る)。',hp:200,
    hurt(w,p,at){const v0=at(p.x,p.y,TUN_H),v1=hasExit(p)?at(p.st.x2,p.st.y2,TUN_H):0,v=Math.max(v0,v1);if(v>0){p.hp-=v;w.ev.push(v1>v0?{t:'dmg',x:p.st.x2,y:p.st.y2,v}:{t:'dmg',x:p.x,y:p.y,v})}},   // 爆発・火は入口か出口の口から削る(強い方の1回だけ)hint:'トンネル:入口から出口までなぞる(向きは自由)',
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
      // 口:紺の穴・持ち主の色の縁・外側に金の縁。入口の穴には下向きの矢印が流れ、出口の矢印は上下にはずむ
      const frame=(ex,ey,down)=>{const a=L(ex-TUN_H,ey),b2=L(ex+TUN_H,ey);const hole=add(localCap(a[0]*10,-a[1]*10,b2[0]*10,-b2[1]*10,8,ghost?base:navy,false));hole.scale.z=.25;const rim=add(localCap(a[0]*10,-a[1]*10,b2[0]*10,-b2[1]*10,10.5,mat,ol));rim.scale.z=.18;rim.position.z=-.05;
        if(!ghost){const tr=add(localCap(a[0]*10,-a[1]*10,b2[0]*10,-b2[1]*10,12.6,gold,ol));tr.scale.z=.12;tr.position.z=-.12}
        const c=L(ex,ey);let ar=null;
        if(down){ar=add(arrowMesh(ghost?mat:white));ar.position.set(c[0],c[1],1.2);ar.rotation.z=-Math.PI/2;ar.scale.setScalar(.7)}   // 出口には下向きの矢印
        else if(!ghost){const ch=add(new THREE.Mesh(new THREE.PlaneGeometry((2*TUN_H-6)/10,1.25),tunChev.mat));ch.position.set(c[0],c[1],.7);ch.renderOrder=2}
        return{ar,c}};
      frame(cx,cy,false);let out=null,beads=[],cum=null,tot=0,V=null;
      if(hasExit(p)){out=frame(p.st.x2,p.st.y2,true);
        const P=p.st.pts,path=new THREE.CurvePath(),v=P.map(q=>{const c=L(q[0],q[1]);return new THREE.Vector3(c[0],c[1],1.2)});for(let i=1;i<v.length;i++)path.add(new THREE.LineCurve3(v[i-1],v[i]));
        const tube=add(new THREE.Mesh(new THREE.TubeGeometry(path,Math.min(400,v.length*3),1.25,8,false),ghost?base:new THREE.MeshToonMaterial({color:'#9fd8ff',gradientMap:grad,transparent:true,opacity:.3,depthWrite:false})));tube.castShadow=false;
        if(!ghost&&v.length>1){V=v;cum=[0];for(let i=1;i<v.length;i++)cum.push(cum[i-1]+v[i].distanceTo(v[i-1]));tot=cum[cum.length-1];const n=Math.max(2,Math.round(tot/3.2));for(let k=0;k<n;k++)beads.push(add(new THREE.Mesh(beadGeo,beadMat)))}}   // 管の中を入口から出口へ流れる光の粒
      return()=>{if(ghost)return;const t=performance.now()/1000;tunChev.tex.offset.y=t*1.2%1;
        if(out&&out.ar)out.ar.position.y=out.c[1]-(Math.sin(t*6)+1)*.14;
        if(tot>0)beads.forEach((m,k)=>{const d=(t*4+k*tot/beads.length)%tot;let i=1;while(i<cum.length-1&&cum[i]<d)i++;const l=cum[i]-cum[i-1]||1,u=(d-cum[i-1])/l;m.position.lerpVectors(V[i-1],V[i],Math.min(1,Math.max(0,u)))})}},
    fx:{tunIn(e){SFX.play('tunIn',{x:e.x});halo(e.x,e.y,'#9fd8ff',4.5,.3);sparks(e.x,e.y,'#9fd8ff',3,8)},tunOut(e){SFX.play('tunOut',{x:e.x});halo(e.x,e.y,'#9fd8ff',4.5,.3);sparks(e.x,e.y,'#ffffff',4,10)}},
    icon:c=>`<rect x="7" y="4" width="26" height="9" rx="4.5" fill="#1d2550" stroke="${c}" stroke-width="3"/><rect x="13" y="13" width="14" height="14" fill="#9fd8ff" opacity=".7"/><rect x="7" y="27" width="26" height="9" rx="4.5" fill="#1d2550" stroke="${c}" stroke-width="3"/><path d="M20 16 V25 M16 21 L20 25 L24 21" stroke="#1d2550" stroke-width="2.5" fill="none" stroke-linecap="round"/>`,
    cpu:{
      cand(C,x,y,Rn){// 入口はよく通る場所、出口は自分のゴールの方へ。途中の折れ目は自由(向きの制限はない)
        const{gx,w}=C,tx=gx+(Rn()-.5)*goalW(w.N)*.6,ty2=y+60+Rn()*240,mx=(x+tx)/2+(Rn()-.5)*160,my=(y+ty2)/2+(Rn()-.5)*120,ctl=[[x,y],[mx,my],[tx,ty2]];return{ex:{pts:cpuTunPts(ctl)},ctl}},
      mut(C,c,Rn,j,r){const ctl=c[5].map(q=>q.slice());if(r<.4){const dx=j(),dy=j();for(const q of ctl){q[0]+=dx;q[1]+=dy}}else{const q=ctl[1+Math.floor(Rn()*2)];q[0]+=j()*2;q[1]+=j()*2}   // 形ごと動かす/折れ目か出口を動かす
        ctl[0]=[Math.round(ctl[0][0]),Math.round(ctl[0][1])];return['tunnel',0,ctl[0][0],ctl[0][1],{pts:cpuTunPts(ctl)},ctl]}}},

  /* 大砲:触れた玉を込め(grab)、CAN_HOLD ティック後に決めた向きへ弾として撃ち出す。弾は線を canBrk 区切りまで壊して突き抜ける */
  cannon:{name:'大砲',desc:'触れた玉を込めて、決めた向き(上半分)へ撃ち出す。弾は線を3区切りまで壊して突き抜け、ギミックに当たると20のダメージ。',aim:1,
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
    view({ol,p,add,mat,ghost}){ // 台座(金の輪と鋲)と砲身(金の帯)。玉が入ると砲身が膨らんで赤く焼け、導火線が火花を出す。撃つと反動で下がる
      const R=CAN_R/10;add(M(cylGeo(R,1.2),mat,ol));
      if(!ghost){const rg=add(M(new THREE.TorusGeometry(R*.97,.16,8,32),gold,false));rg.position.z=1.25;for(let i=0;i<6;i++){const a=i*Math.PI/3+Math.PI/6,k=add(M(dotGeo,white,false));k.position.set(Math.cos(a)*R*.78,Math.sin(a)*R*.78,1.27)}}
      const piv=add(new THREE.Group());piv.position.z=1.6;const rec=new THREE.Group();piv.add(rec);
      const bm=ghost?mat:fresh('#1d2550'),barrel=localCap(0,0,R*10+13,0,6.5,bm,ol);rec.add(barrel);
      if(!ghost)for(const u of[.42,.78]){const band=M(new THREE.TorusGeometry(.68,.13,8,20),gold,false);band.rotation.y=Math.PI/2;band.position.set((R+1.3)*u,0,1.2);rec.add(band)}
      const mz=M(new THREE.TorusGeometry(.55,.2,8,16),ghost?mat:white,ol);mz.rotation.y=Math.PI/2;mz.position.set(R+1.3,0,1.2);rec.add(mz);
      const dome=add(M(new THREE.SphereGeometry(R*.55,18,12),ghost?mat:white,ol));dome.position.z=1.4;
      let fuse=null;if(!ghost){fuse=add(pSpr(sparkTex,'#ffb020'));fuse.position.set(0,0,2.45);fuse.visible=false}
      return()=>{piv.rotation.z=-p.st.a*Math.PI/60;const now=performance.now(),ld=p.st.load,k=ld?1+.25*Math.sin(now/40):1;piv.scale.set(1,k,k);
        const f=p._f||0;rec.position.x=-f*.7;if(ghost)return;
        const heat=ld?Math.min(1,.35+(1-p.st.t/CAN_HOLD)*.65):0;bm.emissive.setRGB(heat*.95+f*.5,heat*.3+f*.25,0);
        fuse.visible=!!ld;if(ld){const s=1.1+Math.random()*.8;fuse.scale.set(s,s,1);fuse.material.rotation=now/50}}},
    aimView(obj,cd){ // 撃つ向きを矢印で見せる
      const cx=cd.x,cy=cd.y,d=R120[cd.st.a],e=[cx+d[0]*150,cy+d[1]*150],n=[-d[1],d[0]],h=18;
      const ar=new THREE.Group(),gp=obj.g.position;ar.position.set(-gp.x,-gp.y,0);   // 線は盤面の座標で描くので、ギミックの置き位置のぶんを打ち消す
      ar.add(thickLine([[cx+d[0]*34,cy+d[1]*34],e],0x1d2550,.9));
      ar.add(thickLine([[e[0]-d[0]*h+n[0]*h*.7,e[1]-d[1]*h+n[1]*h*.7],e,[e[0]-d[0]*h-n[0]*h*.7,e[1]-d[1]*h-n[1]*h*.7]],0x1d2550,.9));obj.g.add(ar)},
    fx:{canIn(e){SFX.play('canIn',{x:e.x});halo(e.x,e.y,'#ffffff',4,.22)},
      canFire(e){const q=R120[e.a],mx=e.x+q[0]*34,my=e.y+q[1]*34;boom(mx,my);puffs(mx,my,q[0],-q[1],juice?6:3);sparks(mx,my,'#ff9a2a',7,20);SFX.play('canFire',{x:e.x});
        const c=world.pieces.find(z=>z.kind==='cannon'&&z.x===e.x&&z.y===e.y);if(c)c._f=1}},   // 砲口の煙と火花、撃った大砲は反動で下がる
    icon:(c,st)=>`<circle cx="15" cy="22" r="10" fill="${c}" ${st}/><rect x="15" y="17" width="20" height="10" rx="4" fill="#1d2550"/><circle cx="15" cy="22" r="4" fill="#fff" ${st}/>`,
    cpu:{cand:(C,x,y,Rn)=>({ex:{a:[0,60,70,80,90,100,110][Math.floor(Rn()*7)]}}),tweak(n,Rn){n[4].a=canA(n[4].a+(Rn()<.5?-1:1)*(3+Math.floor(Rn()*8)))}}},

  /* 送風機:向いている方向へ、帯の中の玉を押し続ける(玉の速さに毎サブステップ FAN_A×DT を足す)。本体には当たる */
  fan:{name:'送風機',desc:'向いている方へ風を出し、帯の中の玉を押し続ける。上向きなら玉を持ち上げ、横向きなら流れを曲げる。風は線やギミックの裏には届かない。耐久は150(ほかのギミックの1.5倍)。',hp:150,rot:1,
    fp:p=>[[p.x,p.y,p.x,p.y,FAN_R+3]],
    shapes:p=>[C(p.x,p.y,FAN_R,{pid:p.id})],
    pass(w,b,p,sh){if(b.proj)return false;const d=dirOf(p.a);if(inBand(b,p,d,FAN_L,FAN_W)&&!fanBlocked(b,p,d,sh)){b.vx+=d[0]*FAN_A*DT;b.vy+=d[1]*FAN_A*DT}return false},
    view({ol,p,add,mat,ghost,base,rz}){ // 台と回る羽根、風の帯(流れる縞)
      add(M(cylGeo(FAN_R/10,1.4),mat,ol));const piv=add(new THREE.Group());piv.position.z=1.9;piv.rotation.z=rz;
      const hub=new THREE.Group();hub.rotation.y=Math.PI/2;piv.add(hub);
      for(let i=0;i<3;i++){const bl=M(boxGeo(.35,1.1,.12),ghost?mat:white,ol);bl.position.set(0,.55,0);const arm=new THREE.Group();arm.rotation.z=i*Math.PI*2/3;arm.add(bl);hub.add(arm)}
      const zone=new THREE.Mesh(new THREE.PlaneGeometry(FAN_L/10,FAN_W*2/10),ghost?base:new THREE.MeshBasicMaterial({color:'#bfe9ff',transparent:true,opacity:.28,depthWrite:false}));zone.position.set(FAN_L/20,0,.08);zone.renderOrder=2;piv.add(zone);
      const st=[];for(let i=0;i<4;i++){const m=new THREE.Mesh(new THREE.PlaneGeometry(1.6,.18),ghost?base:new THREE.MeshBasicMaterial({color:'#ffffff',transparent:true,opacity:.8,depthWrite:false}));m.position.set(0,(i-1.5)*1.2,.1);piv.add(m);st.push(m)}
      let len=FAN_L,nt=0;   // 見た目の風の長さ:中心の線上で最初にさえぎられる所まで(描画だけ。ときどき測り直す)
      return()=>{const t=performance.now()/1000;hub.rotation.x=t*14;
        if(!ghost&&t>nt){nt=t+.4;len=fanReach(p);zone.scale.x=len/FAN_L;zone.position.x=len/20}
        st.forEach((m,i)=>{const u=((t*1.2+i*.37)%1);m.position.x=1.2+u*(Math.max(1.7,len/10)-1.6);if(!ghost)m.material.opacity=.8*(1-u)})}},
    icon:(c,st)=>`<circle cx="12" cy="20" r="8" fill="${c}" ${st}/><path d="M12 13 L14 20 L12 27 L10 20 Z" fill="#fff" ${st}/><path d="M22 14 H35 M22 20 H37 M22 26 H35" stroke="#5aa9e6" stroke-width="3" stroke-linecap="round"/>`},

  /* 分裂ゲート:当たり判定なし。玉が棒の上を通ると、同じ点の玉が2つに割れ、棒の向きに左右へ分かれる(1つのゲートにつき1回) */
  split:{name:'分裂ゲート',desc:'通った玉が同じ点の玉2つに割れて、左右に分かれる(1つのゲートで1回)。当たり判定はない。',rot:1,
    fp(p){const d=dirOf(p.a),x=p.x,y=p.y;return[[x-d[0]*GATE_H,y-d[1]*GATE_H,x+d[0]*GATE_H,y+d[1]*GATE_H,8]]},
    pass(w,b,p){if(b.got.includes(p.id))return false;const d=dirOf(p.a);
      if(ptSeg(b.x,b.y,p.x-d[0]*GATE_H,p.y-d[1]*GATE_H,p.x+d[0]*GATE_H,p.y+d[1]*GATE_H)>=12)return false;
      b.got.push(p.id);if(w.balls.length>=SPLIT_MAX)return false;
      const c=addBall(w,b.x,b.y,b.vx+d[0]*SPLIT_V,b.vy+d[1]*SPLIT_V);c.val=b.val;c.got=b.got.slice();c.bg=b.bg.slice();c.rf=b.rf|0;c.tn=b.tn|0;c.bh=b.bh|0;
      b.vx-=d[0]*SPLIT_V;b.vy-=d[1]*SPLIT_V;w.ev.push({t:'split',x:p.x,y:p.y});return false},
    view({ol,p,add,mat,ghost,base,L,d,cx,cy}){ // 2本の柱と、緑の帯
      const e=[L(cx-d[0]*GATE_H,cy-d[1]*GATE_H),L(cx+d[0]*GATE_H,cy+d[1]*GATE_H)];
      for(const[px,py]of e){const c=add(M(cylGeo(.38,DEP+.6),mat,ol));c.position.set(px,py,0)}
      const band=add(localCap(e[0][0]*10,-e[0][1]*10,e[1][0]*10,-e[1][1]*10,4,ghost?base:toon('#7ee0c3',{transparent:true,opacity:.6}),false));band.position.z=.3;
      const tag=add(textSprite('分裂','#7ee0c3'));tag.position.set(0,0,DEP+1.4);tag.scale.set(2.6,1.3,1)},
    fx:{split(e){floaty(e.x,e.y-16,'分裂!','#2fbf8f');SFX.play('gate',{x:e.x,v:2})}},
    icon:(c,st)=>`<rect x="4" y="9" width="5" height="22" rx="2" fill="${c}" ${st}/><rect x="31" y="9" width="5" height="22" rx="2" fill="${c}" ${st}/><path d="M20 30 V21 M20 21 L13 12 M20 21 L27 12" stroke="#1d2550" stroke-width="3" fill="none" stroke-linecap="round"/><circle cx="13" cy="11" r="3" fill="#7ee0c3" ${st}/><circle cx="27" cy="11" r="3" fill="#7ee0c3" ${st}/>`},

  /* ブラックホール:半径 BH_R の中の玉を中心へ引き寄せる(少し減速させるので渦を巻いて落ちる)。中心(BH_CORE)まで来た玉と、引力圏に BH_STAY サブステップ続けていた玉は、置いた人のゴールの真上(発射レールの高さ)から落とし直す。
     1つの玉は BH_MAX 回まで(それ以降は引き寄せるだけ)。当たり判定なし */
  hole:{name:'ブラックホール',desc:'まわりの玉を渦を巻くように吸い寄せる(点の高い玉ほど強く)。吸い込んだ玉は、置いた人のゴールの真上から落とし直す(1つの玉につき3回まで)。20個吸い込むと爆発して、まわりを壊す。',
    init:(x,y,ex)=>({n:ex&&ex.n>0?Math.min(BH_BOOM,ex.n|0):0}),reset(p){p.st.n=0},
    fp:p=>[[p.x,p.y,p.x,p.y,BH_FP]],
    pass(w,b,p){if(b.proj)return false;const dx=p.x-b.x,dy=p.y-b.y,d2=dx*dx+dy*dy;
      if(d2>=BH_R*BH_R){if(b.bhp===p.id)b.bhp=0;return false}
      if((b.bh|0)>=BH_MAX)return false;   // 吸い込まれる回数を使い切った玉は、もう引き寄せない(中心にたまって動けなくならないように)
      b.bht=b.bhp===p.id?(b.bht|0)+1:1;b.bhp=p.id;const d=Math.sqrt(d2);
      if(d<BH_CORE||b.bht>=BH_STAY){const o=dropOver(w,p.owner,b.id,(b.bh|0)+100),nx=o[0];w.ev.push({t:'hole',x:p.x,y:p.y,nx,ny:o[1],p:p.owner});   // 中心に来たか、引力圏に長くいたら吸い込む(線に引っかかって止まらないように)
        b.x=nx;b.y=o[1];b.vx=o[2];b.vy=RS.drop;b.bh=(b.bh|0)+1;b.bhp=0;b.bht=0;b.hs=b.age;b.pt=[];b.ct=[];
        if(++p.st.n>=BH_BOOM&&p.hp>0){p.hp=0;wreck(w,p,(qx,qy,m)=>{const ex=qx-p.x,ey=qy-p.y;return Math.sqrt(ex*ex+ey*ey)-m<=BH_R?999:0});   // 吸い込みすぎて爆発:引力圏の中の線とギミックを壊し、玉を外へ飛ばす
          for(const o of w.balls){if(o===b||o.dead||!free(o))continue;const ox=o.x-p.x,oy=o.y-p.y,od=Math.sqrt(ox*ox+oy*oy);if(od<BH_R&&od>1e-9){o.vx+=ox/od*RS.boomV;o.vy+=oy/od*RS.boomV}}
          w.ev.push({t:'bhBoom',x:p.x,y:p.y})}
        return true}
      if(d>1e-9){const k=BH_A*DT*(1-d/BH_R)*Math.min(BH_VMAX,1+(b.val-1)*BH_VK);b.vx=b.vx*BH_DRAG+dx/d*k;b.vy=b.vy*BH_DRAG+dy/d*k}return false},   // 引き寄せながら少しずつ減速させ、渦を巻いて落ちていくように
    view({ol,p,add,ghost,base}){ // 黒い穴と、回る降着円盤
      const core=add(M(new THREE.SphereGeometry(1.5,20,14),ghost?base:toon('#140f2a'),ol));core.position.z=.6;core.scale.z=.35;
      const ring=add(new THREE.Mesh(new THREE.RingGeometry(1.8,BH_R/10,48,1),ghost?base:new THREE.MeshBasicMaterial({color:'#7b5cff',transparent:true,opacity:.16,depthWrite:false,side:THREE.DoubleSide})));ring.position.z=.06;ring.renderOrder=2;
      const disk=add(new THREE.Mesh(new THREE.TorusGeometry(2.3,.32,8,40),ghost?base:toon(p.owner>=0?PC[p.owner]:'#7b5cff')));disk.position.z=.8;
      const arms=[];for(let i=0;i<3;i++){const a=add(new THREE.Mesh(new THREE.TorusGeometry(3.6+i*1.6,.08,4,40,Math.PI*.7),ghost?base:new THREE.MeshBasicMaterial({color:'#b9a6ff',transparent:true,opacity:.6})));a.position.z=.3;arms.push(a)}
      return()=>{const t=performance.now()/1000,f=(p.st.n|0)/BH_BOOM;disk.rotation.z=t*3*(1+f*2);arms.forEach((a,i)=>{a.rotation.z=-t*(1.6-i*.35)+i*2});const s=1+f*.7+(f>.8?Math.sin(t*20)*.08:0);core.scale.set(s,s,.35*s)}},   // 吸い込んだ数が爆発に近づくほど中心が膨らみ、震える
    fx:{hole(e){implode(e.x,e.y,'#7b5cff');halo(e.nx,e.ny,'#b9a6ff',3,.4);SFX.play('tunIn',{x:e.x})},bhBoom(e){implode(e.x,e.y,'#7b5cff',1.8);boom(e.x,e.y);debris(e.x,e.y,'#7b5cff',14);floaty(e.x,e.y-30,'ドカーン!','#7b5cff');SFX.play('boom',{x:e.x})}},
    icon:(c,st)=>`<circle cx="20" cy="20" r="15" fill="#7b5cff" opacity=".25"/><path d="M20 6 A14 14 0 0 1 34 20" stroke="${c}" stroke-width="3" fill="none"/><path d="M20 34 A14 14 0 0 1 6 20" stroke="${c}" stroke-width="3" fill="none"/><circle cx="20" cy="20" r="8" fill="#140f2a" ${st}/>`},

  /* コイン(ステージギミック):試合の始めに盤面が置く。最初に触れた玉の点に COIN_V を足して消える。当たり判定なし */
  coin:{name:'コイン',desc:'ステージギミック。試合の始めに盤面に3枚置かれる。最初に触れた玉の点に+5して消える。',stage:1,
    fp:p=>[[p.x,p.y,p.x,p.y,COIN_R+2]],
    pass(w,b,p){if(p.hp<=0)return false;const dx=b.x-p.x,dy=b.y-p.y,r=COIN_R+BR;if(dx*dx+dy*dy>=r*r)return false;
      b.val+=COIN_V;p.hp=0;w.ev.push({t:'coin',x:p.x,y:p.y,v:b.val});return false},
    view({ol,add,ghost,base}){ // 金色の円盤が回る
      const piv=add(new THREE.Group());piv.position.z=1.8;const c=M(new THREE.CylinderGeometry(COIN_R/10,COIN_R/10,.35,28),ghost?base:toon('#ffd23f'),ol);c.rotation.x=Math.PI/2;piv.add(c);
      const tag=add(textSprite('+'+COIN_V,'#ffd23f'));tag.position.set(0,0,DEP+1.6);tag.scale.set(2.2,1.1,1);
      return()=>{piv.rotation.z=performance.now()/1000*3}},
    fx:{coin(e){floaty(e.x,e.y-16,'+'+COIN_V+'!','#ffb800');debris(e.x,e.y,'#ffd23f',12);SFX.play('gate',{x:e.x,v:e.v})}},
    icon:()=>`<circle cx="20" cy="20" r="14" fill="#ffd23f" stroke="#1d2550" stroke-width="2.5"/><circle cx="20" cy="20" r="9" fill="none" stroke="#e0a800" stroke-width="2.5"/><text x="20" y="25" font-size="12" font-weight="800" text-anchor="middle" fill="#1d2550">+</text>`},

  /* かくれ線:置いた人にしか見えない線。ふつうの線のように一筆でなぞって引く(長さ HID_INK まで、当たり判定あり)。玉が一度でも当たると全員に見えるようになる。
     ほかの人に場所が分からないよう、重なりの判定に入らない(かくれ線の上にも、かくれ線を他の物の上にも置ける) */
  hidden:{name:'かくれ線',desc:'置いた人にしか見えない線を、なぞって引く(200pxまで)。玉が当たると全員に見えるようになる。',hidden:1,hint:'かくれ線:相手には見えない線をなぞって引く(玉が当たるとばれる)',
    init(x,y,ex){const pts=ex&&Array.isArray(ex.pts)?ex.pts.slice(0,200).map(q=>Array.isArray(q)?[Math.round(+q[0]||0),Math.round(+q[1]||0)]:[x,y]):[[x,y]];return{seen:ex&&ex.seen?1:0,pts:pts.length?pts:[[x,y]]}},
    fp(p){const P=p.st.pts,o=[];if(P.length<2)return[[p.x,p.y,p.x,p.y,LR]];for(let i=1;i<P.length;i++)o.push([P[i-1][0],P[i-1][1],P[i][0],P[i][1],LR]);return o},
    shapes(p){const P=p.st.pts,o=[];for(let i=1;i<P.length;i++)o.push(S(P[i-1][0],P[i-1][1],P[i][0],P[i][1],LR,{pid:p.id}));return o},
    hit(w,b,p){if(!p.st.seen){p.st.seen=1;w.ev.push({t:'reveal',x:p.x,y:p.y})}},
    reset(p){p.st.seen=0},
    check:(c,part)=>part?'':hidErr(c),
    path:{ink:()=>HID_INK,min:HID_MIN,start:'なぞって線を引いてください',short:'かくれ線は、なぞって引きます',full:n=>`かくれ線の長さはここまで(${n}px)`},
    ready:p=>p.st.pts.length>1,
    rnd:(R,x,y)=>({pts:strokeOf([[x,y],clampPt(x+Math.floor(R()*161)-80,y+Math.floor(R()*121)-20)].map(q=>[Math.round(q[0]),Math.round(q[1])]),HID_INK)}),
    intent:c=>({pts:c.p.slice(0,200).map(q=>Array.isArray(q)?[Math.round(+q[0]||0),Math.round(+q[1]||0)]:[0,0])}),
    view({ol,g,p,add,mat,ghost,cx,cy}){ // 線と同じ丸い棒をつないだもの。見えるのは置いた人だけ(当たったら全員)。見つかる前は半透明
      const P=p.st.pts;for(let i=1;i<P.length;i++){const m=add(localCap(P[i-1][0]-cx,P[i-1][1]-cy,P[i][0]-cx,P[i][1]-cy,LR,mat,ghost?false:ol));m.position.z=.4}
      if(ghost)return;
      return()=>{const s=!!p.st.seen;g.visible=s||sees(p);mat.transparent=!s;mat.opacity=s?1:.45}},
    fx:{reveal(e){floaty(e.x,e.y-14,'見つけた!','#ffffff');boom(e.x,e.y);SFX.play('hit',{x:e.x,v:400})}},
    icon:(c,st)=>`<path d="M5 30 C12 8 22 34 35 10" stroke="${c}" stroke-width="6" fill="none" stroke-linecap="round" stroke-dasharray="3 6" ${st}/><circle cx="20" cy="20" r="6" fill="#fff" stroke="#1d2550" stroke-width="2"/><circle cx="20" cy="20" r="2.5" fill="#1d2550"/>`,
    cpu:{
      cand(C,x,y,Rn){const ctl=[[x,y],[x+(Rn()-.5)*200,y+(Rn()-.3)*120]];return{ex:{pts:hidPts(ctl)},ctl}},   // よく通る場所から短く引く
      mut(C,c,Rn,j,r){const ctl=c[5].map(q=>q.slice());if(r<.5){const dx=j(),dy=j();for(const q of ctl){q[0]+=dx;q[1]+=dy}}else{const q=ctl[1];q[0]+=j()*2;q[1]+=j()*2}
        const z=clampPt(ctl[0][0],ctl[0][1]);ctl[0]=[Math.round(z[0]),Math.round(z[1])];return['hidden',0,ctl[0][0],ctl[0][1],{pts:hidPts(ctl)},ctl]}}},

  /* 磁石:半径 MAG_R の中で、2点以上の玉は引き寄せ、1点の玉ははじく(中心に近いほど強い)。本体には当たる */
  magnet:{name:'磁石',desc:'まわりの2点以上の玉は引き寄せ、1点の玉ははじく。',
    fp:p=>[[p.x,p.y,p.x,p.y,MAG_B+3]],
    shapes:p=>[C(p.x,p.y,MAG_B,{pid:p.id})],
    pass(w,b,p){if(b.proj)return false;const dx=p.x-b.x,dy=p.y-b.y,d2=dx*dx+dy*dy;if(d2>=MAG_R*MAG_R||d2<1e-9)return false;const d=Math.sqrt(d2),k=MAG_A*DT*(1-d/MAG_R)*(b.val>=2?1:-1);b.vx+=dx/d*k;b.vy+=dy/d*k;return false},
    view({ol,p,add,mat,ghost,base}){ // U字の磁石と、引く(赤)・はじく(青)の輪
      const piv=add(new THREE.Group());piv.position.z=1.2;
      const u=M(new THREE.TorusGeometry(.75,.32,10,24,Math.PI),mat,ol);u.rotation.z=Math.PI;piv.add(u);
      for(const[s,c]of[[-1,'#e8455a'],[1,'#3d7bff']]){const t=M(boxGeo(.64,.55,.64),ghost?mat:toon(c),ol);t.position.set(s*.75,.25,0);piv.add(t)}
      const ring=add(new THREE.Mesh(new THREE.RingGeometry(MAG_R/10-.25,MAG_R/10,48),ghost?base:new THREE.MeshBasicMaterial({color:'#e8455a',transparent:true,opacity:.25,depthWrite:false,side:THREE.DoubleSide})));ring.position.z=.06;ring.renderOrder=2;
      return()=>{const t=performance.now()/1000;const s=1-((t*.8)%1)*.6;ring.scale.set(s,s,1)}},
    hint:'磁石:2点以上の玉を引き寄せ、1点の玉をはじく',
    icon:(c,st)=>`<path d="M10 8 V22 A10 10 0 0 0 30 22 V8" stroke="${c}" stroke-width="8" fill="none" ${st}/><rect x="6" y="5" width="8" height="7" fill="#e8455a"/><rect x="26" y="5" width="8" height="7" fill="#3d7bff"/>`},

  /* 低重力エリア:半径 LG_R の円の中では重力が LG_K だけ弱まる(玉に上向きの力を足す)。当たり判定なし。線は円の中にも引ける */
  lowg:{name:'低重力エリア',desc:'円の中は重力が弱く、玉がふわっと落ちる。円の中にも線を引ける。',
    fp:p=>[[p.x,p.y,p.x,p.y,LG_FP]],
    pass(w,b,p){if(b.proj)return false;const dx=b.x-p.x,dy=b.y-p.y;if(dx*dx+dy*dy<LG_R*LG_R)b.vy-=RS.g*LG_K*DT;return false},
    view({p,add,ghost,base}){ // うっすら青い円と、ゆっくり昇る泡
      const disc=add(new THREE.Mesh(new THREE.CircleGeometry(LG_R/10,48),ghost?base:new THREE.MeshBasicMaterial({color:'#9fd8ff',transparent:true,opacity:.22,depthWrite:false,side:THREE.DoubleSide})));disc.position.z=.3;
      const rim=add(new THREE.Mesh(new THREE.RingGeometry(LG_R/10-.18,LG_R/10,48),ghost?base:new THREE.MeshBasicMaterial({color:'#5aa9e6',transparent:true,opacity:.7,depthWrite:false})));rim.position.z=.32;
      disc.renderOrder=2;rim.renderOrder=2;
      const bub=[];for(let i=0;i<6;i++){const m=new THREE.Mesh(new THREE.CircleGeometry(.28,12),ghost?base:new THREE.MeshBasicMaterial({color:'#ffffff',transparent:true,opacity:.8,depthWrite:false}));m.position.z=.34;m.renderOrder=3;add(m);bub.push([m,(i*.37)%1,(i*2.3)%1*1.4-.7])}
      return()=>{const t=performance.now()/1000,R=LG_R/10;for(const[m,o,x]of bub){const u=(t*.25+o)%1,yy=-R*.8+u*R*1.6;m.position.x=x*R*Math.sqrt(Math.max(0,1-(yy/R)**2));m.position.y=yy;if(!ghost)m.material.opacity=.8*Math.sin(u*Math.PI)}}},
    hint:'低重力エリア:円の中は重力が弱い',
    icon:()=>`<circle cx="20" cy="20" r="15" fill="#9fd8ff" stroke="#5aa9e6" stroke-width="2.5"/><path d="M20 28 V12 M14 18 L20 12 L26 18" stroke="#1d2550" stroke-width="3" fill="none" stroke-linecap="round"/>`},

  /* ピニャータ:耐久100。玉が当たるたびに PIN_HIT 減る(爆発でも減る)。壊れると玉 PIN_B 個とコイン PIN_C 枚が飛び出す */
  pinata:{name:'ピニャータ',desc:'玉が当たるたびに耐久が10減る。壊れると玉8個とコイン3枚が飛び出す。',
    fp:p=>[[p.x,p.y,p.x,p.y,PIN_R+3]],
    shapes:p=>[C(p.x,p.y,PIN_R,{pid:p.id})],
    hit(w,b,p){p.hp-=PIN_HIT},
    broke(w,p){for(let k=0;k<PIN_B;k++){const d=R120[64+k*7],b=addBall(w,p.x+d[0]*(PIN_R*.5),p.y+d[1]*(PIN_R*.5),d[0]*PIN_V,d[1]*PIN_V);b.hs=0}
      for(let k=0;k<PIN_C;k++){const d=R120[15+k*15],q=clampPt(p.x+d[0]*PIN_CR,p.y+d[1]*PIN_CR);addPiece(w,makePiece(null,'coin',0,Math.round(q[0]),Math.round(q[1]),-1))}
      w.ev.push({t:'pinata',x:p.x,y:p.y})},
    view({ol,p,add,mat,ghost}){ // カラフルな星形の張りぼて(壊れかけると揺れる)
      const piv=add(new THREE.Group());piv.position.z=1.6;const cols=['#ff5fa2','#ffd23f','#5aa9e6','#7ee0c3','#ff8a1a'];
      const body=M(new THREE.IcosahedronGeometry(PIN_R/10*.85,0),mat,ol);piv.add(body);
      for(let i=0;i<5;i++){const c=M(new THREE.ConeGeometry(.42,1.1,8),ghost?mat:toon(cols[i]),ol);const a=i*Math.PI*2/5+Math.PI/2;c.position.set(Math.cos(a)*1.75,Math.sin(a)*1.75,0);c.rotation.z=a-Math.PI/2;piv.add(c)}
      return()=>{const hurt=1-Math.max(0,p.hp)/100,t=performance.now()/1000;piv.rotation.z=Math.sin(t*(3+hurt*14))*(.06+hurt*.3)}},
    fx:{pinata(e){boom(e.x,e.y);for(const c of['#ff5fa2','#ffd23f','#5aa9e6','#7ee0c3'])debris(e.x,e.y,c,8);floaty(e.x,e.y-20,'パカーン!','#ff5fa2');SFX.play('break',{x:e.x})}},
    hint:'ピニャータ:壊れると玉とコインが飛び出す',
    icon:(c,st)=>`<path d="M20 4 L24 15 L36 15 L26 22 L30 34 L20 27 L10 34 L14 22 L4 15 L16 15 Z" fill="${c}" ${st}/><circle cx="20" cy="20" r="4" fill="#ffd23f"/>`},

  /* 鬼の首:横顔の石像。向いている方へ、ONI_T ティックごとに ONI_ON ティックのあいだ火を吹く。火(長さ ONI_L、半幅 ONI_W)に入った玉は消え、線とギミックは焼けて耐久が減る。
     火の時刻は盤面のティック数 w.tick で決まる(全員同じ)。本体には当たる */
  oni:{name:'火炎放射器',desc:'2.5秒ごとに、向いている方へ炎を噴く。炎に入った玉は消え、線やギミックは焼けて少しずつ壊れる。',rot:1,
    fp:p=>[[p.x,p.y,p.x,p.y,ONI_B+3]],
    shapes:p=>[C(p.x,p.y,ONI_B,{pid:p.id})],
    tick(w,p){if(w.tick%ONI_T===ONI_T-ONI_ON)w.ev.push({t:'oniFire',x:p.x,y:p.y});if(oniOn(w.tick))oniBurn(w,p)},
    pass(w,b,p){if(!oniOn(w.tick))return false;const d=dirOf(p.a);if(!inBand(b,p,d,ONI_L,ONI_W))return false;b.dead='fire';w.ev.push({t:'vanish',x:b.x,y:b.y,why:'fire',bid:b.id});return true},
    view({ol,p,add,mat,ghost,base,rz}){ // 赤い燃料タンク(ベルト・圧力計)と金属のノズル、先の種火。噴くと3重の炎と流れる炎の模様、火の粉と煙
      const piv=add(new THREE.Group());piv.rotation.z=rz;const R=ONI_B/10,red=ghost?mat:toon('#e8453c'),steel=ghost?mat:toon('#b9c2d6'),dark=ghost?mat:toon('#3a3f55');
      const tank=M(new THREE.CylinderGeometry(R*.62,R*.62,R*1.5,20),red,ol);tank.rotation.z=Math.PI/2;tank.position.set(-R*.25,0,1.5);piv.add(tank);
      for(const sx of[-.55,.15]){const cap=M(new THREE.SphereGeometry(R*.62,16,10),red,ol);cap.scale.set(.35,1,1);cap.position.set(-R*.25+(sx<0?-R*.75:R*.75),0,1.5);if(sx<0)piv.add(cap)}
      for(const bx of[-.55,.1]){const band=M(new THREE.TorusGeometry(R*.64,.09,8,24),dark);band.rotation.y=Math.PI/2;band.position.set(bx*R,0,1.5);piv.add(band)}
      const gauge=M(new THREE.CylinderGeometry(.28,.28,.14,16),ghost?mat:white,ol);gauge.rotation.x=Math.PI/2;gauge.position.set(-R*.3,0,1.5+R*.66);piv.add(gauge);
      const needle=M(boxGeo(.04,.22,.05),dark);needle.position.set(-R*.3,0,1.5+R*.75);piv.add(needle);
      const pipe=M(new THREE.CylinderGeometry(.22,.22,R*.7,12),steel,ol);pipe.rotation.z=Math.PI/2;pipe.position.set(R*.75,0,1.5);piv.add(pipe);
      const nozzle=M(new THREE.CylinderGeometry(.42,.28,.7,14),steel,ol);nozzle.rotation.z=-Math.PI/2;nozzle.position.set(R*1.2,0,1.5);piv.add(nozzle);
      const tip=R*1.55;   // ノズルの先(ここから炎が出る)
      const pilot=new THREE.Mesh(new THREE.SphereGeometry(.2,10,8),ghost?base:new THREE.MeshBasicMaterial({color:'#6fc8ff',transparent:true,opacity:.9,depthWrite:false}));pilot.position.set(tip+.1,0,1.5);piv.add(pilot);
      const guide=new THREE.Mesh(new THREE.PlaneGeometry(ONI_L/10,ONI_W*2/10),ghost?base:new THREE.MeshBasicMaterial({color:'#ff7a1a',transparent:true,opacity:.1,depthWrite:false}));guide.position.set(ONI_L/20+tip*.5,0,.07);guide.renderOrder=2;piv.add(guide);
      if(ghost)return;
      const L=ONI_L/10-tip*.4,cone=(rad,len,col,op)=>{const m=new THREE.Mesh(new THREE.ConeGeometry(rad,len,18,1,true),new THREE.MeshBasicMaterial({color:col,transparent:true,opacity:op,depthWrite:false,side:THREE.DoubleSide}));m.rotation.z=Math.PI/2;m.position.set(tip+len/2,0,1.5);piv.add(m);return m};
      const outer=cone(ONI_W/10*1.05,L,'#ff4a1f',.7),mid=cone(ONI_W/10*.72,L*.85,'#ff9a1f',.8),core=cone(ONI_W/10*.32,L*.55,'#fff4b0',.95);outer.renderOrder=6;mid.renderOrder=7;core.renderOrder=8;
      const strip=new THREE.Mesh(new THREE.PlaneGeometry(L,ONI_W*1.8/10),new THREE.MeshBasicMaterial({map:flameTexOni,transparent:true,depthWrite:false}));strip.position.set(tip+L/2,0,2.4);strip.renderOrder=9;piv.add(strip);
      const flames=[outer,mid,core,strip];let lastSp=0,lastSm=0;const d=dirOf(p.a);
      return()=>{const on=!!live&&oniOn(world.tick),warn=!!live&&!on&&(world.tick%ONI_T)>=ONI_T-ONI_ON-30,t=performance.now()/1000;
        flames.forEach(f=>f.visible=on);
        if(on){const f=1+Math.sin(t*40)*.07,g=1+Math.sin(t*27+1)*.05;outer.scale.set(f,1,f);mid.scale.set(g,1+Math.sin(t*31)*.04,g);core.scale.set(f,1,f);flameTexOni.offset.x=-(t*2.6)%1;
          if(t-lastSp>.05){lastSp=t;const u=ONI_B+Math.random()*ONI_L*.95,v=(Math.random()-.5)*ONI_W*1.6;sparks(p.x+d[0]*u-d[1]*v,p.y+d[1]*u+d[0]*v,Math.random()<.5?'#ffd23f':'#ff7a3d',1,6,DEP+1.8)}   // 火の粉
          if(t-lastSm>.16){lastSm=t;const u=ONI_B+ONI_L*.95;puffs(p.x+d[0]*u,p.y+d[1]*u,d[0]*.5,-d[1]*.5+.3,1)}}   // 先から煙
        const pk=warn?1.8+Math.sin(t*30)*.4:on?1.2:1+Math.sin(t*9)*.15;pilot.scale.setScalar(pk);pilot.material.color.set(on?'#ffd23f':'#6fc8ff');   // 種火:噴く前は大きく揺れる
        nozzle.material=warn||on?toon(on?'#ff8a3d':'#ffb36b'):steel;   // 噴く前・噴いている間はノズルが赤熱
        piv.position.x=warn?Math.sin(t*60)*.06:0;needle.rotation.y=warn||on?-1.1:Math.sin(t*2)*.2;
        guide.material.opacity=on?.28:warn?.18:.08}},
    fx:{oniFire(e){SFX.play('flame',{x:e.x})}},
    hint:'火炎放射器:向いている方へときどき炎を噴く(炎に入った玉は消える)',
    icon:(c,st)=>`<rect x="3" y="12" width="17" height="15" rx="6" fill="#e8453c" stroke="#1d2550" stroke-width="2.5"/><rect x="19" y="17" width="8" height="5" fill="#b9c2d6" stroke="#1d2550" stroke-width="2"/><path d="M27 19.5 C31 12 37 15 38 19.5 C37 24 31 27 27 19.5 Z" fill="#ff7a1a"/><path d="M28 19.5 C31 16 34 17 35 19.5 C34 22 31 23 28 19.5 Z" fill="#ffe27a"/><rect x="3" y="31" width="24" height="5" rx="2" fill="${c}" ${st}/>`},

  /* カニ:置いた所に潜っていて、玉を落とす段階(ラウンド)の始めごとに、そこから出てくる(round で潜った状態に戻り、最初のティックで出る)。
     重力で落ちて線やギミックの上に乗り、ゆっくり横に歩く(向きを変える時刻は種から)。2秒おきに3つずつ玉を放物線で撃ち出す。
     線の端から落ちることもあり、ゴールの線まで落ちると消える(点は入らない)。出てから CRAB_LIFE で砂に潜って消える(落下を終わらせるため)。
     st.s:0=潜っている 1=歩いている 2=もういない。st.x,st.y,vx,vy,dir:位置と速さと向き、st.t0:出た時刻、st.nt:次に向きを変える時刻、st.nf:次に撃つ時刻 */
  crab:{name:'カニ',desc:'置いた所に潜っていて、毎ラウンド(落下)の始めにそこから出てくる(ラウンドの終わりに置いた所へ戻る)。ゆっくり横に歩きながら、2秒おきに玉を3つずつ放物線で撃ち出す。向きを変えるタイミングはランダムで、線の端から落ちることもある。ゴールの線まで落ちると消える(点は入らない)。出てから15秒で砂に潜って消える。',
    init:(x,y,ex)=>({s:ex&&ex.s===2?2:0,x,y,vx:0,vy:0,dir:1,t0:0,nt:0,nf:0,k:0}),reset(p){Object.assign(p.st,{s:0,x:p.x,y:p.y,vx:0,vy:0,dir:1,t0:0,nt:0,nf:0,k:0})},round(w,p){GIM.crab.reset(p)},   // ラウンド(落下)の始めに置いた所へ戻り、また出てくる
    fp:p=>p.st.s===2?[]:[[p.x,p.y,p.x,p.y,CRAB_R+3]],
    shapes:p=>p.st.s===1?[C(p.st.x,p.st.y,CRAB_R,{pid:p.id,nodmg:1})]:[],
    busy:p=>p.st.s===1&&p.hp>0,
    tick(w,p){const st=p.st;if(st.s===2||p.hp<=0)return;
      if(st.s===0){st.s=1;st.x=p.x;st.y=p.y;st.vx=0;st.vy=0;st.t0=w.tick;st.dir=rng(w.seed,p.id,1,91)<.5?-1:1;st.nt=w.tick+crabTurn(w,p,0);st.nf=w.tick+CRAB_FIRE;w.ev.push({t:'crabIn',x:st.x,y:st.y});return}
      if(w.tick-st.t0>=CRAB_LIFE){st.s=2;w.ev.push({t:'crabOut',x:st.x,y:st.y,dig:1});return}   // 寿命:砂に潜って消える
      if(w.tick>=st.nt){st.dir=-st.dir;st.k++;st.nt=w.tick+crabTurn(w,p,st.k)}   // ランダムな切り返し
      if(w.tick>=st.nf){st.nf=w.tick+CRAB_FIRE;for(let i=0;i<3;i++){const u=rng(w.seed,p.id,st.nf*3+i,92),v=rng(w.seed,p.id,st.nf*3+i,93),b=addBall(w,Math.round(st.x+(i-1)*12),Math.round(st.y-CRAB_R-BR-2),(i-1)*170+(u-.5)*60,-(480+v*80));b.hs=0}
        w.ev.push({t:'crabShot',x:st.x,y:st.y})}
      const sh=shapesNow(w);for(let k=0;k<SUB;k++){if(crabStep(w,p,sh)){st.s=2;w.ev.push({t:'crabOut',x:st.x,y:GOALY});return}}},
    view({ol,p,add,mat,ghost}){ // 潜っている間は砂の山と目。出ると赤いカニ(はさみ・足)が歩く
      const red=ghost?mat:toon('#ff5a4a'),mound=add(M(new THREE.SphereGeometry(1.3,16,10),ghost?mat:toon('#e9cf8f'),ol));mound.scale.set(1,1,.35);mound.position.z=.3;
      const eyes=[];for(const s of[-1,1]){const e=M(new THREE.SphereGeometry(.22,10,8),ghost?mat:white,ol);e.position.set(s*.35,.2,.9);add(e);eyes.push(e)}
      const crab=add(new THREE.Group());const body=M(new THREE.SphereGeometry(CRAB_R/10,18,12),red,ol);body.scale.set(1.25,.8,.7);body.position.z=1.2;crab.add(body);
      for(const s of[-1,1]){const st2=M(new THREE.CylinderGeometry(.07,.07,.5,6),red);st2.position.set(s*.4,.55,1.6);crab.add(st2);const e=M(new THREE.SphereGeometry(.2,10,8),ghost?mat:white,ol);e.position.set(s*.4,.8,1.8);crab.add(e)}
      const claws=[];for(const s of[-1,1]){const g=new THREE.Group();g.position.set(s*1.75,.45,1.3);const c=M(new THREE.SphereGeometry(.5,12,8),red,ol);c.scale.set(1,.75,.6);g.add(c);const cut=M(boxGeo(.5,.12,.4),ghost?mat:toon('#c73a2e'));cut.position.set(s*.25,.1,0);g.add(cut);crab.add(g);claws.push(g)}
      const legs=[];for(const s of[-1,1])for(let j=0;j<3;j++){const l=M(new THREE.CylinderGeometry(.08,.08,.8,6),red);l.position.set(s*(1+j*.12),-.45-j*.15,1.1);l.rotation.z=s*(.9+j*.2);crab.add(l);legs.push(l)}
      if(ghost){crab.visible=false;return}
      return()=>{const st=p.st,t=performance.now()/1000;mound.visible=st.s===0;eyes.forEach(e=>{e.visible=st.s===0;e.position.z=.9+Math.sin(t*3)*.05});crab.visible=st.s===1;
        if(st.s===1){crab.position.set((st.x-p.x)/10,-(st.y-p.y)/10,0);crab.rotation.z=Math.sin(t*10)*.05;legs.forEach((l,i)=>{l.rotation.x=Math.sin(t*14+i*1.3)*.5});claws.forEach((g,i)=>{g.rotation.z=Math.sin(t*6+i)*.2})}}},
    fx:{crabIn(e){puffs(e.x,e.y,0,.4,4);SFX.play('tunOut',{x:e.x})},crabShot(e){sparks(e.x,e.y-20,'#ff9a8a',5,10);SFX.play('shoot',{x:e.x})},crabOut(e){puffs(e.x,e.y,0,.5,e.dig?6:3);SFX.play('vanish',{x:e.x})}},
    hint:'カニ:置いた所に潜り、次の落下の始めに出てきて歩きながら玉を撃つ',
    icon:(c,st)=>`<ellipse cx="20" cy="22" rx="11" ry="7" fill="#ff5a4a" stroke="#1d2550" stroke-width="2.5"/><circle cx="7" cy="14" r="4" fill="#ff5a4a" stroke="#1d2550" stroke-width="2"/><circle cx="33" cy="14" r="4" fill="#ff5a4a" stroke="#1d2550" stroke-width="2"/><circle cx="16" cy="13" r="2" fill="#fff" stroke="#1d2550" stroke-width="1.5"/><circle cx="24" cy="13" r="2" fill="#fff" stroke="#1d2550" stroke-width="1.5"/><path d="M10 28 L6 33 M14 29 L12 34 M30 28 L34 33 M26 29 L28 34" stroke="#1d2550" stroke-width="2"/><rect x="3" y="35" width="24" height="4" rx="2" fill="${c}" ${st}/>`},

  /* 一方通行の柵:矢印の向き(棒に垂直)には通り抜けられ、反対から来た玉ははね返す。壊れない */
  oneway:{name:'一方通行の柵',desc:'矢印の向きにだけ通れる柵。反対側から来た玉ははね返す。',rot:1,
    fp(p){const d=dirOf(p.a);return[[p.x-d[0]*OW_H,p.y-d[1]*OW_H,p.x+d[0]*OW_H,p.y+d[1]*OW_H,6]]},
    pass(w,b,p){if(b.proj)return false;const d=dirOf(p.a),nx=-d[1],ny=d[0];   // 通れる向き n
      const c=closest(b.x,b.y,p.x-d[0]*OW_H,p.y-d[1]*OW_H,p.x+d[0]*OW_H,p.y+d[1]*OW_H),dx=b.x-c[0],dy=b.y-c[1],d2=dx*dx+dy*dy,R=BR+OW_T;
      if(d2>=R*R)return false;const sn=(b.x-p.x)*nx+(b.y-p.y)*ny;if(sn<=0)return false;   // 通る前の側(-n)にいる玉は素通り
      const vn=b.vx*nx+b.vy*ny;if(vn>=0)return false;                                       // 通り抜けた側(+n)から柵へ向かう玉だけはね返す
      const dd=Math.sqrt(d2);let ux=nx,uy=ny;if(dd>1e-9){ux=dx/dd;uy=dy/dd}b.x=c[0]+ux*R;b.y=c[1]+uy*R;
      const vu=b.vx*ux+b.vy*uy;if(vu<0){b.vx-=(1+RS.eBlock)*vu*ux;b.vy-=(1+RS.eBlock)*vu*uy}
      if(vn<-20)w.ev.push({t:'hit',pid:p.id,x:b.x,v:-vn});return false},
    view({ol,p,add,mat,ghost,base,L,d,cx,cy}){ // 2本の柱と柵、通れる向きの矢印
      const e=[L(cx-d[0]*OW_H,cy-d[1]*OW_H),L(cx+d[0]*OW_H,cy+d[1]*OW_H)];
      for(const[px,py]of e){const c=add(M(cylGeo(.38,DEP+.6),mat,ol));c.position.set(px,py,0)}
      const bar=add(localCap(e[0][0]*10,-e[0][1]*10,e[1][0]*10,-e[1][1]*10,3,mat,ol));bar.position.z=.6;
      const n=[-d[1],d[0]];for(const s of[-.5,.5]){const ar=add(M(new THREE.CircleGeometry(.75,3),ghost?mat:toon('#ffd23f'),ol));const ax=e[0][0]+(e[1][0]-e[0][0])*(.5+s*.6),ay=e[0][1]+(e[1][1]-e[0][1])*(.5+s*.6);ar.position.set(ax+n[0]*1.1,ay-n[1]*1.1,.9);ar.rotation.z=Math.atan2(-n[1],n[0])}},   // 通れる向きを指す三角
    hint:'一方通行の柵:矢印の向きにだけ通れる',
    icon:(c,st)=>`<rect x="4" y="22" width="32" height="6" rx="3" fill="${c}" ${st}/><path d="M20 20 V6 M13 12 L20 5 L27 12" stroke="#1d2550" stroke-width="3.5" fill="none" stroke-linecap="round"/><path d="M20 30 V38" stroke="#e8455a" stroke-width="3" stroke-dasharray="2 3"/>`},

  /* 反重力ゾーン:半径 AG_R の円の中では重力が逆向きになる(玉に上向きの力 g×AG_K を足す。正味で上へ g×(AG_K-1))。速い玉は抜けるが、遅い玉ははね上げられる */
  antig:{name:'反重力ゾーン',desc:'円の中は重力が逆向きになり、玉が上へ押し上げられる。速い玉は通り抜けるが、遅い玉ははね返される。玉が入ってから2秒で、その玉には効かなくなる。',
    fp:p=>[[p.x,p.y,p.x,p.y,LG_FP]],
    pass(w,b,p){if(b.proj)return false;const dx=b.x-p.x,dy=b.y-p.y;if(dx*dx+dy*dy>=AG_R*AG_R)return false;
      const z=b.agz||(b.agz=[]);let e=z.find(q=>q[0]===p.id);if(!e){e=[p.id,b.age];z.push(e)}   // 初めて入った時刻をゾーンごとに覚える(打ち直しで消える)
      if(b.age-e[1]<AG_T)b.vy-=RS.g*AG_K*DT;return false},
    view({p,add,ghost,base}){ // うっすら赤紫の円と、速く昇る矢印
      const disc=add(new THREE.Mesh(new THREE.CircleGeometry(AG_R/10,48),ghost?base:new THREE.MeshBasicMaterial({color:'#ffb3e6',transparent:true,opacity:.25,depthWrite:false,side:THREE.DoubleSide})));disc.position.z=.3;disc.renderOrder=2;
      const rim=add(new THREE.Mesh(new THREE.RingGeometry(AG_R/10-.2,AG_R/10,48),ghost?base:new THREE.MeshBasicMaterial({color:'#e64fb0',transparent:true,opacity:.75,depthWrite:false})));rim.position.z=.32;rim.renderOrder=2;
      const ar=[];for(let i=0;i<5;i++){const m=new THREE.Mesh(new THREE.CircleGeometry(.45,3),ghost?base:new THREE.MeshBasicMaterial({color:'#ffffff',transparent:true,opacity:.85,depthWrite:false}));m.rotation.z=Math.PI/2;m.position.z=.34;m.renderOrder=3;add(m);ar.push([m,(i*.37)%1,((i*2.7)%1)*1.2-.6])}
      return()=>{const t=performance.now()/1000,R=AG_R/10;for(const[m,o,x]of ar){const u=(t*.7+o)%1,yy=-R*.8+u*R*1.6;m.position.x=x*R*Math.sqrt(Math.max(0,1-(yy/R)**2));m.position.y=yy;if(!ghost)m.material.opacity=.85*Math.sin(u*Math.PI)}}},
    hint:'反重力ゾーン:円の中は重力が逆向き',
    icon:()=>`<circle cx="20" cy="20" r="15" fill="#ffb3e6" stroke="#e64fb0" stroke-width="2.5"/><path d="M20 30 V10 M13 17 L20 10 L27 17 M13 25 L20 18 L27 25" stroke="#1d2550" stroke-width="3" fill="none" stroke-linecap="round"/>`},

  /* UFOボタン:玉が当たると押されて消え、置いた人のゴールの上端のあちこちから、UFO_MIN〜UFO_MAX 個の玉(1点ずつ)を落とす(個数は盤面の種から) */
  ufo:{name:'UFOボタン',desc:'玉が当たると(1ラウンドに1回)、置いた人のゴールの上から5〜10個の玉(1点ずつ)が降ってくる。押されると消え、そのラウンド(落下)の終わりに元に戻る。',
    init:()=>({used:0}),reset(p){p.st.used=0},round(w,p){p.st.used=0},   // ラウンド(落下)の始めに元に戻る
    fp:p=>[[p.x,p.y,p.x,p.y,BTN_R+3]],
    shapes:p=>p.st.used?[]:[C(p.x,p.y,BTN_R,{pid:p.id})],   // 押されたあとは、次のラウンドまで当たらない
    hit(w,b,p){if(p.st.used)return;p.st.used=1;const n=UFO_MIN+Math.min(UFO_MAX-UFO_MIN,Math.floor(rng(w.seed,p.id,b.id,77)*(UFO_MAX-UFO_MIN+1)));
      const s=gSlot(w,p.owner),x0=goalX(w.N,s)+BR+3,gw=goalW(w.N)-2*BR-6;
      for(let k=0;k<n;k++){let q;if(w.lnc){const o=dropOver(w,p.owner,p.id,k);q=addBall(w,o[0],o[1]-(k%3)*8,o[2],RS.drop)}else q=addBall(w,Math.round(x0+rng(w.seed,p.id,k,78)*gw),DIVY-24-(k%3)*20,0,RS.drop);q.hs=0}   // 首振りと釘の盤面では盤面の上から(釘で散らばる)
      w.ev.push({t:'ufo',x:p.x,y:p.y,n,gx:goalX(w.N,s)+goalW(w.N)/2,p:p.owner})},
    view({ol,p,add,mat,ghost}){ // 空飛ぶ円盤の形のボタン(ドームと、まわりの光)
      const piv=add(new THREE.Group());piv.position.z=1.3;
      const disk=M(new THREE.CylinderGeometry(BTN_R/10*1.15,BTN_R/10*.7,.55,24),ghost?mat:toon('#c9d2e8'),ol);disk.rotation.x=Math.PI/2;piv.add(disk);
      const dome=M(new THREE.SphereGeometry(BTN_R/10*.6,16,10,0,Math.PI*2,0,Math.PI/2),mat,ol);dome.rotation.x=Math.PI/2;dome.position.z=.25;piv.add(dome);
      const lights=[];for(let i=0;i<6;i++){const l=M(new THREE.SphereGeometry(.17,8,6),ghost?mat:toon('#ffd23f'));const a=i*Math.PI/3;l.position.set(Math.cos(a)*BTN_R/10*.95,Math.sin(a)*BTN_R/10*.95,.1);piv.add(l);lights.push(l)}
      return()=>{const t=performance.now()/1000;piv.visible=!p.st.used;piv.rotation.z=t*1.5;piv.position.z=1.3+Math.sin(t*3)*.15;lights.forEach((l,i)=>l.visible=((t*6+i)|0)%2===0)}},
    fx:{ufo(e){boom(e.x,e.y);beam(e.gx,PC[e.p]||'#ffd23f',true);floaty(e.gx,DIVY-60,'UFO! +'+e.n,'#7b5cff');SFX.play('canFire',{x:e.x})}},
    hint:'UFOボタン:当たると自分のゴールに玉が降る',
    icon:(c,st)=>`<ellipse cx="20" cy="24" rx="16" ry="6" fill="#c9d2e8" stroke="#1d2550" stroke-width="2.5"/><path d="M11 22 A9 9 0 0 1 29 22 Z" fill="${c}" ${st}/><circle cx="10" cy="25" r="1.8" fill="#ffd23f"/><circle cx="20" cy="27" r="1.8" fill="#ffd23f"/><circle cx="30" cy="25" r="1.8" fill="#ffd23f"/><path d="M14 31 L11 38 M26 31 L29 38" stroke="#7b5cff" stroke-width="2" opacity=".7"/>`},

  /* ドリルボタン:玉が当たると押されて消え、真下にゴールまで、玉2つ分の幅(DR_W×2)の穴を掘る(線とギミックを壊す) */
  /* ドリルボタン:当たると(1回だけ)刃が真下へ DR_V px/ティックで進み、通った幅 DR_W の線・ギミックを壊しながらゴールまで掘る。
     st.d=刃の進んだ深さ。掘っている間は盤面の時間を止めない(busy)。刃は玉をはね返すが、壊れない */
  drill:{name:'ドリルボタン',desc:'玉が当たると(1ラウンドに1回)、ドリルが真下にゆっくり進み、ゴールまで玉2つ分の幅の穴を掘る。通り道の線やギミックは壊れる。そのラウンド(落下)の終わりにボタンに戻る。',
    init:()=>({used:0,d:0}),reset(p){p.st.used=0;p.st.d=0},round(w,p){p.st.used=0;p.st.d=0},   // used:0=待ち 1=掘っている 2=掘り終わり。ラウンドの始めにボタンに戻る
    fp:p=>[[p.x,p.y,p.x,p.y,BTN_R+3]],
    shapes:p=>p.st.used===1?[C(p.x,p.y+p.st.d,BTN_R-2,{pid:p.id,nodmg:1})]:p.st.used===2?[]:[C(p.x,p.y,BTN_R,{pid:p.id})],
    hit(w,b,p){if(p.st.used)return;p.st.used=1;w.ev.push({t:'drill',x:p.x,y0:p.y-BTN_R,y1:GOALY})},
    busy:p=>p.st.used===1&&p.hp>0,
    tick(w,p){if(p.st.used!==1||p.hp<=0)return;const x=p.x,y0=p.y-BTN_R,d=Math.min(GOALY-p.y-BTN_R,p.st.d+DR_V),y1=p.y+d+BTN_R;p.st.d=d;
      wreck(w,p,(qx,qy,m)=>Math.abs(qx-x)-m<DR_W&&qy+m>=y0&&qy-m<=y1?999:0);
      if(!(d%24))w.ev.push({t:'drillD',x,y:y1});
      if(y1>=GOALY){p.st.used=2;w.ev.push({t:'drillE',x,y:GOALY})}},   // 掘り終わり(消えずに、次のラウンドまで休む)
    view({ol,p,add,mat,ghost,base,cx,cy}){ // 丸いボタンの上にドリルの刃。真下に掘る範囲をうっすら示す
      const piv=add(new THREE.Group());piv.position.z=1;
      const btn=M(new THREE.CylinderGeometry(BTN_R/10,BTN_R/10*1.1,.6,24),mat,ol);btn.rotation.x=Math.PI/2;piv.add(btn);
      const spin=new THREE.Group();spin.rotation.x=-Math.PI/2;spin.position.z=1.3;piv.add(spin);
      const bit=M(new THREE.ConeGeometry(.75,1.9,6),ghost?mat:toon('#b8c0d8'),ol);spin.add(bit);
      const len=(GOALY-cy)/10,lane=add(new THREE.Mesh(new THREE.PlaneGeometry(DR_W*2/10,len),ghost?base:new THREE.MeshBasicMaterial({color:'#8a5a2b',transparent:true,opacity:.1,depthWrite:false})));lane.position.set(0,-len/2,.07);lane.renderOrder=2;
      return()=>{const t=performance.now()/1000;   // 動き出したら、刃が下を向いて回りながら進む
        spin.visible=p.st.used!==2;if(p.st.used===1){spin.rotation.set(0,0,Math.PI);spin.position.set(0,-p.st.d/10-1,1);bit.rotation.y=t*30;btn.scale.z=.4}else if(p.st.used===2)btn.scale.z=.4;else{spin.rotation.set(-Math.PI/2,0,0);spin.position.set(0,0,1.3);btn.scale.z=1;bit.rotation.y=t*6}}},
    fx:{drill(e){boom(e.x,e.y0);floaty(e.x,e.y0-16,'ドリル!','#8a5a2b');SFX.play('boom',{x:e.x})},
      drillD(e){debris(e.x,e.y,'#8a5a2b',3)},drillE(e){debris(e.x,e.y,'#8a5a2b',8);SFX.play('boom',{x:e.x})}},
    hint:'ドリルボタン:当たると真下に穴を掘る',
    icon:(c,st)=>`<circle cx="20" cy="29" r="9" fill="${c}" ${st}/><path d="M14 22 L20 3 L26 22 Z" fill="#b8c0d8" stroke="#1d2550" stroke-width="2.5" stroke-linejoin="round"/><path d="M16 15 L24 13 M17 10 L23 9" stroke="#1d2550" stroke-width="1.8"/>`},

  /* 大岩シューター:落下が始まったときと、そのあと18秒ごとに、向いている方へ大岩を出す(ふつうの玉が盤面にある間だけ)。
     大岩は玉より大きく重く、当たった線・ギミックを玉の10倍削る。点はなく、ゲート・トンネル・コインなどは素通り。止まっても爆発せず静かに消える。
     ゴールに入ると、そのゴールは5秒間使えない(入った玉は消える) */
  rock:{name:'大岩シューター',desc:'落下の始めと、そのあと18秒ごとに大岩を撃ち出す。大岩は玉より大きく重く、当たった線やギミックを大きく削る。ゴールに入ると、そのゴールは5秒間使えなくなる(入った玉は消える)。',rot:1,
    init:()=>({t:0}),reset(p){p.st.t=0},
    fp:p=>[[p.x,p.y,p.x,p.y,ROCK_R+4]],
    shapes:p=>[C(p.x,p.y,ROCK_R,{pid:p.id})],
    tick(w,p){let on=false;for(const b of w.balls)if(!b.rock&&!b.dead){on=true;break}if(!on){p.st.t=0;return}
      if(p.st.t%ROCK_T===0){const d=dirOf(p.a),k=ROCK_R+ROCK_RR+3,b=addBall(w,Math.round(p.x+d[0]*k),Math.round(p.y+d[1]*k),d[0]*ROCK_V,d[1]*ROCK_V);b.rock=1;b.r=ROCK_RR;b.m=ROCK_M;b.val=0;w.ev.push({t:'rock',x:b.x,y:b.y,pid:p.id})}
      p.st.t++},
    view({ol,p,add,mat,ghost,rz}){ // 丸い台と、向いている方へ伸びる太い筒
      const piv=add(new THREE.Group());piv.rotation.z=rz;
      const body=M(new THREE.CylinderGeometry(ROCK_R/10,ROCK_R/10*1.1,1.4,20),mat,ol);body.rotation.x=Math.PI/2;body.position.z=.9;piv.add(body);
      const gun=M(new THREE.CylinderGeometry(.85,1,2.2,14),ghost?mat:toon('#7d7466'),ol);gun.rotation.z=-Math.PI/2;gun.position.set(1.6,0,1.4);piv.add(gun);
      const r=M(new THREE.IcosahedronGeometry(.75,0),ghost?mat:toon('#9a9083'),ol);r.position.z=2.2;piv.add(r);
      return()=>{gun.position.x=1.6-((p._f||0)*.5)}},
    fx:{rock(e){boom(e.x,e.y);SFX.play('boom',{x:e.x});const q=world.pieces.find(q=>q.id===e.pid);if(q)q._f=1},
      gclose(e){floaty(e.x,e.y-30,'使用不可!','#ff5f6d');debris(e.x,e.y,'#9a9083',10);SFX.play('timeup',{x:e.x})}},
    hint:'大岩シューター:向きを回して置く(18秒ごとに大岩)',
    icon:(c,st)=>`<circle cx="15" cy="22" r="10" fill="${c}" ${st}/><rect x="20" y="16" width="16" height="11" rx="3" fill="#7d7466" ${st}/><circle cx="15" cy="22" r="4" fill="#9a9083" ${st}/>`},

  /* α・Ζ:バンパーと同じくはじく(点は入らない)。同じ玉が、同じ人の α に触れてから Ζ に触れると、その人に50点。
     α を通った記録はやり直しゴール(打ち直し)で消える。同じ人の α と Ζ は AZ_D 以上離して置く */
  alpha:{name:'α',desc:'バンパーと同じようにはじく(点は入らない)。同じ玉が自分の α → Ζ の順に触れると50点(1人が置けるギミックが2つのとき。3つなら30点のように、多いほど少ない)。α・Ζ は1人それぞれ1つまで。やり直しゴールで打ち直された玉は α からやり直し。自分の Ζ の近くには置けない。耐久無限で、玉や爆発では壊れない。',inf:1,rot:1,
    fp:p=>GIM.bumper.fp(p),shapes:p=>GIM.bumper.shapes(p),
    hit(w,b,p){if(b.rock)return;const k=1<<p.owner;if(!((b.az|0)&k)){b.az=(b.az|0)|k;w.ev.push({t:'alpha',x:p.x,y:p.y,p:p.owner})}},
    check:(c,part,w)=>azOne(w,c)||(azNear(w,c,'zeta')?'自分の Ζ に近すぎます':''),face:azFace('zeta'),faceKey:azKey('zeta'),
    view:azView('α','#ffffff'),hitFx(p,e){p._f=1;SFX.play('bumper',{x:e.x,v:e.v})},
    fx:{alpha(e){floaty(e.x,e.y-26,'α','#ffd23f')},zeta(e){floaty(e.x,e.y-26,'+'+(e.v||AZ_PT)+'!','#ffd23f');boom(e.x,e.y);SFX.play('win',{x:e.x})}},
    hint:'α:同じ玉が α → Ζ で50点',
    icon:(c,st)=>`<rect x="8" y="8" width="24" height="24" rx="5" fill="${c}" ${st}/><text x="20" y="27" text-anchor="middle" font-size="18" font-weight="900" fill="#fff" stroke="#1d2550" stroke-width="1.5">α</text>`},
  zeta:{name:'Ζ',desc:'バンパーと同じようにはじく(点は入らない)。自分の α に触れた玉が触れると50点が自分に入る(1人が置けるギミックが多いほど少ない。α・Ζ は1人それぞれ1つまで)(1回で α の記録は消える)。自分の α の近くには置けない。耐久無限で、玉や爆発では壊れない。',inf:1,rot:1,
    fp:p=>GIM.bumper.fp(p),shapes:p=>GIM.bumper.shapes(p),
    hit(w,b,p){if(b.rock)return;const k=1<<p.owner;if((b.az|0)&k){const v=w.azPt||AZ_PT;b.az&=~k;w.tally[p.owner]+=v;w.ev.push({t:'zeta',x:p.x,y:p.y,p:p.owner,v});w.ev.push({t:'score',p:p.owner,v,x:p.x,y:p.y-24})}},
    check:(c,part,w)=>azOne(w,c)||(azNear(w,c,'alpha')?'自分の α に近すぎます':''),face:azFace('alpha'),faceKey:azKey('alpha'),
    view:azView('Ζ','#ffffff'),hitFx(p,e){p._f=1;SFX.play('bumper',{x:e.x,v:e.v})},
    hint:'Ζ:α に触れた玉が当たると50点',
    icon:(c,st)=>`<rect x="8" y="8" width="24" height="24" rx="5" fill="${c}" ${st}/><text x="20" y="27" text-anchor="middle" font-size="18" font-weight="900" fill="#fff" stroke="#1d2550" stroke-width="1.5">Ζ</text>`},

  /* 草の種:置いたところから、時間(盤面のティック)がたつにつれ、まわりに蔦をゆっくり伸ばす(半径 VINE_R=ブラックホールと同じまで)。
     蔦は線と同じ当たり判定で、区切りごとに耐久 VINE_HP(当たる・爆発・火・ドリルで減る)。種そのものには当たらない */
  seed:{name:'草の種',desc:'時間がたつにつれ、まわりにゆっくり網目の蔦を広げる(ブラックホールと同じ大きさまで)。蔦は線と同じように玉をはね返すが、耐久は20しかない。',
    init(x,y,ex){const seg=vineGen(x,y),vh=ex&&Array.isArray(ex.vh)&&ex.vh.length===seg.length?ex.vh.map(v=>Math.min(VINE_HP,+v||0)):seg.map(()=>VINE_HP);return{g:ex&&ex.g>0?Math.min(VINE_GMAX,ex.g|0):0,seg,vh}},
    reset(p){p.st.g=0;p.st.vh=p.st.seg.map(()=>VINE_HP)},
    fp:p=>[[p.x,p.y,p.x,p.y,10]],
    tick(w,p){if(p.st.g<VINE_GMAX)p.st.g++},
    shapes(p){const r=vineR(p),o=[],S0=p.st.seg;for(let i=0;i<S0.length;i++){const q=S0[i];if(q[4]<=r&&p.st.vh[i]>0)o.push(S(q[0],q[1],q[2],q[3],LR,{pid:p.id,vi:i,nodmg:1}))}return o},
    hit(w,b,p,s){if(s&&s.vi!=null){p.st.vh[s.vi]-=RS.hitDmg;if(p.st.vh[s.vi]<=0){const q=p.st.seg[s.vi];w.ev.push({t:'vine',x:(q[0]+q[2])/2,y:(q[1]+q[3])/2})}}},
    hurt(w,p,at){const r=vineR(p),S0=p.st.seg;for(let i=0;i<S0.length;i++){const q=S0[i];if(q[4]>r||p.st.vh[i]<=0)continue;const v=Math.max(at(q[0],q[1],LR),at(q[2],q[3],LR),at((q[0]+q[2])/2,(q[1]+q[3])/2,LR));
      if(v>0){p.st.vh[i]-=v;if(p.st.vh[i]<=0)w.ev.push({t:'vine',x:(q[0]+q[2])/2,y:(q[1]+q[3])/2})}}},
    view({ol,p,add,mat,ghost,base,cx,cy}){ // 種と芽。蔦は伸びた所・切れていない所だけ見せる(置く前の見本では伸びきった形を薄く)
      const sd=add(M(new THREE.SphereGeometry(.75,12,8),ghost?mat:toon('#8a5a2b'),ol));sd.scale.set(1,1.3,.6);sd.position.z=.5;
      const lf=add(M(new THREE.SphereGeometry(.45,10,6),ghost?mat:toon('#5ccf6b'),ol));lf.scale.set(1.6,.6,.3);lf.position.set(.4,.6,1);
      const vm=ghost?base:toon('#3fae5a'),ms=p.st.seg.map(q=>{const m=add(localCap(q[0]-cx,q[1]-cy,q[2]-cx,q[3]-cy,LR,vm,ghost?false:ol));m.position.z=.4;return m});
      const lim=add(new THREE.Mesh(new THREE.RingGeometry(VINE_R/10-.12,VINE_R/10,48),ghost?base:new THREE.MeshBasicMaterial({color:'#3fae5a',transparent:true,opacity:.35,depthWrite:false})));lim.position.z=.08;lim.renderOrder=2;
      if(ghost)return;
      return()=>{const r=vineR(p);ms.forEach((m,i)=>{m.visible=p.st.seg[i][4]<=r&&p.st.vh[i]>0})}},
    fx:{vine(e){debris(e.x,e.y,'#3fae5a',5)}},
    hint:'草の種:時間がたつと蔦が広がる',
    icon:(c,st)=>`<path d="M20 34 C20 24 12 22 8 14 M20 30 C22 20 30 18 33 10 M20 34 C18 26 26 24 28 30" stroke="#3fae5a" stroke-width="3.5" fill="none" stroke-linecap="round"/><ellipse cx="20" cy="33" rx="6" ry="4" fill="${c}" ${st}/><ellipse cx="12" cy="13" rx="4" ry="2.5" fill="#5ccf6b" transform="rotate(-35 12 13)"/>`}
};
/* 範囲に力をかけるギミックの共通部分:玉が向き d の帯(長さ L、半幅 hw)の中にいるか */
// 送風機の風が玉まで届くか:吹き出し口(玉と同じ横ずれの位置)から玉の中心までを線分で結び、間に線やギミックがあれば届かない
const fanBlocked=(b,p,d,sh)=>{if(!sh)return false;const rx=b.x-p.x,ry=b.y-p.y,v=-rx*d[1]+ry*d[0],sx=p.x+d[0]*FAN_R-d[1]*v,sy=p.y+d[1]*FAN_R+d[0]*v;return occluded(sh,sx,sy,b.x,b.y,p.id)};
// 描画用:風が中心の線上でどこまで届くか(px)
function fanReach(p){if(typeof world==='undefined'||!world.pieces.includes(p))return FAN_L;const d=dirOf(p.a),sh=lineShapes(world.pieces).concat(...world.pieces.filter(q=>!isLine(q)).map(gimShapes)),sx=p.x+d[0]*FAN_R,sy=p.y+d[1]*FAN_R;
  for(let u=FAN_R+8;u<=FAN_L;u+=8)if(occluded(sh,sx,sy,p.x+d[0]*u,p.y+d[1]*u,p.id))return Math.max(FAN_R+4,u-8);return FAN_L}
/* ブラックホール・UFO の玉を、置いた人のゴールの上あたりから落とし直す位置と横の速さ [x,y,vx]。
   首振りと釘の盤面(w.lnc)では、盤面のいちばん上(釘の上)の、ゴールの幅の1.5倍の範囲のどこかから、横向きの速さもばらけて落とす(行き先にランダムさを出す)。
   それ以外(前のレール)は前と同じく、ゴールの真ん中の真上からまっすぐ落とす */
function dropOver(w,seat,a,b){const s=gSlot(w,seat),gw=goalW(w.N),cx=goalX(w.N,s)+gw/2;
  if(!w.lnc)return[Math.round(cx),RAILY,0];
  const x=Math.round(Math.max(BR+4,Math.min(W-BR-4,cx+(rng(w.seed,a,b,81)-.5)*gw*1.5)));return[x,38,(rng(w.seed,a,b,82)*2-1)*RS.inherit*1.4]}
// カニ:半径、歩く速さ(px/秒)、撃つ間隔、寿命(ティック)
const CRAB_R=14,CRAB_V=35,CRAB_FIRE=120,CRAB_LIFE=900;
const crabTurn=(w,p,k)=>60+Math.floor(rng(w.seed,p.id,k,90)*181);   // 次に向きを変えるまで(1〜4秒)
/* カニを1サブステップ動かす:重力で落ち、線やギミックに当たれば押し返して、上に乗っていれば横に歩く。盤面の左右の端で向きを変える。
   ゴールの線より下まで落ちたら true(消える) */
function crabStep(w,p,sh){const st=p.st,R=CRAB_R;st.vy=Math.min(700,st.vy+RS.g*DT);let ground=false;
  st.x+=st.vx*DT;st.y+=st.vy*DT;
  for(const s of sh){if(s.pid===p.id)continue;let cx,cy;if(s.k===0){cx=s.x;cy=s.y}else{const c=closest(st.x,st.y,s.ax,s.ay,s.bx,s.by);cx=c[0];cy=c[1]}
    const dx=st.x-cx,dy=st.y-cy,d2=dx*dx+dy*dy,RR=s.r+R;if(d2>=RR*RR)continue;const d=Math.sqrt(d2);let nx=0,ny=-1;if(d>1e-9){nx=dx/d;ny=dy/d}
    st.x=cx+nx*RR;st.y=cy+ny*RR;const vn=st.vx*nx+st.vy*ny;if(vn<0){st.vx-=vn*nx;st.vy-=vn*ny}if(ny<-.5)ground=true}
  const l=xL(st.y)+R,r=xR(st.y)-R;if(st.x<l){st.x=l;st.dir=1}else if(st.x>r){st.x=r;st.dir=-1}
  if(ground)st.vx=st.dir*CRAB_V;   // 乗っている間は横に歩く(落ちている間は勢いのまま)
  return st.y>GOALY}
const inBand=(b,p,d,L,hw)=>{const rx=b.x-p.x,ry=b.y-p.y,u=rx*d[0]+ry*d[1],v=-rx*d[1]+ry*d[0];return u>0&&u<L&&v<hw&&v>-hw};
// ギミックの共通の入口(定義にないフックは何もしない)
const gReady=p=>{const g=GIM[p.kind];return!g||!g.ready||g.ready(p)};
const GIM_PLAY=Object.keys(GIM).filter(k=>!GIM[k].stage);   // プレイヤーが置けるギミック
const GIM_BASIC=['bumper','gate','cannon','tunnel'];
const LINE_DESC='手番ごとに決まった長さだけ、なぞって引ける。玉が当たるとはね返す。爆発や大砲で区切りごとに壊れる。';   // 図鑑の「線」          // 基本セット(試合の設定「基本セットのみ」で使えるのはこれだけ)
