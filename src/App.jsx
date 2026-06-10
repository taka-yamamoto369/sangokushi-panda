import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import TitleScreen from "./TitleScreen.jsx";
import CameraDive  from "./CameraDive.jsx";

/* ── ルートコンポーネント ── */
export default function App() {
  const [scene, setScene] = useState('title');
  if (scene === 'title') return <TitleScreen onStart={() => setScene('dive')} />;
  if (scene === 'dive')  return <CameraDive  onLanded={() => setScene('game')} />;
  return <GameScene />;
}

/* ── 地理定数（東アジア全域・ゲームスケール） ── */
const LON0=30,LON1=145,LAT0=1,LAT1=66,MW=820,MH=590,SX=110,SY=82;
const toXZ=(lon,lat)=>[(lon-LON0)/(LON1-LON0)*MW-MW/2,(LAT1-lat)/(LAT1-LAT0)*MH-MH/2];
// 0:魏(青) 1:蜀(緑) 2:呉(赤) 3:中立(茶) 4:倭/日本(金) 5:遊牧民(橙)
const KCOLOR=[0x2563eb,0x16a34a,0xdc2626,0xb08040,0xe8a020,0xc06818,0xd4aa22,0xaaddff,0xe07820,0x20b090];
const KB=[[.06,.14,.42],[.04,.26,.09],[.38,.06,.06]];
const KH=[[.15,.34,.78],[.09,.54,.18],[.68,.15,.15]];

/* ── ノイズ ── */
const hash=n=>{const s=Math.sin(n*127.1)*43758.5453;return s-Math.floor(s);};
const noise=(x,y)=>{const ix=Math.floor(x),iy=Math.floor(y),fx=x-ix,fy=y-iy,u=fx*fx*(3-2*fx),v=fy*fy*(3-2*fy);return hash(ix+iy*57)*(1-u)*(1-v)+hash(ix+1+iy*57)*u*(1-v)+hash(ix+(iy+1)*57)*(1-u)*v+hash(ix+1+(iy+1)*57)*u*v;};
const fbm=(x,y)=>noise(x,y)*.5+noise(x*2.1,y*2.1)*.25+noise(x*4.3,y*4.3)*.125;

/* ── 回転楕円体ヘルパー（cos/sinをキャッシュ） ── */
const _rc={};
const rotEllipse=(lon,lat,cx,cy,rx,ry,angleDeg)=>{
  if(!_rc[angleDeg]){const a=angleDeg*Math.PI/180;_rc[angleDeg]=[Math.cos(a),Math.sin(a)];}
  const[ca,sa]=_rc[angleDeg];
  const dx=lon-cx,dy=lat-cy;
  const u=(dx*ca+dy*sa)/rx,v=(-dx*sa+dy*ca)/ry;
  return Math.exp(-(u*u+v*v));
};

/* ── 日本列島（正確な島形・向き） ── */
const japanElev=(lon,lat)=>{
  // 九州（北西―南東方向）
  const kyushu=rotEllipse(lon,lat,130.7,32.8,1.6,1.1,30);
  // 四国（東西に細長）
  const shikoku=rotEllipse(lon,lat,133.6,33.7,1.4,0.52,15);
  // 本州西部（中国地方・山陰・山陽）
  const honW=rotEllipse(lon,lat,132.8,34.5,1.7,0.72,25);
  // 本州中部（近畿・中部）
  const honC=rotEllipse(lon,lat,136.0,35.3,1.6,0.78,20);
  // 本州東部（関東）
  const honE=rotEllipse(lon,lat,139.2,36.1,1.3,0.72,10);
  // 東北（より長く）
  const tohoku=rotEllipse(lon,lat,141.0,39.5,1.1,2.5,8);
  // 北海道
  const hokkaido=rotEllipse(lon,lat,142.8,43.5,2.4,1.8,0);
  // 渡島半島（北海道南西端）
  const oshima=rotEllipse(lon,lat,140.5,41.8,0.7,1.0,20);
  // 沖縄
  const okinawa=rotEllipse(lon,lat,127.7,26.3,0.9,0.35,55);
  // 奄美大島
  const amami=rotEllipse(lon,lat,129.2,28.2,0.6,0.28,50);
  // 種子島・屋久島
  const tanegashima=rotEllipse(lon,lat,130.6,30.4,0.4,0.7,5);
  // 対馬
  const tsushima=rotEllipse(lon,lat,129.3,34.4,0.22,0.7,10);
  return Math.max(kyushu,shikoku,honW,honC,honE,tohoku,hokkaido,oshima,okinawa,amami,tanegashima,tsushima);
};

/* ── 朝鮮半島（南に向けて細くなる半島形状） ── */
const koreaElev=(lon,lat)=>{
  if(lon<124.5||lon>130.5||lat<33.5||lat>43.0)return 0;
  // 半島の中心軸：北(128°E,40°N)→南(127.5°E,34.5°N)
  const pct=Math.max(0,Math.min(1,(lat-34.5)/6.0)); // 南=0、北=1
  const cLon=127.5+pct*0.5; // 中心経度
  const halfW=0.5+pct*1.8;  // 南ほど細い
  const dx=(lon-cLon)/halfW;
  const dy=(lat-38.5)/5.0;
  const d=Math.sqrt(dx*dx+dy*dy);
  return d<1?Math.max(0,.3*(1-d)):0;
};

/* ── 台湾 ── */
const taiwanElev=(lon,lat)=>rotEllipse(lon,lat,121.0,23.6,0.6,1.15,15);

/* ── isLandFast（大陸判定のみ、島嶼関数を呼ばない） ── */
const isLandFast=(lon,lat)=>{

  // ── 地図拡張エリア（西方・北方） ──
  // バイカル湖（水）lon 103-110, lat 51-56
  if(lon>103&&lon<110&&lat>51&&lat<56){
    const bx=(lon-106.5)/1.6,bz=(lat-53.5)/2.3;
    if(bx*bx+bz*bz<1.0)return false;
  }
  // 黒海（水）
  if(lon>30&&lon<37.5&&lat>41&&lat<46.6)return false;
  if(lon>37.5&&lon<42&&lat>41&&lat<43)return false; // 黒海東端
  // アゾフ海（水）
  if(lon>35&&lon<39&&lat>45.5&&lat<47.5)return false;
  // カスピ海北部（北に拡張）
  if(lon>49.8&&lon<54.8&&lat>37.0&&lat<45.5)return false;
  // 新西方エリア（黒海北岸・東欧 lon 30-42）
  if(lon>29&&lon<42){
    if(lat>44)return true; // 東欧平原・ポンティック草原
    if(lat>41&&lat<44&&lon>36)return true; // コーカサス北方
    if(lat>38&&lat<42&&lon>29&&lon<36)return true; // バルカン・アナトリア西端
    return false;
  }
  // 北方拡張エリア（lat 53-66）
  if(lat>53&&lat<66){
    if(lon>42&&lon<140)return true; // シベリア
    return false;
  }

  // 中国大陸 - 東海岸カーブ（上海121°E→広東110°E）を反映
  const eastCoast=(lat)=>{
    if(lat>40)return 122;
    if(lat>=30)return 121.5-(40-lat)*0.04; // 江蘇・浙江海岸（建業・呉郡・会稽を陸に含める）
    if(lat>23)return 120-(30-lat)*0.95;   // 東中国海沿い
    return 110;
  };
  if(lon<eastCoast(lat)&&lon>93){
    // 南側の境界
    // lon>110 または lon<92 の lat<20 は南シナ海・インド洋 → 海
    if(lat<20&&(lon>110||lon<92))return false;
    // タイランド湾（lat<13, lon 100.5〜104）
    if(lat<13&&lon>100.5&&lon<104)return false;
    // 南シナ海（広東・福建沿岸東沖）
    if(lat<23&&lon>109.5)return false;
    // 広東〜ベトナム国境近傍の海
    if(lat<22&&lat>20&&lon>109)return false;
    // 遼東半島・渤海湾
    if(lat>38&&lat<42&&lon>120&&lon<122.5)return true;
    // 山東半島
    if(lat>36&&lat<38&&lon>119&&lon<122.5)return true;
    // 朝鮮国境（鴨緑江）
    if(lat>40&&lon>120&&lon<130)return lat>40.5||lon<124;
    return true;
  }
  // 満洲・シベリア（北方拡張済み・上のブロックで処理）
  if(lon>119&&lon<135&&lat>42&&lat<54)return true;
  if(lon>93&&lon<119&&lat>43&&lat<54)return true;
  // 海南島
  if(rotEllipse(lon,lat,110.1,19.2,0.9,0.6,0)>0.1)return true;

  // ── 中央アジア・中東 ──
  if(lon>41&&lon<93&&lat>22&&lat<53){
    // カスピ海（水）
    if(lon>49.8&&lon<54.8&&lat>37.0&&lat<42.5)return false;
    // アラル海（水）
    if(lon>58.5&&lon<62.0&&lat>43.5&&lat<47.0)return false;
    // ペルシャ湾（水）
    if(lon>48.0&&lon<57.5&&lat>23.5&&lat<30.0)return false;
    // アラビア海（南端・地図外）
    if(lat<22)return false;
    return true;
  }
  // アラビア半島南部
  if(lon>41&&lon<58&&lat>20&&lat<24){
    if(lon>48&&lon<57&&lat>22&&lat<24)return false;
    return true;
  }
  // ── インド亜大陸（緯度8〜22度）──
  if(lat>7&&lat<22&&lon>67&&lon<97){
    // 西海岸（アラビア海）
    const wc=67.5+((22-lat)/14)*6.5;
    if(lon<wc)return false;
    // 東海岸（ベンガル湾）
    const ec=80+((lat-8)/14)*12;
    if(lon>ec)return false;
    return true;
  }
  // ミャンマー（lat8〜22）
  if(lat>8&&lat<22&&lon>92&&lon<101){
    if(lon>99&&lat<14)return false; // タイランド湾北
    return true;
  }
  // タイ・インドシナ半島（lat8〜22）
  if(lat>8&&lat<22&&lon>100&&lon<110){
    if(lon>101&&lon<103&&lat>8&&lat<12)return false; // タイランド湾
    return true;
  }
  // マレー半島（lat1〜8）
  if(lat>1&&lat<8&&lon>99&&lon<105){
    const mW=99.0+(8-lat)*0.15,mE=104.2-(8-lat)*0.12;
    if(lon>=mW&&lon<=mE)return true;
    return false;
  }
  // スマトラ島北部（赤道以北）
  if(lat>1&&lat<5.8&&lon>95&&lon<109){
    const d=((lon-101.5)/5.8)*((lon-101.5)/5.8)+((lat-3)/2.5)*((lat-3)/2.5);
    if(d<1)return true;
  }
  // ボルネオ島北部
  if(lat>1&&lat<7.5&&lon>109&&lon<119.5){
    const d=((lon-114)/5)*((lon-114)/5)+((lat-4)/3)*((lat-4)/3);
    if(d<1)return true;
  }
  // フィリピン北部（ルソン島）
  if(lat>14&&lat<19&&lon>120&&lon<122){
    const d=((lon-121)/0.9)*((lon-121)/0.9)+((lat-16.5)/2.5)*((lat-16.5)/2.5);
    if(d<1)return true;
  }
  // ジャワ海・スラウェシなど（大まかに省略）
  return false;
};
const sriLankaElev=(lon,lat)=>rotEllipse(lon,lat,80.7,8.0,0.85,1.1,0);
const isLand=(lon,lat)=>{
  if(japanElev(lon,lat)>0.04)return true;
  if(koreaElev(lon,lat)>0.02)return true;
  if(taiwanElev(lon,lat)>0.1)return true;
  if(sriLankaElev(lon,lat)>0.1)return true;
  return isLandFast(lon,lat);
};
const kingdom=(lon,lat)=>{
  if(lon<99||lon>126||lat<26||lat>40)return 3;
  if(lon<108.5&&lat>28&&lat<37)return 1;
  if(lon<111&&lat<32&&lat>27)return 1;
  if(lon>116&&lat<34.5)return 2;
  if(lat<31&&lon>111.5)return 2;
  if(lon>113.5&&lat<33.5&&lon<117)return 2;
  return 0;
};

/* ── 標高（ゲームスケール × 7 で劇的な山岳） ── */
const elevAt=(wx,wz)=>{
  const lon=LON0+(wx+MW/2)/MW*(LON1-LON0),lat=LAT1-(wz+MH/2)/MH*(LAT1-LAT0);
  const nx=(wx+MW/2)/MW,ny=(wz+MH/2)/MH;
  const je=japanElev(lon,lat);
  if(je>0.04)return je*4.2+noise(nx*8,ny*8)*.65;
  const ke=koreaElev(lon,lat);
  if(ke>0.02)return ke*4.8+fbm(nx*5,ny*5)*.95;
  const te=taiwanElev(lon,lat);
  if(te>0.1)return te*5.5+fbm(nx*6,ny*6)*.8;
  const sl=sriLankaElev(lon,lat);
  if(sl>0.1)return sl*3.8+fbm(nx*7,ny*7)*.6;
  if(!isLand(lon,lat))return -3.5;
  let e=fbm(nx*3.5,ny*3.5)*.3+fbm(nx*7,ny*7)*.08;
  if(lon<105)e+=Math.pow(Math.max(0,(105-lon)/6),1.5)*1.1;
  const qd=Math.sqrt(Math.pow((lat-33.5)/1.2,2)+Math.pow((lon-109)/7,2));
  if(qd<1)e+=.88*(1-qd)*(1-qd);
  const bd=Math.sqrt(Math.pow((lon-104.5)/3.5,2)+Math.pow((lat-30.5)/2.5,2));
  if(bd<1)e-=.5*(1-bd);e=Math.max(.005,e);
  const td=Math.abs(lon-113.2)/1.5;
  if(td<1&&lat>35&&lat<40.5)e+=.55*(1-td)*Math.min(1,(lat-35)/2);
  if(lon>114&&lon<121&&lat>32.5&&lat<38)e*=Math.max(.15,1-Math.min(1,(lon-114)/2)*Math.min(1,(121-lon)/2)*.85);
  if(lon>105&&lon<114&&lat>35&&lat<40)e=Math.max(e,.18+fbm(nx*5,ny*5)*.12);
  if(lat>42||(lat>38&&lon<108))e=Math.min(e,.12+noise(nx*8,ny*8)*.07);
  if(lon>98&&lon<106&&lat>22&&lat<28)e=Math.max(e,.3+fbm(nx*4,ny*4)*.15);
  if(lat<24&&lon>103&&lon<115)e=Math.min(e,.15+noise(nx*6,ny*6)*.08);
  // ── インド・東南アジアの地形 ──
  // 西ガーツ山脈（インド西海岸）
  if(lon>73&&lon<76&&lat>8&&lat<22){const wg=Math.min(1,(76-lon)/2)*Math.min(1,(lat-8)/3)*Math.min(1,(22-lat)/3);e=Math.max(e,.38*wg+fbm(nx*5,ny*5)*.07);}
  // 東ガーツ山脈
  if(lon>78&&lon<82&&lat>11&&lat<20){const eg=Math.min(1,(82-lon)/2)*Math.min(1,(lon-78)/2)*Math.min(1,(lat-11)/2)*Math.min(1,(20-lat)/2);e=Math.max(e,.22*eg+noise(nx*6,ny*6)*.06);}
  // デカン高原（南インド内陸）
  if(lon>74&&lon<83&&lat>13&&lat<20){const dc=Math.min(1,(lon-74)/3)*Math.min(1,(83-lon)/3)*Math.min(1,(lat-13)/2)*Math.min(1,(20-lat)/2);e=Math.max(e,.22*dc+fbm(nx*3,ny*3)*.05);}
  // インダス平原・ガンジス平原（低平）
  if(lon>70&&lon<90&&lat>23&&lat<28){const gp=Math.min(1,(lat-23)/2)*Math.min(1,(28-lat)/2);e=e*(1-gp*0.65)+.035*gp;}
  // タール砂漠（ラジャスタン）
  if(lon>68&&lon<76&&lat>24&&lat<30){const tr=Math.min(1,(lon-68)/4)*Math.min(1,(76-lon)/4);e=e*(1-tr*0.5)+.04*tr;}
  // アラカン山脈（ミャンマー西部）
  if(lon>92&&lon<97&&lat>16&&lat<25){const ar=Math.min(1,(lon-92)/2)*Math.min(1,(97-lon)/2)*Math.min(1,(lat-16)/3)*Math.min(1,(25-lat)/3);e=Math.max(e,.35*ar+fbm(nx*5,ny*5)*.08);}
  // インドシナ高地（ベトナム・ラオス）
  if(lon>99&&lon<108&&lat>14&&lat<22){const id=Math.min(1,(lat-14)/3)*Math.min(1,(22-lat)/3)*Math.min(1,(lon-99)/3)*Math.min(1,(108-lon)/3);e=Math.max(e,.28*id+fbm(nx*5,ny*5)*.09);}
  // メコン・チャオプラヤ低地
  if(lon>97&&lon<106&&lat>10&&lat<18){const rv=Math.min(1,(lat-10)/4)*Math.min(1,(18-lat)/4);e=e*(1-rv*0.4)+.04*rv;}
  const yl=29+Math.sin((lon-102)*.18)*1.5;
  if(lon>102&&lon<121&&Math.abs(lat-yl)<.5)e-=.12*(1-Math.abs(lat-yl)/.5);
  if(lon>120&&lon<123)e*=Math.max(.2,1-(lon-120)*.12);
  return Math.max(.01,e*7.0);
};
const terrainCol=(lon,lat,e,nx,ny)=>{
  const n=noise(nx*10,ny*10)*.14;
  if(e<0)return[.04,.12,.28];
  if(japanElev(lon,lat)>0.04)return[.22+n,.34+n,.16+n];
  if(koreaElev(lon,lat)>0.02)return[.2+n,.30+n,.13+n];
  if(taiwanElev(lon,lat)>0.1)return[.18+n,.32+n,.14+n];
  if(sriLankaElev(lon,lat)>0.1)return[.10+n,.40+n,.12+n];
  // インド亜大陸
  if(lat<22&&lat>7&&lon>67&&lon<93){
    if(lon>68&&lon<76&&lat>24&&lat<30)return[.72+n,.60+n,.30+n]; // タール砂漠
    if(lon>74&&lon<83&&lat>13&&lat<20&&e>1.5)return[.52+n,.36+n,.18+n]; // デカン高原
    if(lat<14)return[.08+n,.40+n,.10+n]; // 南インド熱帯
    if(lat<20)return[.14+n,.40+n,.12+n]; // 中部インド
    return[.22+n,.40+n,.16+n]; // 北インド
  }
  // 東南アジア大陸部
  if(lat<22&&lat>7&&lon>92&&lon<115){
    if(e>2.5)return[.25+n,.30+n,.14+n]; // 山地
    return[.08+n,.40+n,.10+n]; // 熱帯低地
  }
  // マレー半島・スマトラ・ボルネオ
  if(lat<8&&lat>1&&lon>95&&lon<120)return[.06+n,.38+n,.08+n];
  if(lat>42||(lat>38&&lon<108)){const d=noise(nx*12,ny*12)*.1;return[.55+d,.45+d,.2+d];}
  if(lat>40&&lon<120)return[.43+n,.39+n,.24+n];
  if(lon>98&&lon<106&&lat>22&&lat<28)return[.12+n,.35+n,.18+n];
  if(lat<24&&lon>103)return[.08+n,.32+n,.12+n];
  if(e>4.5){const s=Math.min(1,(e-4.5)*.4);return[.44+s*.52,.42+s*.5,.36+s*.52];}
  if(e>2.5){const t=(e-2.5)/2,k=Math.max(0,Math.min(2,kingdom(lon,lat)));return[KB[k][0]+(.38-KB[k][0])*t,KB[k][1]+(.36-KB[k][1])*t,KB[k][2]+(.3-KB[k][2])*t];}
  const k=kingdom(lon,lat),tp=Math.min(1,e/2.5);
  if(k===3)return[.16+n,.22+n,.12+n];
  return[KB[k][0]+(KH[k][0]-KB[k][0])*tp,KB[k][1]+(KH[k][1]-KB[k][1])*tp,KB[k][2]+(KH[k][2]-KB[k][2])*tp];
};

const CITIES=[
  /* ── 魏の主要都市 ── */
  {name:"洛陽",sub:"魏の都・九朝古都",lon:112.5,lat:34.7,k:0,major:true,size:3,modern:"洛陽市（河南省）",
   desc:"後漢・魏の都。曹操が実権を握り、後に曹丕が魏の初代皇帝として即位。人口100万を超えた三国最大の都市。龍門石窟が近郊に残る。"},
  {name:"鄴",sub:"曹操の本拠地",lon:114.4,lat:36.4,k:0,major:true,size:2,modern:"磁県・臨漳県（河北省）",
   desc:"曹操が200年に袁紹から奪い、魏王国の実質的な首都とした。銅雀台・金虎台・氷井台の三台を建設し文化・政治の中心として栄えた。"},
  {name:"長安",sub:"旧漢の西都",lon:108.9,lat:34.3,k:0,major:true,size:2,modern:"西安市（陝西省）",
   desc:"前漢の都。三国時代は董卓が献帝を強制移動させ一時的に政治の中心となった。現在の西安市。シルクロードの起点として交易の要衝。"},
  {name:"許昌",sub:"挟天子の地",lon:113.8,lat:34.0,k:0,major:false,size:2,modern:"許昌市（河南省）",
   desc:"曹操が196年に献帝を迎え入れた地。「挟天子以令諸侯」の策を実行。後に洛陽が都になるまで魏の政治中枢として機能した。"},
  {name:"晋陽",sub:"北方の要衝",lon:112.5,lat:37.8,k:0,major:false,size:1,modern:"太原市（山西省）",
   desc:"現在の太原市付近。魏の北辺防衛の重要拠点。後に司馬懿の孫・司馬炎が晋を建国する足がかりとなった地。"},
  {name:"合肥",sub:"逍遥津の戦い",lon:117.3,lat:31.9,k:0,major:false,size:2,modern:"合肥市（安徽省）",
   desc:"魏の南方防衛の要塞都市。215年、張遼が僅か800の兵で孫権の10万軍を撃退した「逍遥津の戦い」で名高い。呉の北伐を何度も食い止めた。"},
  {name:"壽春",sub:"魏の淮南防衛",lon:116.5,lat:32.5,k:0,major:false,size:1,modern:"寿県（安徽省）",
   desc:"現在の寿県。淮河沿岸の要害で魏の対呉防衛ライン。三度の叛乱（毌丘倹・諸葛誕）の舞台となった。"},
  {name:"宛",sub:"荊州北の門",lon:112.5,lat:33.0,k:0,major:false,size:1,modern:"南陽市（河南省）",
   desc:"現在の南陽市。後漢末の豪族張繡の本拠地。曹操が攻略の際に典韋・曹昂を失った「宛城の戦い」の地。"},
  {name:"官渡",sub:"官渡の戦い",lon:113.7,lat:34.85,k:0,major:false,size:1,modern:"中牟県付近（河南省）",
   desc:"200年、曹操が10倍以上の兵力を持つ袁紹を奇策で破った天下分け目の決戦地。袁紹軍の兵糧庫・烏巣を奇襲し勝利。"},
  /* ── 蜀の主要都市 ── */
  {name:"成都",sub:"蜀漢の都",lon:104.1,lat:30.7,k:1,major:true,size:3,modern:"成都市（四川省）",
   desc:"蜀漢の都。劉備が221年に皇帝と称し建国。諸葛亮が「隆中対」の構想を実現させようとした地。四川盆地の豊かな農産物が国力を支えた。"},
  {name:"漢中",sub:"北伐の拠点",lon:107.0,lat:33.1,k:1,major:false,size:2,modern:"漢中市（陝西省）",
   desc:"蜀漢の北方の門。219年、劉備が曹操から奪取し漢中王を称した。諸葛亮の六度にわたる北伐はすべてここを出発点とした。"},
  {name:"永安",sub:"白帝城の托孤",lon:109.5,lat:30.8,k:1,major:false,size:1,modern:"奉節県・白帝城（重慶市）",
   desc:"現在の奉節県。劉備が夷陵の戦い（222年）で陸遜に大敗後に退いた地。臨終の際に諸葛亮に阿斗（劉禅）の補佐を託した「白帝城の托孤」の舞台。"},
  {name:"江州",sub:"巴蜀の要衝",lon:106.5,lat:29.6,k:1,major:false,size:1,modern:"重慶市（直轄市）",
   desc:"現在の重慶市。嘉陵江と長江の合流点に位置し、蜀の東方防衛と物資輸送の要。巴郡の中心都市として南方との交易を担った。"},
  {name:"五丈原",sub:"諸葛亮陣没の地",lon:107.9,lat:34.1,k:0,major:false,size:1,modern:"岐山県付近（陝西省）",
   desc:"234年、第六次北伐中に諸葛亮が陣中で病没した地。「出師の表」で示した志を果たせぬまま、54歳でこの地に散った。"},
  {name:"剣閣",sub:"蜀の天険",lon:105.5,lat:32.3,k:1,major:false,size:1,modern:"剣閣県（四川省）",
   desc:"蜀への入口を守る天然の要害。三国志の「蜀道難」で知られる剣門関がここにある。263年、魏の鄧艾が迂回路から成都を急襲した際に姜維が守備した地。"},
  /* ── 呉の主要都市 ── */
  {name:"建業",sub:"呉の都・江南の要",lon:118.8,lat:32.0,k:2,major:true,size:3,modern:"南京市（江蘇省）",
   desc:"現在の南京。孫権が都とした呉の首都。長江の天険に守られ魏・蜀の侵攻を退け続けた。人口70万を誇る江南最大の都市。"},
  {name:"武昌",sub:"呉の第二首都",lon:114.3,lat:30.5,k:2,major:false,size:2,modern:"武漢市武昌区（湖北省）",
   desc:"現在の武漢市武昌区付近。孫権がここで帝位に就き（229年）一時的に都を置いた。長江中流域の軍事・経済の中枢。"},
  {name:"柴桑",sub:"赤壁前進基地",lon:115.9,lat:29.7,k:2,major:false,size:1,modern:"九江市（江西省）",
   desc:"現在の九江市付近。赤壁の戦いの際、呉軍の主力が出撃した前進基地。孫権がここで魏への抵抗を決意し周瑜・魯粛と戦略を練った。"},
  {name:"呉郡",sub:"呉の故郷・江南文化の中心",lon:120.6,lat:31.3,k:2,major:false,size:2,modern:"蘇州市（江蘇省）",
   desc:"現在の蘇州市。孫権の父・孫堅が出た地で、孫氏一族のルーツ。長江デルタの豊かな水郷地帯で絹・農産物の一大産地。呉の支配下で行政・文化の中心を担い、後の江南経済圏の礎を築いた。建業の外港としても機能した。"},
  {name:"会稽",sub:"孫氏の発祥地",lon:120.5,lat:30.0,k:2,major:false,size:1,modern:"紹興市（浙江省）",
   desc:"現在の紹興市。孫堅の死後、孫策がここから勢力を拡大し江東を統一。孫氏一族の根拠地として呉の東方防衛拠点となった。"},
  {name:"番禺",sub:"海のシルクロード起点",lon:113.3,lat:23.1,k:2,major:false,size:2,modern:"広州市（広東省）",
   desc:"現在の広州市の前身。漢代から南海交易の拠点として栄えた中国最南端の大都市。三国時代は呉の支配下で「南海郡」の中心。インド・東南アジア・ローマとの海上交易で象牙・香料・珍禽・玻璃（ガラス）が行き交った。呉の孫権が南方経営の足がかりとした地。"},
  /* ── 争奪の要衝 ── */
  {name:"荊州",sub:"天下の要衝",lon:112.2,lat:30.4,k:-1,major:true,size:2,modern:"荊州市（湖北省）",
   desc:"三国時代最大の争奪地。劉表→劉備→関羽→呂蒙と支配が転々とした。諸葛亮の「隆中対」でも天下統一の鍵と位置づけられた戦略的要衝。"},
  {name:"赤壁",sub:"208年・天下三分",lon:113.9,lat:29.7,k:-1,major:false,size:2,modern:"赤壁市（湖北省）",
   desc:"208年、曹操vs孫権・劉備連合の決戦地。周瑜の火計により曹操が大敗し天下三分の礎が築かれた。三国志最大の転換点となった古戦場。"},
  {name:"夷陵",sub:"221年・呉の大勝",lon:111.3,lat:30.7,k:-1,major:false,size:1,modern:"宜昌市（湖北省）",
   desc:"221年、関羽の仇を討つべく出兵した劉備を陸遜が火計で撃破した「夷陵の戦い」の地。蜀の精鋭7万が壊滅し、以後蜀は守勢に転じた。"},
  {name:"襄陽",sub:"荊州北の要塞",lon:112.1,lat:32.0,k:0,major:false,size:2,modern:"襄陽市（湖北省）",
   desc:"三国時代を通じた最重要要塞の一つ。曹仁・関羽・呂蒙が攻防を繰り返した。現在も漢水に面した城壁が残る。"},
  {name:"樊城",sub:"関羽の北伐",lon:112.1,lat:32.1,k:0,major:false,size:1,modern:"樊城区（湖北省）",
   desc:"219年、関羽が水攻めで曹仁を包囲し「七軍を水没」させた地。関羽の絶頂期の戦いだったが、この直後に呂蒙の奇襲で荊州を失い敗死した。"},
  {name:"楽浪",sub:"漢の朝鮮支配",lon:126.1,lat:39.0,k:3,major:false,size:1,modern:"平壌付近（北朝鮮）",
   desc:"前漢が108BC設置した楽浪郡。現在の平壌付近。中国文化の朝鮮半島への窓口として400年余り存続し、三国時代も魏が間接支配を続けた。"},
  /* ── 倭国（日本）── 魏志倭人伝より ── */
  {name:"邪馬壹國",sub:"卑弥呼の都・纒向",lon:135.8,lat:34.5,k:4,major:true,size:2,modern:"奈良県桜井市・纒向遺跡（大和説）",
   desc:"3世紀の倭国連合の盟主。女王・卑弥呼が魏に朝貢し「親魏倭王」の金印を授けられた（239年）。纒向遺跡（奈良県桜井市）は卑弥呼の時代に突如出現した大規模集落で、東海・北陸・山陰など全国の土器が集まる王権の中枢。「邪馬臺国」は後世の誤写で、魏志倭人伝の原文は「邪馬壹國」。"},
  {name:"伊都国",sub:"魏との外交窓口",lon:130.2,lat:33.5,k:4,major:false,size:1,modern:"福岡県糸島市",
   desc:"魏志倭人伝に「世有王皆統属女王国」と記される重要拠点。邪馬台国への道中にあり、魏の使者が滞在した外交窓口。"},
  {name:"奴国",sub:"漢委奴国王印",lon:130.45,lat:33.55,k:4,major:false,size:1,modern:"福岡市博多区付近",
   desc:"57年に後漢の光武帝から「漢委奴国王」の金印を授かった国。1784年に志賀島で実際の金印が発見された。三国時代には邪馬台国連合の有力国。"},
  {name:"出雲",sub:"神話の大国",lon:132.7,lat:35.4,k:4,major:false,size:1,modern:"島根県出雲市",
   desc:"古事記・日本書紀に登場する強大な国。大国主命の拠点で、ヤマト政権成立前の有力国家。銅鐸・銅剣文化圏の中心地。"},
  {name:"難波津",sub:"倭国の玄関港",lon:135.5,lat:34.7,k:4,major:false,size:1,modern:"大阪府大阪市",
   desc:"古代の主要港湾都市。3世紀頃から大陸・朝鮮半島との海上交通の要衝。後に難波宮が建設されヤマト政権の外交玄関となった。"},
  {name:"筑紫",sub:"九州の中心",lon:130.5,lat:33.6,k:4,major:false,size:1,modern:"福岡県（筑前・筑後）",
   desc:"九州北部の総称。魏志倭人伝で倭国への入口として記述される。朝鮮半島との最前線として大陸文化の受け入れ窓口となった。"},
];

/* ── 周辺民族・遊牧民族 ── */
const TRIBES=[
  {name:"匈奴",sub:"北方の覇者",lon:107,lat:44,color:0xc87020,modern:"内モンゴル自治区付近",
   desc:"三国時代、南匈奴は曹操に帰順し内地移住。曹操はその騎兵を軍事利用した。北匈奴は西方へ敗走し後のフン族につながるとされる。"},
  {name:"鮮卑",sub:"新たなる北方覇者",lon:116,lat:47,color:0xb06820,modern:"外モンゴル・内モンゴル",
   desc:"匈奴衰退後に台頭した東胡系遊牧民族。3世紀には軻比能が強大な連合を形成し魏を脅かした。後に西晋を滅ぼし五胡十六国時代を引き起こす。"},
  {name:"烏桓",sub:"曹操の遠征地",lon:119,lat:43,color:0xa05818,modern:"遼寧省・河北省北部",
   desc:"207年、曹操が遠征して討伐。袁紹の残党を支援していたが白狼山の戦いで壊滅的打撃を受けた。以後曹操の騎馬軍団の主力を担った。"},
  {name:"羌",sub:"西方の勇士",lon:100,lat:35,color:0x905010,modern:"甘粛省・青海省付近",
   desc:"甘粛・青海方面の遊牧民族。後漢末から三国時代にかけて度々反乱。蜀の姜維は羌族と連携して北伐を試みた。現在のチベット系民族の祖先とされる。"},
  {name:"南蛮",sub:"孟獲の地",lon:102,lat:24,color:0x806a10,modern:"雲南省・貴州省付近",
   desc:"220年代、諸葛亮が南征した西南夷の地。孟獲を七縦七擒で降伏させた「南蛮征伐」の舞台。現在の雲南省に相当。諸葛亮は征服後も現地指導者による自治を認めた。"},
  {name:"丁零",sub:"バイカル湖の遊牧民",lon:105,lat:57,color:0x4499bb,modern:"シベリア・バイカル湖周辺",
   desc:"後の鉄勒（テュルク系諸族）の先祖とされる北方遊牧・狩猟民族。中国史書に「匈奴の北、丁零の地」として記録。バイカル湖南岸の広大な森林・草原地帯を支配。3世紀には鮮卑の圧力下に置かれた。後に北魏時代に高車として再編される。"},
  {name:"アラン",sub:"カスピ海北岸の騎馬民族",lon:50,lat:47,color:0xaa7733,modern:"カザフスタン草原・北コーカサス",
   desc:"サルマティア系イラン語族の騎馬民族。1〜4世紀にカスピ海北岸からコーカサス北方を支配。後漢書に「阿蘭」として記録。優秀な騎兵を擁し広大な草原を支配した。4世紀にフン族の攻撃で西方に移動し、ゲルマン民族の大移動のきっかけの一つとなった。"},
  {name:"ゴート族",sub:"黒海北岸のゲルマン民族",lon:33,lat:49,color:0x998855,modern:"現ウクライナ・南ロシア",
   desc:"ゲルマン系民族。2世紀末〜3世紀に現在のウクライナ周辺（ポンティック草原）に南下定住。チェルニャーホフ文化を形成。3世紀後半にローマ帝国へ侵入開始。後に東ゴート・西ゴートに分裂しローマ帝国を揺るがした。中国史書には直接の記録はないが、薩珊朝との間接的な交流があった。"},
  {name:"山越",sub:"呉の難敵",lon:118.5,lat:27,color:0x607820,modern:"福建省・浙江省山間部",
   desc:"江南山岳地帯の非漢族。呉にとって慢性的な脅威で、孫策・孫権時代を通じて征討が続いた。孫権は大量の山越人を強制移住させ農兵として編入した。"},
  {name:"アイヌ",sub:"極東の森と海の民",lon:143,lat:44,color:0x2a7a6a,modern:"北海道・樺太・千島列島",
   desc:"縄文文化を色濃く受け継ぐ狩猟・漁労民族。3世紀、曹操が袁紹を滅ぼしているころ、アイヌの祖先たちは北海道の森でクマを崇め、サケを獲り、誰とも戦争せずに暮らしていた。中国史書への登場？　一切なし。倭人伝にも出てこない。魏・呉・蜀のどの勢力も「北の果ての島に狩猟民がいる」などとは夢にも思っていなかっただろう。それがむしろ平和の証かもしれない。"},
];

/* ── シルクロード都市 ── */
const SILK_ROAD_CITIES=[
  {name:"玉門関",sub:"西域への門",lon:96.8,lat:40.4,modern:"甘粛省敦煌市西方",
   desc:"「春風玉門関を度らず」の詩で名高い関所。漢代から中国の西の境界を示す要塞。ここから西は「西域」。三国時代は魏の最西端拠点。"},
  {name:"敦煌",sub:"莫高窟・砂漠の宝庫",lon:94.7,lat:40.1,modern:"甘粛省敦煌市",
   desc:"シルクロード最大の要衝。492の洞窟寺院「莫高窟（千仏洞）」に5万㎡の壁画が残る。漢代河西四郡の一つ。絹・仏典・宝石が行き交う国際都市。"},
  {name:"哈密",sub:"メロンとブドウの郷",lon:93.5,lat:42.9,modern:"新疆ウイグル自治区ハミ市",
   desc:"天山山脈北麓のオアシス都市。古代「伊吾盧」と呼ばれ、西域への北道入口。名産のハミウリ（甜瓜）は古代から中原に運ばれた。"},
  {name:"吐魯番",sub:"火焔山・世界最低の盆地",lon:89.2,lat:42.9,modern:"新疆ウイグル自治区トルファン市",
   desc:"海抜-154mの世界有数の低地盆地。夏は50℃超の灼熱地帯。西遊記「火焔山」のモデル地。古代「高昌国」の首都で、東西文化の交差点。"},
  {name:"亀茲",sub:"西域仏教の一大聖地",lon:82.9,lat:41.7,modern:"新疆ウイグル自治区クチャ市",
   desc:"シルクロード北道最大の都市国家。仏教文化の宝庫で、訳経僧・鳩摩羅什の出身地。中国に伝わった仏典の多くがここを経由。人口数十万を誇った。"},
  {name:"疏勒",sub:"東西の十字路",lon:75.9,lat:39.5,modern:"新疆ウイグル自治区カシュガル市",
   desc:"天山南北道が合流するシルクロードの要衝。後漢の名将・班超が70名でここを制圧し西域都護を再建。現在のカシュガルは今も中央アジア交易の中心。"},
  {name:"大宛",sub:"汗血馬の産地",lon:71.0,lat:40.5,modern:"ウズベキスタン フェルガナ盆地",
   desc:"漢の武帝が「汗血馬（天馬）」を求めて二度の大遠征（BC104、BC102年）を行った地。李広利が率いた6万の大軍が遠征。フェルガナ盆地の豊かな農業地帯。"},
  {name:"粟特",sub:"シルクロードの商人",lon:66.9,lat:39.7,modern:"ウズベキスタン サマルカンド",
   desc:"ソグド人の中心都市サマルカンド。彼らは中国語で「粟特人」と呼ばれたシルクロード最大の商業民族。絹・ガラス・金銀器を東西に仲介し莫大な富を得た。"},
  {name:"康居",sub:"遊牧民の大国",lon:62.5,lat:42.0,modern:"カザフスタン南部・シルダリア流域",
   desc:"アム川・シル川流域の遊牧国家。漢代に「大月氏の東、匈奴の西」と記された強国。ソグド文化圏の北辺を守る軍事・交易拠点。"},
  {name:"安息",sub:"パルティア帝国",lon:55.0,lat:35.5,modern:"イラン テヘラン・ニサ付近",
   desc:"アルサケス朝パルティア（BC247-AD224年）。ローマと並ぶ大帝国でシルクロードの東西貿易を独占。中国との絹貿易で莫大な富を蓄えた。のちにサーサーン朝に滅ぼされる。"},
  {name:"大秦への道",sub:"ローマ帝国の東門",lon:44.4,lat:33.3,modern:"イラク バグダッド/クテシフォン",
   desc:"中国史書が「大秦（ローマ）」への玄関と記した地。166年、マルクス・アウレリウス帝の使者を名乗る者が後漢に到着。クテシフォンはパルティア・サーサーン朝の首都。"},
];

// k=7: 地形・自然地物
const TERRAIN_FEATURES=[
  {name:"秦嶺山脈",sub:"中国を南北に分ける壁",lon:107.5,lat:33.8,
   modern:"陝西省・甘粛省・河南省にまたがる",
   desc:"東西1500kmに及ぶ中国最大の山脈。三国時代は魏と蜀を隔てる天然の障壁。諸葛亮の北伐はこの山脈を越えるために五丈原・剣閣などの要衝争奪に費やされた。南北の気候・植生・文化を分ける「中国の背骨」。"},
  {name:"太行山脈",sub:"河北平原と高原を分ける壁",lon:113.5,lat:38.5,
   modern:"山西省・河北省・河南省",
   desc:"南北700kmの断崖。曹操が袁紹を破った後、この山脈の東側（冀州平原）を支配基盤とした。太行八陘（八つの峠道）は軍事・交易の要路。西側は高原地帯で山岳民族が割拠した。"},
  {name:"チベット高原",sub:"世界の屋根",lon:88.0,lat:32.0,
   modern:"チベット自治区・青海省",
   desc:"平均標高4500mを超える世界最大・最高の高原。三国時代の中国にとって未知の世界。漢代に西域への通路として辺縁が探索されたが、高原中央部は人跡未踏に近かった。後世のシルクロード南路はここを迂回する形で発展。"},
  {name:"四川盆地",sub:"蜀漢の揺りかご",lon:104.5,lat:30.0,
   modern:"四川省・重慶市",
   desc:"周囲を山脈に囲まれた豊穣な盆地。「天府の国」と呼ばれ古代から農業生産が豊か。蜀漢がこの地を基盤に220年以上存続できた理由。成都平原は年二期作が可能で、諸葛亮の北伐を支えた物資の源泉。"},
  {name:"黄河",sub:"中華文明の母なる川",lon:110.0,lat:36.5,
   modern:"青海省〜山東省（全長5464km）",
   desc:"中国最大の北の大河。黄土高原を削って流れる黄色い土砂が名前の由来。洛陽・許昌・官渡など三国時代の主要戦場を貫く。頻繁な洪水と流路変更が歴史を左右した。「中原」の概念はこの川の流域に成立。"},
  {name:"長江",sub:"南北を分ける天険",lon:116.0,lat:30.5,
   modern:"雲南省〜上海市（全長6300km）",
   desc:"アジア最長の大河。三国時代は呉の天然の要害として機能。赤壁の戦い（208年）は長江上で行われ、曹操の南下を阻んだ。「長江の天険なくば呉は一日も持たぬ」と諸葛亮も述べた。荊州争奪はこの川の制海権争い。"},
  {name:"ゴビ砂漠",sub:"匈奴・鮮卑の支配地",lon:108.0,lat:44.0,
   modern:"モンゴル国・中国内モンゴル自治区",
   desc:"東西2000kmに及ぶ砂礫砂漠。三国時代は北方遊牧民族（匈奴・鮮卑・烏桓）の領域。曹操は207年に烏桓を遠征し白狼山で勝利。漢代の長城はこの砂漠の南縁に沿って築かれた。草原と砂漠が混在する厳酷な環境。"},
  {name:"タクラマカン砂漠",sub:"西域最大の砂漠",lon:83.0,lat:39.0,
   modern:"新疆ウイグル自治区タリム盆地",
   desc:"面積33万㎢の死の砂漠。「入れば出られない」を意味するとも言われる名前。シルクロードはこの砂漠を北路・南路で迂回した。漢の張騫が初めて西域に使いした際に踏破。オアシス都市が点在し、水と食料の補給地として命綱となった。"},
  {name:"天山山脈",sub:"中央アジアの屋根",lon:80.0,lat:42.5,
   modern:"新疆ウイグル自治区〜キルギス・カザフスタン",
   desc:"東西2500kmに及ぶ大山脈。最高峰は7439m（トムール峰）。シルクロード北路と南路を分ける自然の境界線。漢代に西域都護府が置かれ、この山脈の麓の都市群（亀茲・疏勒など）を管轄した。三国時代は魏の間接的影響下。"},
  {name:"パミール高原",sub:"世界の屋根・天地の分水嶺",lon:73.0,lat:38.5,
   modern:"タジキスタン・アフガニスタン・中国新疆",
   desc:"平均標高4000m超の高原地帯。古来「葱嶺（そうれい）」と呼ばれた。シルクロード最大の難所の一つ。唐の玄奘（三蔵法師）もこの地を通ってインドへ向かった。三国時代は中国の版図の西端をはるかに超えた未踏の地。"},
  {name:"カスピ海",sub:"世界最大の湖",lon:51.5,lat:40.0,
   modern:"カザフスタン・ロシア・イラン・アゼルバイジャン・トルクメニスタン",
   desc:"面積37万㎢の世界最大の湖（内海）。古代ギリシャ・ローマは「ヒルカニア海」と呼んだ。シルクロード西方ルートの重要な地理的目印。安息国（パルティア）の北東に位置し、漢の使節が通過したとされる地。"},
  {name:"黄土高原",sub:"中華文明発祥の地",lon:108.0,lat:36.0,
   modern:"陝西省・山西省・甘粛省・寧夏回族自治区",
   desc:"黄土が数十〜数百mの厚さで堆積した高原。黄河文明発祥の地。三国時代、長安（西安）・晋陽（太原）はこの高原上にあった。農業に適した黄土土壌だが、黄河の氾濫原でもある。曹操の北征もこの高原を横断した。"},
  {name:"朝鮮半島",sub:"三韓と公孫氏の地",lon:128.0,lat:37.0,
   modern:"韓国・北朝鮮",
   desc:"三国時代、北部は公孫氏（遼東）が支配し南部には馬韓・辰韓・弁韓の三韓が割拠した。238年、司馬懿が公孫淵を滅ぼすと魏が楽浪郡・帯方郡として支配。倭（日本）との交易・外交ルートとして重要な中継地点。"},
  // ── 新規地形フィーチャー（地図拡張） ──
  {name:"バイカル湖",sub:"世界最深・シベリアの青い目",lon:108.0,lat:53.5,
   modern:"ロシア・ブリャート共和国",
   desc:"水深1642m・世界最深の淡水湖。地球上の未凍結淡水の約20%を貯蔵。中国では「北海」と呼ばれ神秘の地とされた。周辺に丁零族が居住。長さ636kmの細長い湖で、周囲に固有種の生物が多数生息する。"},
  {name:"黒海",sub:"古代の内海・交易路",lon:33.0,lat:43.5,
   modern:"トルコ・ロシア・ウクライナ・ルーマニア沿岸",
   desc:"古代ギリシャが「ポントス・エウクセイノス（友好的な海）」と呼んだ内海。3世紀にはゴート族が北岸を支配しローマを脅かした。南岸はローマ・薩珊朝の間接的影響下。アゾフ海（マイオティス湖）と繋がる。"},
  {name:"コーカサス山脈",sub:"欧亜の境界・天然の要塞",lon:44.0,lat:42.0,
   modern:"ジョージア・アルメニア・アゼルバイジャン",
   desc:"最高峰エルブルース山（5642m）を擁する大山脈。ヨーロッパとアジアの地理的境界線。3世紀には薩珊朝とローマ・ゴート族の緩衝地帯。アルメニア王国がここを舞台に両大国の間で翻弄された。"},
  {name:"ウラル山脈",sub:"欧亜大陸の背骨",lon:60.0,lat:57.0,
   modern:"ロシア・カザフスタン",
   desc:"ヨーロッパとアジアを分かつ南北2500kmの山脈。最高峰ナロードナヤ山（1895m）。3世紀にはその存在は中国・ローマともほぼ未知の地。東側はシベリアの広大なタイガ（針葉樹林）が広がる。"},
  {name:"ポンティック草原",sub:"遊牧民の回廊",lon:37.0,lat:48.0,
   modern:"現ウクライナ・南ロシア",
   desc:"黒海北岸から中央アジアまで続く広大なユーラシア草原地帯。スキタイ→サルマティア→アラン→フン族と遊牧民が次々と支配した「遊牧民の回廊」。ゴート族の定住地でもあった。後のモンゴル帝国まで遊牧民族が東西を行き交うルートとなった。"},
  {name:"インド洋交易路",sub:"海のシルクロード",lon:110.5,lat:22.5,
   modern:"広東省・広西省沿岸",
   desc:"呉が開拓した「海のシルクロード」の起点。呉は230年に台湾（夷州）遠征を行い、南海交易を積極的に推進。香料・象牙・真珠・鸚鵡などの南方物産が広州（番禺）から北へ流通した。インド・東南アジアとの交易ルートの起点。"},
  // ── インド・東南アジア追加 ──
  {name:"ヒマラヤ山脈",sub:"世界最高峰の壁",lon:84.0,lat:28.5,modern:"ネパール・インド北部・中国チベット",
   desc:"エベレスト（8849m）を擁する世界最高峰の山脈。インドと中国・チベットを隔てる天然の障壁。三国時代の中国人には「雪山」として知られ、仏教の聖地ともされた。ガンジス川・インダス川・ブラマプトラ川の水源。"},
  {name:"ガンジス川",sub:"ヒンドゥー教最聖の大河",lon:83.0,lat:25.5,modern:"インド北部（全長2525km）",
   desc:"ヒンドゥー教最聖の大河。その流域に古代インド文明が栄えた。マウリア朝・グプタ朝の中心地でもあり、三国時代にはクシャーナ朝の版図内。中国には「殑伽河」として仏典で伝わった。"},
  {name:"インダス川",sub:"古代文明発祥の大河",lon:70.5,lat:26.0,modern:"パキスタン（全長3180km）",
   desc:"インダス文明発祥の地を流れる大河。三国時代はクシャーナ朝の支配域。アレクサンダー大王も到達した歴史的な河川。シルクロードのタキシラへの水路としても機能した。"},
  {name:"デカン高原",sub:"南インドの赤い大地",lon:77.5,lat:17.0,modern:"インド中南部（面積約150万㎢）",
   desc:"インド半島の大半を占める台地。玄武岩の赤い土壌が特徴。サータヴァーハナ朝など多くの王朝が栄えた。三国時代はローマ・アラビアとの海上交易で繁栄した南インドの中心地帯。"},
  {name:"インドシナ半島",sub:"東南アジア大陸部の要",lon:103.0,lat:16.0,modern:"ベトナム・カンボジア・タイ・ラオス・ミャンマー",
   desc:"メコン川・チャオプラヤ川・イラワジ川が流れるインドシナ半島。三国時代、呉の交趾郡がこの地域の北部を支配。扶南・林邑・ピュー諸国など多くの初期国家が成立し始めた時代。"},
  {name:"メコン川",sub:"東南アジアの母なる川",lon:104.0,lat:13.5,modern:"中国〜ラオス〜タイ〜カンボジア〜ベトナム（全長4350km）",
   desc:"東南アジア最長の大河。扶南王国・クメール文明の水源。三国時代には上流部（中国雲南省）は「瀾滄江」として知られた。魚・稲作・水上交易が文明を支えた「東南アジアのナイル川」。"},
  {name:"マレー半島",sub:"東西海路の中継地",lon:101.5,lat:5.5,modern:"マレーシア・タイ南部・シンガポール",
   desc:"「黄金半島（スワルナドゥヴィーパ）」とインド文献に記された地。インド洋と南シナ海を結ぶ最短ルートの陸路起点。三国時代にはすでに香辛料・金・宝石の交易中継地として機能した。"},
  {name:"スマトラ島",sub:"海のシルクロードの東の拠点",lon:101.5,lat:3.0,modern:"インドネシア・スマトラ島",
   desc:"「スワルナドゥヴィーパ（金の島）」とサンスクリットで呼ばれた豊かな島。胡椒・金・樟脳の産地。三国時代には明確な国家はなかったが、インドから東南アジアへの航路の重要な停泊地。"},
  {name:"スリランカ",sub:"仏陀の島・宝石の産地",lon:80.7,lat:8.0,modern:"スリランカ共和国",
   desc:"「師子国」として中国史書に登場。仏陀の歯が守られる仏教の聖地で、三国時代の仏教文化圏の重要拠点。ルビー・サファイア・シナモンの産地。呉の商船が立ち寄ったとされる。"},
];

// k=8: インド
const INDIA_CITIES=[
  {name:"プルシャプラ",sub:"クシャーナ朝の首都",lon:71.5,lat:34.0,modern:"パキスタン・ペシャーワル",
   desc:"クシャーナ朝（月氏系）の最盛期の首都。カニシカ王（2世紀）のもとで仏教文化が頂点を迎えた。ガンダーラ美術が生まれた地で、ギリシャ・インド・中央アジアの文化が融合。三国時代（3世紀）は衰退期だが依然シルクロード南ルートの要衝。この地から仏教が中国へ伝わった。"},
  {name:"タキシラ",sub:"クシャーナ朝の学術都市",lon:72.8,lat:33.7,modern:"パキスタン・ラワールピンディー近郊",
   desc:"古代インド最大の学術都市。仏教・ゾロアスター教・ギリシャ文化が交差した国際都市。三国時代はクシャーナ朝の支配下でシルクロードの東西交易の要衝。仏教の中国伝播の出発点。"},
  {name:"天竺",sub:"インドの総称・仏教の故郷",lon:77.5,lat:28.8,modern:"インド北部（ガンジス平原一帯）",
   desc:"中国史書でインドを指す「天竺」。三国時代、後漢から続く仏教文化の源流として意識されていた。玄奘三蔵（唐代）が後に聖典を求めて旅した聖地。ガンダーラ美術でも知られる。"},
  {name:"パータリプトラ",sub:"マウリア朝の旧都",lon:85.2,lat:25.6,modern:"インド・パトナ（ビハール州）",
   desc:"アショーカ王の都。仏教を国教化し各地に仏塔を建立した。三国時代は後継王朝の時代だが依然北インド最大の都市。孔雀朝は中国で「孔雀王朝」と呼ばれシルクロード経由で知られていた。"},
  {name:"バリガザ",sub:"海のシルクロード最大の港",lon:72.9,lat:21.7,modern:"インド・グジャラート州ブローチ",
   desc:"ローマ・アラビア・中国の商船が集まったインド最大の国際貿易港。香辛料・綿織物・象牙・黒胡椒を輸出。呉の孫権は南海交易を積極的に推進し、この港との間接的な交流があった。"},
  {name:"ムジリス",sub:"呉の交易船が来た海の玄関",lon:76.2,lat:10.2,modern:"インド・ケーララ州（コーチン近郊）",
   desc:"「ペリプルス」（ギリシャの航海記）にも記されたインド洋交易の最重要港。黒胡椒・生姜・シナモン・象牙・真珠を輸出。三国時代、呉の商船が広州（番禺）からインド洋を渡りこの地を訪れた記録がある。ローマ・アラビア・中国を結ぶ海のシルクロードの要衝。"},
  {name:"カーンチープラム",sub:"南インドの千の寺院の都",lon:79.7,lat:12.8,modern:"インド・タミル・ナードゥ州",
   desc:"パッラヴァ朝の都。ヒンドゥー教・仏教・ジャイナ教の聖地が集中。三国時代前後から南インド文化の中心として発展。海のシルクロードを通じた中国との交易で絹・陶器が流通した。"},
  {name:"獅子国",sub:"仏陀の歯が眠る仏教の島",lon:80.7,lat:7.8,modern:"スリランカ（師子国）",
   desc:"中国史書の「師子国」。仏陀の歯が祀られる仏教の聖地。宝石・香辛料・真珠の産地として名高く、三国時代の海上交易ルートの重要な寄港地。後漢〜三国時代の中国史書にも記録が残る。"},
];
// k=9: 東南アジア
const SEASIA_CITIES=[
  {name:"交趾",sub:"漢・呉の南方最前線",lon:105.8,lat:21.0,modern:"ベトナム・ハノイ",
   desc:"現在のハノイ付近。前漢が設置した交趾郡の中心。三国時代は呉の支配下に入り南方への窓口となった。士燮が40年以上統治し漢字・儒学・仏教文化を伝えた「南方文化の橋頭堡」。"},
  {name:"日南",sub:"漢帝国最南端の地",lon:107.5,lat:16.5,modern:"ベトナム中部・クアンナム省",
   desc:"漢代に設置された最南端の郡。「日南に至れば太陽は北にある」と記された異国の地。インド・ローマへの海路の通過点。三国時代は実質放棄されつつも海上貿易の要衝であり続けた。"},
  {name:"林邑",sub:"チャンパ王国の発祥",lon:108.2,lat:16.0,modern:"ベトナム中部・クアンナム省",
   desc:"192年に漢から独立したチャンパ（林邑）王国。インド文化・ヒンドゥー教を受容した東南アジア初期国家の一つ。三国時代、呉は林邑に繰り返し遠征を行い、南方への勢力拡大を図った。"},
  {name:"扶南",sub:"東南アジア最初の大国",lon:105.0,lat:11.5,modern:"カンボジア南部・メコンデルタ",
   desc:"1世紀頃に成立した東南アジア最初の大国。インド文化を積極的に取り入れメコンデルタを支配。三国時代の240年代に呉に使節を送り交流記録が残る。海のシルクロードの最大ハブ港。"},
  {name:"オケオ",sub:"扶南の国際貿易港",lon:105.3,lat:10.3,modern:"ベトナム・アンザン省",
   desc:"扶南の主要港湾都市。発掘でローマ金貨・漢代の鏡・インドのアクセサリーが出土。ローマ〜インド〜中国を結ぶ海のシルクロードの東南アジア最大のハブ。呉の商船が訪れた記録もある。"},
  {name:"ピュー都市",sub:"ミャンマー最古の文明",lon:95.8,lat:19.5,modern:"ミャンマー・マグウェー県",
   desc:"ピュー人が建設した古代都市群（シュリークシェトラなど）。灌漑農業と仏教が発達した文明。三国時代の中国との直接交流は稀だったが、「驃国」として後世に唐に使節を送った。"},
  {name:"ドバラバティ",sub:"タイ最古の仏教王国",lon:100.5,lat:14.0,modern:"タイ・ナコンパトム付近",
   desc:"モン族によるタイ最古の仏教王国の前身。6世紀頃に本格成立するが三国時代にはすでに交易路として機能。インド仏教文化が東南アジアに広まる重要な中継地点となった地域。"},
  {name:"マレー黄金半島",sub:"シルクロード海路の要衝",lon:101.8,lat:4.5,modern:"マレーシア・ペナン付近",
   desc:"「黄金半島（スワルナドゥヴィーパ）」とインド文献に記された豊かな地。三国時代、東西海上交易の中継点として機能した。マレー半島を横断する陸路も使われ、インド〜中国を結んだ。"},
];

/* ── 武将データ ── */
const GENERALS=[
  {name:"諸葛亮",title:"臥龍先生・蜀漢丞相",lon:104.1,lat:30.7,k:1,
   stats:{智:100,武:72,統:96,政:100,魅:98},
   desc:"IQ無限大のガチ勢軍師。『天才が全部やる』スタイルで過労死するまで蜀漢を一人で回し続けた。主君・劉備に『この子（劉禅）よろしく』と言われて以降、ポンコツ二代目のフォローに全精力を注ぐ。北伐6回やって全部失敗しても諦めないメンタルはガチリスペクト。辞表（出師表）が名文すぎて後世の国語教科書に載る。享年54歳。もう少し休んで。"},
  {name:"関羽",title:"武聖・漢寿亭侯",lon:112.2,lat:30.4,k:1,
   stats:{智:76,武:100,統:84,政:60,魅:95},
   desc:"武力ガチ勢すぎて死後に神様になった化け物。水攻め無双した直後に後ろから奇襲されて荊州ごと全ロスするのがご愛嬌。ひげへの異常なこだわりがあり曹操にもらった袋でひげを大切に保管（マジ）。その後1,800年かけて関帝廟が世界中に乱立。コンビニの神棚にも祀られるレジェンドへ。"},
  {name:"曹操",title:"魏の太祖武皇帝",lon:114.4,lat:36.4,k:0,
   stats:{智:97,武:72,統:94,政:96,魅:88},
   desc:"詩人・軍師・政治家のトリプルスレッダー。後世の小説（三国志演義）で徹底的に悪者にされるが、実際はわりと有能な改革者。赤壁で10万軍率いて大敗するまでは完全に無双状態だった。名言『寧我負人、毋人負我』は後から盛られた疑惑あり。なお息子が皇帝を名乗った結果、歴史上の評価がさらに悪化するという理不尽な目に遭う。"},
  {name:"孫権",title:"呉の大帝",lon:118.8,lat:32.0,k:2,
   stats:{智:90,武:62,統:90,政:88,魅:85},
   desc:"三国の中で唯一、天寿を全うしてゲームクリアした超ロングランプレイヤー。19歳で家督継いで以降、60年以上ずっと呉を存続させ続けた。緑の目・紫のひげという激レアな外見は当時から注目の的。晩年は後継ぎ問題で自分でグチャグチャにするなど老害化の疑惑あり。享年71歳、三国一の長生き。"},
  {name:"周瑜",title:"美周郎・大都督",lon:115.9,lat:29.7,k:2,
   stats:{智:100,武:80,統:99,政:78,魅:97},
   desc:"完璧すぎてつらい系イケメン天才。27歳で大都督就任、赤壁で曹操10万軍を火計でぶち倒す無双ムーブ。なお小説（三国志演義）では諸葛亮に何度もマウントを取られ嫉妬で死ぬキャラにされているが、史実の周瑜は諸葛亮と仲良しで嫉妬エピソードはほぼ全部創作。フィクションの被害者No.1。享年36歳、もったいなさすぎる。"},
  {name:"司馬懿",title:"魏の太傅・晋の礎",lon:112.5,lat:34.7,k:0,
   stats:{智:98,武:60,統:92,政:94,魅:76},
   desc:"三国時代最大の長期戦プレイヤー。曹操・曹丕・曹叡・曹芳と4代にわたって仕え、全員より長生きして最後に全部持っていく究極の生存戦略。諸葛亮の北伐を『待つだけ』で9年間しのいだメンタルの化け物。ライバルの諸葛亮が死んだとき『張り合いがなくなった』と呟いたとか。晩年のクーデターで全部掌握するあたり完全に最終ボスの動き。"},
  {name:"張飛",title:"燕人張翼徳",lon:107.0,lat:33.1,k:1,
   stats:{智:48,武:100,統:80,政:40,魅:70},
   desc:"脳筋最強バーサーカー。長坂橋で一人で曹操軍の前に立ちはだかり大声で叫んで将を失神させたのはほぼ実話。酒を飲むと部下をボコるクセがあり劉備に何度も注意されたが改善ゼロ、最終的に部下に暗殺される。弟・関羽の死後に激情で出兵準備中に殺されるのが悲しすぎる。智力48は正直だと思う。"},
  {name:"趙雲",title:"常山の龍・子龍",lon:109.5,lat:30.8,k:1,
   stats:{智:80,武:98,統:82,政:68,魅:92},
   desc:"ファン人気No.1なのに正史の記録が圧倒的に少ないミステリアス武将。長坂で赤ちゃん劉禅を抱えて単騎10万の敵陣を突破する常軌を逸した活躍をしたのに、なぜか伝記の扱いが雑い。白馬・白銀甲冑の見た目の良さも相まって後世の創作で大人気に。史実では老齢になっても北伐に参加する継続力おばけ。趙雲推しの人類は数えきれない。"},
  {name:"陸遜",title:"呉の大都督・夷陵の英雄",lon:114.3,lat:30.5,k:2,
   stats:{智:98,武:72,統:96,政:82,魅:80},
   desc:"若手抜擢ダークホースの大逆転劇。関羽に『こんな若造に荊州は無理』と舐められていたが、その関羽を謀略で処刑させた。夷陵では劉備率いる7万の蜀軍を半年間ガン待ちして一気に火計で壊滅させる教科書的な勝利。呉を救った完璧な人材だったが、最後は孫権の後継ぎ問題で意見を言いすぎて冷遇され憤死。組織の論理に殺された悲劇の賢者。"},
  {name:"姜維",title:"蜀の最後の砦",lon:105.8,lat:34.4,k:1,
   stats:{智:88,武:90,統:84,政:62,魅:78},
   desc:"諸葛亮のDNAを受け継ぎ北伐を9回やった不屈の継承者。蜀が263年に滅んだ後も諦めず、敵将を騙して蜀復興クーデターを計画するも失敗、享年62歳で散る。北伐9回・勝率微妙・国滅亡・それでも諦めない姿は感動的でもあり心配でもある。師匠（諸葛亮）の『諦めない心』を良い意味でも悪い意味でも完璧に継承してしまった人。"},
];

const M=(geo,mat)=>new THREE.Mesh(geo,mat);

/* ── キャラバンサライ（隊商宿・西域建築） ── */
function buildCaravanserai(scene,cx,cy,cz){
  const S=2.0;
  const sandy=new THREE.MeshLambertMaterial({color:0xe8c870});
  const dome_m=new THREE.MeshLambertMaterial({color:0xc49a30});
  const arch_m=new THREE.MeshLambertMaterial({color:0xd4aa44});
  // 基壇
  const base=M(new THREE.BoxGeometry(S*2.4,S*.22,S*2.4),sandy);base.position.set(cx,cy+S*.11,cz);scene.add(base);
  // ドーム台座
  const drum=M(new THREE.CylinderGeometry(S*.65,S*.65,S*.22,10),sandy);drum.position.set(cx,cy+S*.33,cz);scene.add(drum);
  // メインドーム
  const d=M(new THREE.SphereGeometry(S*.63,10,8,0,Math.PI*2,0,Math.PI*.58),dome_m);
  d.position.set(cx,cy+S*.33,cz);scene.add(d);
  // ミナレット（尖塔）4本
  [[-S*.95,-S*.95],[S*.95,-S*.95],[-S*.95,S*.95],[S*.95,S*.95]].forEach(([dx,dz])=>{
    const mn=M(new THREE.CylinderGeometry(S*.10,S*.13,S*.95,8),sandy);mn.position.set(cx+dx,cy+S*.47,cz+dz);scene.add(mn);
    const bal=M(new THREE.CylinderGeometry(S*.15,S*.12,S*.13,8),arch_m);bal.position.set(cx+dx,cy+S*.83,cz+dz);scene.add(bal);
    const t=M(new THREE.ConeGeometry(S*.12,S*.30,8),dome_m);t.position.set(cx+dx,cy+S*.98,cz+dz);scene.add(t);
  });
  // 正面アーチ門
  const ag=M(new THREE.BoxGeometry(S*.52,S*.72,S*.14),arch_m);ag.position.set(cx,cy+S*.36,cz-S*1.2);scene.add(ag);
  const at=M(new THREE.SphereGeometry(S*.26,8,5,0,Math.PI*2,0,Math.PI*.5),arch_m);at.position.set(cx,cy+S*.72,cz-S*1.2);scene.add(at);
}

/* ── ストゥーパ（インド・東南アジア建築） ── */
function buildStupa(scene,cx,cy,cz,color){
  const g=new THREE.Group();
  const S=1.8;
  const stoneM=new THREE.MeshLambertMaterial({color:0xd4b896});
  const goldM=new THREE.MeshLambertMaterial({color:0xf0c040});
  const colM=new THREE.MeshLambertMaterial({color});
  // 基壇3段
  for(let t=0;t<3;t++){
    const sc=1-t*0.22,base=M(new THREE.CylinderGeometry(S*.9*sc,S*sc,S*.22,12),stoneM);
    base.position.y=t*S*.20+S*.11;g.add(base);
  }
  // 覆鉢（ドーム）
  const dome=M(new THREE.SphereGeometry(S*.65,12,8,0,Math.PI*2,0,Math.PI*.58),stoneM);
  dome.position.y=S*.66;g.add(dome);
  // 傘蓋（相輪）
  const spire=M(new THREE.CylinderGeometry(.04*S,.09*S,S*.9,6),goldM);
  spire.position.y=S*.66+S*.4;g.add(spire);
  for(let r=0;r<5;r++){
    const ring=M(new THREE.TorusGeometry(.18*S*(1-r*.025),.025*S,5,10),goldM);
    ring.position.y=S*.66+S*.25+r*S*.11;g.add(ring);
  }
  // 旗竿
  const pole=M(new THREE.CylinderGeometry(.015*S,.015*S,.4*S,4),new THREE.MeshLambertMaterial({color:0xa07830}));
  pole.position.set(.15*S,S*.66+S*.9+S*.2,0);g.add(pole);
  const flag=M(new THREE.BoxGeometry(.25*S,.14*S,.005),new THREE.MeshLambertMaterial({color,side:THREE.DoubleSide}));
  flag.position.set(.28*S,S*.66+S*.9+S*.3,0);g.add(flag);
  g.position.set(cx,cy,cz);scene.add(g);
  return flag;
}

function buildPagoda(scene,cx,cy,cz,color,major,size){
  const g=new THREE.Group();
  const S=(size===3?2.4:size===2?1.8:1.2);
  const wm=new THREE.MeshLambertMaterial({color});
  const rm=new THREE.MeshLambertMaterial({color:new THREE.Color(color).multiplyScalar(.6)});
  const gm=new THREE.MeshLambertMaterial({color:0xffd700});
  const ctm=new THREE.MeshLambertMaterial({color:new THREE.Color(color).multiplyScalar(.72)});
  const stoneM=new THREE.MeshLambertMaterial({color:0xb8a888});
  const tileM=new THREE.MeshLambertMaterial({color:0x5a4030});
  const houseM=new THREE.MeshLambertMaterial({color:new THREE.Color(color).lerp(new THREE.Color(0xfff5d0),.55)});

  // ── 城壁（外周・シンプル4面）──
  const W=size===3?4.8:size===2?3.6:2.6;
  const wallH=.38*S, wallT=.20*S;
  const W2=W*2, wallLen=W2+wallT*2;
  // 4面の壁（メッシュ4個のみ）
  [[0,W+wallT/2,wallLen,wallT],[0,-(W+wallT/2),wallLen,wallT],
   [W+wallT/2,0,wallT,W2],[-(W+wallT/2),0,wallT,W2]].forEach(([dx,dz,sw,sd])=>{
    const wall=M(new THREE.BoxGeometry(sw,wallH,sd),stoneM);wall.position.set(dx,wallH/2,dz);g.add(wall);
  });
  // 四隅の城楼（計8メッシュ）
  [[-1,-1],[1,-1],[-1,1],[1,1]].forEach(([sx2,sz2])=>{
    const ct=M(new THREE.CylinderGeometry(.11*S,.14*S,.60*S,6),ctm);ct.position.set(sx2*(W+wallT),.30*S,sz2*(W+wallT));g.add(ct);
    const cr=M(new THREE.ConeGeometry(.17*S,.26*S,6),tileM);cr.position.set(sx2*(W+wallT),.65*S,sz2*(W+wallT));g.add(cr);
  });
  // 城門楼（南）（3メッシュ）
  const gateH=.50*S,gateW=.38*S;
  const gate=M(new THREE.BoxGeometry(gateW*2.5,gateH,wallT*2),stoneM);gate.position.set(0,gateH/2,W+wallT/2);g.add(gate);
  const gTower=M(new THREE.BoxGeometry(gateW*2.2,.40*S,gateW*1.2),wm);gTower.position.set(0,gateH+.20*S,W+wallT/2);g.add(gTower);
  const gRoof=M(new THREE.ConeGeometry(gateW*1.4,.34*S,4),tileM);gRoof.rotation.y=Math.PI/4;gRoof.position.set(0,gateH+.44*S,W+wallT/2);g.add(gRoof);

  // 内部の民家（サイズ別・2〜4棟、各2メッシュ）
  const houseN=size===3?4:size===2?2:1;
  for(let hi=0;hi<houseN;hi++){
    const ha=(hi/houseN)*Math.PI*2+.4;
    const hr2=W*.52;
    const hx=Math.cos(ha)*hr2,hz=Math.sin(ha)*hr2;
    const hs=.22*S;
    const house=M(new THREE.BoxGeometry(hs,hs*.7,hs),houseM);house.position.set(hx,hs*.35,hz);g.add(house);
    const hroof=M(new THREE.ConeGeometry(hs*.75,hs*.6,4),tileM);hroof.rotation.y=Math.PI/4;hroof.position.set(hx,hs*.35+hs*.65,hz);g.add(hroof);
  }

  // ── 中心の楼閣（メイン塔）──
  const tiers=size===3?3:size===2?2:1;
  for(let t=0;t<tiers;t++){
    const tsc=1-t*.28,py=t*.7*S;
    const b=M(new THREE.BoxGeometry(.85*tsc*S,.38*S,.85*tsc*S),wm);b.position.y=py+.19*S;g.add(b);
    const r=M(new THREE.ConeGeometry(.7*tsc*S,.32*S,4),tileM);r.rotation.y=Math.PI/4;r.position.y=py+.48*S;g.add(r);
  }
  const ht=tiers*.7*S+.48*S;
  const sp=M(new THREE.CylinderGeometry(.02*S,.045*S,.6*S,6),gm);sp.position.y=ht+.3*S;g.add(sp);
  const pole=M(new THREE.CylinderGeometry(.015*S,.015*S,.45*S,5),new THREE.MeshLambertMaterial({color:0xa07830}));pole.position.set(.15*S,ht+.55*S,0);g.add(pole);
  const flag=M(new THREE.BoxGeometry(.27*S,.17*S,.006),new THREE.MeshLambertMaterial({color,side:THREE.DoubleSide}));flag.position.set(.28*S,ht+.65*S,0);g.add(flag);
  g.position.set(cx,cy,cz);scene.add(g);
  return flag;
}

function buildCharacter(color){
  const g=new THREE.Group();
  const am=new THREE.MeshLambertMaterial({color});
  const sm=new THREE.MeshLambertMaterial({color:0xc8a070});
  const hm=new THREE.MeshLambertMaterial({color:new THREE.Color(color).multiplyScalar(.65)});
  const spm=new THREE.MeshLambertMaterial({color:0x8b7040});
  const parts={};
  const torso=M(new THREE.BoxGeometry(.28,.38,.2),am);torso.position.y=.45;g.add(torso);
  const head=M(new THREE.SphereGeometry(.13,8,8),sm);head.position.y=.88;g.add(head);
  const helm=M(new THREE.CylinderGeometry(.11,.14,.13,8),hm);helm.position.y=.97;g.add(helm);
  const helmtop=M(new THREE.ConeGeometry(.06,.18,6),hm);helmtop.position.y=1.09;g.add(helmtop);
  const cape=M(new THREE.BoxGeometry(.26,.42,.025),new THREE.MeshLambertMaterial({color:new THREE.Color(color).multiplyScalar(.8),side:THREE.DoubleSide}));cape.position.set(0,.52,-.12);g.add(cape);parts.cape=cape;
  const La=new THREE.Group();La.position.set(.18,.65,0);M(new THREE.CylinderGeometry(.05,.05,.25,5),am).position.y=-.12;La.add(La.children[0]||M(new THREE.CylinderGeometry(.05,.05,.25,5),am));g.add(La);parts.La=La;
  const Ra=new THREE.Group();Ra.position.set(-.18,.65,0);const ra2=M(new THREE.CylinderGeometry(.05,.05,.25,5),am);ra2.position.y=-.12;Ra.add(ra2);g.add(Ra);parts.Ra=Ra;
  const la2=M(new THREE.CylinderGeometry(.05,.05,.25,5),am);la2.position.y=-.12;La.add(la2);
  const spear=M(new THREE.CylinderGeometry(.016,.016,.85,4),spm);spear.position.set(-.22,.45,.08);g.add(spear);
  const tip=M(new THREE.ConeGeometry(.035,.1,4),new THREE.MeshLambertMaterial({color:0xbbbbbb}));tip.position.set(-.22,.9,.08);g.add(tip);
  const Ll=new THREE.Group();Ll.position.set(.09,.22,0);const ll=M(new THREE.CylinderGeometry(.06,.055,.38,6),am);ll.position.y=-.19;Ll.add(ll);g.add(Ll);parts.Ll=Ll;
  const Rl=new THREE.Group();Rl.position.set(-.09,.22,0);const rl=M(new THREE.CylinderGeometry(.06,.055,.38,6),am);rl.position.y=-.19;Rl.add(rl);g.add(Rl);parts.Rl=Rl;
  [.09,-.09].forEach(x=>{const f=M(new THREE.BoxGeometry(.1,.06,.14),hm);f.position.set(x,.02,0);g.add(f);});
  return{group:g,parts};
}

function buildCarriage(color){
  const g=new THREE.Group();
  const bm=new THREE.MeshLambertMaterial({color:0x5a2e00}); // 濃木
  const pm=new THREE.MeshLambertMaterial({color:color});    // 国色
  const hcol=new THREE.MeshLambertMaterial({color:0xc89040}); // 馬の色
  const hdk=new THREE.MeshLambertMaterial({color:0x3a1a00}); // 黒鬣
  const met=new THREE.MeshLambertMaterial({color:0x999999}); // 金具
  const sm2=new THREE.MeshLambertMaterial({color:0xd4a870}); // 肌
  const parts={};

  // ── 馬 ──
  const horse=new THREE.Group();horse.position.set(.58,0,0);
  const body=M(new THREE.BoxGeometry(.26,.20,.52),hcol);body.position.y=.28;horse.add(body);
  const neck=M(new THREE.BoxGeometry(.10,.22,.10),hcol);neck.position.set(0,.40,.22);horse.add(neck);
  const head=M(new THREE.BoxGeometry(.09,.13,.22),hcol);head.position.set(0,.50,.30);horse.add(head);
  const nose=M(new THREE.BoxGeometry(.06,.06,.10),hcol);nose.position.set(0,.46,.38);horse.add(nose);
  const mane=M(new THREE.BoxGeometry(.04,.14,.18),hdk);mane.position.set(0,.50,.18);horse.add(mane);
  const tail=M(new THREE.CylinderGeometry(.025,.005,.20,4),hdk);tail.rotation.z=-Math.PI*.3;tail.position.set(0,.30,-.26);horse.add(tail);
  // 脚4本
  const legFL=new THREE.Group();legFL.position.set(.08,.22,.16);const lfl=M(new THREE.CylinderGeometry(.03,.025,.24,5),hcol);lfl.position.y=-.12;legFL.add(lfl);horse.add(legFL);parts.legFL=legFL;
  const legFR=new THREE.Group();legFR.position.set(-.08,.22,.16);const lfr=M(new THREE.CylinderGeometry(.03,.025,.24,5),hcol);lfr.position.y=-.12;legFR.add(lfr);horse.add(legFR);parts.legFR=legFR;
  const legBL=new THREE.Group();legBL.position.set(.08,.22,-.16);const lbl=M(new THREE.CylinderGeometry(.03,.025,.24,5),hcol);lbl.position.y=-.12;legBL.add(lbl);horse.add(legBL);parts.legBL=legBL;
  const legBR=new THREE.Group();legBR.position.set(-.08,.22,-.16);const lbr=M(new THREE.CylinderGeometry(.03,.025,.24,5),hcol);lbr.position.y=-.12;legBR.add(lbr);horse.add(legBR);parts.legBR=legBR;
  g.add(horse);

  // 轅（ながえ）
  const nagae=M(new THREE.CylinderGeometry(.018,.018,.56,4),bm);nagae.rotation.z=Math.PI/2;nagae.position.set(.26,.21,0);g.add(nagae);

  // ── 車体 ──
  const cart=new THREE.Group();cart.position.set(-.12,0,0);
  const floor2=M(new THREE.BoxGeometry(.15,.06,.44),bm);floor2.position.y=.18;cart.add(floor2);
  const cartBody=M(new THREE.BoxGeometry(.38,.26,.44),pm);cartBody.position.y=.34;cart.add(cartBody);
  // 屋根
  const roofBase=M(new THREE.BoxGeometry(.42,.06,.48),bm);roofBase.position.y=.48;cart.add(roofBase);
  const roofTop=M(new THREE.ConeGeometry(.25,.22,4),new THREE.MeshLambertMaterial({color:new THREE.Color(color).multiplyScalar(.55)}));
  roofTop.rotation.y=Math.PI/4;roofTop.position.y=.63;cart.add(roofTop);
  // 御者
  const driver=M(new THREE.BoxGeometry(.10,.16,.10),pm);driver.position.set(.18,.42,.14);cart.add(driver);
  const dhead=M(new THREE.SphereGeometry(.07,6,6),sm2);dhead.position.set(.18,.60,.14);cart.add(dhead);
  const dhat=M(new THREE.CylinderGeometry(.05,.08,.06,8),bm);dhat.position.set(.18,.67,.14);cart.add(dhat);
  // 車輪2本
  [.23,-.23].forEach((xo,i)=>{
    const wheelG=new THREE.Group();wheelG.position.set(xo,.22,-.05);
    const rim=M(new THREE.TorusGeometry(.18,.022,6,14),bm);rim.rotation.y=Math.PI/2;wheelG.add(rim);
    const hub=M(new THREE.CylinderGeometry(.04,.04,.06,8),met);hub.rotation.z=Math.PI/2;wheelG.add(hub);
    for(let s=0;s<8;s++){const sp2=M(new THREE.CylinderGeometry(.008,.008,.34,3),bm);sp2.rotation.z=Math.PI/2;sp2.rotation.x=s*Math.PI/4;wheelG.add(sp2);}
    cart.add(wheelG);parts[i===0?'wheelR':'wheelL']=wheelG;
  });
  g.add(cart);

  return{group:g,parts};
}

/* ── 主人公：パンダ ── */
function buildPanda(){
  const g=new THREE.Group();
  const wm=new THREE.MeshLambertMaterial({color:0xf2f0eb}); // 白
  const bm=new THREE.MeshLambertMaterial({color:0x1c1c1c}); // 黒
  const gnm=new THREE.MeshLambertMaterial({color:0x7ab83a}); // 竹
  const gnd=new THREE.MeshLambertMaterial({color:0x4a8820}); // 竹節
  const pnk=new THREE.MeshLambertMaterial({color:0xffaaaa}); // ピンク

  // 胴体（大きな白球）
  const body=M(new THREE.SphereGeometry(.36,10,8),wm);
  body.scale.set(1,1.05,.88);body.position.y=.54;g.add(body);
  // 腹の黒い帯
  const belly=M(new THREE.SphereGeometry(.25,8,6),bm);
  belly.scale.set(.9,.6,.5);belly.position.set(0,.40,.28);g.add(belly);

  // 頭
  const head=M(new THREE.SphereGeometry(.26,10,8),wm);head.position.y=1.02;g.add(head);
  // 黒い耳
  [-.20,.20].forEach(x=>{
    const ear=M(new THREE.SphereGeometry(.10,7,6),bm);ear.position.set(x,1.24,-.04);g.add(ear);
    const innerEar=M(new THREE.SphereGeometry(.06,6,5),pnk);innerEar.position.set(x,1.24,.02);g.add(innerEar);
  });
  // 黒い目パッチ（楕円）
  [-.10,.10].forEach(x=>{
    const patch=M(new THREE.SphereGeometry(.09,7,5),bm);
    patch.scale.set(1,.70,.5);patch.position.set(x,1.00,.24);g.add(patch);
    const eyeW=M(new THREE.SphereGeometry(.04,5,4),wm);eyeW.position.set(x,1.01,.28);g.add(eyeW);
    const pupil=M(new THREE.SphereGeometry(.026,5,4),bm);pupil.position.set(x,1.01,.31);g.add(pupil);
    // キラキラ（ハイライト）
    const hl=M(new THREE.SphereGeometry(.012,4,3),new THREE.MeshLambertMaterial({color:0xffffff}));
    hl.position.set(x+.015,1.025,.32);g.add(hl);
  });
  // 鼻（ハート形風）
  const nose=M(new THREE.SphereGeometry(.045,6,5),bm);
  nose.scale.set(1.2,.9,1);nose.position.set(0,.93,.29);g.add(nose);
  // 笑顔
  const smile=M(new THREE.TorusGeometry(.065,.01,4,8,Math.PI*.75),bm);
  smile.rotation.x=Math.PI*.35;smile.position.set(0,.89,.29);g.add(smile);

  // 黒い腕（アニメ用グループ）
  const La=new THREE.Group();La.position.set(.28,.70,0);
  const la=M(new THREE.CylinderGeometry(.075,.068,.30,7),bm);la.position.y=-.15;La.add(la);
  const lh=M(new THREE.SphereGeometry(.09,6,5),bm);lh.position.y=-.34;La.add(lh);
  g.add(La);
  const Ra=new THREE.Group();Ra.position.set(-.28,.70,0);
  const ra=M(new THREE.CylinderGeometry(.075,.068,.30,7),bm);ra.position.y=-.15;Ra.add(ra);
  const rh=M(new THREE.SphereGeometry(.09,6,5),bm);rh.position.y=-.34;Ra.add(rh);
  g.add(Ra);

  // ── 背中に背負った大竹（強キャラ感） ──
  // メイン竹の棒（斜め背負い）
  const backBam=M(new THREE.CylinderGeometry(.055,.065,1.9,8),gnm);
  backBam.rotation.z=.22; // 斜め
  backBam.rotation.x=.12;
  backBam.position.set(.18,.72,-.18);g.add(backBam);
  // 竹の節（4か所）
  for(let i=0;i<4;i++){
    const nd=M(new THREE.CylinderGeometry(.068,.068,.04,8),gnd);
    nd.rotation.z=.22;nd.rotation.x=.12;
    nd.position.set(.18+Math.sin(.22)*(i*.42-.55),.72+Math.cos(.22)*(i*.42-.55),-.18);g.add(nd);
  }
  // 先端の葉（上に飛び出す）
  for(let i=0;i<5;i++){
    const leaf=M(new THREE.PlaneGeometry(.22,.09),new THREE.MeshLambertMaterial({color:i%2===0?0x4ab828:0x6dd840,side:THREE.DoubleSide}));
    leaf.rotation.z=(i*.4-.8)+.22;leaf.rotation.y=i*.5;
    leaf.position.set(.02+i*.03,1.52,-.14);g.add(leaf);
  }
  // 持ち手部分（背中ベルト風）
  const strap1=M(new THREE.BoxGeometry(.28,.04,.04),new THREE.MeshLambertMaterial({color:0x5a3010}));
  strap1.position.set(.05,.55,-.10);g.add(strap1);
  const strap2=M(new THREE.BoxGeometry(.26,.04,.04),new THREE.MeshLambertMaterial({color:0x5a3010}));
  strap2.position.set(.06,.80,-.12);g.add(strap2);

  // ── 禰豆子スタイル：口にくわえた竹（横向き）──
  // メイン竹の棒（口を横切る）
  const mouthBam=M(new THREE.CylinderGeometry(.038,.038,.72,7),gnm);
  mouthBam.rotation.z=Math.PI/2; // 横向き
  mouthBam.rotation.x=.08; // 少し奥に傾ける
  mouthBam.position.set(0,.905,.285);g.add(mouthBam);
  // 竹の節（3か所）
  [-0.22,0,0.22].forEach(x=>{
    const nd=M(new THREE.CylinderGeometry(.044,.044,.028,7),gnd);
    nd.rotation.z=Math.PI/2;nd.position.set(x,.905,.285);g.add(nd);
  });
  // はみ出した両端（口の外）
  [-0.38,0.38].forEach(x=>{
    const tip=M(new THREE.CylinderGeometry(.03,.036,.06,6),gnm);
    tip.rotation.z=Math.PI/2;tip.position.set(x,.905,.285);g.add(tip);
  });
  // 竹の葉（右端から生える）
  for(let i=0;i<3;i++){
    const leaf=M(new THREE.PlaneGeometry(.16,.07),new THREE.MeshLambertMaterial({color:0x5cb32a,side:THREE.DoubleSide}));
    leaf.rotation.z=-(i*.35+.2);leaf.rotation.y=i*.3;
    leaf.position.set(.50+i*.05,.96,.26);g.add(leaf);
  }

  // 黒い脚（アニメ用グループ）
  const Ll=new THREE.Group();Ll.position.set(.16,.25,0);
  const ll=M(new THREE.CylinderGeometry(.095,.085,.36,7),bm);ll.position.y=-.18;Ll.add(ll);
  const lf=M(new THREE.SphereGeometry(.11,6,4),bm);lf.scale.set(1,.7,1.3);lf.position.set(0,-.38,.05);Ll.add(lf);
  g.add(Ll);
  const Rl=new THREE.Group();Rl.position.set(-.16,.25,0);
  const rl=M(new THREE.CylinderGeometry(.095,.085,.36,7),bm);rl.position.y=-.18;Rl.add(rl);
  const rf=M(new THREE.SphereGeometry(.11,6,4),bm);rf.scale.set(1,.7,1.3);rf.position.set(0,-.38,.05);Rl.add(rf);
  g.add(Rl);

  // 尻尾（小さな白い丸）
  const tail=M(new THREE.SphereGeometry(.09,6,5),wm);tail.position.set(0,.52,-.36);g.add(tail);

  const parts={legFL:Ll,legFR:Rl,legBL:La,legBR:Ra};
  return{group:g,parts};
}

/* ── 民族戦士キャラクター ── */
function buildTribalWarrior(color,style){
  const g=new THREE.Group();
  const cm=new THREE.MeshLambertMaterial({color});
  const sk=new THREE.MeshLambertMaterial({color:0xc0906a});
  const dk=new THREE.MeshLambertMaterial({color:new THREE.Color(color).multiplyScalar(.55)});
  const mt=new THREE.MeshLambertMaterial({color:0xbbbbbb});
  const wd=new THREE.MeshLambertMaterial({color:0x3a2010});
  const rd=new THREE.MeshLambertMaterial({color:0xcc3300});

  // 胴体
  const body=M(new THREE.BoxGeometry(.22,.32,.18),cm);body.position.y=.44;g.add(body);
  // 頭
  const head=M(new THREE.SphereGeometry(.12,7,7),sk);head.position.y=.78;g.add(head);

  if(style==='steppe'){
    // 草原遊牧民：丸毛皮帽 + 弓
    const hat=M(new THREE.CylinderGeometry(.135,.145,.14,8),dk);hat.position.y=.86;g.add(hat);
    const brim=M(new THREE.CylinderGeometry(.17,.17,.04,8),dk);brim.position.y=.79;g.add(brim);
    const bow=M(new THREE.TorusGeometry(.14,.012,4,8,Math.PI*1.3),wd);
    bow.rotation.z=Math.PI/2;bow.position.set(.18,.46,.05);g.add(bow);
    // 矢筒
    const quiver=M(new THREE.CylinderGeometry(.035,.035,.22,5),wd);quiver.position.set(.02,.44,-.12);g.add(quiver);
    // マント
    const fur=M(new THREE.BoxGeometry(.26,.30,.025),dk);fur.position.set(0,.40,-.12);g.add(fur);
  } else if(style==='tribal'){
    // 南方部族：羽根飾り + 槍
    const band=M(new THREE.CylinderGeometry(.13,.13,.05,8),rd);band.position.y=.77;g.add(band);
    [[0xff3300],[0xffaa00],[0x22cc44],[0x4488ff]].forEach(([c],i)=>{
      const f=M(new THREE.CylinderGeometry(.01,.004,.22,4),new THREE.MeshLambertMaterial({color:c}));
      f.rotation.z=(i-1.5)*.28;f.position.set((i-1.5)*.05,.92,.0);g.add(f);
    });
    const pole=M(new THREE.CylinderGeometry(.012,.012,.88,4),wd);pole.position.set(-.17,.44,.06);g.add(pole);
    const tip=M(new THREE.ConeGeometry(.028,.11,4),mt);tip.position.set(-.17,.92,.06);g.add(tip);
  } else { // germanic
    // ゲルマン戦士：金属兜 + 丸盾 + 剣
    const helm=M(new THREE.CylinderGeometry(.13,.145,.17,8),mt);helm.position.y=.87;g.add(helm);
    const nasal=M(new THREE.BoxGeometry(.025,.10,.02),mt);nasal.position.set(0,.82,.14);g.add(nasal);
    // 丸盾
    const shield=M(new THREE.CylinderGeometry(.18,.18,.025,12),dk);
    shield.rotation.z=Math.PI/2;shield.position.set(.20,.42,.02);g.add(shield);
    const boss=M(new THREE.SphereGeometry(.04,6,6),mt);boss.position.set(.23,.42,.02);g.add(boss);
    // 剣
    const sw=M(new THREE.BoxGeometry(.034,.40,.02),mt);sw.position.set(-.16,.54,.06);g.add(sw);
  }

  // 脚（アニメ用グループ）
  const Ll=new THREE.Group();Ll.position.set(.07,.22,0);
  M(new THREE.CylinderGeometry(.055,.05,.30,5),cm).position.y=-.15;Ll.add(Ll.children[0]||M(new THREE.CylinderGeometry(.055,.05,.30,5),cm));
  g.add(Ll);
  const Rl=new THREE.Group();Rl.position.set(-.07,.22,0);
  const rlc=M(new THREE.CylinderGeometry(.055,.05,.30,5),cm);rlc.position.y=-.15;Rl.add(rlc);g.add(Rl);
  // 靴
  [[.07],[-.07]].forEach(([x])=>{const b=M(new THREE.BoxGeometry(.10,.07,.15),dk);b.position.set(x,.05,.02);g.add(b);});
  return{group:g,Ll,Rl};
}

/* ── 武将キャラクター（個性あり） ── */
function buildGeneral(gen){
  const g=new THREE.Group();
  const name=gen.name;
  const kc=gen.k===0?0x2563eb:gen.k===1?0x16a34a:0xdc2626;
  const am=new THREE.MeshLambertMaterial({color:kc});
  const sm=new THREE.MeshLambertMaterial({color:0xc8a070});
  const hm=new THREE.MeshLambertMaterial({color:new THREE.Color(kc).multiplyScalar(.55)});
  const gm=new THREE.MeshLambertMaterial({color:0xffd700});
  const wm=new THREE.MeshLambertMaterial({color:0xcccccc});
  const dm=new THREE.MeshLambertMaterial({color:0x5a2e00});
  const bkm=new THREE.MeshLambertMaterial({color:0x111111});
  const rm=new THREE.MeshLambertMaterial({color:0xcc3322});

  // 体（英雄的）
  const torso=M(new THREE.BoxGeometry(.40,.52,.28),am);torso.position.y=.64;g.add(torso);
  // 胸甲（金装飾）
  const chest=M(new THREE.BoxGeometry(.30,.22,.03),gm);chest.position.set(0,.74,.16);g.add(chest);
  // 脚
  [[.11,am],[-.11,am]].forEach(([x,mat])=>{
    const leg=M(new THREE.CylinderGeometry(.075,.065,.42,6),mat);
    leg.position.set(x,.20,0);g.add(leg);
    const boot=M(new THREE.BoxGeometry(.13,.09,.20),hm);boot.position.set(x,.02,.02);g.add(boot);
  });
  // 腕
  [[.24,.60],[-.24,.60]].forEach(([x,y])=>{
    const arm=M(new THREE.CylinderGeometry(.055,.05,.30,5),am);arm.position.set(x,y,0);g.add(arm);
  });

  // 頭（固有の顔色）
  const faceCol=name==='関羽'?0xcc3311:name==='張飛'?0x884422:0xc8a070;
  const head=M(new THREE.SphereGeometry(.16,8,8),new THREE.MeshLambertMaterial({color:faceCol}));
  head.position.y=1.18;g.add(head);

  // ── 兜・髪型（武将別） ──
  if(name==='諸葛亮'||name==='陸遜'){
    // 輪巾＋高い文冠
    const band=M(new THREE.CylinderGeometry(.175,.175,.06,8),new THREE.MeshLambertMaterial({color:0xf0e0c0}));
    band.position.y=1.16;g.add(band);
    const crown=M(new THREE.CylinderGeometry(.09,.14,.32,6),hm);crown.position.y=1.40;g.add(crown);
    const topB=M(new THREE.SphereGeometry(.10,6,6),hm);topB.position.y=1.62;g.add(topB);
  } else if(name==='関羽'){
    // 緑巾＋ひさし＋長ひげ
    const bandM=new THREE.MeshLambertMaterial({color:0x1a5c1a});
    const band=M(new THREE.CylinderGeometry(.175,.175,.08,8),bandM);band.position.y=1.15;g.add(band);
    const brim=M(new THREE.CylinderGeometry(.23,.23,.04,8),bandM);brim.position.y=1.11;g.add(brim);
    const beard=M(new THREE.BoxGeometry(.13,.30,.06),new THREE.MeshLambertMaterial({color:0x1a0800}));
    beard.position.set(0,.90,.13);g.add(beard);
    const mst=M(new THREE.BoxGeometry(.07,.10,.04),new THREE.MeshLambertMaterial({color:0x1a0800}));
    mst.position.set(0,1.06,.15);g.add(mst);
  } else if(name==='張飛'){
    // 豹頭環眼：ぼさぼさ黒髪
    const hairM=new THREE.MeshLambertMaterial({color:0x110800});
    const hair=M(new THREE.SphereGeometry(.22,8,6),hairM);hair.position.y=1.22;g.add(hair);
    for(let i=0;i<4;i++){
      const b=M(new THREE.CylinderGeometry(.02,.005,.22,4),hairM);
      b.position.set((i-1.5)*.07,.88,.12);b.rotation.z=(i-1.5)*.25;g.add(b);
    }
  } else if(name==='趙雲'){
    // 白銀甲冑の兜
    const silvM=new THREE.MeshLambertMaterial({color:0xe8eaf0});
    const helm=M(new THREE.CylinderGeometry(.15,.18,.20,8),silvM);helm.position.y=1.26;g.add(helm);
    const featherM=new THREE.MeshLambertMaterial({color:0xffffff,side:THREE.DoubleSide});
    const feather=M(new THREE.PlaneGeometry(.08,.45),featherM);feather.position.set(0,1.58,0);g.add(feather);
  } else if(name==='曹操'){
    // 黒冠（丞相）
    const base=M(new THREE.CylinderGeometry(.18,.18,.09,8),bkm);base.position.y=1.24;g.add(base);
    const tower=M(new THREE.BoxGeometry(.09,.34,.09),bkm);tower.position.y=1.48;g.add(tower);
    const rim=M(new THREE.TorusGeometry(.18,.016,4,8),gm);rim.rotation.x=Math.PI/2;rim.position.y=1.20;g.add(rim);
  } else if(name==='司馬懿'){
    // 深紫の謀士帽
    const capM=new THREE.MeshLambertMaterial({color:0x2a0044});
    const cap=M(new THREE.CylinderGeometry(.15,.18,.26,8),capM);cap.position.y=1.30;g.add(cap);
    const brimR=M(new THREE.CylinderGeometry(.22,.22,.04,8),capM);brimR.position.y=1.18;g.add(brimR);
  } else if(name==='孫権'){
    // 呉の王冠
    const crownM=new THREE.MeshLambertMaterial({color:0xcc2222});
    const base2=M(new THREE.CylinderGeometry(.17,.17,.10,8),crownM);base2.position.y=1.24;g.add(base2);
    for(let i=0;i<5;i++){
      const spike=M(new THREE.ConeGeometry(.03,.14,4),gm);
      const a=i/5*Math.PI*2;spike.position.set(Math.cos(a)*.13,1.42,Math.sin(a)*.13);g.add(spike);
    }
  } else {
    // 標準兜
    const helm=M(new THREE.CylinderGeometry(.14,.18,.17,8),hm);helm.position.y=1.25;g.add(helm);
    const tip2=M(new THREE.ConeGeometry(.08,.22,6),hm);tip2.position.y=1.48;g.add(tip2);
  }

  // ── マント ──
  const capeCol=name==='趙雲'?0xf0f0ff:new THREE.Color(kc).multiplyScalar(.7).getHex();
  const cape=M(new THREE.BoxGeometry(.36,.58,.03),new THREE.MeshLambertMaterial({color:capeCol,side:THREE.DoubleSide}));
  cape.position.set(0,.64,-.16);g.add(cape);

  // ── 武器（武将別） ──
  if(name==='諸葛亮'||name==='陸遜'){
    // 羽扇
    const fanM=new THREE.MeshLambertMaterial({color:0xf8f0e0,side:THREE.DoubleSide});
    for(let i=0;i<5;i++){
      const f=M(new THREE.PlaneGeometry(.09,.30),fanM);
      f.rotation.z=(i-2)*.2;f.position.set(.26+Math.cos((i-2)*.2)*.04,.76,.1);g.add(f);
    }
    M(new THREE.CylinderGeometry(.013,.013,.24,4),dm).position.set(.24,.66,.1);g.children[g.children.length-1].rotation.z=.3;g.add(g.children[g.children.length-1]);
  } else if(name==='関羽'){
    // 青龍偃月刀
    const pole=M(new THREE.CylinderGeometry(.020,.020,1.4,4),dm);pole.position.set(-.28,.70,.1);g.add(pole);
    const blade=M(new THREE.CylinderGeometry(.005,.10,.40,4),new THREE.MeshLambertMaterial({color:0x88aaff}));
    blade.position.set(-.26,1.30,.1);blade.rotation.z=.45;g.add(blade);
    const bladeT=M(new THREE.ConeGeometry(.045,.16,4),new THREE.MeshLambertMaterial({color:0x88aaff}));
    bladeT.position.set(-.22,1.52,.1);g.add(bladeT);
  } else if(name==='張飛'){
    // 丈八蛇矛（超ロング）
    const pole=M(new THREE.CylinderGeometry(.024,.024,1.7,4),dm);pole.position.set(-.28,.85,.1);g.add(pole);
    const tip=M(new THREE.ConeGeometry(.05,.28,4),wm);tip.position.set(-.28,1.75,.1);g.add(tip);
    const tassel=M(new THREE.CylinderGeometry(.006,.024,.16,4),rm);tassel.position.set(-.28,1.48,.1);g.add(tassel);
  } else if(name==='趙雲'||name==='姜維'){
    // 長槍
    const silvW=new THREE.MeshLambertMaterial({color:0xe0e8f0});
    const pole=M(new THREE.CylinderGeometry(.018,.018,1.4,4),silvW);pole.position.set(-.26,.70,.08);g.add(pole);
    const tip=M(new THREE.ConeGeometry(.04,.22,4),wm);tip.position.set(-.26,1.48,.08);g.add(tip);
  } else {
    // 剣
    const hilt=M(new THREE.CylinderGeometry(.026,.026,.20,6),dm);hilt.rotation.z=Math.PI/2;hilt.position.set(.26,.68,.08);g.add(hilt);
    const guard=M(new THREE.BoxGeometry(.20,.04,.04),wm);guard.position.set(.30,.76,.08);g.add(guard);
    const blade2=M(new THREE.BoxGeometry(.038,.48,.022),wm);blade2.position.set(.30,1.02,.08);g.add(blade2);
    const ptip=M(new THREE.ConeGeometry(.022,.12,4),wm);ptip.position.set(.30,1.28,.08);g.add(ptip);
  }
  return{group:g};
}

/* ── 黄巾の乱 ストーリーノード ── */
const STORY_NODES=[
  {id:'hj1',title:'第一幕：腐敗の帝国',subtitle:'洛陽・後漢184年',lon:112.8,lat:35.2,color:0xffaa00,icon:'📜',
   dialogues:[
    {speaker:'民衆A（農民）',emoji:'😭',text:'今年の税、また上がったんだけどwww もう米食えないんだが？ガチで死ぬ'},
    {speaker:'大臣・十常侍（宦官ボス）',emoji:'😈',text:'皇帝陛下のためなら仕方ない。もっと出せ。出せない？じゃあ家ごと没収ね😇'},
    {speaker:'民衆B',emoji:'🤯',text:'宦官10人に国政支配されてる国とか終わりすぎる。後漢マジで詰んでる。誰か助けてくれ〜'},
    {speaker:'民衆A',emoji:'🙏',text:'神様仏様……救世主おらんの？？もう無理なんだが'},
    {speaker:'張角（謎のインフルエンサー）',emoji:'✨',text:'呼んだ？俺が救世主の張角です。「太平道」に入信すれば病気が治る。タダで。ガチで。フォロワー集まれ🎯'},
    {speaker:'📱 ナレーション',emoji:'📱',text:'こうして中国史上最大級の宗教運動「太平道」が誕生。信者数100万人超え。コスパ最強カリスマ・張角のフォロワー爆増中。後漢朝廷、まったく気づかず放置。\n\n→ 次は北へ——黄巾軍本拠地・鉅鹿へ向かおう！'},
  ]},
  {id:'hj2',title:'第二幕：蒼天已死！',subtitle:'鉅鹿・黄巾軍本拠地',lon:115.0,lat:37.5,color:0xffdd00,icon:'⚡',
   dialogues:[
    {speaker:'張角（フォロワー100万人）',emoji:'☁️',text:'「蒼天已死、黄天当立、歳在甲子、天下大吉」！！漢王朝(蒼天)終わった！俺たちの時代(黄天)が来た！全員蜂起！！'},
    {speaker:'黄巾兵A',emoji:'🟡',text:'頭に黄色い布巻くだけで革命参加できるの最高。参加コスト低すぎてワロタwww'},
    {speaker:'黄巾兵B',emoji:'✊',text:'36部隊に分かれて全国同時蜂起って規模ヤバすぎ。張角のガチ勢ぶり引くレベル'},
    {speaker:'洛陽・朝廷（大混乱）',emoji:'😱',text:'は？！全国で同時反乱？！36万人が蜂起？！運営（朝廷）どうなってんの！！全国炎上中！！'},
    {speaker:'皇帝・霊帝（無能）',emoji:'😨',text:'助けてください誰でもいいので……（震え）お金払うので誰か戦ってください'},
    {speaker:'📱 ナレーション',emoji:'📱',text:'西暦184年3月、黄巾の乱勃発🔥 後漢400年の歴史が揺らぐ大事件。「黄巾」は黄色い頭巾が由来。ファッションで革命起こした唯一の軍隊。\n\n→ 次は南へ——潁川（劉備たちの初陣）へ向かおう！'},
  ]},
  {id:'hj3',title:'第三幕：桃園の誓い',subtitle:'潁川・義勇三兄弟の激突',lon:113.5,lat:34.0,color:0x44ff88,icon:'🌸',
   dialogues:[
    {speaker:'劉備（無名の席職人・無一文）',emoji:'💪',text:'義勇軍に参加します！漢室の末裔として国家の危機を見過ごせない！（資金ゼロ・コネゼロ・武器ゼロ・でもやる気MAX）'},
    {speaker:'関羽（バイト中の猛将）',emoji:'🗡️',text:'俺も行く。兄上とならどこへでも。というかこの青龍偃月刀（重さ約20kg）を早く使いたい'},
    {speaker:'張飛（地元の豪族2世）',emoji:'🍶',text:'酒飲んでテンション上がったから俺も行く！桃園で義兄弟の誓い立てようぜ！（これまじで史実ベース）'},
    {speaker:'劉備',emoji:'🤝',text:'「もし同年同月同日に生まれずとも、同年同月同日に死せん！」——どうよこのセリフ。エモくない？俺センスある'},
    {speaker:'張飛',emoji:'😂',text:'それ俺が考えたんだけどwww　まあいいか。行くぞ兄上！黄巾ぶっ潰しに行こうや！！'},
    {speaker:'📱 ナレーション',emoji:'📱',text:'桃園の誓い（184年頃）——三国志史上最エモなシーン誕生🌸 劉備・関羽・張飛の義兄弟関係は史実。ただし桃園でのセリフは三国志演義（14世紀の小説）の創作の可能性大。エモさは本物。\n\n→ 次は北へ——広宗（張角の最期）へ向かおう！'},
  ]},
  {id:'hj4',title:'第四幕：広宗の決戦',subtitle:'広宗・官軍vs黄巾軍の最終決戦',lon:114.8,lat:37.1,color:0xff6600,icon:'🔥',
   dialogues:[
    {speaker:'皇甫嵩（官軍の名将・ガチ勢）',emoji:'⚔️',text:'黄巾の本拠地・広宗を完全包囲した！張角め、もう逃げ場はないぞ。降伏せよ。しないなら全滅させる'},
    {speaker:'黄巾参謀',emoji:'😰',text:'大師（張角）が重病すぎて指揮できません。正直詰んでるかも……篭城しかないっす'},
    {speaker:'張角',emoji:'💀',text:'（病死）←蜂起から僅か8ヶ月後。あまりにも呆気なすぎた'},
    {speaker:'皇甫嵩（冷静）',emoji:'😤',text:'張角が死んでる？！でも終わりじゃない。死体でも晒し首にして洛陽に送れ（マジでやった史実）'},
    {speaker:'黄巾兵A',emoji:'😭',text:'大師が死んだ……でも俺たちは戦い続けるぞ！残党として20年以上粘り続けてやる！'},
    {speaker:'📱 ナレーション',emoji:'📱',text:'184年11月、広宗の戦い——黄巾の乱の事実上の終幕📜 張角は病死でフィナーレ。弟の張宝・張梁も討死。ただし各地の残党は20年以上暴れ続けた（しぶとすぎる）。\n\n→ 最後は洛陽北方へ——乱の後日談を見届けよう！'},
  ]},
  {id:'hj5',title:'第五幕：乱の後に残ったもの',subtitle:'洛陽北方・後漢の末路',lon:113.0,lat:35.8,color:0x8866ff,icon:'🌙',
   dialogues:[
    {speaker:'大将軍・何進（後漢の実力者）',emoji:'😟',text:'黄巾は鎮圧した！でも鎮圧のために各地に武将を派遣したせいで諸侯が独立心持ちすぎてヤバくない？地方が強くなりすぎた説'},
    {speaker:'袁紹（名門2世・過激派）',emoji:'😈',text:'宦官（十常侍）全員○ればいいじゃないっすか。問題の根本でしょ（超過激派）'},
    {speaker:'何進',emoji:'🤔',text:'じゃあ辺境の猛将・董卓を洛陽に呼んで宦官排除を……（死亡フラグ大量発生中）'},
    {speaker:'十常侍（宦官）',emoji:'🗡️',text:'その前に何進を暗殺しまーすwww 先手必勝。殴り殺してやったわ'},
    {speaker:'董卓（洛陽に突入）',emoji:'😤',text:'呼んだ？呼ばれてなくても来ちゃった。実権いただきます。皇帝も交代させます。独裁開始！'},
    {speaker:'📱 ナレーション',emoji:'📱',text:'黄巾の乱が終わっても後漢は崩壊し続けた🌙 董卓が権力掌握→諸侯連合（袁紹・曹操・孫堅ら）が討伐→群雄割拠→赤壁の戦い→三国鼎立……\n\nあなたの冒険はここから始まる。行ってらっしゃい！🎮'},
  ]},
];

const GENERAL_QUESTS={
  '諸葛亮':{dialogues:['「鞠躬尽瘁、死して後已む」——北伐に付き合ってくれ！','出師の表は名文だが…長すぎて劉禅が読んでいない疑惑がある。'],questDesc:'五丈原の最後の陣営を確かめてほしい',targetCity:'五丈原',reward:'出師の表（抄本）',rewardDesc:'「臣本布衣…」諸葛亮が劉禅に贈った歴史的名文の断片。全文暗記を試みたが長すぎて断念。享年54歳、もっと休んでほしかった。'},
  '関羽':{dialogues:['このひげを見よ！袋に入れて大切に保管している（史実）。','荊州は天下の要衝ぞ！絶対に守ってみせる——でも後ろが怖い。'],questDesc:'荊州の守りを確かめてほしい',targetCity:'荊州',reward:'神威遠震の加護',rewardDesc:'武聖・関羽の称号の一端。死後1800年経っても世界中の神棚に祀られるレジェンドの片鱗を感じた。ひげへの愛も永遠。'},
  '曹操':{dialogues:['詩を詠もうではないか。「対酒当歌、人生幾何…」','官渡の勝利は奇策の勝利ぞ。袁紹の兵糧庫を焼いた瞬間が最高だった！'],questDesc:'官渡の古戦場を見てこい',targetCity:'官渡',reward:'曹操の詩稿（複写）',rewardDesc:'「短歌行」の一節。武将・詩人・政治家のトリプルスレッダー曹操。演義の悪役イメージは不当すぎる。改革者として優秀な側面も多い。'},
  '孫権':{dialogues:['赤壁の勝利は儂の決断あってこそ……まあ周瑜のおかげだが。','緑の瞳と紫のひげ——これが天命の相というものよ。'],questDesc:'赤壁の戦跡を確かめよ',targetCity:'赤壁',reward:'碧眼紫髯の逸話',rewardDesc:'孫権は緑の目・紫のひげを持つ異相の持ち主（史書「江表伝」に記録）。三国一の長生き71歳でゲームクリア。晩年の老害化は認める。'},
  '周瑜':{dialogues:['儂が嫉妬で死ぬ？演義の作り話だ——史実の諸葛亮とは仲良しだった！','赤壁の火計は完璧だった。天候・地形・タイミング——全て計算通り。'],questDesc:'柴桑（呉の前進基地）を確認してほしい',targetCity:'柴桑',reward:'美周郎の称号',rewardDesc:'「曲有誤、周郎顧」——音楽が外れると周瑜が振り返るから演奏者が故意に間違えた逸話。演義での扱いは不当すぎる。享年36歳。'},
  '司馬懿':{dialogues:['……急がなくていい。待てば必ず機が来る。','「死せる孔明生ける仲達を走らす」——あれは少し恥ずかしかった。'],questDesc:'許昌を訪ね、権力の中枢を感じてほしい',targetCity:'許昌',reward:'百年の計の心得',rewardDesc:'曹操・曹丕・曹叡・曹芳と4代仕えて全員より長生き（享年73歳）。孫が晋を建国。究極の忍耐と生存戦略の体現者。'},
  '張飛':{dialogues:['長坂橋で「燕人張翼徳、誰か来い！」と叫んだら将が逃げた（史実）。','酒は飲むが……部下はちょっとだけしか殴らん。ちょっとだけ。'],questDesc:'夷陵の地を見てこい（兄・関羽の仇討ちの地）',targetCity:'夷陵',reward:'燕人の大声（精神力UP）',rewardDesc:'「声如巨雷」と史書に記録。長坂橋の大声は本当に将を失神させた。智力48は正直な評価だと思う。'},
  '趙雲':{dialogues:['常山の趙子龍……なぜ正史での記録がこんなに少ないんだ？','長坂で阿斗様を守った。100万は大げさだが、命がけは本当だ。'],questDesc:'永安（白帝城）へ行き、劉備の最期の地を訪ねてほしい',targetCity:'永安',reward:'常山の龍の加護',rewardDesc:'正史の記録が少ないのに演義・創作で最大の人気。白馬・白銀甲冑のビジュアルも最強。ファン人気と史書記録量が反比例する謎の武将。'},
  '陸遜':{dialogues:['夷陵では……ただ待っただけです。半年間。火計は天が整うのを待つもの。','関羽に「若造め」と侮られたのが逆に好都合でした。'],questDesc:'武昌（孫権の第二の都）を訪ねてほしい',targetCity:'武昌',reward:'夷陵の策士の知恵',rewardDesc:'7万の蜀軍を壊滅させた後、孫権の後継ぎ問題に口を出しすぎて憤死。組織の論理に殺された悲劇の賢者。'},
  '姜維':{dialogues:['北伐！また北伐！諦めなければ……きっと師の遺志が……！','蜀が滅んだ後もクーデターを企てた。師匠は草葉の陰で苦笑い中。'],questDesc:'漢中へ行き、北伐の出発点を感じてほしい',targetCity:'漢中',reward:'不屈の継承者の魂',rewardDesc:'北伐9回、蜀滅亡後もクーデター計画。享年62歳。諸葛亮の「諦めない心」を完璧に継承しすぎた男。'},
};

/* ── 巻物コレクション ── */
const SCROLLS=[
  {id:'s1',name:'孫子の兵法',icon:'📜',rarity:'普通',lon:113.2,lat:35.0,color:0xd4aa22,
   desc:'「兵は詭道なり」——孫武が書いた戦略の古典。2500年後も経営書コーナーに並んでいる。曹操も注釈を書いた。なお張飛は一度も読んだことがない（本人談）。'},
  {id:'s2',name:'出師の表',icon:'📜',rarity:'普通',lon:104.4,lat:31.0,color:0x44cc88,
   desc:'「臣本布衣…」諸葛亮が劉禅に贈った上奏文。名文すぎて後世の国語教科書に必ず載る。蘇軾曰く「読んで泣かないやつは漢じゃない」。自分で書いて自分で泣いた説あり。'},
  {id:'s3',name:'赤壁の詩（短歌行）',icon:'📜',rarity:'普通',lon:114.2,lat:29.4,color:0x4488ff,
   desc:'「対酒当歌、人生幾何…」曹操が詠んだ詩。三国志最大の激戦地でこんな詩を書ける精神力はガチで天才。詩人・政治家・軍師すべてこなすトリプルスレッダー。'},
  {id:'s4',name:'魏志倭人伝',icon:'📜',rarity:'やや珍しい',lon:135.5,lat:34.2,color:0xe8a020,
   desc:'西暦3世紀の日本（倭国）を記録した中国の史書。卑弥呼・邪馬台国の唯一の同時代記録。「倭人は鯨面文身（入れ墨）をしている」と記録。なんで邪馬台国に来てるのか謎。'},
  {id:'s5',name:'論語',icon:'📜',rarity:'珍しい',lon:117.2,lat:35.6,color:0xcc8844,
   desc:'孔子の言葉「学びて思わざれば則ち罔し」。三国時代の武将も必読書として暗記させられていた（張飛除く）。曹操は空き時間に論語を朗唱していたとされる。'},
  {id:'s6',name:'道徳経（老子）',icon:'📜',rarity:'珍しい',lon:95.2,lat:40.5,color:0x9966dd,
   desc:'「道可道、非常道」——老子の哲学書81章。「為無為にして無為ならざること無し」ガチで意味わからんけど深い。敦煌付近に流れ着いていた理由は誰も知らない。'},
  {id:'s7',name:'史記',icon:'📜',rarity:'超珍しい',lon:110.0,lat:35.4,color:0xff6644,
   desc:'司馬遷が書いた中国最初の紀伝体通史。宮刑（去勢刑）を受けながらも130巻52万字を完成させた史上最強の歴史家。曹操も愛読し「吾唯読史記」と言ったとか言わないとか。'},
  {id:'s8',name:'西遊記',icon:'📗',rarity:'🌟 伝説・激レア',lon:84.0,lat:28.5,color:0xff3300,
   desc:'唐の玄奘がインドへ旅した物語を元にした16世紀の小説。三蔵法師・孫悟空・猪八戒・沙悟浄が旅する名作。なぜ三国時代の地図のヒマラヤ山中にあるのか完全に謎。行くには趙雲が必要。「斉天大聖！」'},
];

/* ── イベントダイアログデータ ── */
const BAMBOO_DIALOG=[
  {speaker:'パンダ',emoji:'👀',text:'（竹林の奥でキラキラ光るものを発見）\nあっ……なんか光ってる竹がある'},
  {speaker:'パンダ',emoji:'🎋',text:'食べちゃおうかな（もう食べてる）'},
  {speaker:'パンダ',emoji:'😐',text:'......'},
  {speaker:'パンダ',emoji:'😮',text:'......！！！'},
  {speaker:'パンダ',emoji:'🤯',text:'IQが爆上がりしている……！！！\nなぜか世界史が全部わかる気がする！'},
  {speaker:'パンダ',emoji:'🌏',text:'世界って……広くない？\n四川盆地の外に何があるんだろう\nまだ行ったことない場所ばかりだ'},
  {speaker:'パンダ',emoji:'🚶',text:'そうだ、旅に出よう。\nまず仲間を探しに行こう！\n近くに諸葛亮という天才がいるらしい'},
  {speaker:'📱 ナレーション',emoji:'📱',text:'こうして1匹のパンダが世界の旅に出ることになった。\n後世の史書に「IQが激増した熊猫が大陸を横断した」という記録は一切存在しない。\n\n→ まずは近くの武将・諸葛亮を探そう！仲間を集めて世界を目指せ🌍'},
];
const GOLD_SEAL_DIALOG=[
  {speaker:'魏の役人',emoji:'😱',text:'（宮廷にパンダが入ってきた）\nえっ、あなたは……パンダ……？'},
  {speaker:'魏の役人',emoji:'📜',text:'これは皇帝陛下が倭国の女王・卑弥呼に下賜する「親魏倭王印」です。\n239年に使者が持参する予定だったのですが……'},
  {speaker:'パンダ',emoji:'🐼',text:'（竹を食べながら目が合う）'},
  {speaker:'魏の役人',emoji:'😅',text:'……まあ、パンダだし悪いことはしなさそう。\n倭国まで届けてもらえますか？\n海を渡った先の邪馬壹國に卑弥呼女王がいます'},
  {speaker:'📱 入手！',emoji:'🏆',text:'「親魏倭王印（金印）」を入手！\n\n→ 倭国・邪馬壹國の卑弥呼女王に届けよう！\n→ 日本（邪馬壹國）へ向かえ！'},
];
const HIMIKO_DIALOG=[
  {speaker:'卑弥呼',emoji:'👸',text:'……（鬼道を使いすぎて目がすわっている）\nよく来た。待っていた'},
  {speaker:'パンダ',emoji:'🐼',text:'（金印をそっと差し出す）'},
  {speaker:'卑弥呼',emoji:'😮',text:'これは……「親魏倭王印」！\n魏の皇帝から下賜されるはずの金印……！\nなぜパンダが持っている？'},
  {speaker:'卑弥呼',emoji:'✨',text:'……まあいい。これで私は「親魏倭王」となった。\nパンダよ、あなたを信じましょう。\n仲間になります'},
  {speaker:'卑弥呼',emoji:'🔮',text:'ただし——邪馬台国の場所を聞かれても答えません。\n畿内説・九州説・どちらとも言えません。\n永遠に論争は続きます（キリッ）'},
  {speaker:'卑弥呼',emoji:'👸',text:'「事鬼道、能惑衆」——鬼道スキルで\nまだ誰も見つけていない特殊な場所を案内します'},
  {speaker:'📱 仲間になった！',emoji:'📱',text:'卑弥呼が仲間になった！\nスキル：鬼道（占い）\n\n【史実】239年、魏帝・曹叡から「親魏倭王」の金印を授かった倭国の女王。「鬼道に事え、能く衆を惑わす」と魏志倭人伝に記録。邪馬台国の場所は今も不明（約1800年の論争継続中）。'},
];

/* ── バリアゾーン（特定の仲間が必要なエリア） ── */
/* ── 蘊蓄データ（全カード共通） ── */
const TRIVIA={
  // 武将
  '諸葛亮':'諸葛亮蘊蓄！「出師表」は800文字の上奏文で読んで泣かない者は忠臣でないと言われた名文。27歳の時すでに天下三分を予言した「隆中対」は就活もしないうちに内定を取ってるようなもの。トレードマークの羽扇（はうちわ）は実はただのハエ叩き。享年54歳は当時の平均寿命を大きく下回るブラック労働案件。',
  '関羽':'関羽蘊蓄！ひげを袋に入れて大切に保護していた史実は正史『三国志』に記録。死後に「武聖」となり、現在は全世界に数十万の関帝廟が存在。ヤクザ・警察・商人・消防士・俳優……あらゆる業界の守護神になった唯一の武将。なんで全員から崇められているのか本人もわかってないと思う。',
  '曹操':'曹操蘊蓄！詩を100首以上書いた詩人でもある。墓（高陵）は2009年に発掘・正式確認。身長1.72mで当時の平均より高かった。三国志演義では徹底的に悪役にされているが、実際は農業復興・経済立て直し・人材登用など改革者として超優秀。「三国志演義に登場する曹操は架空のキャラ」と言っていいレベルで盛られている。',
  '孫権':'孫権蘊蓄！緑の目・紫のひげは史書「江表伝」に「碧眼紫髯」と明記（混血説も）。19歳で家督を継いで71歳まで生きた三国一の長生きプレイヤー。降伏してきた武将には必ず豪華な宴を開いて厚遇。ただし晩年は疑心暗鬼が激化し、息子を4人後継ぎにしようとして全員失敗。老害化の教科書と呼ばれる晩節。',
  '周瑜':'周瑜蘊蓄！「曲有誤、周郎顧」：宴会で演奏者がわざと間違えて周瑜に振り返ってもらう遊びが流行したほど美男子。赤壁の火計は「連環の計」（鎖で船を繋げた曹操の失策）との合わせ技。史実の周瑜は諸葛亮を高く評価していたが、三国志演義では嫉妬で死ぬキャラにされた。史上最大の「フィクション被害者」候補。',
  '司馬懿':'司馬懿蘊蓄！「兵は拙速を尊ぶ」の逆を行った男。諸葛亮の北伐をひたすら「引きこもる」戦術で9年間しのいだ。公孫淵討伐の行き帰りの日程を出発前に正確に予言して的中。病気のふりで40年間謀殺されるのを回避。孫が晋を建国し三国時代を終わらせた真の勝者。「最後に笑う者が最もよく笑う」の体現者。',
  '張飛':'張飛蘊蓄！「声如巨雷（声は大雷の如し）」は正史の記述。長坂橋での一喝は史実ベース。意外にも書道・絵画が得意だったという記録あり。「智力48」はゲームの数値だが実際はそこそこ戦略眼もあった。ただし酒と暴力の組み合わせだけはどうにもならず、最終的に部下に暗殺された原因もそこ。人生の教訓すぎる。',
  '趙雲':'趙雲蘊蓄！正史での記述が10将中最も薄いのに人気は常にトップクラスというミステリー。長坂での阿斗救出は「数十人を斬った」程度の記述のみ。白馬・白銀甲冑は14世紀の小説（三国志演義）の設定。老齢になっても「気力・胆力ともに衰えず」と賞賛されながら北伐参加。ファン人気と史書の扱いが世界一反比例している武将。',
  '陸遜':'陸遜蘊蓄！夷陵で7万の蜀軍を壊滅させた際の年齢は39歳。「若造め」と舐めていた関羽が逆に退治されるという逆転劇。呉を救った最大の功労者のはずが、孫権の後継ぎ問題に口を出しすぎたため晩年は自宅軟禁→憤死（怒りで死んだ）。遺書には「これは不当だ」という内容が残る。令和でも普通にある話。',
  '姜維':'姜維蘊蓄！北伐成績：勝ち4・負け5・引き1。ギリギリ負け越し。蜀滅亡後もクーデターを企て失敗、刺殺された後に遺体を調べたら「胆が斗（ます）の如し（胆嚢がとんでもなく大きかった）」と記録。勇気だけは史上最強認定。師匠・諸葛亮の「諦めない精神」を良くも悪くも完璧に継承してしまった男。',
  // 遊牧民・周辺民族
  '匈奴':'匈奴蘊蓄！世界最初の遊牧帝国。前漢の高祖（劉邦）が白登山で包囲されてギリギリ脱出した黒歴史があり、以後漢は毎年「お布施」を送り続けた。後に北匈奴が西方へ移動→「フン族」になった可能性が高い。フン族のアッティラ（ローマ帝国を震え上がらせた）と先祖がつながるかもしれない。世界史的なつながりが面白い。',
  '鮮卑':'鮮卑蘊蓄！匈奴衰退後に北方最強へ。後の北魏（386-534年）は鮮卑族が建てた王朝で、漢字・儒学・仏教を積極採用し「漢化」した。現代中国語の語彙の一部はこの時代に鮮卑語から入ったとされる。軻比能（かひのう）は3世紀最強の鮮卑指導者で魏を苦しめ続けたが、魏が放った刺客に暗殺された。',
  '烏桓':'烏桓蘊蓄！207年に曹操が遠征した際の「白狼山の戦い」で壊滅的打撃を受けた。その後、烏桓の騎馬兵は曹操軍に編入され「天下無双の騎兵」として活躍。元敵軍を自軍の精鋭に取り込む曹操の人材活用術の典型例。最終的に鮮卑に吸収されて歴史から消えた。',
  '羌':'羌蘊蓄！甘粛・青海の遊牧民族。現代のチベット族・羌族の祖先とされる。蜀の姜維は羌族と連携して北伐を試みた。三国時代、羌族は「西方の勇士」として各勢力に傭兵として雇われることも。後漢時代から100年以上断続的に反乱を起こし、後漢の国力を消耗させた大きな要因のひとつ。',
  '南蛮':'南蛮蘊蓄！「七縦七擒（ひちじゅうしちきん）」：諸葛亮が孟獲を7回捕まえて7回逃がした。7回目に孟獲が「もう戦わない」と誓い以後南方は安定した。諸葛亮は征服後も現地指導者の自治を認めた。現代で言う「ハートを掴む統治」。現在の雲南省・ミャンマー北部あたり。孟獲のキャラは三国志演義で大幅に盛られており実際の記録は少ない。',
  '山越':'山越蘊蓄！呉の最大の内部問題。孫策・孫権時代を通じて何度も反乱が起き、その度に鎮圧。捕虜にした山越人を農民・兵士として強制移住させたことで呉の兵力・農業生産力が増強された。ある意味、山越の反乱が呉を強くした。山越が誰の子孫なのかは謎（越人・百越・土着民族など諸説）。',
  'アイヌ':'アイヌ蘊蓄！「アイヌ」とはアイヌ語で「人間」の意味。つまり自分たちのことを「普通に人間」と呼んでいた。3世紀、曹操が詩を詠み孔明が策を練っていたころ、北海道の森ではアイヌの祖先たちが「ヒンナヒンナ（食べ物への感謝）」と言いながらサケを獲り、カムイ（神）に祈っていた。中国史書に記録？　一切なし。三国志の連中は北の果ての島に誰かいるとは夢にも思っていなかっただろう。名前「蝦夷」は奈良時代（8世紀）以降の和名で、3世紀時点では存在しない。それがかえって「誰にも侵略されていない自由民」の証。熊（キムン・カムイ）を神として崇め、その魂を天に送り返す「イオマンテ」の儀式は現代まで続く。',
  '粟特商人':'ソグド商人蘊蓄！「粟特人（そくとくじん）」は現在のウズベキスタン・サマルカンド周辺を故郷とするイラン系商人民族。3世紀はちょうど彼らが中国西域へ本格進出し始めた時期で、魏・呉・蜀が天下を争っている裏でシルクロードをひたすら歩いていた。商売道具は絹・ガラス器・ラピスラズリ・香辛料・馬。複数言語を話せるマルチリンガル集団で、中国語も習得。ゾロアスター教徒で「火の神アフラ・マズダ」を信仰し、火を穢さないため遺体を鳥に食わせる「鳥葬」を行った（中国人は仰天した）。唐代にはシルクロード最大の商業ネットワークを支配するが、その種はこの三国時代にすでに播かれていた。',
  // 都市
  '洛陽':'洛陽蘊蓄！後漢・魏の首都で人口100万人超。「九朝古都」として9つの王朝の都が置かれた中国最古の都市のひとつ。下水道・水道が完備された当時世界トップの都市インフラ。近郊の龍門石窟は今もユネスコ世界遺産。現在の洛陽市は「牡丹の都」として有名。毎年4月には洛陽牡丹祭りが開催される。',
  '成都':'成都蘊蓄！「天府の国」の都。紀元前3世紀に完成した「都江堰」灌漑システムは2000年以上経った今も現役で稼働中（世界最古のダムなし灌漑）。現代では世界最大のパンダ保護基地が近郊にある。三国時代の成都は四川盆地の豊かな農産物で諸葛亮の北伐を支えた一大補給基地。麻婆豆腐発祥の地でもある。',
  '建業':'建業蘊蓄！現在の南京市。孫権が229年に呉の都とした。後に東晋・宋・斉・梁・陳・南唐・明（初期）・中華民国の首都にもなった「六朝の都」。長江の天険に守られた天然の要塞都市。太平天国の乱（1853-64年）でも首都が置かれた。現代の南京は「六朝古都」として歴史観光の名所。',
  '荊州':'荊州蘊蓄！「荊州」は都市名ではなく州（省）の名前。中心都市は「江陵」（現・荊州市）。三国時代に最も争奪された土地で、支配者が劉表→劉備→関羽→呂蒙と目まぐるしく変わった。諸葛亮の「隆中対」で「荊州を取れば天下が取れる」と言われた戦略的要衝。現代の荊州市は城壁が現存する数少ない中国の古都のひとつ。',
  '赤壁':'赤壁蘊蓄！208年の戦いで曹操軍20万（誇張あり）vs周瑜軍5万が激突。火計の「風向きが急変した」のは史実で、曹操軍は南東の風を予測していなかった。「三国志演義」では諸葛亮が風を祈祷で呼ぶ大活躍をするが史実では周瑜の功績。赤壁の岩壁には「赤壁」と大きく刻まれた文字があるが、実は宋代の詩人・蘇軾が「赤壁賦」を書いた別の場所という説もある。',
  '長安':'長安蘊蓄！前漢・後漢・唐の首都。現在の西安市。シルクロードの起点として、絹・陶器・香辛料・宝石・馬・仏典が行き交う国際都市だった。唐代の長安人口は100万人超でコンスタンティノープルと並ぶ世界最大級。現代の兵馬俑（秦始皇帝陵の陶器軍団）は長安近郊で発掘。1974年に農民が井戸を掘って偶然発見した。',
  '邪馬壹國':'邪馬壹國蘊蓄！「邪馬台国」は後世の誤写で魏志倭人伝の原文は「邪馬壹國」。卑弥呼が239年に魏へ使者を送り、翌年「親魏倭王」の金印を授かった。所在地は今も「近畿説」「九州説」で大論争中。奈良の纒向遺跡が有力候補で、そこから出土する土器が全国各地のものを含む。つまり「全国から人が集まる都」だった可能性大。',
  // シルクロード
  '敦煌':'敦煌蘊蓄！莫高窟の492窟・5万平方メートルの壁画は1000年かけて描かれ続けた。1900年に発見された「蔵経洞」には5万点超の写本・文書が隠されていた。イギリスのスタインが安値で大量購入して持ち去り、日本・フランスも競うように持ち出した。現在は大英博物館・パリ国立図書館に散らばる。「敦煌略奪」として中国人の怒りは今も続く。',
  '玉門関':'玉門関蘊蓄！「春風玉門関を度らず」（春の暖かさも玉門関は越えてこない）という有名な詩がある。前漢時代に作られた西域への「国境検問所」。この関所を出ると「異国」で、引き返せないことを意味する。現在の遺跡は盛大に崩れているが一応残っている。年間4万人が観光に来るが「なんもない感」が満点らしい。',
  // 特別仲間
  'ラクダ':'ラクダ蘊蓄！こぶに蓄えているのは水じゃなくて脂肪！脂肪を代謝すると副産物として水が生まれる仕組みで砂漠を生き延びる。体温を夜間に下げて昼間の熱を体に蓄える「生体クーラー」機能つき。鼻孔を完全に閉じて砂嵐をブロック。まぶたは3枚あって砂から目を守る。時速65kmで走れるのに乗り心地は最悪。文句は言わない方がいい。',
  '卑弥呼':'卑弥呼蘊蓄！「鬼道に事え、能く衆を惑わす」と魏志倭人伝に記録。つまり呪術師・シャーマン。弟が補佐して政治を担当し、卑弥呼は神との交信係。宮殿には1000人の女性が仕えていたが男性は1人だけ（給仕係）。死後は径100余歩の大きな墓が作られ奴婢100人が埋葬されたとも記録。邪馬台国の場所は今も論争中。永遠に答えは出ない。',
  // 巻物
  '孫子の兵法':'孫子蘊蓄！2500年前に書かれたのに今もビジネス書コーナーに普通に並んでいる。全13篇・約6000文字。アメリカ陸軍士官学校・FBI・マッキンゼーの研修でも使われる。「彼を知り己を知れば百戦殆うからず」は実は続きがあって「彼を知らず己を知れば一勝一負」「どちらも知らなければ毎回負ける」と続く。よく引用されるが全文を読む人は少ない。',
  '出師の表':'出師の表蘊蓄！「臣本布衣（私はもともと一般人でした）」で始まる上奏文。諸葛亮が北伐出発前に皇帝・劉禅に送った手紙。宋代の詩人・岳飛は「出師表を読んで泣かない者は忠臣でない」と言った。全文を暗記している中国人は今もいる。劉禅はこれを読んで感動したのかどうかは謎（あまり賢くなかったという説が有力）。',
  '赤壁の詩（短歌行）':'赤壁の詩蘊蓄！「対酒当歌、人生幾何（酒に対して歌えよ、人生はどれほどか）」。曹操が詠んだ詩で三国最大の激戦地・赤壁にこんな詩が残るとは。実際は赤壁の戦いより前に作られた可能性が高い。詩人・政治家・軍師のトリプルスレッダー曹操の才能を示す代表作。建安文学の父とも呼ばれる。',
  '魏志倭人伝':'魏志倭人伝蘊蓄！3世紀の日本の唯一の同時代史料。「倭人は鯨面文身（顔や体に入れ墨）している」「食事は手づかみ」「身分の高い人が通るとき庶民は草むらに入って道を譲る」などが記録。朝鮮から倭国までの道程が記されているが、解釈によって邪馬台国が北九州になったり近畿になったりする。方角か距離のどちらかが明らかにおかしい（故意？誤記？）。',
  '論語':'論語蘊蓄！孔子の言葉を弟子たちがまとめた儒教の聖典。全20篇・492章。「学びて思わざれば則ち罔し、思いて学ばざれば則ち殆し」は日本の小・中学校の教科書にも登場。三国時代、武将の子弟は論語を暗記させられていた（張飛除く）。現代中国では「論語を丸暗記する子供」を育てる教育ブームが定期的に起きる。',
  '道徳経（老子）':'老子蘊蓄！「道可道、非常道（語れる道は永遠の道ではない）」で始まる哲学書。全81章・約5000文字。世界で最も多くの言語に翻訳されている書物のひとつ（聖書に次ぐとも）。老子が実在したかどうかも謎。「無為自然（自然のままに）」の思想はシリコンバレーのIT企業家にも人気。タオイズムとして欧米でカルト的な支持者がいる。',
  '史記':'史記蘊蓄！司馬遷は宮刑（去勢刑）を受けながらも130巻・52万6500文字を完成させた。宮刑を受けた理由：李陵将軍の敗戦を弁護する発言をして皇帝（武帝）の怒りを買った。「死ぬより恥辱だが、書き終えるまでは死ねない」という精神で完成させた歴史書は中国文学最高傑作のひとつ。「一家言を成す」という意地だけで書かれた人類の遺産。',
  '西遊記':'西遊記蘊蓄！モデルの玄奘三蔵は実在し、インド往復に17年かかった。持ち帰った経典は657部。孫悟空のモデルにはインド神話のハヌマーン（猿の神）説が有力。「西遊記」という名前は「西（インド方向）へ旅する記録」の意。作者の呉承恩は明代（16世紀）の人間なのでなぜ三国時代の地図の上にヒマラヤで見つかるのかは完全に謎。',
};

const AREA_BARRIERS=[
  {name:'タクラマカン砂漠',required:'ラクダ',reqLabel:'🐪 ラクダ',
   checkLon:[76,92],checkLat:[37,42.5],
   message:'砂漠を渡るにはラクダが必要！\n玉門関（敦煌の西）付近でラクダを探そう。',color:'#d4a050'},
  {name:'ヒマラヤ山脈',required:'趙雲',reqLabel:'⚔️ 趙雲',
   checkLon:[80,90],checkLat:[27,31],
   message:'ヒマラヤは険しすぎる！\n趙雲（常山の龍）を仲間にしてから挑もう。',color:'#aabbee'},
  {name:'シベリアの荒野',required:'司馬懿',reqLabel:'🎭 司馬懿',
   checkLon:[60,135],checkLat:[58,66],
   message:'北方の極寒の荒野……\n司馬懿（百年の計）を仲間にしてから挑もう。',color:'#88aacc'},
  {name:'南海の密林',required:'陸遜',reqLabel:'🌊 陸遜',
   checkLon:[100,125],checkLat:[1,15],
   message:'南方の深い密林と海域……\n陸遜（夷陵の策士）を仲間にしてから挑もう。',color:'#44cc88'},
];

/* ── ラクダ3Dモデル ── */
function buildCamel(){
  const g=new THREE.Group();
  const cm=new THREE.MeshLambertMaterial({color:0xd4a870});
  const dk=new THREE.MeshLambertMaterial({color:0x8a6030});
  const bk=new THREE.MeshLambertMaterial({color:0x221100});
  const body=M(new THREE.BoxGeometry(1.3,.62,.5),cm);body.position.set(0,.85,0);g.add(body);
  const h1=M(new THREE.SphereGeometry(.20,7,5),dk);h1.scale.set(1,1.2,.85);h1.position.set(.26,1.22,0);g.add(h1);
  const h2=M(new THREE.SphereGeometry(.16,7,5),dk);h2.scale.set(1,1.1,.8);h2.position.set(-.22,1.18,0);g.add(h2);
  const neck=M(new THREE.BoxGeometry(.16,.52,.16),cm);neck.rotation.z=-.28;neck.position.set(.60,1.10,0);g.add(neck);
  const chead=M(new THREE.BoxGeometry(.26,.20,.20),cm);chead.position.set(.90,1.42,0);g.add(chead);
  const snout=M(new THREE.BoxGeometry(.15,.11,.14),cm);snout.position.set(1.06,1.37,0);g.add(snout);
  [-.08,.08].forEach(z=>{const eye=M(new THREE.SphereGeometry(.025,5,4),bk);eye.position.set(.97,1.48,z);g.add(eye);});
  [-.09,.09].forEach(z=>{const ear=M(new THREE.BoxGeometry(.06,.09,.04),dk);ear.position.set(.84,1.58,z);g.add(ear);});
  const legGroups=[];
  [[.38,.5,.18],[.38,.5,-.18],[-.38,.5,.18],[-.38,.5,-.18]].forEach(([x,y,z])=>{
    const lg=new THREE.Group();lg.position.set(x,y,z);
    const l=M(new THREE.CylinderGeometry(.07,.055,.76,6),cm);l.position.y=-.38;lg.add(l);
    const hf=M(new THREE.BoxGeometry(.12,.06,.20),dk);hf.position.set(0,-.78,.04);lg.add(hf);
    g.add(lg);legGroups.push(lg);
  });
  const ctail=M(new THREE.CylinderGeometry(.02,.01,.28,4),dk);ctail.rotation.z=.45;ctail.position.set(-.70,.82,0);g.add(ctail);
  return{group:g,legs:legGroups};
}

/* ── ソグド商人キャラクター ── */
function buildSogdianMerchant(){
  const g=new THREE.Group();
  const robe=new THREE.MeshLambertMaterial({color:0x8b3a8b}); // 紫のローブ（ゾロアスター的）
  const trim=new THREE.MeshLambertMaterial({color:0xd4aa22}); // 金刺繍
  const sk=new THREE.MeshLambertMaterial({color:0xc0906a});
  const hat=new THREE.MeshLambertMaterial({color:0x5a1a5a});
  const pack=new THREE.MeshLambertMaterial({color:0x8b6a20}); // 商品袋（茶色）

  // 胴体（ローブ・ゆったり）
  const body=M(new THREE.BoxGeometry(.24,.34,.20),robe);body.position.y=.44;g.add(body);
  // 金トリム
  const t1=M(new THREE.BoxGeometry(.26,.03,.22),trim);t1.position.y=.61;g.add(t1);
  const t2=M(new THREE.BoxGeometry(.26,.03,.22),trim);t2.position.y=.28;g.add(t2);
  // 頭
  const head=M(new THREE.SphereGeometry(.11,7,7),sk);head.position.y=.79;g.add(head);
  // ソグド人の特徴的な高い帽子（クラウン形）
  const brim2=M(new THREE.CylinderGeometry(.145,.145,.03,8),hat);brim2.position.y=.84;g.add(brim2);
  const crown=M(new THREE.CylinderGeometry(.09,.13,.18,8),hat);crown.position.y=.96;g.add(crown);
  // あごひげ（小さな直方体）
  const beard=M(new THREE.BoxGeometry(.07,.09,.04),sk);beard.position.set(0,.72,.11);g.add(beard);
  // 背中に荷物（絹・ガラス器）
  const bag=M(new THREE.BoxGeometry(.18,.22,.16),pack);bag.position.set(0,.50,-.16);g.add(bag);
  const strap=M(new THREE.BoxGeometry(.04,.30,.03),trim);strap.position.set(0,.44,.0);g.add(strap);
  // 脚
  const Ll=new THREE.Group();Ll.position.set(.06,.22,0);
  const ll=M(new THREE.CylinderGeometry(.055,.048,.30,5),robe);ll.position.y=-.15;Ll.add(ll);g.add(Ll);
  const Rl=new THREE.Group();Rl.position.set(-.06,.22,0);
  const rl=M(new THREE.CylinderGeometry(.055,.048,.30,5),robe);rl.position.y=-.15;Rl.add(rl);g.add(Rl);
  return{group:g,Ll,Rl};
}

/* ── ミニ仲間キャラ（ついてくる用・軽量版） ── */
function buildMiniFollower(color){
  const g=new THREE.Group();
  const am=new THREE.MeshLambertMaterial({color});
  const sm=new THREE.MeshLambertMaterial({color:0xc8a070});
  const hm=new THREE.MeshLambertMaterial({color:new THREE.Color(color).multiplyScalar(.55)});
  const body=M(new THREE.BoxGeometry(.26,.36,.18),am);body.position.y=.43;g.add(body);
  const head=M(new THREE.SphereGeometry(.12,7,7),sm);head.position.y=.81;g.add(head);
  const helm=M(new THREE.CylinderGeometry(.10,.13,.12,8),hm);helm.position.y=.90;g.add(helm);
  const cape=M(new THREE.BoxGeometry(.22,.30,.02),am);cape.position.set(0,.42,-.11);g.add(cape);
  const Ll=new THREE.Group();Ll.position.set(.07,.22,0);
  const ll=M(new THREE.CylinderGeometry(.055,.05,.34,5),am);ll.position.y=-.17;Ll.add(ll);g.add(Ll);
  const Rl=new THREE.Group();Rl.position.set(-.07,.22,0);
  const rl=M(new THREE.CylinderGeometry(.055,.05,.34,5),am);rl.position.y=-.17;Rl.add(rl);g.add(Rl);
  return{group:g,Ll,Rl};
}

/* ── 効果音エンジン（Web Audio API・ファイル不要） ── */
function createSounds(){
  let ctx=null;
  const C=()=>{
    if(!ctx)ctx=new(window.AudioContext||window.webkitAudioContext)();
    if(ctx.state==='suspended')ctx.resume();
    return ctx;
  };
  const osc=(freq,type,start,dur,vol,c)=>{
    const o=c.createOscillator(),g=c.createGain();
    o.connect(g);g.connect(c.destination);
    o.frequency.value=freq;o.type=type||'sine';
    g.gain.setValueAtTime(vol||0.2,start);
    g.gain.exponentialRampToValueAtTime(0.0001,start+dur);
    o.start(start);o.stop(start+dur);
  };
  return{
    // 🎋 竹をかじる（ノイズ）
    bamboo(){
      const c=C(),sz=c.sampleRate*.12,buf=c.createBuffer(1,sz,c.sampleRate);
      const d=buf.getChannelData(0);
      for(let i=0;i<sz;i++)d[i]=(Math.random()*2-1)*Math.pow(1-i/sz,1.8);
      const s=c.createBufferSource(),f=c.createBiquadFilter(),g=c.createGain();
      s.buffer=buf;f.type='bandpass';f.frequency.value=2200;f.Q.value=0.8;g.gain.value=0.5;
      s.connect(f);f.connect(g);g.connect(c.destination);s.start();
    },
    // 🏆 アイテム入手チャイム
    pickup(){
      const c=C(),t=c.currentTime;
      [880,1108,1320].forEach((freq,i)=>osc(freq,'sine',t+i*.07,.3,.18,c));
    },
    // 🐾 仲間加入ファンファーレ
    companion(){
      const c=C(),t=c.currentTime;
      [523,659,784,1047].forEach((freq,i)=>osc(freq,'triangle',t+i*.1,.5,.22,c));
    },
    // ✅ クエスト達成
    questComplete(){
      const c=C(),t=c.currentTime;
      [392,494,587,784,988].forEach((freq,i)=>osc(freq,'sine',t+i*.09,.6,.18,c));
    },
    // 🚧 バリア衝突
    barrier(){
      const c=C(),t=c.currentTime,o=c.createOscillator(),g=c.createGain();
      o.connect(g);g.connect(c.destination);
      o.frequency.setValueAtTime(180,t);o.frequency.exponentialRampToValueAtTime(40,t+.3);
      o.type='sawtooth';g.gain.setValueAtTime(.35,t);g.gain.exponentialRampToValueAtTime(.0001,t+.3);
      o.start(t);o.stop(t+.3);
    },
    // 📜 巻物発見キラキラ
    scroll(){
      const c=C(),t=c.currentTime;
      for(let i=0;i<7;i++)osc(700+Math.random()*1400,'sine',t+i*.04,.35,.12,c);
    },
    // ✨ イベント開始（神秘的）
    event(){
      const c=C(),t=c.currentTime;
      [440,554,659,880].forEach((freq,i)=>osc(freq,'sine',t+i*.06,1.4,.1,c));
    },
    // 🔓 エリア解放
    unlock(){
      const c=C(),t=c.currentTime;
      [262,330,392,523,659,784].forEach((freq,i)=>osc(freq,'sine',t+i*.08,.8,.15,c));
    },
    // 💡 蘊蓄表示
    trivia(){
      const c=C(),t=c.currentTime;
      [660,880].forEach((freq,i)=>osc(freq,'sine',t+i*.06,.25,.12,c));
    },
  };
}

function GameScene(){
  const ref=useRef(null);
  const [locName,setLocName]=useState("洛陽");
  const [spd,setSpd]=useState("停止");
  const [cityInfo,setCityInfo]=useState(null);
  const [generalInfo,setGeneralInfo]=useState(null);
  const [visitedCities,setVisitedCities]=useState(new Set());
  const [joyUI,setJoyUI]=useState({visible:false,bx:0,by:0,kx:0,ky:0});
  const joyUIRef=useRef({visible:false,bx:0,by:0,kx:0,ky:0});
  const mapRef=useRef(null);
  const [nearbyGeneral,setNearbyGeneral]=useState(null);
  const [activeQuest,setActiveQuest]=useState(null);
  const [questComplete,setQuestComplete]=useState(null);
  const [dialogueIdx,setDialogueIdx]=useState(0);
  const [storyModal,setStoryModal]=useState(null);
  const [storyPage,setStoryPage]=useState(0);
  const [companions,setCompanions]=useState([]);
  const [newCompanion,setNewCompanion]=useState(null);
  const [showEnding,setShowEnding]=useState(false);
  const companionsRef=useRef([]);
  const specialCompanionsRef=useRef([]);
  const pendingCompMeshRef=useRef([]);
  const companionFollowRef=useRef([]);
  const allMiniMeshesRef=useRef({});
  const [barrierMsg,setBarrierMsg]=useState(null);
  const barrierMsgRef=useRef(null);
  const [specialCompDialog,setSpecialCompDialog]=useState(null);
  const acceptSpecialCompRef=useRef(null);
  const [scrollsCollected,setScrollsCollected]=useState([]);
  const [newScroll,setNewScroll]=useState(null);
  const [showScrollPanel,setShowScrollPanel]=useState(false);
  const scrollMarkersRef=useRef([]);
  const [goldenBambooEaten,setGoldenBambooEaten]=useState(false);
  const [hasGoldSeal,setHasGoldSeal]=useState(false);
  const [himikoJoined,setHimikoJoined]=useState(false);
  const [eventDialog,setEventDialog]=useState(null);
  const [eventPage,setEventPage]=useState(0);
  const hasGoldSealRef=useRef(false);
  const himikoJoinedRef2=useRef(false);
  const eventBlockRef=useRef(false);
  const soundsRef=useRef(null);
  const nearbyGenRef=useRef(null);
  const activeQuestRef=useRef(null);
  const acceptQuestRef=useRef(null);
  const genPosRef=useRef([]);

  useEffect(()=>{
    if(!nearbyGeneral){setDialogueIdx(0);return;}
    setDialogueIdx(0);
    const iv=setInterval(()=>setDialogueIdx(i=>i+1),7000);
    return()=>clearInterval(iv);
  },[nearbyGeneral?.name]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(()=>{try{
    // 太い宋体：タイトル・国名・都市名は700、説明文は400
    const FONT_BOLD='"Noto Serif SC","Noto Serif JP",serif';
    const FONT_BRUSH=FONT_BOLD;   // 後方互換
    const FONT_BODY='"Noto Serif SC","Noto Serif JP",serif';
    const el=ref.current;
    const W=el.clientWidth||window.innerWidth;
    const H=el.clientHeight||window.innerHeight;
    const scene=new THREE.Scene();
    scene.background=new THREE.Color(0x050a15);
    scene.fog=new THREE.FogExp2(0x0a1525,0.0018);
    const camera=new THREE.PerspectiveCamera(65,W/H,.1,2000);
    // iOS Safari patch: getShaderPrecisionFormat が null を返す既知バグの修正
    [typeof WebGLRenderingContext!=='undefined'&&WebGLRenderingContext,
     typeof WebGL2RenderingContext!=='undefined'&&WebGL2RenderingContext]
    .filter(Boolean).forEach(Ctx=>{
      const orig=Ctx.prototype.getShaderPrecisionFormat;
      Ctx.prototype.getShaderPrecisionFormat=function(...a){
        return orig.apply(this,a)||{rangeMin:1,rangeMax:1,precision:1};
      };
    });
    const canvas=document.createElement('canvas');
    el.appendChild(canvas);
    const renderer=new THREE.WebGLRenderer({canvas,antialias:false,powerPreference:'default',failIfMajorPerformanceCaveat:false});
    renderer.setSize(W,H);renderer.setPixelRatio(Math.min(devicePixelRatio,1.5)); // pixelRatio制限
    renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.BasicShadowMap; // PCF→Basic（軽量）

    scene.add(new THREE.AmbientLight(0x334466,1.1));
    scene.add(new THREE.HemisphereLight(0x334477,0x224422,.9));
    const sun=new THREE.DirectionalLight(0xfff5e0,2.0);sun.position.set(25,35,18);sun.castShadow=true;
    sun.shadow.mapSize.set(1024,1024); // 2048→1024（軽量化）sun.shadow.camera.left=-80;sun.shadow.camera.right=80;
    sun.shadow.camera.top=60;sun.shadow.camera.bottom=-60;sun.shadow.camera.near=1;sun.shadow.camera.far=250;
    scene.add(sun);
    const fl=new THREE.DirectionalLight(0x3355aa,.6);fl.position.set(-18,14,-14);scene.add(fl);

    const sv=new Float32Array(10000*3);
    for(let i=0;i<10000;i++){sv[i*3]=(Math.random()-.5)*Math.max(MW,MH)*1.4;sv[i*3+1]=Math.random()*55+12;sv[i*3+2]=(Math.random()-.5)*Math.max(MW,MH)*1.4;}
    const sg=new THREE.BufferGeometry();sg.setAttribute("position",new THREE.Float32BufferAttribute(sv,3));
    scene.add(new THREE.Points(sg,new THREE.PointsMaterial({color:0x99aaff,size:.14,transparent:true,opacity:.5})));

    const oc=M(new THREE.PlaneGeometry(2000,1400).rotateX(-Math.PI/2),new THREE.MeshStandardMaterial({color:0x041828,roughness:.95}));
    oc.position.y=-.2;scene.add(oc);
    const sh=M(new THREE.PlaneGeometry(2000,1400).rotateX(-Math.PI/2),new THREE.MeshStandardMaterial({color:0x07304a,roughness:.95,transparent:true,opacity:.6}));
    sh.position.y=-.1;scene.add(sh);

    /* ── 地形生成 ── */
    const tGeo=new THREE.PlaneGeometry(MW,MH,SX,SY).rotateX(-Math.PI/2);
    const pos=tGeo.attributes.position;
    const N=(SX+1)*(SY+1),cols=new Float32Array(N*3);
    const hCache=new Float32Array(N);
    for(let i=0;i<=SY;i++) for(let j=0;j<=SX;j++){
      const idx=i*(SX+1)+j;
      const wx=pos.getX(idx),wz=pos.getZ(idx);
      const lon=LON0+(wx+MW/2)/MW*(LON1-LON0),lat=LAT1-(wz+MH/2)/MH*(LAT1-LAT0);
      const nx=j/SX,ny=i/SY;
      // 地形関数を一度だけ計算してキャッシュ
      const je=japanElev(lon,lat),ke=koreaElev(lon,lat),te=taiwanElev(lon,lat);
      const land=je>0.04||ke>0.02||te>0.1||isLandFast(lon,lat);
      let e;
      if(je>0.04)e=je*4.2+noise(nx*8,ny*8)*.65;
      else if(ke>0.02)e=ke*4.8+fbm(nx*5,ny*5)*.95;
      else if(te>0.1)e=te*5.5+fbm(nx*6,ny*6)*.8;
      else if(!land)e=-3.5;
      else{
        // ── リアル地形：ベースノイズ（低め） ──
        let ev=fbm(nx*4,ny*4)*.12+fbm(nx*8,ny*8)*.05;

        // ── 中央アジア地形（西域拡張） ──
        // パミール高原（世界の屋根の屋根）lon70-76
        if(lon>68&&lon<77&&lat>36&&lat<42){
          const pm=Math.min(1,(lon-68)/3)*Math.min(1,(77-lon)/3)*Math.min(1,(lat-36)/2)*Math.min(1,(42-lat)/2);
          ev=Math.max(ev,.62*pm+fbm(nx*5,ny*5)*.08);
        }
        // 天山山脈 lon70-92, lat41-44
        if(lon>68&&lon<93&&lat>40&&lat<44.5){
          const ts=Math.min(1,(lat-40)/1.5)*Math.min(1,(44.5-lat)/1.5)*Math.max(0,1-Math.abs(lon-80)/12);
          ev=Math.max(ev,.48*ts+noise(nx*6,ny*6)*.07);
        }
        // カラコルム・ヒンドゥクシュ lon62-76, lat33-37
        if(lon>61&&lon<76&&lat>33&&lat<38){
          const hk=Math.min(1,(76-lon)/7)*Math.min(1,(lat-33)/2)*Math.min(1,(38-lat)/2);
          ev=Math.max(ev,.58*hk+fbm(nx*5,ny*5)*.08);
        }
        // タリム盆地・タクラマカン砂漠（超低平）lon77-92, lat37-42
        if(lon>76&&lon<92&&lat>36.5&&lat<42.5){
          const tb=Math.min(1,(lon-76)/3)*Math.min(1,(92-lon)/3)*Math.min(1,(lat-36.5)/2)*Math.min(1,(42.5-lat)/2);
          ev=ev*(1-tb*0.88)+.03*tb+noise(nx*9,ny*9)*.02;
        }
        // カラクム・キジルクム砂漠（中央アジア平原）lon52-70, lat35-45
        if(lon>52&&lon<70&&lat>35&&lat<45)
          ev=Math.min(ev,.09+noise(nx*7,ny*7)*.05);
        // イラン高原（中程度）lon44-63, lat28-38
        if(lon>43&&lon<63&&lat>27&&lat<38)
          ev=Math.max(ev,.22+fbm(nx*3,ny*3)*.14);
        // ザグロス山脈（イラン西部）lon44-50, lat30-37
        if(lon>43&&lon<51&&lat>29&&lat<37){
          const zg=Math.min(1,(lat-29)/3)*Math.min(1,(37-lat)/3)*Math.max(0,1-Math.abs(lon-47)/4);
          ev=Math.max(ev,.42*zg+fbm(nx*4,ny*4)*.08);
        }
        // メソポタミア低地（ティグリス・ユーフラテス）lon42-50, lat30-36
        if(lon>41&&lon<50&&lat>29&&lat<36){
          const ms=Math.min(1,(50-lon)/4)*Math.min(1,(lat-29)/2)*Math.min(1,(36-lat)/2);
          ev=ev*(1-ms*0.88)+.025*ms;
        }
        // カザフスタン草原（北方平原）
        if(lon>51&&lon<93&&lat>44&&lat<54)
          ev=Math.min(ev,.11+noise(nx*6,ny*6)*.06);
        // シベリア平原（フラット・タイガ）
        if(lat>53&&lat<66&&lon>60&&lon<135)
          ev=Math.min(ev,.12+noise(nx*5,ny*5)*.08);
        // バイカル湖周辺（やや起伏）
        if(lon>100&&lon<115&&lat>51&&lat<60)
          ev=Math.max(ev,.08+fbm(nx*4,ny*4)*.10);
        // ウラル山脈（lon~60, lat 50-65）
        if(lon>57&&lon<64&&lat>49&&lat<65){
          const ur=Math.min(1,(lat-49)/4)*Math.min(1,(65-lat)/4)*Math.max(0,1-Math.abs(lon-60)/3);
          ev=Math.max(ev,.50*ur+fbm(nx*5,ny*5)*.08);
        }
        // コーカサス山脈（lon 37-50, lat 40-44）
        if(lon>36&&lon<51&&lat>39&&lat<44){
          const cc=Math.min(1,(lat-39)/2)*Math.min(1,(44-lat)/2)*Math.max(0,1-Math.abs(lon-44)/8);
          ev=Math.max(ev,.60*cc+fbm(nx*5,ny*5)*.08);
        }
        // 東欧平原（フラット）
        if(lon>29&&lon<42&&lat>44&&lat<66)
          ev=Math.min(ev,.09+noise(nx*7,ny*7)*.07);

        // ① 青藏高原（チベット高原）: 世界の屋根 lon93-100, lat28-36
        if(lat>27&&lat<37){
          const tibW=Math.max(0,Math.min(1,(100-lon)/7.0));
          const tibH=Math.max(0,Math.min(1,(lat-27)/4))*Math.max(0,Math.min(1,(37-lat)/4));
          ev+=tibW*tibH*0.88;
        }
        // ② 横断山脈～雲貴高原 lon98-108, lat22-28
        if(lon>97&&lon<109&&lat>21&&lat<29){
          const yg=Math.min(1,(29-lat)/3)*Math.min(1,(lon-97)/5)*Math.min(1,(109-lon)/5);
          ev=Math.max(ev,.26*yg+fbm(nx*5,ny*5)*.12);
        }
        // ③ 秦嶺・大巴山脈（東西の壁）lat≈33-34, lon104-113
        if(lon>103&&lon<114&&lat>32&&lat<35.5){
          const ql=Math.max(0,1-Math.abs(lat-33.7)/1.0);
          const qx=Math.min(1,(lon-103)/3)*Math.min(1,(114-lon)/3);
          ev+=ql*qx*0.45;
        }
        // ④ 四川盆地（低地の盆地）lon103-108, lat28-32
        {const bd=Math.sqrt(Math.pow((lon-105.5)/2.8,2)+Math.pow((lat-30.0)/2.2,2));
        if(bd<1)ev=Math.min(ev,.055+noise(nx*7,ny*7)*.03);}
        // ⑤ 太行山脈（南北の崖）lon112-114, lat35-40
        if(lat>34.5&&lat<40.5){
          const th=Math.max(0,1-Math.abs(lon-113.0)/1.1);
          ev+=th*Math.min(1,(lat-34.5)/2)*0.52;
        }
        // ⑥ 黄土高原 lon105-114, lat34-40
        if(lon>104&&lon<114&&lat>34&&lat<40)
          ev=Math.max(ev,.20+fbm(nx*6,ny*6)*.10);
        // ⑦ 華北平原（超平坦）lon113-120, lat33-39
        if(lon>113&&lon<120&&lat>33&&lat<39){
          const flat=Math.min(1,(lon-113)/1.5)*Math.min(1,(120-lon)/1.5)*Math.min(1,(lat-33)/1.5)*Math.min(1,(39-lat)/1.5);
          ev=ev*(1-flat*0.93)+.04*flat;
        }
        // ⑧ 東北平原（満州）lon120-132, lat42-49
        if(lon>120&&lat>41&&lat<49)
          ev=Math.min(ev,.09+noise(nx*8,ny*8)*.05);
        // ⑨ モンゴル高原（草原・緩やか）lat>42
        if(lat>42&&lon<120)
          ev=Math.min(ev,.13+noise(nx*7,ny*7)*.06);
        // ⑩ 長江・黄河の低地
        const yl=29+Math.sin((lon-102)*.18)*1.5; // 長江
        if(lon>102&&lon<121&&Math.abs(lat-yl)<.45)
          ev-=.09*(1-Math.abs(lat-yl)/.45);
        const hr=Math.abs(lat-(34+Math.sin((lon-105)*.12))); // 黄河
        if(lon>103&&lon<120&&hr<.55)
          ev-=.07*(1-hr/.55);
        // ⑪ 東海岸の平野（海岸に近づくほど低く）
        if(lon>118&&lon<123)
          ev*=Math.max(.12,1-(lon-118)*.18);
        // ⑫ 南方熱帯低地
        if(lat<24&&lon>103)
          ev=Math.min(ev,.11+noise(nx*6,ny*6)*.07);
        ev=Math.max(.005,ev);
        e=Math.max(.01,ev*9.0);
      }
      pos.setY(idx,e);hCache[idx]=e;
      // 色計算（japanElev等を再呼び出しせずインライン）
      const n2=noise(nx*10,ny*10)*.14;
      let r,g,b;
      if(e<0){r=.04;g=.12;b=.28;}
      else if(je>0.04){r=.22+n2;g=.34+n2;b=.16+n2;}
      else if(ke>0.02){r=.2+n2;g=.30+n2;b=.13+n2;}
      else if(te>0.1){r=.18+n2;g=.32+n2;b=.14+n2;}
      // タクラマカン砂漠（鮮やかな砂色）
      else if(lon>76&&lon<92&&lat>36.5&&lat<42.5&&e<2.0){const sd=noise(nx*9,ny*9)*.08;r=.76+sd;g=.60+sd;b=.28+sd;}
      // 中央アジア砂漠（カラクム・カラハリ色）
      else if(lon>51&&lon<76&&lat>34&&lat<45&&e<1.2){const sd=noise(nx*8,ny*8)*.07;r=.70+sd;g=.56+sd;b=.26+sd;}
      // イラン高原・アフガン（茶褐色）
      else if(lon>43&&lon<65&&lat>27&&lat<38){const sd=noise(nx*6,ny*6)*.08;r=.58+sd;g=.44+sd;b=.22+sd;}
      // メソポタミア低地（緑がかった平野）
      else if(lon>41&&lon<52&&lat>28&&lat<36&&e<1.0){r=.42+n2;g=.46+n2;b=.22+n2;}
      // シベリア・タイガ（暗い針葉樹林）
      else if(lat>53&&lat<66&&lon>60){const d=noise(nx*7,ny*7)*.07;r=.10+d;g=.20+d;b=.10+d;}
      // 東欧草原（ポンティック・ステップ）
      else if(lon>29&&lon<42&&lat>44){const d=noise(nx*7,ny*7)*.08;r=.52+d;g=.54+d;b=.22+d;}
      // 黒海・コーカサス周辺の低地
      else if(lon>29&&lon<42&&lat>38){const d=noise(nx*8,ny*8)*.07;r=.22+d;g=.35+d;b=.14+d;}
      // カザフスタン草原（黄緑の大草原）
      else if(lon>51&&lon<93&&lat>44&&lat<54){const d=noise(nx*7,ny*7)*.07;r=.48+d;g=.50+d;b=.18+d;}
      // チベット高原・高山帯（緑がかった岩肌）
      else if(lon<100&&lat>27&&lat<37&&e>3.5){const s=Math.min(1,(e-3.5)*.15);r=.38+s*.38+n2;g=.35+s*.30+n2;b=.25+s*.35+n2;}
      else if(lat>42||(lat>38&&lon<108)){const d=noise(nx*12,ny*12)*.1;r=.55+d;g=.45+d;b=.2+d;}
      else if(lat>40&&lon<120){r=.43+n2;g=.39+n2;b=.24+n2;}
      else if(lon>97&&lon<109&&lat>21&&lat<29){r=.10+n2;g=.32+n2;b=.16+n2;}
      else if(lat<24&&lon>103){r=.07+n2;g=.30+n2;b=.10+n2;}
      // 雪山・高山（e>5.5から徐々に白へ）
      else if(e>5.5){const s=Math.min(1,(e-5.5)*.3);r=.42+s*.55+n2*.5;g=.40+s*.52+n2*.5;b=.34+s*.56+n2*.5;}
      // 山地（e>3）
      else if(e>3.0){const t=(e-3.0)/2.5,k=Math.max(0,Math.min(2,kingdom(lon,lat)));r=KB[k][0]+(.40-KB[k][0])*t;g=KB[k][1]+(.38-KB[k][1])*t;b=KB[k][2]+(.32-KB[k][2])*t;}
      else{const k=kingdom(lon,lat),tp=Math.min(1,e/3.0);if(k===3){r=.16+n2;g=.22+n2;b=.12+n2;}else{r=KB[k][0]+(KH[k][0]-KB[k][0])*tp;g=KB[k][1]+(KH[k][1]-KB[k][1])*tp;b=KB[k][2]+(KH[k][2]-KB[k][2])*tp;}}
      cols[idx*3]=r;cols[idx*3+1]=g;cols[idx*3+2]=b;
    }
    tGeo.setAttribute("color",new THREE.BufferAttribute(cols,3));
    tGeo.computeVertexNormals();
    const tMesh=M(tGeo,new THREE.MeshLambertMaterial({vertexColors:true}));
    tMesh.receiveShadow=true;scene.add(tMesh);

    /* ── ミニマップ用テクスチャ事前生成 ── */
    const MM_W=200,MM_H=130;
    const terrMapCvs=document.createElement('canvas');terrMapCvs.width=MM_W;terrMapCvs.height=MM_H;
    const tmCtx=terrMapCvs.getContext('2d');
    const mmImg=tmCtx.createImageData(MM_W,MM_H);
    for(let my=0;my<MM_H;my++) for(let mx=0;mx<MM_W;mx++){
      const wx2=(mx/MM_W-.5)*MW,wz2=(my/MM_H-.5)*MH;
      const lon2=LON0+(wx2+MW/2)/MW*(LON1-LON0),lat2=LAT1-(wz2+MH/2)/MH*(LAT1-LAT0);
      const land=isLand(lon2,lat2);
      const k2=kingdom(lon2,lat2);
      const idx=(my*MM_W+mx)*4;
      if(!land){mmImg.data[idx]=4;mmImg.data[idx+1]=12;mmImg.data[idx+2]=45;mmImg.data[idx+3]=230;}
      else if(k2===0){mmImg.data[idx]=30;mmImg.data[idx+1]=70;mmImg.data[idx+2]=160;mmImg.data[idx+3]=210;}
      else if(k2===1){mmImg.data[idx]=20;mmImg.data[idx+1]=110;mmImg.data[idx+2]=50;mmImg.data[idx+3]=210;}
      else if(k2===2){mmImg.data[idx]=160;mmImg.data[idx+1]=35;mmImg.data[idx+2]=35;mmImg.data[idx+3]=210;}
      else{mmImg.data[idx]=65;mmImg.data[idx+1]=58;mmImg.data[idx+2]=32;mmImg.data[idx+3]=200;}
    }
    tmCtx.putImageData(mmImg,0,0);
    // シルクロードライン
    tmCtx.strokeStyle='rgba(212,170,34,.65)';tmCtx.lineWidth=1;tmCtx.beginPath();
    [[109,34.3],[96.8,40.4],[82.9,41.7],[75.9,39.5],[55.0,35.5],[44.4,33.3]].forEach(([lo,la],i)=>{
      const mx2=(toXZ(lo,la)[0]+MW/2)/MW*MM_W,mz2=(toXZ(lo,la)[1]+MH/2)/MH*MM_H;
      i===0?tmCtx.moveTo(mx2,mz2):tmCtx.lineTo(mx2,mz2);
    });
    tmCtx.stroke();

    const getH=(wx,wz)=>{
      const j=Math.max(0,Math.min(SX,Math.round((wx+MW/2)/MW*SX)));
      const i=Math.max(0,Math.min(SY,Math.round((wz+MH/2)/MH*SY)));
      const h=hCache[i*(SX+1)+j];return h<0?0:h;
    };

    /* 国境 */
    const bpts=[];
    for(let i=0;i<SY;i++) for(let j=0;j<SX;j++){
      const gk=(jj,ii)=>{const wx2=(jj/SX-.5)*MW,wz2=(ii/SY-.5)*MH;return kingdom(LON0+(wx2+MW/2)/MW*(LON1-LON0),LAT1-(wz2+MH/2)/MH*(LAT1-LAT0));};
      const k=gk(j,i);if(k<3&&(gk(j+1,i)!==k||gk(j,i+1)!==k)){const idx=i*(SX+1)+j;const e=hCache[idx];if(e>.2)bpts.push(pos.getX(idx),e+.4,pos.getZ(idx));}
    }
    if(bpts.length){const bg=new THREE.BufferGeometry();bg.setAttribute("position",new THREE.Float32BufferAttribute(bpts,3));scene.add(new THREE.Points(bg,new THREE.PointsMaterial({color:0xffd700,size:.22,transparent:true,opacity:.65})));}

    /* 河川 */
    const makeRiver=(pts,color,rad,glowColor=0x88ccff)=>{
      const verts=pts.map(([lo,la])=>{const[x,z]=toXZ(lo,la);return new THREE.Vector3(x,Math.max(.08,getH(x,z))+.12,z);});
      const curve=new THREE.CatmullRomCurve3(verts);
      // 川本体（幅広・不透明）
      const geo=new THREE.TubeGeometry(curve,200,rad,10,false);
      scene.add(M(geo,new THREE.MeshLambertMaterial({color,transparent:true,opacity:.92})));
      // 表面光沢ライン（中心に明るい帯）
      const geo2=new THREE.TubeGeometry(curve,200,rad*.28,6,false);
      scene.add(M(geo2,new THREE.MeshLambertMaterial({color:glowColor,transparent:true,opacity:.38})));
    };
    /* ── シルクロードルート（金色の点線風の道） ── */
    {
      const srPts=[[109,34.3],[104,36.1],[103.8,36.1],[101.5,36.6],[99,38.5],[96.8,40.4],[94.7,40.1],[93.5,42.9],[89.2,42.9],[82.9,41.7],[79.5,41.2],[75.9,39.5],[71.0,40.5],[66.9,39.7],[62.5,42.0],[58.8,36.2],[55.0,35.5],[50.0,34.0],[44.4,33.3]];
      const verts=srPts.map(([lo,la])=>{const[x,z]=toXZ(lo,la);return new THREE.Vector3(x,Math.max(.2,getH(x,z))+.8,z);});
      const geo=new THREE.TubeGeometry(new THREE.CatmullRomCurve3(verts),220,.28,5,false);
      scene.add(M(geo,new THREE.MeshLambertMaterial({color:0xd4aa22,transparent:true,opacity:.75})));
    }

    makeRiver([[102,29.2],[105,29.0],[108,29.5],[113.9,29.7],[117,30.5],[121,31.5]],0x1a6db5,2.0,0x7ec8f0); // 長江（幅広・鮮青）
    makeRiver([[103,35.5],[108,36.5],[109.5,34.6],[113.5,34.5],[115,35.2],[120,36.9]],0x7a5a10,1.2,0xd4a840); // 黄河（濁り茶）
    makeRiver([[107,33.2],[108.8,32.8],[110.5,32.2],[112.5,30.7]],0x2a7aaa,.55,0x88ccee); // 漢水
    makeRiver([[111.2,34.3],[112.0,34.6],[112.5,34.7],[113.5,34.7],[114.6,34.8]],0x3a7ab8,.38,0x88aadd); // 洛河（洛陽〜黄河合流）
    makeRiver([[104,22.5],[106,22.8],[108,23.0],[110,22.5]],0x1e8858,.40,0x66ddaa); // 珠江
    // ── インド・東南アジアの川 ──
    makeRiver([[75.5,30.5],[78,27.5],[80,26.5],[83,25.8],[85,25.4],[88,24.5],[90,23.5]],0x3a8fd4,1.0,0x88ccff); // ガンジス川
    makeRiver([[74,33.5],[72,30.5],[70.5,27.5],[68.5,24.0]],0x5a9ab0,.7,0x88bbdd); // インダス川
    makeRiver([[100,22],[100.5,20],[101,18],[101.5,16],[102,14.5],[103.5,12],[104.5,11],[105,10.5]],0x2a8888,.65,0x44ccaa); // メコン川
    makeRiver([[97,25.5],[96.5,23],[96,21],[95.8,19],[96,17]],0x3a8870,.5,0x66ddbb); // イラワジ川
    makeRiver([[91,27],[90,26],[89,25.5],[88,24.5]],0x4a9ad0,.55,0x88aaff); // ブラマプトラ川

    /* 砂漠砂丘 */
    const duneMat=new THREE.MeshLambertMaterial({color:0xc8a050});
    for(let d=0;d<25;d++){
      const lon=93+Math.random()*15,lat=38+Math.random()*12;
      if(!isLand(lon,lat))continue;
      const[dx,dz]=toXZ(lon,lat),dy=getH(dx,dz);if(dy<.2)continue;
      const r=.9+Math.random()*1.4;
      const dune=M(new THREE.SphereGeometry(r,8,5),duneMat);
      dune.scale.set(1+Math.random()*.7,.28,1.4+Math.random()*.7);
      dune.position.set(dx,dy+.1,dz);dune.rotation.y=Math.random()*Math.PI;scene.add(dune);
    }

    /* ── シベリア鉄道（1891年開通予定・ネタ枠） ── */
    const TRANS_SIB_PTS=[
      [37.6,55.7],[43,56.2],[50,56.0],[57,57.0],[60.6,56.8],
      [65.5,55.2],[73.4,55.0],[82.9,55.0],[93.0,56.0],
      [104.3,52.3],[113.5,52.0],[122.1,51.8],[130.0,48.5],[132.0,43.1]
    ];
    const sibPts=TRANS_SIB_PTS.map(([lo,la])=>{
      const[sx3,sz3]=toXZ(lo,la);
      return new THREE.Vector3(sx3,Math.max(.2,getH(sx3,sz3))+.22,sz3);
    });
    const sibCurve=new THREE.CatmullRomCurve3(sibPts);

    // レール（TubeGeometry × 2本）
    const railMat=new THREE.MeshLambertMaterial({color:0x888888});
    const NR=350;
    [.36,-.36].forEach(off=>{
      const rPts=sibCurve.getPoints(NR).map((pt,i)=>{
        const tan=sibCurve.getTangentAt(i/NR).normalize();
        const perp=new THREE.Vector3(-tan.z,0,tan.x).normalize();
        return new THREE.Vector3(pt.x+perp.x*off,pt.y,pt.z+perp.z*off);
      });
      const railGeo=new THREE.TubeGeometry(new THREE.CatmullRomCurve3(rPts),NR,.04,4,false);
      scene.add(M(railGeo,railMat));
    });
    // 枕木（InstancedMesh）
    const tieIM=new THREE.InstancedMesh(new THREE.BoxGeometry(.08,.07,1.0),
      new THREE.MeshLambertMaterial({color:0x5a3010}),240);
    const dT=new THREE.Object3D();
    for(let i=0;i<240;i++){
      const tp=i/240;
      const pp=sibCurve.getPointAt(tp),tn=sibCurve.getTangentAt(tp);
      dT.position.copy(pp);dT.lookAt(pp.x+tn.x,pp.y,pp.z+tn.z);dT.updateMatrix();
      tieIM.setMatrixAt(i,dT.matrix);
    }
    tieIM.instanceMatrix.needsUpdate=true;scene.add(tieIM);

    // 列車本体
    const trainGrp=new THREE.Group();
    const locoM2=new THREE.MeshLambertMaterial({color:0x1a2244});
    const carM=new THREE.MeshLambertMaterial({color:0xcc2222});
    const blkM=new THREE.MeshLambertMaterial({color:0x111111});
    const winM=new THREE.MeshLambertMaterial({color:0x88aacc,transparent:true,opacity:.8});
    // ボイラー
    const boil=M(new THREE.CylinderGeometry(.38,.38,2.2,8),locoM2);
    boil.rotation.z=Math.PI/2;boil.position.set(.4,.56,0);trainGrp.add(boil);
    // キャブ
    const cab=M(new THREE.BoxGeometry(.75,.62,.58),locoM2);cab.position.set(-.45,.66,0);trainGrp.add(cab);
    const cabRf=M(new THREE.BoxGeometry(.8,.1,.62),blkM);cabRf.position.set(-.45,.98,0);trainGrp.add(cabRf);
    // 煙突
    const chim=M(new THREE.CylinderGeometry(.12,.16,.5,8),blkM);chim.position.set(.88,1.02,0);trainGrp.add(chim);
    const chimTop=M(new THREE.CylinderGeometry(.18,.13,.12,8),blkM);chimTop.position.set(.88,1.3,0);trainGrp.add(chimTop);
    // 車輪（機関車）
    for(let i=0;i<3;i++)[.33,-.33].forEach(z=>{
      const w=M(new THREE.CylinderGeometry(.27,.27,.1,10),blkM);
      w.rotation.x=Math.PI/2;w.position.set(i*.68-.3,.28,z);trainGrp.add(w);
    });
    // 客車1・2
    [-2.5,-5.2].forEach((ox,ci)=>{
      const car=M(new THREE.BoxGeometry(2.0,.72,.6),carM);car.position.set(ox,.57,0);trainGrp.add(car);
      const rf=M(new THREE.BoxGeometry(2.05,.1,.64),new THREE.MeshLambertMaterial({color:0x991111}));rf.position.set(ox,.94,0);trainGrp.add(rf);
      for(let w=0;w<4;w++){
        const win=M(new THREE.BoxGeometry(.01,.2,.22),winM);win.position.set(ox-.68+w*.46,.60,.32);trainGrp.add(win);
      }
      [.28,-.28].forEach(z=>{
        const wh=M(new THREE.CylinderGeometry(.24,.24,.09,8),blkM);
        wh.rotation.x=Math.PI/2;wh.position.set(ox,.24,z);trainGrp.add(wh);
      });
    });
    // 煙パーティクル
    const smkArr=new Float32Array(30*3);
    for(let i=0;i<30;i++){smkArr[i*3]=.88+Math.random()*.3;smkArr[i*3+1]=1.1+Math.random()*2.2;smkArr[i*3+2]=(Math.random()-.5)*.4;}
    const smkGeo=new THREE.BufferGeometry();smkGeo.setAttribute('position',new THREE.Float32BufferAttribute(smkArr,3));
    const smkMesh=new THREE.Points(smkGeo,new THREE.PointsMaterial({color:0xaaaaaa,size:.22,transparent:true,opacity:.55}));
    trainGrp.add(smkMesh);
    scene.add(trainGrp);

    // 列車クリック用ヒットボックス
    const trainHB=M(new THREE.SphereGeometry(5,6,4),new THREE.MeshBasicMaterial({visible:false}));
    trainGrp.add(trainHB);
    trainHB.userData.city={
      name:'シベリア鉄道',sub:'1891年開通予定',k:-3,
      modern:'モスクワ〜ウラジオストク 9,289km',
      desc:'……ただし現在は西暦238年（魏・景初年間）。開通まであと1,653年お待ちください。\n\n「鉄の龍が火と煙を吐きながら北方の荒野を疾走している」と邪馬台国への使者が報告。魏の将軍たちは「北方の妖術か」と困惑。諸葛亮の子孫もびっくり。\n\n【実際のシベリア鉄道】着工：1891年 / 完成：1916年 / 全長：9,289km（世界最長） / 所要時間：約7日間'
    };
    const pendingBFHitboxes=[],pendingTribeHitboxes=[],pendingSilkHitboxes=[];
    pendingBFHitboxes.push(trainHB);

    // アニメ用（閉包で共有）
    let trainT=.15;
    let _sibCurve=sibCurve,_trainGrp=trainGrp,_smkGeo=smkGeo;

    /* ── 都市名スプライト（丸角背景＋枠線＋名前＋サブタイトル） ── */
    const makeSprite=(text,sub,hexColor,size)=>{
      const W2=320,H2=96;
      const c=document.createElement('canvas');c.width=W2;c.height=H2;
      const ctx=c.getContext('2d');
      const hex='#'+hexColor.toString(16).padStart(6,'0');
      const rx=14,ry=10,rw=W2-28,rh=H2-20;
      ctx.globalAlpha=.72;
      const rr=(x,y,w,h,r)=>{ctx.beginPath();ctx.moveTo(x+r,y);ctx.lineTo(x+w-r,y);ctx.arcTo(x+w,y,x+w,y+r,r);ctx.lineTo(x+w,y+h-r);ctx.arcTo(x+w,y+h,x+w-r,y+h,r);ctx.lineTo(x+r,y+h);ctx.arcTo(x,y+h,x,y+h-r,r);ctx.lineTo(x,y+r);ctx.arcTo(x,y,x+r,y,r);ctx.closePath();};
      ctx.fillStyle='rgba(8,6,18,.85)';rr(rx,ry,rw,rh,10);ctx.fill();
      ctx.globalAlpha=.9;
      ctx.strokeStyle=hex;ctx.lineWidth=2.2;rr(rx,ry,rw,rh,10);ctx.stroke();
      ctx.globalAlpha=1;
      const fontSize=size===3?34:size===2?28:22;
      ctx.font=`700 ${fontSize}px ${FONT_BOLD}`;ctx.textAlign='center';ctx.textBaseline='top';
      ctx.fillStyle='#ffffff';ctx.fillText(text,W2/2,ry+10);
      if(sub){
        ctx.globalAlpha=.80;
        ctx.font=`300 13px ${FONT_BODY}`;ctx.fillStyle=hex;ctx.fillText(sub,W2/2,ry+10+fontSize+5);
      }
      const tex=new THREE.CanvasTexture(c);
      const sp=new THREE.Sprite(new THREE.SpriteMaterial({map:tex,depthTest:false,transparent:true}));
      const sc=size===3?14:size===2?10:7;
      sp.scale.set(sc,sc*H2/W2,1);return sp;
    };

    /* ── 地形ラベル（テキストのみ・光彩スタイル） ── */
    const makeTerrainLabel=(text,hexColor)=>{
      const c=document.createElement('canvas');c.width=256;c.height=56;
      const ctx=c.getContext('2d');
      const hex='#'+hexColor.toString(16).padStart(6,'0');
      ctx.textAlign='center';ctx.textBaseline='middle';
      // 影（奥行き感）
      ctx.font=`300 22px ${FONT_BOLD}`;
      ctx.globalAlpha=0.5;ctx.fillStyle='rgba(0,0,0,.7)';ctx.fillText(text,129,29);
      // 本文（細字・光彩）
      ctx.globalAlpha=1;
      ctx.shadowColor=hex;ctx.shadowBlur=10;
      ctx.fillStyle=hex;ctx.fillText(text,128,28);
      ctx.shadowBlur=0;
      const tex=new THREE.CanvasTexture(c);
      const sp=new THREE.Sprite(new THREE.SpriteMaterial({map:tex,depthTest:false,transparent:true}));
      sp.scale.set(18,18*56/256,1);return sp;
    };

    /* ── 城塞都市 ── */
    const flagMeshes=[];
    CITIES.forEach(city=>{
      const[cx,cz]=toXZ(city.lon,city.lat);
      const rawH=getH(cx,cz);
      if(rawH<-1.0)return; // 海中のみスキップ（平地OK）
      const cy=Math.max(.35,rawH); // 平地でも最低高さを確保
      const color=city.k===3?0xb08040:city.k>=0?KCOLOR[city.k]:0xd97706;
      const flag=buildPagoda(scene,cx,cy,cz,color,city.major,city.size||1);
      if(flag)flagMeshes.push({mesh:flag,phase:Math.random()*Math.PI*2});
      // 空中浮遊ラベル（makeSprite スタイル）
      const lbl=makeSprite(city.name,city.sub||'',color,city.size||1);
      const lblH=cy+(city.size===3?9:city.size===2?6.5:4.5);
      lbl.position.set(cx,lblH,cz);scene.add(lbl);
      // PointLightは主要都市のみ（パフォーマンス）
      if(city.major){const pl=new THREE.PointLight(color,2.5,22);pl.position.set(cx,cy+9,cz);scene.add(pl);}
      if(city.major){
        const wm2=new THREE.MeshLambertMaterial({color:0xc8aa78});
        const rm2=new THREE.MeshLambertMaterial({color:new THREE.Color(color).multiplyScalar(.72)});
        for(let h=0;h<48;h++){
          const ang=(h/48)*Math.PI*2+Math.random()*.2,rad=2.5+Math.random()*3.2;
          const hx=cx+Math.cos(ang)*rad,hz=cz+Math.sin(ang)*rad,hy=getH(hx,hz);if(hy<.2)continue;
          const ss=.7+Math.random()*.5,ph=(.28+Math.random()*.2)*ss;
          const b=M(new THREE.BoxGeometry(.45*ss,ph,.45*ss),wm2);b.position.set(hx,hy+ph/2,hz);scene.add(b);
          const r2=M(new THREE.ConeGeometry(.38*ss,.3,4),rm2);r2.rotation.y=Math.PI/4;r2.position.set(hx,hy+ph+.1,hz);scene.add(r2);
        }
      }
    });

    /* ── 領土名ラベル（makeKLabel スタイル：塗りのみ・globalAlpha 0.45） ── */
    const makeKLabel=(text,hexColor,alpha=0.45)=>{
      const n=text.length;
      // 文字数に応じてキャンバス幅・フォントサイズを調整
      const CW=n<=1?256:n<=2?390:n<=3?520:640;
      const FS=n<=1?220:n<=2?188:n<=3?152:120;
      const c=document.createElement('canvas');c.width=CW;c.height=256;
      const ctx=c.getContext('2d');
      const hex='#'+hexColor.toString(16).padStart(6,'0');
      ctx.font=`700 ${FS}px ${FONT_BOLD}`;ctx.textAlign='center';ctx.textBaseline='middle';
      ctx.globalAlpha=alpha;ctx.fillStyle=hex;ctx.fillText(text,CW/2,140);
      const tex=new THREE.CanvasTexture(c);
      const sp=new THREE.Sprite(new THREE.SpriteMaterial({map:tex,depthTest:false,transparent:true}));
      sp._cw=CW; return sp;
    };
    /* ── 220〜280年頃の東アジア諸国ラベル（考証済み） ── */
    const KINGDOMS_LABEL=[
      // ── 三国 ──
      {name:"魏",  lon:112.0,lat:36.5,color:0x2563eb,h:26},
      {name:"蜀",  lon:104.5,lat:31.5,color:0x16a34a,h:24},
      {name:"呉",  lon:117.0,lat:29.5,color:0xdc2626,h:24},
      // ── 日本（邪馬台国・倭国） ──
      {name:"倭",  lon:131.5,lat:33.5,color:0xe8a020,h:18},
      // ── 朝鮮半島（魏志東夷伝に記述あり） ──
      // 高句麗：37BCE〜668CE。244〜245年に魏将・毌丘倹が遠征。3世紀に満洲〜北朝鮮を支配。
      {name:"高句麗",lon:127.0,lat:41.5,color:0x8833bb,h:17,alpha:0.42},
      // 馬韓：3世紀の朝鮮西南部の連合体。魏志東夷伝「三韓伝」に詳述。百済の前身。
      {name:"馬韓", lon:126.4,lat:36.2,color:0xaa4433,h:13,alpha:0.38},
      // 辰韓：3世紀の朝鮮東南部の連合体。新羅の前身。
      {name:"辰韓", lon:129.0,lat:35.6,color:0x886633,h:12,alpha:0.36},
      // 弁韓：3世紀の南朝鮮。伽耶の前身。辰韓の南に隣接。
      {name:"弁韓", lon:128.2,lat:34.9,color:0x778833,h:11,alpha:0.33},
      // ── 北方遊牧民 ──
      // 鮮卑：後漢末〜魏晋。段部・慕容・拓跋など各部族に分立。魏の北辺を脅かす強大な騎馬民族。
      {name:"鮮卑", lon:113.0,lat:46.5,color:0x4499cc,h:20,alpha:0.40},
      // ── 東南アジア ──
      // 扶南：1〜6世紀。カンボジア・メコンデルタの大国。呉が243〜245年に使節を派遣（康泰・朱応の南海記録）。
      {name:"扶南", lon:104.0,lat:11.2,color:0x229966,h:16,alpha:0.40},
      // 林邑（チャンパ前身）：192年に交趾の官吏・区連が独立宣言。魏志にも記述あり。
      {name:"林邑", lon:108.5,lat:15.8,color:0x558822,h:13,alpha:0.36},
      // 驃国（Pyu）：ミャンマーのピュー族都市国家群。スリクシェートラなど。3世紀に実在。
      {name:"驃",   lon:95.5, lat:20.0,color:0x229977,h:13,alpha:0.36},
      // ── 西域・中央アジア ──
      // 貴霜（クシャーナ朝）：3世紀前半に衰退開始（ヴァースデーヴァ1世没〜225年頃）。東西交易の要。
      {name:"貴霜", lon:68.0, lat:34.5,color:0xcc7722,h:15,alpha:0.38},
      // ── ペルシャ ──
      // 薩珊朝（サーサーン朝）：224年建国（魏建国220年の僅か4年後！）。安息（パルティア）を滅ぼす。
      {name:"薩珊朝",lon:52.0,lat:32.0,color:0xcc3322,h:15,alpha:0.38},
      // ── 北方・西方拡張 ──
      {name:"丁零",lon:105.0,lat:58.0,color:0x4499bb,h:14,alpha:0.38},
      {name:"アラン",lon:50.0,lat:48.0,color:0xaa7733,h:13,alpha:0.36},
      {name:"ゴート族",lon:33.0,lat:50.0,color:0x997755,h:14,alpha:0.36},
      {name:"アイヌ",lon:143.0,lat:44.0,color:0x2a7a6a,h:13,alpha:0.36},
    ];
    KINGDOMS_LABEL.forEach(kl=>{
      const[kx,kz]=toXZ(kl.lon,kl.lat);
      const sp=makeKLabel(kl.name,kl.color,kl.alpha||0.45);
      const aspect=(sp._cw||256)/256;
      sp.scale.set(kl.h*aspect,kl.h,1);
      sp.position.set(kx,kl.h*1.2,kz);scene.add(sp);
    });

    /* ── 河川名ラベル（細字・半透明） ── */
    const makeSmallLabel=(text,hexColor)=>{
      const c=document.createElement('canvas');c.width=256;c.height=64;
      const ctx=c.getContext('2d');
      ctx.font=`300 17px ${FONT_BODY}`;ctx.textAlign='center';ctx.textBaseline='middle';
      ctx.strokeStyle='rgba(0,0,0,.4)';ctx.lineWidth=2;ctx.strokeText(text,128,32);
      ctx.globalAlpha=.6;ctx.fillStyle=hexColor;ctx.fillText(text,128,32);
      const tex=new THREE.CanvasTexture(c);
      const sp=new THREE.Sprite(new THREE.SpriteMaterial({map:tex,depthTest:false,transparent:true,opacity:.75}));
      sp.scale.set(12,3,1);return sp;
    };
    const[rx1,rz1]=toXZ(114,30.0);const riverH1=getH(rx1,rz1);
    const rl1=makeSmallLabel('長　江','#5bb8e8');rl1.position.set(rx1,riverH1+4,rz1);scene.add(rl1);
    const[rx2,rz2]=toXZ(111,36.2);const riverH2=getH(rx2,rz2);
    const rl2=makeSmallLabel('黄　河','#c8a030');rl2.position.set(rx2,riverH2+4,rz2);scene.add(rl2);
    const[rx3,rz3]=toXZ(109.5,32.5);const riverH3=getH(rx3,rz3);
    const rl3=makeSmallLabel('漢　水','#4a9fc0');rl3.position.set(rx3,riverH3+3,rz3);scene.add(rl3);
    const[rx4,rz4]=toXZ(112.8,34.65);const riverH4=getH(rx4,rz4);
    const rl4=makeSmallLabel('洛　河','#6a9acc');rl4.position.set(rx4,riverH4+3,rz4);scene.add(rl4);

    /* ── 古戦場マーカー ── */
    const BATTLEFIELDS=[
      {name:"赤壁の戦い",lon:113.9,lat:29.7,desc:"208年 – 曹操vs呉蜀連合"},
      {name:"官渡の戦い",lon:114.0,lat:34.8,desc:"200年 – 曹操vs袁紹"},
      {name:"夷陵の戦い",lon:111.0,lat:30.8,desc:"221年 – 劉備vs孫権"},
      {name:"街亭の戦い",lon:105.8,lat:34.4,desc:"228年 – 魏vs蜀（馬謖敗走）"},
    ];
    const bfRingMat=new THREE.MeshBasicMaterial({color:0xff3300,side:THREE.DoubleSide,transparent:true,opacity:.55});
    const bfParticles=[];
    const bfSoldiers=[];
    BATTLEFIELDS.forEach(bf=>{
      const[bx,bz]=toXZ(bf.lon,bf.lat),by=getH(bx,bz);if(by<.1)return;
      // 赤い地面リング
      const ring=M(new THREE.RingGeometry(3,5.5,32),bfRingMat.clone());ring.rotation.x=-Math.PI/2;ring.position.set(bx,by+.12,bz);scene.add(ring);
      // 煙・炎パーティクル（多め）
      const fpts=[];for(let i=0;i<120;i++){const a=Math.random()*Math.PI*2,r=Math.random()*5;fpts.push(bx+Math.cos(a)*r,by+Math.random()*4.5,bz+Math.sin(a)*r);}
      const fgeo=new THREE.BufferGeometry();fgeo.setAttribute('position',new THREE.Float32BufferAttribute(fpts,3));
      const fmesh=new THREE.Points(fgeo,new THREE.PointsMaterial({color:0xff6600,size:.45,transparent:true,opacity:.75}));
      scene.add(fmesh);bfParticles.push({mesh:fmesh,ox:bx,oy:by,oz:bz});
      // 煙
      const smkPts=[];for(let i=0;i<60;i++){const a=Math.random()*Math.PI*2,r=Math.random()*4;smkPts.push(bx+Math.cos(a)*r,by+2+Math.random()*5,bz+Math.sin(a)*r);}
      const smkGeo=new THREE.BufferGeometry();smkGeo.setAttribute('position',new THREE.Float32BufferAttribute(smkPts,3));
      const smkMesh=new THREE.Points(smkGeo,new THREE.PointsMaterial({color:0x666666,size:.6,transparent:true,opacity:.35}));
      scene.add(smkMesh);bfParticles.push({mesh:smkMesh,ox:bx,oy:by+2,oz:bz,slow:true});
      // ── 戦闘兵士（2軍が向かい合って乱戦）──
      const TEAM_A_COLOR=0x2563eb, TEAM_B_COLOR=0xdc2626;
      const soldierMatsA={am:new THREE.MeshLambertMaterial({color:TEAM_A_COLOR}),sm3:new THREE.MeshLambertMaterial({color:0xd4a870}),hm3:new THREE.MeshLambertMaterial({color:0x1a3a7a})};
      const soldierMatsB={am:new THREE.MeshLambertMaterial({color:TEAM_B_COLOR}),sm3:new THREE.MeshLambertMaterial({color:0xd4a870}),hm3:new THREE.MeshLambertMaterial({color:0x8a1a1a})};
      const makeBFSoldier=(mats,side)=>{
        const sg=new THREE.Group();
        const torso=M(new THREE.BoxGeometry(.22,.30,.16),mats.am);torso.position.y=.38;sg.add(torso);
        const head=M(new THREE.SphereGeometry(.09,6,6),mats.sm3);head.position.y=.72;sg.add(head);
        const helm=M(new THREE.CylinderGeometry(.08,.11,.10,8),mats.hm3);helm.position.y=.80;sg.add(helm);
        const swd=M(new THREE.BoxGeometry(.03,.38,.03),new THREE.MeshLambertMaterial({color:0xcccccc}));swd.position.set(side*.17,.55,.0);swd.rotation.z=side*(.3+Math.random()*.4);sg.add(swd);
        const Ll2=new THREE.Group();Ll2.position.set(.07,.22,0);const ll2=M(new THREE.CylinderGeometry(.05,.045,.30,5),mats.am);ll2.position.y=-.15;Ll2.add(ll2);sg.add(Ll2);
        const Rl2=new THREE.Group();Rl2.position.set(-.07,.22,0);const rl2=M(new THREE.CylinderGeometry(.05,.045,.30,5),mats.am);rl2.position.y=-.15;Rl2.add(rl2);sg.add(Rl2);
        return{g:sg,Ll:Ll2,Rl:Rl2,swd,phase:Math.random()*Math.PI*2};
      };
      // 各軍6体ずつ乱戦配置
      for(let i=0;i<6;i++){
        const angle=Math.random()*Math.PI*2,dist=1.5+Math.random()*3;
        // 軍A（左寄り）
        const ax=bx+Math.cos(angle)*dist-2,az=bz+Math.sin(angle)*dist;
        const ay=Math.max(by,getH(ax,az));
        const sA=makeBFSoldier(soldierMatsA,1);
        sA.g.position.set(ax,ay,az);sA.g.rotation.y=Math.random()*Math.PI*2;sA.g.scale.setScalar(.85);
        scene.add(sA.g);bfSoldiers.push({...sA,cx:ax,cy:ay,cz:az,team:0,time:Math.random()*100});
        // 軍B（右寄り）
        const bxx=bx+Math.cos(angle+Math.PI)*dist+2,bzz=bz+Math.sin(angle+Math.PI)*dist;
        const byy=Math.max(by,getH(bxx,bzz));
        const sB=makeBFSoldier(soldierMatsB,-1);
        sB.g.position.set(bxx,byy,bzz);sB.g.rotation.y=Math.random()*Math.PI*2;sB.g.scale.setScalar(.85);
        scene.add(sB.g);bfSoldiers.push({...sB,cx:bxx,cy:byy,cz:bzz,team:1,time:Math.random()*100});
      }
      // hitbox
      const hb2=M(new THREE.SphereGeometry(6,6,4),new THREE.MeshBasicMaterial({visible:false}));
      hb2.position.set(bx,by+2,bz);hb2.userData.city={name:bf.name,k:-2,desc:bf.desc};scene.add(hb2);
      pendingBFHitboxes.push(hb2);
    });

    /* ── 黄巾の乱ストーリーノード ── */
    const storyRings=[];
    const pendingStoryHitboxes=[];
    STORY_NODES.forEach((sn,si)=>{
      const[sx2,sz2]=toXZ(sn.lon,sn.lat);const sy2=getH(sx2,sz2);if(sy2<.05)return;
      // パルスリング（内）
      const ring=M(new THREE.RingGeometry(3.5,6.5,32),
        new THREE.MeshBasicMaterial({color:sn.color,side:THREE.DoubleSide,transparent:true,opacity:.5}));
      ring.rotation.x=-Math.PI/2;ring.position.set(sx2,sy2+.18,sz2);scene.add(ring);
      storyRings.push({mesh:ring,phase:si*Math.PI*.4,baseOp:.45});
      // パルスリング（外）
      const ring2=M(new THREE.RingGeometry(7,8.5,32),
        new THREE.MeshBasicMaterial({color:sn.color,side:THREE.DoubleSide,transparent:true,opacity:.15}));
      ring2.rotation.x=-Math.PI/2;ring2.position.set(sx2,sy2+.10,sz2);scene.add(ring2);
      storyRings.push({mesh:ring2,phase:si*Math.PI*.4+Math.PI,baseOp:.14});
      // 光柱
      const pillar=M(new THREE.CylinderGeometry(.18,2.0,16,8),
        new THREE.MeshLambertMaterial({color:sn.color,transparent:true,opacity:.08}));
      pillar.position.set(sx2,sy2+8,sz2);scene.add(pillar);
      // ラベル
      const lbl=makeSprite(sn.icon+' '+sn.title,sn.subtitle,sn.color,2);
      lbl.position.set(sx2,sy2+17,sz2);scene.add(lbl);
      // hitbox
      const hb=M(new THREE.SphereGeometry(6,6,4),new THREE.MeshBasicMaterial({visible:false}));
      hb.position.set(sx2,sy2+3,sz2);
      hb.userData.type='story';hb.userData.storyNode=sn;
      scene.add(hb);pendingStoryHitboxes.push(hb);
    });

    /* ── 樹木（InstancedMesh） ── */
    const PINE=350,LEAF=180;
    const pC=new THREE.InstancedMesh(new THREE.ConeGeometry(.55,1.6,7),new THREE.MeshLambertMaterial({color:0x1a4a1e}),PINE);
    const pC2=new THREE.InstancedMesh(new THREE.ConeGeometry(.38,1.1,7),new THREE.MeshLambertMaterial({color:0x1a4a1e}),PINE);
    const pT=new THREE.InstancedMesh(new THREE.CylinderGeometry(.1,.13,.65,6),new THREE.MeshLambertMaterial({color:0x3d2010}),PINE);
    const lS=new THREE.InstancedMesh(new THREE.SphereGeometry(.55,6,5),new THREE.MeshLambertMaterial({color:0x2d6b1e}),LEAF);
    const lT=new THREE.InstancedMesh(new THREE.CylinderGeometry(.1,.13,.65,6),new THREE.MeshLambertMaterial({color:0x3d2010}),LEAF);
    [pC,pC2,pT,lS,lT].forEach(m=>{m.castShadow=true;scene.add(m);});
    const dummy=new THREE.Object3D();let pi=0,li=0;
    [{lon:[102,109],lat:[28,33],n:220,t:'p'},{lon:[108,119],lat:[31,36],n:160,t:'l'},{lon:[108,122],lat:[36,41],n:130,t:'p'},{lon:[116,124],lat:[28,33],n:110,t:'l'},{lon:[100,108],lat:[22,28],n:65,t:'l'},{lon:[125,131],lat:[34,43],n:90,t:'p'}].forEach(r=>{
      for(let i=0;i<r.n;i++){
        const lon=r.lon[0]+Math.random()*(r.lon[1]-r.lon[0]),lat=r.lat[0]+Math.random()*(r.lat[1]-r.lat[0]);
        const[tx,tz]=toXZ(lon,lat),ty=getH(tx,tz);
        if(ty<.5||ty>5.5)continue;
        // 四川盆地の低地は木を間引く（水田・農地エリア）
        if(lon>102&&lon<108&&lat>28.5&&lat<32&&ty<1.8&&Math.random()<.85)continue;
        // 江南（呉）低地も少し間引く
        if(lon>115&&lon<122&&lat>28&&lat<33&&ty<1.5&&Math.random()<.5)continue;
        if(CITIES.some(c=>{const[cx,cz]=toXZ(c.lon,c.lat);return Math.hypot(tx-cx,tz-cz)<3;}))continue;
        const s=.85+Math.random()*.75;
        if(r.t==='p'&&pi<PINE){
          dummy.position.set(tx,ty+.85*s,tz);dummy.scale.setScalar(s);dummy.rotation.y=Math.random()*6;dummy.updateMatrix();pC.setMatrixAt(pi,dummy.matrix);
          dummy.position.y=ty+2.1*s;dummy.scale.setScalar(s*.7);dummy.updateMatrix();pC2.setMatrixAt(pi,dummy.matrix);
          dummy.position.y=ty+.3*s;dummy.scale.setScalar(s);dummy.updateMatrix();pT.setMatrixAt(pi,dummy.matrix);pi++;
        }else if(r.t==='l'&&li<LEAF){
          dummy.position.set(tx,ty+1.05*s,tz);dummy.scale.setScalar(s);dummy.rotation.y=Math.random()*6;dummy.updateMatrix();lS.setMatrixAt(li,dummy.matrix);
          dummy.position.y=ty+.3*s;dummy.scale.setScalar(s);dummy.updateMatrix();lT.setMatrixAt(li,dummy.matrix);li++;
        }
      }
    });
    pC.count=pi;pC2.count=pi;pT.count=pi;lS.count=li;lT.count=li;
    [pC,pC2,pT,lS,lT].forEach(m=>m.instanceMatrix.needsUpdate=true);

    /* ── 水田・農地（縞テクスチャ版） ── */
    // テクスチャ生成
    const makeFarmTex=(type)=>{
      const cv=document.createElement('canvas');cv.width=64;cv.height=64;
      const cx2=cv.getContext('2d');
      if(type==='rice'){
        cx2.fillStyle='#2a5030';cx2.fillRect(0,0,64,64);
        for(let y=0;y<64;y+=9){
          cx2.fillStyle='#3a7838';cx2.fillRect(0,y,64,5); // 稲列（緑）
          cx2.fillStyle='#284858';cx2.fillRect(0,y+5,64,4); // 水面（青緑）
        }
      }else if(type==='rice_dry'){
        cx2.fillStyle='#6a5020';cx2.fillRect(0,0,64,64);
        for(let y=0;y<64;y+=8){
          cx2.fillStyle='#9a8030';cx2.fillRect(0,y,64,5); // 収穫後の稲列
          cx2.fillStyle='#503a18';cx2.fillRect(0,y+5,64,3);
        }
      }else{ // wheat
        cx2.fillStyle='#7a6018';cx2.fillRect(0,0,64,64);
        for(let y=0;y<64;y+=7){
          cx2.fillStyle='#c8a028';cx2.fillRect(0,y,64,4); // 麦列（金色）
          cx2.fillStyle='#8a7020';cx2.fillRect(0,y+4,64,3);
        }
      }
      const t=new THREE.CanvasTexture(cv);
      t.wrapS=t.wrapT=THREE.RepeatWrapping;t.repeat.set(2,2);
      return t;
    };
    const farmMats={
      rice:    new THREE.MeshLambertMaterial({map:makeFarmTex('rice'),transparent:true,opacity:.88}),
      rice_dry:new THREE.MeshLambertMaterial({map:makeFarmTex('rice_dry')}),
      wheat:   new THREE.MeshLambertMaterial({map:makeFarmTex('wheat')}),
    };
    const FARM_REGIONS=[
      {lo0:103.0,lo1:106.5,la0:29.5,la1:32.0,n:50,type:'rice'},
      {lo0:110.5,lo1:118.0,la0:28.5,la1:32.0,n:25,type:'rice'},
      {lo0:109.5,lo1:115.0,la0:30.0,la1:33.0,n:15,type:'rice'},
      {lo0:109.0,lo1:116.0,la0:33.5,la1:36.5,n:20,type:'wheat'},
      {lo0:103.0,lo1:109.0,la0:22.0,la1:26.0,n:12,type:'rice'},
    ];
    const placedPaddies=[];
    FARM_REGIONS.forEach(({lo0,lo1,la0,la1,n,type})=>{
      for(let ri=0;ri<n;ri++){
        const rlon=lo0+Math.random()*(lo1-lo0);
        const rlat=la0+Math.random()*(la1-la0);
        const[bx,bz]=toXZ(rlon,rlat);
        const by=getH(bx,bz);
        if(by<.05||by>2.2)continue;
        if(placedPaddies.some(([px,pz])=>Math.hypot(bx-px,bz-pz)<5.5))continue;
        placedPaddies.push([bx,bz]);
        // クラスター（2〜4枚・縦横整列）
        const cN=2+Math.floor(Math.random()*3);
        const cols=cN>2?2:1,rows=Math.ceil(cN/cols);
        for(let ci=0;ci<cN;ci++){
          const fw=2.2+Math.random()*1.2, fd=1.6+Math.random()*.8;
          const fx=bx+(ci%cols-(cols-1)/2)*(fw+.2);
          const fz=bz+(Math.floor(ci/cols)-(rows-1)/2)*(fd+.2);
          const fy=getH(fx,fz);if(fy<.05)continue;
          const mat=type==='wheat'?farmMats.wheat:Math.random()<.35?farmMats.rice_dry:farmMats.rice;
          const plane=M(new THREE.PlaneGeometry(fw,fd).rotateX(-Math.PI/2),mat);
          plane.position.set(fx,fy+.06,fz);scene.add(plane);
        }
      }
    });

    /* ── プレイヤー（馬車） ── */
    const[sx,sz]=toXZ(104.1,30.7);const sy=Math.max(0.3,getH(sx,sz)); // 成都スタート
    const{group:char,parts}=buildPanda();
    char.scale.setScalar(0.60);
    char.position.set(sx,sy,sz);char.castShadow=true;scene.add(char);
    const shadow=M(new THREE.CircleGeometry(2.0,16).rotateX(-Math.PI/2),new THREE.MeshBasicMaterial({color:0,transparent:true,opacity:.28}));
    scene.add(shadow);

    /* ── 農民NPC ── */
    const farmerData=[];
    const tribalWarriorData=[];
    const fBodyMat=new THREE.MeshLambertMaterial({color:0x7a5c2a});
    const fHeadMat=new THREE.MeshLambertMaterial({color:0xc8a070});
    const fHatMat=new THREE.MeshLambertMaterial({color:0x4a3010});
    const FARMER_REGIONS=[
      {lon:[108,115],lat:[33,36]},{lon:[110,117],lat:[30,33]},
      {lon:[103,108],lat:[29,32]},{lon:[115,120],lat:[31,34]},
      {lon:[108,112],lat:[27,30]},
    ];
    for(let fi=0;fi<25;fi++){
      const reg=FARMER_REGIONS[fi%FARMER_REGIONS.length];
      const flon=reg.lon[0]+Math.random()*(reg.lon[1]-reg.lon[0]);
      const flat=reg.lat[0]+Math.random()*(reg.lat[1]-reg.lat[0]);
      const[fx,fz]=toXZ(flon,flat);const fy=getH(fx,fz);if(fy<.3||fy>4)continue;
      const fg=new THREE.Group();
      const body=M(new THREE.BoxGeometry(.18,.26,.14),fBodyMat);body.position.y=.32;fg.add(body);
      const head=M(new THREE.SphereGeometry(.09,6,6),fHeadMat);head.position.y=.63;fg.add(head);
      const hat=M(new THREE.ConeGeometry(.13,.09,6),fHatMat);hat.position.y=.74;fg.add(hat);
      const ll=new THREE.Group();ll.position.set(.05,.18,0);
      M(new THREE.CylinderGeometry(.038,.038,.24,4),fBodyMat).position.y=-.12;ll.add(ll.children[0]||M(new THREE.CylinderGeometry(.038,.038,.24,4),fBodyMat));
      fg.add(ll);
      const rl=new THREE.Group();rl.position.set(-.05,.18,0);
      const rleg=M(new THREE.CylinderGeometry(.038,.038,.24,4),fBodyMat);rleg.position.y=-.12;rl.add(rleg);fg.add(rl);
      fg.position.set(fx,fy,fz);scene.add(fg);
      const spd=0.05+Math.random()*0.04;
      farmerData.push({g:fg,ll,rl,x:fx,z:fz,tx:fx+(Math.random()-.5)*25,tz:fz+(Math.random()-.5)*25,spd,phase:Math.random()*Math.PI*2});
    }

    /* ── 遊牧民族キャンプ ── */
    TRIBES.forEach(tr=>{
      const[tx2,tz2]=toXZ(tr.lon,tr.lat);const ty2=getH(tx2,tz2);if(ty2<.05)return;
      const tcol=tr.color;
      const tm=new THREE.MeshLambertMaterial({color:tcol});
      const tgm=new THREE.MeshLambertMaterial({color:new THREE.Color(tcol).multiplyScalar(.7)});
      // ゲル（テント）複数
      for(let i=0;i<5+Math.floor(Math.random()*4);i++){
        const ox=(Math.random()-.5)*12,oz=(Math.random()-.5)*12;
        const[gx,gz]=[tx2+ox,tz2+oz];const gy=getH(gx,gz);if(gy<.05)continue;
        const base=M(new THREE.CylinderGeometry(.7,.85,.55,8),tm);base.position.set(gx,gy+.28,gz);scene.add(base);
        const dome=M(new THREE.SphereGeometry(.72,8,6,0,Math.PI*2,0,Math.PI/2),tgm);dome.position.set(gx,gy+.52,gz);scene.add(dome);
        const pole=M(new THREE.CylinderGeometry(.04,.04,.35,4),new THREE.MeshLambertMaterial({color:0x5a3810}));pole.position.set(gx,gy+1.1,gz);scene.add(pole);
      }
      // 焚き火
      const fpts2=[];for(let i=0;i<30;i++){const a=Math.random()*Math.PI*2,r=Math.random();fpts2.push(tx2+Math.cos(a)*r,ty2+Math.random()*1.5,tz2+Math.sin(a)*r);}
      const fg2=new THREE.BufferGeometry();fg2.setAttribute('position',new THREE.Float32BufferAttribute(fpts2,3));
      scene.add(new THREE.Points(fg2,new THREE.PointsMaterial({color:0xff8820,size:.25,transparent:true,opacity:.8})));
      // 部族ライトは省略（パフォーマンス）
      // ラベル
      const tLbl=makeSprite(tr.name,tr.sub,tcol,1);
      tLbl.position.set(tx2,ty2+6,tz2);scene.add(tLbl);
      // hitbox（クリック可）
      const thb=M(new THREE.SphereGeometry(5,5,4),new THREE.MeshBasicMaterial({visible:false}));
      thb.position.set(tx2,ty2+2,tz2);
      thb.userData.city={name:tr.name,sub:tr.sub,k:5,modern:tr.modern,desc:tr.desc};
      scene.add(thb);pendingTribeHitboxes.push(thb);

      // ── 民族戦士（3〜4体・周辺を歩き回る） ──
      const wStyle=tr.name==='ゴート族'?'germanic':
                   (tr.name==='南蛮'||tr.name==='山越'||tr.name==='アイヌ')?'tribal':'steppe';
      const nW=3+Math.floor(Math.random()*2);
      for(let wi=0;wi<nW;wi++){
        const ang=Math.random()*Math.PI*2,dist=4+Math.random()*5;
        const wx=tx2+Math.cos(ang)*dist,wz=tz2+Math.sin(ang)*dist;
        const wy=Math.max(ty2,getH(wx,wz));
        const{group:wg,Ll:wLl,Rl:wRl}=buildTribalWarrior(tcol,wStyle);
        wg.scale.setScalar(.48);wg.position.set(wx,wy,wz);
        wg.rotation.y=Math.random()*Math.PI*2;scene.add(wg);
        tribalWarriorData.push({g:wg,Ll:wLl,Rl:wRl,
          x:wx,z:wz,cx:tx2,cz:tz2,
          tx:wx+(Math.random()-.5)*18,tz:wz+(Math.random()-.5)*18,
          spd:.025+Math.random()*.02,phase:Math.random()*Math.PI*2});
      }
    });

    /* ── シルクロード都市（キャラバンサライ） ── */
    SILK_ROAD_CITIES.forEach(sr=>{
      const[sx2,sz2]=toXZ(sr.lon,sr.lat);const sy2=getH(sx2,sz2);
      const gy=Math.max(0,sy2);
      buildCaravanserai(scene,sx2,gy,sz2);
      // ラベル（砂金色）
      const lbl=makeSprite(sr.name,sr.sub,0xd4aa22,2);
      lbl.position.set(sx2,gy+8,sz2);scene.add(lbl);
      // 光
      // シルクロードライトは省略（パフォーマンス）
      // hitbox（大きめ）
      const hb=M(new THREE.SphereGeometry(7,6,4),new THREE.MeshBasicMaterial({visible:false}));
      hb.position.set(sx2,gy+3,sz2);hb.userData.city={name:sr.name,sub:sr.sub,k:6,modern:sr.modern,desc:sr.desc};
      scene.add(hb);pendingSilkHitboxes.push(hb);
    });

    /* ── ソグド商人NPC（シルクロード都市周辺を行商） ── */
    const sogdianMerchantData=[];
    // 粟特（サマルカンド）・敦煌・哈密の3都市に1〜2人ずつ配置
    const SOGD_POSTS=SILK_ROAD_CITIES.filter(sr=>['粟特','敦煌','哈密'].includes(sr.name));
    SOGD_POSTS.forEach(sr=>{
      const[smx,smz]=toXZ(sr.lon,sr.lat);const smy=Math.max(0,getH(smx,smz));
      const n=sr.name==='粟特'?2:1;
      for(let mi=0;mi<n;mi++){
        const ang=Math.random()*Math.PI*2,dist=5+Math.random()*4;
        const mx2=smx+Math.cos(ang)*dist,mz2=smz+Math.sin(ang)*dist;
        const{group:mg,Ll:mLl,Rl:mRl}=buildSogdianMerchant();
        mg.scale.setScalar(.52);mg.position.set(mx2,Math.max(smy,getH(mx2,mz2)),mz2);
        mg.rotation.y=Math.random()*Math.PI*2;scene.add(mg);
        // 頭上ラベル
        const mlbl=makeSprite('粟特商人','ソグド人',0xd4aa22,0.7);
        mlbl.position.set(mx2,Math.max(smy,getH(mx2,mz2))+2.2,mz2);scene.add(mlbl);
        sogdianMerchantData.push({g:mg,lbl:mlbl,Ll:mLl,Rl:mRl,
          x:mx2,z:mz2,cx:smx,cz:smz,
          tx:mx2+(Math.random()-.5)*14,tz:mz2+(Math.random()-.5)*14,
          spd:.018+Math.random()*.01,phase:Math.random()*Math.PI*2});
      }
    });

    /* ── 地形・自然地物ヒットボックス ── */
    const pendingTerrainHitboxes=[];
    TERRAIN_FEATURES.forEach(tf=>{
      const[tx3,tz3]=toXZ(tf.lon,tf.lat);
      const ty3=Math.max(0,getH(tx3,tz3));
      // 地形ラベル（半透明・小さめ）
      const lbl=makeTerrainLabel(tf.name,0x88ccff);
      lbl.position.set(tx3,ty3+10,tz3);scene.add(lbl);
      // 大きいhitbox（地形は広い）
      const hb=M(new THREE.SphereGeometry(12,6,4),new THREE.MeshBasicMaterial({visible:false}));
      hb.position.set(tx3,ty3+4,tz3);
      hb.userData.city={name:tf.name,sub:tf.sub,k:7,modern:tf.modern,desc:tf.desc};
      scene.add(hb);pendingTerrainHitboxes.push(hb);
    });

    /* ── インド都市（ストゥーパ） ── */
    const pendingIndiaHitboxes=[];
    INDIA_CITIES.forEach(ic=>{
      const[ix,iz]=toXZ(ic.lon,ic.lat);const iy=Math.max(0,getH(ix,iz));
      const flag=buildStupa(scene,ix,iy,iz,0xe07820);
      if(flag)flagMeshes.push({mesh:flag,phase:Math.random()*Math.PI*2});
      const lbl=makeSprite(ic.name,ic.sub,0xe07820,2);lbl.position.set(ix,iy+9,iz);scene.add(lbl);
      // インドライトは省略（パフォーマンス）
      const hb=M(new THREE.SphereGeometry(7,6,4),new THREE.MeshBasicMaterial({visible:false}));
      hb.position.set(ix,iy+3,iz);hb.userData.city={name:ic.name,sub:ic.sub,k:8,modern:ic.modern,desc:ic.desc};
      scene.add(hb);pendingIndiaHitboxes.push(hb);
    });
    /* ── 東南アジア都市（ストゥーパ） ── */
    const pendingSEAsiaHitboxes=[];
    SEASIA_CITIES.forEach(sc2=>{
      const[sx2,sz2]=toXZ(sc2.lon,sc2.lat);const sy2=Math.max(0,getH(sx2,sz2));
      const flag=buildStupa(scene,sx2,sy2,sz2,0x20b090);
      if(flag)flagMeshes.push({mesh:flag,phase:Math.random()*Math.PI*2});
      const lbl=makeSprite(sc2.name,sc2.sub,0x20b090,2);lbl.position.set(sx2,sy2+9,sz2);scene.add(lbl);
      // 東南アジアライトは省略（パフォーマンス）
      const hb=M(new THREE.SphereGeometry(7,6,4),new THREE.MeshBasicMaterial({visible:false}));
      hb.position.set(sx2,sy2+3,sz2);hb.userData.city={name:sc2.name,sub:sc2.sub,k:9,modern:sc2.modern,desc:sc2.desc};
      scene.add(hb);pendingSEAsiaHitboxes.push(hb);
    });

    /* ── 武将名ラベル（案B：国色◆バッジ＋テキスト・中央揃え） ── */
    const makeGeneralLabel=(text,hexColor)=>{
      const c=document.createElement('canvas');c.width=180;c.height=40;
      const ctx=c.getContext('2d');
      const hex='#'+hexColor.toString(16).padStart(6,'0');
      ctx.font=`500 17px ${FONT_BOLD}`;
      const tw=ctx.measureText(text).width;
      const total=14+tw; // ◆幅 + テキスト幅
      const sx=(180-total)/2; // 全体を中央揃えにするオフセット
      // ◆
      ctx.save();ctx.translate(sx+7,20);ctx.rotate(Math.PI/4);
      ctx.globalAlpha=.88;ctx.fillStyle=hex;ctx.fillRect(-6,-6,12,12);
      ctx.restore();
      // テキスト
      ctx.globalAlpha=.80;ctx.textAlign='left';ctx.textBaseline='middle';
      ctx.fillStyle='#f0e8d0';ctx.fillText(text,sx+16,21);
      const tex=new THREE.CanvasTexture(c);
      const sp=new THREE.Sprite(new THREE.SpriteMaterial({map:tex,depthTest:false,transparent:true}));
      sp.scale.set(7.5,7.5*40/180,1);return sp;
    };

    /* ── 武将キャラクター ── */
    const generalHitboxes=[];
    GENERALS.forEach((gen,gi)=>{
      const[gx,gz]=toXZ(gen.lon,gen.lat);const gy=getH(gx,gz);if(gy<.1)return;
      const color=gen.k===0?KCOLOR[0]:gen.k===1?KCOLOR[1]:KCOLOR[2];
      // 城壁の外側（城門付近）に配置。城壁は最大W=4.8なので7ユニット外
      const citySize=CITIES.find(c=>Math.abs(c.lon-gen.lon)<0.5&&Math.abs(c.lat-gen.lat)<0.5)?.size||2;
      const wallEdge=(citySize===3?5.2:citySize===2?4.2:3.2)+1.0;
      const angle=(gi/GENERALS.length)*Math.PI*2+0.3; // 各武将を城の異なる角度に
      const px=gx+Math.cos(angle)*wallEdge,pz=gz+Math.sin(angle)*wallEdge;
      const py=Math.max(gy,getH(px,pz));
      // キャラクター本体
      const{group:gc}=buildGeneral(gen);
      gc.scale.setScalar(0.75);gc.position.set(px,py,pz);
      gc.castShadow=true;scene.add(gc);
      // 発光テキストラベル（キャラクターの頭すぐ上）
      const lbl=makeGeneralLabel(gen.name,color);
      lbl.position.set(px,py+1.6,pz);scene.add(lbl); // キャラ頭上すぐ
      // 淡いオーラ光
      // 武将オーラライトは省略（パフォーマンス）
      // hitbox
      const hb=M(new THREE.SphereGeometry(5.5,6,4),new THREE.MeshBasicMaterial({visible:false}));
      hb.position.set(px,py+2,pz);hb.userData.type='general';hb.userData.general=gen;
      scene.add(hb);generalHitboxes.push(hb);
      genPosRef.current.push({gen,px,pz});
    });

    /* ── 兵士NPC（主要都市・古戦場周辺に巡回） ── */
    const soldierData=[];
    const SOLDIER_POSTS=CITIES.filter(c=>c.size>=2||c.major).slice(0,14).concat(
      [{lon:113.9,lat:29.7,k:2},{lon:114.0,lat:34.8,k:0},{lon:111.0,lat:30.8,k:2},{lon:105.8,lat:34.4,k:1}]
    );
    SOLDIER_POSTS.forEach(post=>{
      const[px,pz]=toXZ(post.lon,post.lat);const py=getH(px,pz);if(py<.2)return;
      const kc=post.k>=0&&post.k<=2?KCOLOR[post.k]:0x888888;
      const am=new THREE.MeshLambertMaterial({color:kc});
      const hm=new THREE.MeshLambertMaterial({color:new THREE.Color(kc).multiplyScalar(.6)});
      const sm=new THREE.MeshLambertMaterial({color:0xd4a870});
      const nSol=2+Math.floor(Math.random()*3);
      for(let si=0;si<nSol;si++){
        const angle0=((si/nSol)*Math.PI*2)+Math.random()*.5;
        const radius=3.5+Math.random()*2.5;
        const sg=new THREE.Group();
        const torso=M(new THREE.BoxGeometry(.22,.30,.16),am);torso.position.y=.38;sg.add(torso);
        const head=M(new THREE.SphereGeometry(.10,6,6),sm);head.position.y=.72;sg.add(head);
        const helm=M(new THREE.CylinderGeometry(.09,.12,.12,8),hm);helm.position.y=.82;sg.add(helm);
        const helmTop=M(new THREE.ConeGeometry(.045,.14,6),hm);helmTop.position.y=.96;sg.add(helmTop);
        const shield=M(new THREE.BoxGeometry(.2,.28,.04),new THREE.MeshLambertMaterial({color:new THREE.Color(kc).multiplyScalar(.5)}));shield.position.set(.16,.4,.1);sg.add(shield);
        const spear=M(new THREE.CylinderGeometry(.013,.013,.7,4),new THREE.MeshLambertMaterial({color:0x7a4820}));spear.position.set(-.14,.38,.06);sg.add(spear);
        const tip=M(new THREE.ConeGeometry(.03,.08,4),new THREE.MeshLambertMaterial({color:0xbbbbbb}));tip.position.set(-.14,.76,.06);sg.add(tip);
        const ll=new THREE.Group();ll.position.set(.06,.17,0);const lleg=M(new THREE.CylinderGeometry(.05,.044,.3,5),am);lleg.position.y=-.15;ll.add(lleg);sg.add(ll);
        const rl=new THREE.Group();rl.position.set(-.06,.17,0);const rleg=M(new THREE.CylinderGeometry(.05,.044,.3,5),am);rleg.position.y=-.15;rl.add(rleg);sg.add(rl);
        sg.scale.setScalar(.75);
        sg.position.set(px+Math.cos(angle0)*radius,py,pz+Math.sin(angle0)*radius);
        scene.add(sg);
        soldierData.push({g:sg,ll,rl,cx:px,cz:pz,radius,angle:angle0,spd:.008+Math.random()*.006,phase:Math.random()*Math.PI*2});
      }
    });

    // ラクダ参照（animate()より前にletで宣言してTDZを回避）
    let camelGroupRef2=null,camelLegsRef2=[],camelDataRef2={following:false,x:0,z:0};
    // 金色の竹・金印（TDZ回避）
    let bambooDataRef2={eaten:false,x:0,z:0,mesh:null,particles:null,light:null,label:null,baseY:0};
    let goldSealDataRef2={taken:false,x:0,z:0,meshes:[],light:null,label:null};
    let himikoWX=0,himikoWZ=0;

    const P={x:sx,y:sy,z:sz,angle:0,camH:0,camV:.55,camDist:85,moving:false,vx:0,vz:0};
    const keys={};
    const joy={active:false,startX:0,startY:0,dx:0,dy:0,id:-1};
    const camT={active:false,startX:0,startY:0,id:-1};

    const BASE_SPEED=0.55,SPRINT_SPEED=2.2,ACCEL=0.14,DECEL=0.10;

    let anim=0,lastLoc='',lastSpdTxt='',prevTime=performance.now()*.001;
    const sounds=createSounds();soundsRef.current=sounds;

    const animate=()=>{
      anim=requestAnimationFrame(animate);
      const time=performance.now()*.001;
      const dt=Math.min(time-prevTime,0.05);prevTime=time;

      // fwd = カメラから離れる方向（上押し＝前進）、right = オリジナル維持
      const fwd=new THREE.Vector3(Math.sin(P.camH),0,Math.cos(P.camH));
      const right=new THREE.Vector3(Math.cos(P.camH),0,-Math.sin(P.camH));
      let mx=0,mz=0;
      if(keys['KeyW']||keys['ArrowUp']){mx+=fwd.x;mz+=fwd.z;}
      if(keys['KeyS']||keys['ArrowDown']){mx-=fwd.x;mz-=fwd.z;}
      if(keys['KeyA']||keys['ArrowLeft']){mx+=right.x;mz+=right.z;}
      if(keys['KeyD']||keys['ArrowRight']){mx-=right.x;mz-=right.z;}
      if(joy.active){mx+=fwd.x*(-joy.dy)+right.x*joy.dx;mz+=fwd.z*(-joy.dy)+right.z*joy.dx;}
      const run=keys['ShiftLeft']||keys['ShiftRight'];
      const topSpeed=run?SPRINT_SPEED:BASE_SPEED;

      if(mx!==0||mz!==0){
        const len=Math.sqrt(mx*mx+mz*mz);mx/=len;mz/=len;
        P.vx+=(mx*topSpeed-P.vx)*ACCEL;P.vz+=(mz*topSpeed-P.vz)*ACCEL;
        P.angle=Math.atan2(mx,mz);P.moving=true;
      }else{
        P.vx*=(1-DECEL);P.vz*=(1-DECEL);
        if(Math.abs(P.vx)<0.01&&Math.abs(P.vz)<0.01){P.vx=0;P.vz=0;}
        P.moving=P.vx!==0||P.vz!==0;
      }
      const prevPX=P.x,prevPZ=P.z;
      P.x=Math.max(-MW/2+2,Math.min(MW/2-2,P.x+P.vx*dt*60));
      P.z=Math.max(-MH/2+2,Math.min(MH/2-2,P.z+P.vz*dt*60));
      // ── エリアバリアチェック ──
      {const pLon=LON0+(P.x+MW/2)/MW*(LON1-LON0),pLat=LAT1-(P.z+MH/2)/MH*(LAT1-LAT0);
      for(const b of AREA_BARRIERS){
        if(pLon>b.checkLon[0]&&pLon<b.checkLon[1]&&pLat>b.checkLat[0]&&pLat<b.checkLat[1]){
          const allC=[...companionsRef.current,...specialCompanionsRef.current];
          if(!allC.some(c=>c.name===b.required)){
            P.x=prevPX;P.z=prevPZ;P.vx*=-.18;P.vz*=-.18;
            if(!barrierMsgRef.current){
              barrierMsgRef.current=b;setBarrierMsg(b);sounds.barrier();
              setTimeout(()=>{barrierMsgRef.current=null;setBarrierMsg(null);},3500);
            }
            break;
          }
        }
      }}
      P.y=getH(P.x,P.z);

      /* カメラ距離：ダッシュ時だけ自動ズームアウト、手動ズームインは保持 */
      const spd=Math.sqrt(P.vx*P.vx+P.vz*P.vz);
      if(run&&spd>1&&P.camDist<65){P.camDist+=(65-P.camDist)*.04;}

      /* 馬車アニメ */
      const wf=time*(run?18:8)*(spd>0.5?1:0);
      const animScale=Math.min(1,spd/BASE_SPEED);
      if(P.moving&&spd>0.1){
        // パンダのヨチヨチ歩き（脚と腕が交互に振れる）
        parts.legFL.rotation.x=Math.sin(wf)*.55*animScale;
        parts.legFR.rotation.x=Math.sin(wf+Math.PI)*.55*animScale;
        parts.legBL.rotation.x=Math.sin(wf+Math.PI)*.4*animScale; // 腕（脚と逆位相）
        parts.legBR.rotation.x=Math.sin(wf)*.4*animScale;
        // 体を左右にゆらゆら（パンダらしい）
        char.rotation.z=Math.sin(wf*.5)*.08*animScale;
      }else{
        parts.legFL.rotation.x*=.8;parts.legFR.rotation.x*=.8;
        parts.legBL.rotation.x*=.8;parts.legBR.rotation.x*=.8;
        char.rotation.z*=.85;
      }
      char.rotation.x=run&&spd>4?-.06:0;
      char.position.set(P.x,P.y+.01,P.z);char.rotation.y=-P.angle;
      shadow.position.set(P.x,P.y+.03,P.z);

      /* カメラ */
      const cx=P.x-Math.sin(P.camH)*Math.cos(P.camV)*P.camDist;
      const cz=P.z-Math.cos(P.camH)*Math.cos(P.camV)*P.camDist;
      const cy=P.y+Math.sin(P.camV)*P.camDist+1.6;
      const minH=P.camDist>50?P.camDist*.3:getH(cx,cz)+.8;
      camera.position.set(cx,Math.max(cy,minH),cz);
      camera.lookAt(P.x,P.y+1.5,P.z);

      /* 旗アニメ */
      flagMeshes.forEach(f=>{if(f.mesh&&f.mesh.rotation)f.mesh.rotation.y=Math.sin(time*3+f.phase)*.25;});

      /* ── 仲間フォロー（allMiniMeshesRef で管理） ── */
      {const followMs=Object.values(allMiniMeshesRef.current).filter(m=>m.following);
      followMs.forEach((c,i)=>{
        const n=followMs.length;
        const spread=(i-(n-1)/2)*3.2;
        const dist=5+i*2.0;
        const tx=P.x-Math.sin(P.angle)*dist+Math.cos(P.angle)*spread;
        const tz=P.z-Math.cos(P.angle)*dist-Math.sin(P.angle)*spread;
        c.x+=(tx-c.x)*.09;c.z+=(tz-c.z)*.09;
        c.group.position.set(c.x,getH(c.x,c.z),c.z);
        c.group.rotation.y=-P.angle;
        const wf2=time*9+i*Math.PI;
        const mv=spd>0.2?1:0;
        if(c.Ll)c.Ll.rotation.x=Math.sin(wf2)*.42*mv;
        if(c.Rl)c.Rl.rotation.x=Math.sin(wf2+Math.PI)*.42*mv;
      });}

      /* ── ラクダフォロー ── */
      if(camelDataRef2.following&&camelGroupRef2){
        const followCount=Object.values(allMiniMeshesRef.current).filter(m=>m.following).length;
        const backDist=6+followCount*2;
        const tx=P.x-Math.sin(P.angle)*backDist+Math.cos(P.angle)*2.5;
        const tz=P.z-Math.cos(P.angle)*backDist-Math.sin(P.angle)*2.5;
        camelDataRef2.x+=(tx-camelDataRef2.x)*.06;camelDataRef2.z+=(tz-camelDataRef2.z)*.06;
        camelGroupRef2.position.set(camelDataRef2.x,getH(camelDataRef2.x,camelDataRef2.z),camelDataRef2.z);
        camelGroupRef2.rotation.y=-P.angle;
        const wfc=time*5;const mv=spd>0.2?1:0;
        if(camelLegsRef2.length>0){
          camelLegsRef2[0].rotation.x=Math.sin(wfc)*.35*mv;
          camelLegsRef2[1].rotation.x=Math.sin(wfc+Math.PI)*.35*mv;
          camelLegsRef2[2].rotation.x=Math.sin(wfc+Math.PI)*.35*mv;
          camelLegsRef2[3].rotation.x=Math.sin(wfc)*.35*mv;
        }
      }

      /* ── 金色の竹・金印アニメ ── */
      if(!bambooDataRef2.eaten){
        if(bambooDataRef2.light)bambooDataRef2.light.intensity=3+Math.sin(time*2.5)*1.2;
        if(bambooDataRef2.mesh)bambooDataRef2.mesh.position.y=bambooDataRef2.baseY+Math.sin(time*1.2)*.08;
        if(bambooDataRef2.particles){
          const pp=bambooDataRef2.particles.geometry.attributes.position;
          for(let i=0;i<pp.count;i++){const ny2=pp.getY(i)+.018;pp.setY(i,ny2>bambooDataRef2.baseY+3.5?bambooDataRef2.baseY+Math.random()*.5:ny2);}
          pp.needsUpdate=true;
        }
      }
      if(!goldSealDataRef2.taken&&goldSealDataRef2.light){
        goldSealDataRef2.light.intensity=2.5+Math.sin(time*3)*.9;
        goldSealDataRef2.meshes.forEach(m=>{m.position.y+=(Math.sin(time*1.5)*.003);});
      }

      /* ── 巻物フロートアニメ ── */
      scrollMarkersRef.current.forEach((s,i)=>{
        if(s.collected)return;
        s.group.position.y=s.baseY+Math.sin(time*1.8+i*1.1)*.42;
        if(s.r1)s.r1.rotation.y=time*1.6;
        if(s.r2)s.r2.rotation.z=time*-.9;
        if(s.coreMat)s.coreMat.opacity=.72+Math.sin(time*2.5+i)*.18;
      });

      /* ストーリーリングアニメ */
      storyRings.forEach(r=>{
        const p=.5+.5*Math.sin(time*2+r.phase);
        r.mesh.material.opacity=r.baseOp*(.5+p*.9);
        r.mesh.scale.setScalar(1+p*.13);
      });

      /* 農民歩行 */
      farmerData.forEach(f=>{
        const dx=f.tx-f.x,dz=f.tz-f.z,dist=Math.sqrt(dx*dx+dz*dz);
        if(dist<1){f.tx=f.x+(Math.random()-.5)*30;f.tz=f.z+(Math.random()-.5)*30;}
        else{const nx2=dx/dist,nz2=dz/dist;f.x+=nx2*f.spd;f.z+=nz2*f.spd;}
        const fy2=getH(f.x,f.z);
        f.g.position.set(f.x,fy2,f.z);
        f.g.rotation.y=Math.atan2(dx,dz);
        const wf2=time*(f.spd*40)+f.phase;
        f.ll.rotation.x=Math.sin(wf2)*.45;f.rl.rotation.x=Math.sin(wf2+Math.PI)*.45;
      });

      /* 民族戦士歩行 */
      tribalWarriorData.forEach(w=>{
        const dx=w.tx-w.x,dz=w.tz-w.z,dist=Math.sqrt(dx*dx+dz*dz);
        if(dist<1){
          // キャンプ中心から一定範囲内でランダム移動
          w.tx=w.cx+(Math.random()-.5)*20;w.tz=w.cz+(Math.random()-.5)*20;
        }else{const nx2=dx/dist,nz2=dz/dist;w.x+=nx2*w.spd;w.z+=nz2*w.spd;}
        w.g.position.set(w.x,getH(w.x,w.z),w.z);
        w.g.rotation.y=Math.atan2(dx,dz);
        const wf2=time*(w.spd*35)+w.phase;
        if(w.Ll)w.Ll.rotation.x=Math.sin(wf2)*.5;
        if(w.Rl)w.Rl.rotation.x=Math.sin(wf2+Math.PI)*.5;
      });

      /* ソグド商人歩行（ゆっくり行商） */
      sogdianMerchantData.forEach(m=>{
        const dx=m.tx-m.x,dz=m.tz-m.z,dist=Math.sqrt(dx*dx+dz*dz);
        if(dist<1){
          m.tx=m.cx+(Math.random()-.5)*16;m.tz=m.cz+(Math.random()-.5)*16;
        }else{const nx2=dx/dist,nz2=dz/dist;m.x+=nx2*m.spd;m.z+=nz2*m.spd;}
        const gy2=getH(m.x,m.z);
        m.g.position.set(m.x,gy2,m.z);
        m.lbl.position.set(m.x,gy2+2.2,m.z);
        m.g.rotation.y=Math.atan2(dx,dz);
        const wf2=time*(m.spd*30)+m.phase;
        m.Ll.rotation.x=Math.sin(wf2)*.4;m.Rl.rotation.x=Math.sin(wf2+Math.PI)*.4;
      });

      /* 兵士NPC巡回 */
      soldierData.forEach(s=>{
        s.angle+=s.spd;
        const nx2=s.cx+Math.cos(s.angle)*s.radius,nz2=s.cz+Math.sin(s.angle)*s.radius;
        const ny2=getH(nx2,nz2);
        s.g.position.set(nx2,ny2,nz2);
        s.g.rotation.y=-s.angle-Math.PI/2;
        const wf3=time*12+s.phase;
        s.ll.rotation.x=Math.sin(wf3)*.4;s.rl.rotation.x=Math.sin(wf3+Math.PI)*.4;
      });

      /* 古戦場炎アニメ */
      bfParticles.forEach(bf=>{
        const pos2=bf.mesh.geometry.attributes.position;
        const rise=bf.slow?.012:.05;
        const wrap=bf.slow?6:3.5;
        for(let i=0;i<pos2.count;i++){
          pos2.setY(i,bf.oy+((pos2.getY(i)-bf.oy+rise+Math.sin(time*1.5+i)*.025)%wrap));
        }
        pos2.needsUpdate=true;
      });
      /* 古戦場兵士アニメ（剣を振る・足踏み） */
      bfSoldiers.forEach(s=>{
        const t2=time+s.phase;
        s.Ll.rotation.x=Math.sin(t2*6)*.5;s.Rl.rotation.x=Math.sin(t2*6+Math.PI)*.5;
        // 剣を振る
        if(s.swd)s.swd.rotation.z=(s.team===0?1:-1)*(0.3+Math.abs(Math.sin(t2*4.5))*.8);
        // 小刻みに体を揺らす
        s.g.position.y=s.cy+Math.abs(Math.sin(t2*5))*.04;
        s.g.rotation.y+=Math.sin(t2*.8)*.02;
      });

      /* UI（低頻度） */
      if(Math.floor(time*1.5)!==Math.floor((time-.016)*1.5)){
        const nc=CITIES.find(c=>{const[cx2,cz2]=toXZ(c.lon,c.lat);return Math.hypot(P.x-cx2,P.z-cz2)<7;});
        const nl=nc?nc.name:'荒野';
        const ns=spd>8?'疾走':spd>0.5?'徒歩':'停止';
        if(nl!==lastLoc){setLocName(nl);lastLoc=nl;if(nc)setVisitedCities(prev=>{const s=new Set(prev);s.add(nc.name);return s;});}
        if(ns!==lastSpdTxt){setSpd(ns);lastSpdTxt=ns;}
        // 武将近接チェック
        const ng=genPosRef.current.find(({px,pz})=>Math.hypot(P.x-px,P.z-pz)<28);
        const ngGen=ng?ng.gen:null;
        if(ngGen?.name!==nearbyGenRef.current?.name){nearbyGenRef.current=ngGen;setNearbyGeneral(ngGen);}
        // 金色の竹チェック
        if(!bambooDataRef2.eaten&&!eventBlockRef.current&&Math.hypot(P.x-bambooDataRef2.x,P.z-bambooDataRef2.z)<7){
          bambooDataRef2.eaten=true;sounds.bamboo();
          if(bambooDataRef2.mesh)bambooDataRef2.mesh.visible=false;
          if(bambooDataRef2.particles)bambooDataRef2.particles.visible=false;
          if(bambooDataRef2.light)bambooDataRef2.light.visible=false;
          if(bambooDataRef2.label)bambooDataRef2.label.visible=false;
          eventBlockRef.current=true;
          setGoldenBambooEaten(true);
          setEventDialog({type:'bamboo',title:'金色の竹を発見！',icon:'🎋',color:'#ffd700',pages:BAMBOO_DIALOG});
          setEventPage(0);
        }
        // 金印チェック（洛陽）
        if(!goldSealDataRef2.taken&&!hasGoldSealRef.current&&!eventBlockRef.current&&Math.hypot(P.x-goldSealDataRef2.x,P.z-goldSealDataRef2.z)<8){
          goldSealDataRef2.taken=true;sounds.pickup();
          goldSealDataRef2.meshes.forEach(m=>{m.visible=false;});
          if(goldSealDataRef2.light)goldSealDataRef2.light.visible=false;
          if(goldSealDataRef2.label)goldSealDataRef2.label.visible=false;
          eventBlockRef.current=true;
          setEventDialog({type:'goldSeal',title:'親魏倭王印を発見！',icon:'🏆',color:'#ffd700',pages:GOLD_SEAL_DIALOG});
          setEventPage(0);
        }
        // 卑弥呼チェック（邪馬壹國・金印所持）
        if(hasGoldSealRef.current&&!himikoJoinedRef2.current&&!eventBlockRef.current&&Math.hypot(P.x-himikoWX,P.z-himikoWZ)<14){
          himikoJoinedRef2.current=true;sounds.event();
          eventBlockRef.current=true;
          setEventDialog({type:'himiko',title:'卑弥呼に金印を渡す！',icon:'👸',color:'#cc88ff',pages:HIMIKO_DIALOG});
          setEventPage(0);
        }
        // 巻物収集チェック
        scrollMarkersRef.current.forEach(s=>{
          if(s.collected)return;
          if(Math.hypot(P.x-s.wx,P.z-s.wz)<9){
            s.collected=true;s.group.visible=false;s.lbl.visible=false;sounds.scroll();
            setScrollsCollected(prev=>{
              const next=[...prev,s.scroll.id];
              return next;
            });
            setNewScroll(s.scroll);setTimeout(()=>setNewScroll(null),4500);
          }
        });
        // クエスト達成チェック
        if(nc&&activeQuestRef.current&&nc.name===activeQuestRef.current.targetCity){
          const qd=activeQuestRef.current;activeQuestRef.current=null;setActiveQuest(null);
          setQuestComplete(qd);setTimeout(()=>setQuestComplete(null),7000);sounds.questComplete();
          // 仲間加入
          const already=companionsRef.current.some(c=>c.name===qd.gen.name);
          if(!already){
            const next=[...companionsRef.current,qd.gen];
            companionsRef.current=next;
            setCompanions([...next]);
            setNewCompanion(qd.gen);
            setTimeout(()=>setNewCompanion(null),4500);
            if(next.length>=GENERALS.length)setTimeout(()=>setShowEnding(true),5000);
            // 3Dメッシュを直接有効化
            const md=allMiniMeshesRef.current[qd.gen.name];
            if(md&&!md.following){
              md.group.visible=true;sounds.companion();
              md.following=true;
              md.x=P.x;md.z=P.z;
            }
          }
        }
      }

      /* 列車アニメーション */
      trainT=(trainT+.000055*dt*60)%1;
      const tPos=_sibCurve.getPointAt(trainT);
      const tTan=_sibCurve.getTangentAt(trainT);
      _trainGrp.position.copy(tPos);
      _trainGrp.lookAt(tPos.x+tTan.x,tPos.y,tPos.z+tTan.z);
      // 煙が上に流れる
      const sp2=_smkGeo.attributes.position;
      for(let i=0;i<sp2.count;i++){
        sp2.setY(i,sp2.getY(i)+.04);
        if(sp2.getY(i)>3.4){sp2.setY(i,1.1+Math.random()*.2);}
        sp2.setX(i,sp2.getX(i)+(Math.random()-.5)*.02);
      }
      sp2.needsUpdate=true;

      /* ミニマップ更新（3フレームに1回） */
      const mc=Math.round(time*60)%3===0?mapRef.current:null;
      if(mc){
        const mctx=mc.getContext('2d');
        mctx.drawImage(terrMapCvs,0,0,MM_W,MM_H);
        // 主要都市ドット
        CITIES.forEach(c=>{
          const[ccx,ccz]=toXZ(c.lon,c.lat);
          const mx2=(ccx+MW/2)/MW*MM_W,mz2=(ccz+MH/2)/MH*MM_H;
          mctx.beginPath();mctx.arc(mx2,mz2,c.size===3?2.5:1.5,0,Math.PI*2);
          mctx.fillStyle=c.k===0?'#7ab4ff':c.k===1?'#7dffaa':c.k===2?'#ff9999':'#d4aa22';
          mctx.fill();
        });
        // 武将ドット（金色・やや大きめ）
        GENERALS.forEach(g=>{
          const[ggx,ggz]=toXZ(g.lon,g.lat);
          const mx2=(ggx+MW/2)/MW*MM_W,mz2=(ggz+MH/2)/MH*MM_H;
          mctx.beginPath();mctx.arc(mx2,mz2,2,0,Math.PI*2);
          mctx.fillStyle='#ffd700';mctx.fill();
        });
        // プレイヤー（白点滅）
        const ppx=(P.x+MW/2)/MW*MM_W,ppz=(P.z+MH/2)/MH*MM_H;
        mctx.beginPath();mctx.arc(ppx,ppz,3.5,0,Math.PI*2);
        mctx.fillStyle=`rgba(255,255,255,${0.6+0.4*Math.sin(time*6)})`;mctx.fill();
        mctx.strokeStyle='rgba(255,255,255,.9)';mctx.lineWidth=1;mctx.stroke();
        // 枠線
        mctx.strokeStyle='rgba(200,165,60,.7)';mctx.lineWidth=1.5;mctx.strokeRect(0,0,MM_W,MM_H);
      }

      renderer.render(scene,camera);
    };
    animate();

    acceptQuestRef.current=(gen)=>{
      const q=GENERAL_QUESTS[gen.name];if(!q)return;
      activeQuestRef.current={gen,...q};setActiveQuest({gen,...q});
    };

    /* ── 仲間追跡メッシュを全武将分・事前生成（非表示で待機） ── */
    {const mmap={};
    GENERALS.forEach(gen=>{
      const kc=gen.k===0?KCOLOR[0]:gen.k===1?KCOLOR[1]:KCOLOR[2];
      const{group:fg,Ll:fLl,Rl:fRl}=buildMiniFollower(kc);
      fg.scale.setScalar(.72);fg.visible=false;fg.castShadow=true;
      scene.add(fg);
      mmap[gen.name]={group:fg,Ll:fLl,Rl:fRl,x:0,z:0,following:false};
    });
    allMiniMeshesRef.current=mmap;}

    /* ── ラクダ（玉門関付近） ── */
    const[camWX,camWZ]=toXZ(96.0,40.3);const camWY=Math.max(.3,getH(camWX,camWZ));
    {const{group:cg,legs:cl}=buildCamel();
    camelGroupRef2=cg;camelLegsRef2=cl;}
    camelGroupRef2.scale.setScalar(1.4);camelGroupRef2.position.set(camWX,camWY,camWZ);scene.add(camelGroupRef2);
    const camelLbl=makeSprite('🐪 ラクダ','シルクロードのプロ',0xd4a050,1);
    camelLbl.position.set(camWX,camWY+6,camWZ);scene.add(camelLbl);
    const camelHB=M(new THREE.SphereGeometry(6,5,4),new THREE.MeshBasicMaterial({visible:false}));
    camelHB.position.set(camWX,camWY+2,camWZ);
    camelHB.userData.type='special_companion';
    camelHB.userData.companion={name:'ラクダ',emoji:'🐪',color:'#d4a050',
      skill:'タクラマカン砂漠を越えられる',
      desc:'玉門関で出会ったシルクロードのプロ。砂漠越えのエキスパート。水1か月不要。乗り心地は最悪だが文句を言ってはいけない。史上最も役立つ仲間（砂漠限定）。なんかずっとモグモグしてる。'};
    scene.add(camelHB); // cityHitboxes.push は後で行う（定義後）

    // ラクダフォローデータを事前宣言済みletに代入
    camelDataRef2.x=camWX;camelDataRef2.z=camWZ;

    /* ── 巻物マーカー ── */
    SCROLLS.forEach((scr,si)=>{
      const[swx,swz]=toXZ(scr.lon,scr.lat);const swy=Math.max(.5,getH(swx,swz))+1.0;
      const sg=new THREE.Group();sg.position.set(swx,swy,swz);
      // コア（輝く球）
      const isLegend=scr.id==='s8';
      const coreMat=new THREE.MeshLambertMaterial({color:scr.color,transparent:true,opacity:.82});
      const core=M(new THREE.SphereGeometry(isLegend?.75:.55,9,7),coreMat);sg.add(core);
      // リング1
      const r1=M(new THREE.TorusGeometry(isLegend?1.05:.75,.065,6,20),
        new THREE.MeshLambertMaterial({color:scr.color,transparent:true,opacity:.65}));sg.add(r1);
      // リング2（傾いている）
      const r2=M(new THREE.TorusGeometry(isLegend?1.15:.85,.04,6,20),
        new THREE.MeshLambertMaterial({color:0xffffff,transparent:true,opacity:.25}));
      r2.rotation.x=Math.PI/2;sg.add(r2);
      // 光柱（伝説のみ）
      if(isLegend){
        const pillar=M(new THREE.CylinderGeometry(.08,1.2,20,8),
          new THREE.MeshLambertMaterial({color:0xff4400,transparent:true,opacity:.08}));
        pillar.position.y=8;sg.add(pillar);
        const pl2=new THREE.PointLight(0xff3300,3.5,25);pl2.position.y=1;sg.add(pl2);
      }else{
        const pl=new THREE.PointLight(scr.color,1.8,12);pl.position.y=0;sg.add(pl);
      }
      scene.add(sg);
      // ラベル
      const lbl=makeSprite(scr.icon+' '+scr.name,scr.rarity,scr.color,1);
      lbl.position.set(swx,swy+(isLegend?6:4.5),swz);scene.add(lbl);
      scrollMarkersRef.current.push({scroll:scr,group:sg,r1,r2,coreMat,wx:swx,wz:swz,baseY:swy,collected:false,lbl});
    });

    /* ── 金色の竹（四川・成都北東） ── */
    {const[bx,bz]=toXZ(104.6,31.0);const by=Math.max(.4,getH(bx,bz));
    bambooDataRef2.x=bx;bambooDataRef2.z=bz;bambooDataRef2.baseY=by;
    const bg=new THREE.Group();
    const gm2=new THREE.MeshLambertMaterial({color:0xffd700});
    [-0.35,0.1,0.55].forEach((dx,i)=>{
      const stk=M(new THREE.CylinderGeometry(.11,.13,2.0+i*.35,6),gm2);stk.position.set(dx,1.0+i*.18,0);bg.add(stk);
      const nd=M(new THREE.CylinderGeometry(.14,.14,.07,6),gm2);nd.position.set(dx,.7+i*.18,0);bg.add(nd);
      const lf=M(new THREE.PlaneGeometry(.38,.18),new THREE.MeshLambertMaterial({color:0xffdd00,side:THREE.DoubleSide}));
      lf.rotation.z=(i-.5)*.5;lf.position.set(dx,1.7+i*.25,.12);bg.add(lf);
    });
    bg.position.set(bx,by,bz);scene.add(bg);bambooDataRef2.mesh=bg;
    const bpArr=new Float32Array(36*3);
    for(let i=0;i<36;i++){bpArr[i*3]=bx+(Math.random()-.5)*3.5;bpArr[i*3+1]=by+Math.random()*3.5;bpArr[i*3+2]=bz+(Math.random()-.5)*3.5;}
    const bpG=new THREE.BufferGeometry();bpG.setAttribute('position',new THREE.Float32BufferAttribute(bpArr,3));
    const bpM=new THREE.Points(bpG,new THREE.PointsMaterial({color:0xffd700,size:.24,transparent:true,opacity:.88}));
    scene.add(bpM);bambooDataRef2.particles=bpM;
    const bLt=new THREE.PointLight(0xffd700,3.5,16);bLt.position.set(bx,by+2,bz);scene.add(bLt);bambooDataRef2.light=bLt;
    const bLbl=makeSprite('🎋 金色の竹','食べると…？',0xffd700,1);bLbl.position.set(bx,by+6,bz);scene.add(bLbl);bambooDataRef2.label=bLbl;}

    /* ── 親魏倭王印・金印（洛陽宮廷） ── */
    {const[sx2,sz2]=toXZ(112.6,34.9);const sy2=Math.max(.4,getH(sx2,sz2));
    goldSealDataRef2.x=sx2;goldSealDataRef2.z=sz2;
    const sealMat=new THREE.MeshLambertMaterial({color:0xffd700});
    const sB=M(new THREE.BoxGeometry(.65,.32,.65),sealMat);sB.position.set(sx2,sy2+1.2,sz2);scene.add(sB);
    const sT=M(new THREE.BoxGeometry(.26,.26,.26),sealMat);sT.position.set(sx2,sy2+1.52,sz2);scene.add(sT);
    goldSealDataRef2.meshes=[sB,sT];
    const sLt=new THREE.PointLight(0xffd700,2.8,12);sLt.position.set(sx2,sy2+2,sz2);scene.add(sLt);goldSealDataRef2.light=sLt;
    const sLbl=makeSprite('🏆 親魏倭王印','魏の宮廷',0xffd700,1);sLbl.position.set(sx2,sy2+5,sz2);scene.add(sLbl);goldSealDataRef2.label=sLbl;}

    /* ── 卑弥呼の座標（イベント用） ── */
    {const[hx,hz]=toXZ(135.8,34.5);himikoWX=hx;himikoWZ=hz;}

    acceptSpecialCompRef.current=(compName)=>{
      if(compName==='ラクダ'){camelDataRef2.following=true;}
    };

    /* キーボード */
    const onKD=e=>{keys[e.code]=true;if(['ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.key))e.preventDefault();};
    const onKU=e=>{delete keys[e.code];};
    window.addEventListener('keydown',onKD);window.addEventListener('keyup',onKU);

    /* 都市クリック判定（レイキャスト） */
    const raycaster=new THREE.Raycaster();
    const cityHitboxes=[];
    CITIES.forEach(city=>{
      const[cx2,cz2]=toXZ(city.lon,city.lat);const cy2=getH(cx2,cz2);if(cy2<.2)return;
      const hb=M(new THREE.SphereGeometry(city.major?3.5:2.5,6,4),new THREE.MeshBasicMaterial({visible:false}));
      hb.position.set(cx2,cy2+2,cz2);hb.userData.city=city;scene.add(hb);cityHitboxes.push(hb);
    });
    pendingBFHitboxes.forEach(hb=>cityHitboxes.push(hb));
    pendingTribeHitboxes.forEach(hb=>cityHitboxes.push(hb));
    pendingSilkHitboxes.forEach(hb=>cityHitboxes.push(hb));
    pendingTerrainHitboxes.forEach(hb=>cityHitboxes.push(hb));
    pendingIndiaHitboxes.forEach(hb=>cityHitboxes.push(hb));
    pendingSEAsiaHitboxes.forEach(hb=>cityHitboxes.push(hb));
    generalHitboxes.forEach(hb=>cityHitboxes.push(hb));
    pendingStoryHitboxes.forEach(hb=>cityHitboxes.push(hb));
    cityHitboxes.push(camelHB); // ラクダ（ここで追加）

    /* マウス */
    let mdown=false,mlx=0,mly=0,mMoved=false;
    const onMD=e=>{mdown=true;mlx=e.clientX;mly=e.clientY;mMoved=false;};
    const onMU=e=>{
      if(mdown&&!mMoved){
        const rect=el.getBoundingClientRect();
        const mx2=((e.clientX-rect.left)/rect.width)*2-1;
        const my2=-((e.clientY-rect.top)/rect.height)*2+1;
        raycaster.setFromCamera(new THREE.Vector2(mx2,my2),camera);
        const hits=raycaster.intersectObjects(cityHitboxes);
        if(hits.length>0){
          // 武将ヒットを優先（地形・都市の大きなhitboxより前に判定）
          const genHit=hits.find(h=>h.object.userData.type==='general');
          const storyHit=hits.find(h=>h.object.userData.type==='story');
          const obj=(genHit||storyHit||hits[0]).object;
          if(obj.userData.type==='general'){setCityInfo(null);setGeneralInfo(obj.userData.general);setStoryModal(null);}
          else if(obj.userData.type==='story'){setCityInfo(null);setGeneralInfo(null);setStoryModal(obj.userData.storyNode);setStoryPage(0);}
          else if(obj.userData.type==='special_companion'){setCityInfo(null);setGeneralInfo(null);setStoryModal(null);setSpecialCompDialog(obj.userData.companion);}
          else{setGeneralInfo(null);setCityInfo(obj.userData.city);setStoryModal(null);}
        }else{setCityInfo(null);setGeneralInfo(null);setStoryModal(null);}
      }
      mdown=false;
    };
    const onMM=e=>{
      if(mdown){
        if(Math.abs(e.clientX-mlx)>3||Math.abs(e.clientY-mly)>3)mMoved=true;
        P.camH-=(e.clientX-mlx)*.005;P.camV=Math.max(.05,Math.min(1.3,P.camV+(e.clientY-mly)*.005));mlx=e.clientX;mly=e.clientY;
      }
    };
    const onMW=e=>{
      const factor=P.camDist>80?0.15:P.camDist>30?0.06:0.025;
      P.camDist=Math.max(3,Math.min(500,P.camDist+e.deltaY*factor));
    };
    el.addEventListener('mousedown',onMD);window.addEventListener('mouseup',onMU);window.addEventListener('mousemove',onMM);
    el.addEventListener('wheel',onMW,{passive:true});el.addEventListener('contextmenu',e=>e.preventDefault());

    /* タッチ（ピンチ＋仮想スティック） */
    let lastPinch=0;
    const updateJoyUI=(active,bx,by,kx,ky)=>{
      const v={visible:active,bx,by,kx,ky};
      joyUIRef.current=v;
      setJoyUI({...v});
    };
    el.addEventListener('touchstart',e=>{
      for(let ti=0;ti<e.changedTouches.length;ti++){
        const tc=e.changedTouches[ti];
        if(tc.clientX<el.clientWidth*0.55&&!joy.active){
          joy.active=true;joy.startX=tc.clientX;joy.startY=tc.clientY;joy.dx=0;joy.dy=0;joy.id=tc.identifier;
          updateJoyUI(true,tc.clientX,tc.clientY,0,0);
        } else if(tc.clientX>=el.clientWidth*0.55&&!camT.active){
          camT.active=true;camT.startX=tc.clientX;camT.startY=tc.clientY;camT.id=tc.identifier;
        }
      }
      if(e.touches.length===2)lastPinch=Math.hypot(e.touches[0].clientX-e.touches[1].clientX,e.touches[0].clientY-e.touches[1].clientY);
    },{passive:true});
    el.addEventListener('touchend',e=>{
      for(let ti=0;ti<e.changedTouches.length;ti++){
        const tc=e.changedTouches[ti];
        if(joy.active&&tc.identifier===joy.id){joy.active=false;joy.dx=0;joy.dy=0;updateJoyUI(false,0,0,0,0);}
        if(camT.active&&tc.identifier===camT.id){camT.active=false;}
      }
    },{passive:true});
    el.addEventListener('touchmove',e=>{
      e.preventDefault();
      if(e.touches.length===2){const d=Math.hypot(e.touches[0].clientX-e.touches[1].clientX,e.touches[0].clientY-e.touches[1].clientY);P.camDist=Math.max(3,Math.min(500,P.camDist+(lastPinch-d)*.08));lastPinch=d;return;}
      for(let ti=0;ti<e.changedTouches.length;ti++){
        const tc=e.changedTouches[ti];
        if(joy.active&&tc.identifier===joy.id){
          const R=55,rawX=tc.clientX-joy.startX,rawY=tc.clientY-joy.startY;
          const len=Math.sqrt(rawX*rawX+rawY*rawY);
          const dx=rawX/Math.max(R,len),dy=rawY/Math.max(R,len);
          joy.dx=dx;joy.dy=dy;
          const kx=dx*Math.min(len,R),ky=dy*Math.min(len,R);
          updateJoyUI(true,joy.startX,joy.startY,kx,ky);
        }
        if(camT.active&&tc.identifier===camT.id){P.camH-=(tc.clientX-camT.startX)*.005;P.camV=Math.max(.05,Math.min(1.3,P.camV+(tc.clientY-camT.startY)*.005));camT.startX=tc.clientX;camT.startY=tc.clientY;}
      }
    },{passive:false});

    const onR=()=>{camera.aspect=el.clientWidth/el.clientHeight;camera.updateProjectionMatrix();renderer.setSize(el.clientWidth,el.clientHeight);};
    window.addEventListener('resize',onR);
    return()=>{
      cancelAnimationFrame(anim);
      window.removeEventListener('keydown',onKD);window.removeEventListener('keyup',onKU);
      window.removeEventListener('mouseup',onMU);window.removeEventListener('mousemove',onMM);window.removeEventListener('resize',onR);
      try{renderer.forceContextLoss();}catch(e){}
      renderer.dispose();try{if(el.contains(canvas))el.removeChild(canvas);}catch(e){}
    };
  }catch(e){document.body.innerHTML='<pre style="color:red;background:#111;padding:20px;font-size:12px;white-space:pre-wrap">'+e.stack+'</pre>';}},[]);

  return(
    <div style={{width:'100vw',height:'100vh',background:'#050a15',position:'relative',overflow:'hidden',fontFamily:'"Noto Serif SC","Noto Serif JP",serif'}}>
      <div ref={ref} style={{width:'100%',height:'100%'}}/>
      <div style={{position:'absolute',top:16,left:16,pointerEvents:'none'}}>
        <div style={{color:'#d97706',fontSize:24,fontWeight:700,letterSpacing:8,fontFamily:'"Noto Serif SC","Noto Serif JP",serif',textShadow:'0 0 24px rgba(217,119,6,.9),0 2px 8px rgba(0,0,0,.8)'}}>三　國　志</div>
        <div style={{color:'#fde68a',fontSize:13,marginTop:6,letterSpacing:1,textShadow:'0 0 10px rgba(253,230,138,.4)'}}>📍 {locName}</div>
        <div style={{color:'#a16207',fontSize:11,marginTop:2,letterSpacing:1}}>⚡ {spd}</div>
        <div style={{color:'rgba(180,150,60,.6)',fontSize:10,marginTop:6,letterSpacing:.5}}>
          訪問地 {visitedCities.size} / {CITIES.length}
        </div>
        {/* アイテム・仲間ステータス */}
        {(goldenBambooEaten||hasGoldSeal||himikoJoined)&&(
          <div style={{marginTop:4,display:'flex',flexDirection:'column',gap:2}}>
            {goldenBambooEaten&&<span style={{fontSize:9,color:'#ffd700',textShadow:'0 0 6px #ffd70088'}}>🎋 IQ爆上がり中</span>}
            {hasGoldSeal&&!himikoJoined&&<span style={{fontSize:9,color:'#ffd700'}}>🏆 親魏倭王印 所持中</span>}
            {himikoJoined&&<span style={{fontSize:9,color:'#cc88ff',textShadow:'0 0 6px #cc88ff88'}}>👸 卑弥呼 仲間</span>}
          </div>
        )}
        {visitedCities.size>0&&(
          <div style={{marginTop:4,display:'flex',flexWrap:'wrap',gap:3,maxWidth:180}}>
            {[...visitedCities].slice(-6).map(n=>(
              <span key={n} style={{fontSize:9,color:'rgba(253,220,100,.7)',background:'rgba(180,140,30,.2)',border:'1px solid rgba(200,165,60,.3)',borderRadius:2,padding:'1px 5px'}}>{n}</span>
            ))}
          </div>
        )}
      </div>
      <div style={{position:'fixed',top:16,right:16,pointerEvents:'none',textAlign:'right'}}>
        {/* 三国（大きめ） */}
        {[["魏","#2563eb",18],["蜀","#16a34a",18],["呉","#dc2626",18]].map(([n,c,fs])=>(
          <div key={n} style={{display:'flex',alignItems:'center',gap:6,justifyContent:'flex-end',marginBottom:4}}>
            <span style={{color:c,fontSize:fs,fontWeight:700,letterSpacing:2,fontFamily:'"Noto Serif SC",serif',textShadow:`0 0 10px ${c}`}}>{n}</span>
            <div style={{width:6,height:6,borderRadius:'50%',background:c,boxShadow:`0 0 8px ${c}`}}/>
          </div>
        ))}
        <div style={{height:1,background:'rgba(200,165,60,.3)',margin:'4px 0 4px'}}/>
        {/* 周辺諸国（小さめ・2列グリッド） */}
        <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:'2px 8px',justifyItems:'end'}}>
          {[
            ["倭","#e8a020"],["高句麗","#8833bb"],
            ["馬韓","#aa4433"],["辰韓","#886633"],
            ["弁韓","#778833"],["鮮卑","#4499cc"],
            ["扶南","#229966"],["林邑","#558822"],
            ["驃","#229977"],["貴霜","#cc7722"],
            ["薩珊朝","#cc3322"],["丁零","#4499bb"],
            ["アラン","#aa7733"],["ゴート族","#997755"],["アイヌ","#2a7a6a"],
          ].map(([n,c],i)=>n?(
            <div key={n} style={{display:'flex',alignItems:'center',gap:4,justifyContent:'flex-end'}}>
              <span style={{color:c,fontSize:10,fontWeight:700,letterSpacing:1,fontFamily:'"Noto Serif SC",serif',textShadow:`0 0 6px ${c}88`}}>{n}</span>
              <div style={{width:4,height:4,borderRadius:'50%',background:c,flexShrink:0}}/>
            </div>
          ):<div key={i}/>)}
        </div>
      </div>
      {/* ミニマップ（fixed でビューポート基準に） */}
      <div style={{position:'fixed',bottom:16,right:16,pointerEvents:'none'}}>
        <div style={{fontSize:9,color:'rgba(200,165,60,.7)',textAlign:'center',marginBottom:2,letterSpacing:2}}>地　図</div>
        <div style={{position:'relative',border:'1px solid rgba(200,165,60,.5)',borderRadius:2,boxShadow:'0 0 12px rgba(0,0,0,.7)'}}>
          <canvas ref={mapRef} width={200} height={130} style={{display:'block'}}/>
          <div style={{position:'absolute',bottom:2,left:3,display:'flex',gap:6}}>
            {[['魏','#7ab4ff'],['蜀','#7dffaa'],['呉','#ff9999'],['★','#ffd700']].map(([n,c])=>(
              <span key={n} style={{fontSize:7,color:c,letterSpacing:.5}}>{n}</span>
            ))}
            <span style={{fontSize:7,color:'#fff',letterSpacing:.5}}>◉ 自軍</span>
          </div>
        </div>
      </div>

      <div style={{position:'absolute',bottom:16,left:0,right:0,textAlign:'center',pointerEvents:'none',lineHeight:1.7}}>
        <div style={{color:'rgba(180,140,60,.7)',fontSize:10}}>WASD / 矢印キー : 移動　Shift : 疾走　マウスドラッグ : 視点　スクロール : ズーム</div>
        <div style={{color:'rgba(120,90,30,.6)',fontSize:10}}>📱 左タッチ = 移動　右タッチ = 視点　2本指ピンチ = ズーム　タップ = 都市情報</div>
      </div>
      {/* ジョイスティックUI（タッチ時のみ表示） */}
      {joyUI.visible&&(
        <div style={{position:'absolute',left:0,top:0,width:'100%',height:'100%',pointerEvents:'none'}}>
          {/* ベースリング */}
          <div style={{position:'absolute',left:joyUI.bx-55,top:joyUI.by-55,width:110,height:110,borderRadius:'50%',border:'2px solid rgba(255,220,100,.35)',background:'rgba(255,255,255,.06)',boxShadow:'0 0 20px rgba(255,200,50,.15)'}}/>
          {/* ノブ */}
          <div style={{position:'absolute',left:joyUI.bx+joyUI.kx-26,top:joyUI.by+joyUI.ky-26,width:52,height:52,borderRadius:'50%',background:'rgba(255,200,80,.55)',border:'2px solid rgba(255,220,120,.8)',boxShadow:'0 0 12px rgba(255,180,0,.4)'}}/>
        </div>
      )}
      {/* 静的ジョイスティックヒント（タッチしていないとき） */}
      {!joyUI.visible&&(
        <div style={{position:'absolute',bottom:60,left:36,width:85,height:85,borderRadius:'50%',border:'2px solid rgba(255,255,255,.12)',background:'rgba(255,255,255,.03)',pointerEvents:'none'}}>
          <div style={{position:'absolute',top:'50%',left:'50%',transform:'translate(-50%,-50%)',width:34,height:34,borderRadius:'50%',background:'rgba(255,255,255,.08)'}}/>
        </div>
      )}

      {/* 武将情報パネル（都市カードと同じ位置・サイズ） */}
      {generalInfo&&(()=>{
        const kCol=generalInfo.k===0?'#4a90d9':generalInfo.k===1?'#4ade80':'#f87171';
        const kBg=generalInfo.k===0?'rgba(37,99,235,.13)':generalInfo.k===1?'rgba(22,163,74,.13)':'rgba(220,38,38,.13)';
        const kLabel=generalInfo.k===0?'魏':generalInfo.k===1?'蜀':'呉';
        return(
        <div onClick={()=>setGeneralInfo(null)} style={{position:'absolute',bottom:16,left:'50%',transform:'translateX(-50%)',width:'min(400px,88vw)',cursor:'pointer',zIndex:10}}>
          <div style={{
            background:'linear-gradient(160deg,rgba(18,14,8,.97) 0%,rgba(12,10,6,.98) 100%)',
            border:'1px solid rgba(200,165,80,.45)',borderRadius:4,
            boxShadow:'0 0 0 3px rgba(180,140,50,.12),0 8px 40px rgba(0,0,0,.7),inset 0 0 40px rgba(180,130,40,.04)',
            padding:'12px 14px 10px',position:'relative',overflow:'hidden',
          }}>
            <div style={{position:'absolute',inset:0,background:kBg,pointerEvents:'none'}}/>
            {[0,1,2,3].map(i=>(
              <div key={i} style={{position:'absolute',top:i<2?6:'auto',bottom:i>=2?6:'auto',left:i%2===0?6:'auto',right:i%2===1?6:'auto',width:12,height:12,
                borderTop:i<2?'1px solid rgba(200,165,60,.6)':'none',borderBottom:i>=2?'1px solid rgba(200,165,60,.6)':'none',
                borderLeft:i%2===0?'1px solid rgba(200,165,60,.6)':'none',borderRight:i%2===1?'1px solid rgba(200,165,60,.6)':'none'}}/>
            ))}
            {/* ヘッダー */}
            <div style={{display:'flex',alignItems:'center',gap:10,marginBottom:8,position:'relative'}}>
              <span style={{color:'#f5dfa0',fontSize:19,fontWeight:700,letterSpacing:4,fontFamily:'"Noto Serif SC","Noto Serif JP",serif',textShadow:`0 0 12px ${kCol}88`}}>{generalInfo.name}</span>
              <span style={{color:'rgba(200,175,110,.65)',fontSize:10,letterSpacing:.5,flexShrink:0}}>{generalInfo.title}</span>
              <span style={{marginLeft:'auto',color:kCol,fontSize:11,border:`1px solid ${kCol}66`,padding:'1px 8px',borderRadius:2,letterSpacing:1,flexShrink:0,background:`${kCol}18`}}>{kLabel}・武将</span>
            </div>
            {/* 区切り */}
            <div style={{height:1,background:'linear-gradient(to right,transparent,rgba(200,165,60,.4) 20%,rgba(200,165,60,.4) 80%,transparent)',marginBottom:8}}/>
            {/* 説明文 */}
            <p style={{color:'rgba(230,215,175,.85)',fontSize:12,lineHeight:1.8,margin:0,position:'relative',letterSpacing:.3}}>{generalInfo.desc}</p>
            {TRIVIA[generalInfo.name]&&(
              <div onClick={()=>soundsRef.current?.trivia()} style={{marginTop:10,padding:'8px 10px',background:'rgba(255,200,40,.06)',border:'1px solid rgba(255,200,40,.25)',borderRadius:4,position:'relative',cursor:'pointer'}}>
                <div style={{color:'#ffd700',fontSize:10,fontWeight:700,letterSpacing:1,marginBottom:5}}>💡 {generalInfo.name}蘊蓄！</div>
                <p style={{color:'rgba(225,205,155,.78)',fontSize:11,lineHeight:1.75,margin:0,letterSpacing:.3}}>{TRIVIA[generalInfo.name]}</p>
              </div>
            )}
            {/* クエストボタン（近くにいるとき表示） */}
            {(()=>{
              const q=GENERAL_QUESTS[generalInfo.name];
              const isNearby=nearbyGeneral?.name===generalInfo.name;
              const hasQuest=!!q&&!activeQuest&&!companions.some(c=>c.name===generalInfo.name);
              if(!isNearby||!hasQuest)return null;
              return(
                <div style={{marginTop:10,padding:'8px 10px',background:'rgba(255,200,60,.08)',border:'1px solid rgba(255,200,60,.3)',borderRadius:4,position:'relative'}}>
                  <div style={{color:'rgba(255,200,80,.75)',fontSize:10,marginBottom:6}}>📜 {q.questDesc}</div>
                  <button onClick={e=>{e.stopPropagation();acceptQuestRef.current&&acceptQuestRef.current(generalInfo);setGeneralInfo(null);}}
                    style={{width:'100%',background:'rgba(255,200,60,.18)',border:'1px solid rgba(255,200,60,.55)',color:'#ffd700',fontSize:13,padding:'6px',borderRadius:3,cursor:'pointer',fontFamily:'inherit',fontWeight:700,letterSpacing:2}}>
                    🐾 仲間にする！
                  </button>
                </div>
              );
            })()}
            <div style={{marginTop:7,textAlign:'right',position:'relative'}}>
              <span style={{color:'rgba(160,130,70,.4)',fontSize:9,letterSpacing:1}}>✕ タップして閉じる</span>
            </div>
          </div>
        </div>
        );
      })()}

      {/* ── 巻物カウンター（左上） ── */}
      <div onClick={()=>setShowScrollPanel(v=>!v)}
        style={{position:'absolute',top:140,left:16,cursor:'pointer',userSelect:'none'}}>
        <div style={{background:'rgba(8,6,14,.85)',border:'1px solid rgba(212,170,34,.4)',borderRadius:4,padding:'5px 10px',display:'flex',alignItems:'center',gap:6}}>
          <span style={{fontSize:13}}>📜</span>
          <span style={{color:'rgba(212,170,34,.85)',fontSize:11,letterSpacing:1,fontWeight:700}}>
            巻物 {scrollsCollected.length}/{SCROLLS.length}
          </span>
          {scrollsCollected.length===SCROLLS.length&&<span style={{fontSize:11}}>✅</span>}
        </div>
      </div>
      {/* ── 巻物一覧パネル ── */}
      {showScrollPanel&&(
        <div onClick={()=>setShowScrollPanel(false)}
          style={{position:'fixed',inset:0,zIndex:90,display:'flex',alignItems:'flex-start',justifyContent:'flex-start',paddingTop:170,paddingLeft:16,background:'rgba(0,0,0,.55)'}}>
          <div onClick={e=>e.stopPropagation()}
            style={{width:'min(300px,85vw)',background:'rgba(8,6,14,.97)',border:'1px solid rgba(212,170,34,.5)',borderRadius:8,padding:'12px 14px',maxHeight:'60vh',overflowY:'auto'}}>
            <div style={{color:'rgba(212,170,34,.8)',fontSize:12,fontWeight:700,letterSpacing:2,marginBottom:10}}>📜 巻物コレクション</div>
            {SCROLLS.map(s=>{
              const got=scrollsCollected.includes(s.id);
              const c='#'+s.color.toString(16).padStart(6,'0');
              return(
                <div key={s.id} style={{display:'flex',gap:8,alignItems:'flex-start',marginBottom:8,opacity:got?1:.4}}>
                  <span style={{fontSize:14,flexShrink:0}}>{got?s.icon:'❓'}</span>
                  <div>
                    <div style={{color:got?c:'rgba(150,130,80,.5)',fontSize:11,fontWeight:700,letterSpacing:.5}}>
                      {got?s.name:'???'} <span style={{color:'rgba(150,120,60,.5)',fontSize:9}}>{s.rarity}</span>
                    </div>
                    {got&&<div style={{color:'rgba(200,180,130,.65)',fontSize:10,lineHeight:1.6,marginTop:2}}>{s.desc.slice(0,50)}…</div>}
                    {got&&TRIVIA[s.name]&&<div style={{color:'#ffd70088',fontSize:9,marginTop:3}}>💡 蘊蓄あり</div>}
                  </div>
                </div>
              );
            })}
            {scrollsCollected.length===SCROLLS.length&&(
              <div style={{marginTop:10,padding:'8px',background:'rgba(255,200,0,.1)',border:'1px solid rgba(255,200,0,.3)',borderRadius:4,color:'#ffd700',fontSize:11,textAlign:'center',letterSpacing:1}}>
                🎉 全巻物を収集！天下一の蔵書家！
              </div>
            )}
          </div>
        </div>
      )}
      {/* ── 巻物発見バナー ── */}
      {newScroll&&(()=>{
        const c='#'+newScroll.color.toString(16).padStart(6,'0');
        const isLegend=newScroll.id==='s8';
        return(
        <div style={{position:'absolute',top:isLegend?'30%':'25%',left:'50%',transform:'translateX(-50%)',zIndex:70,pointerEvents:'none',textAlign:'center'}}>
          <div style={{background:`linear-gradient(160deg,rgba(8,6,14,.97),rgba(14,10,6,.98))`,border:`2px solid ${c}${isLegend?'cc':'77'}`,borderRadius:10,padding:isLegend?'16px 28px':'12px 22px',boxShadow:`0 0 ${isLegend?80:40}px ${c}${isLegend?'55':'33'}`,maxWidth:360}}>
            {isLegend&&<div style={{color:'#ff4400',fontSize:11,letterSpacing:4,marginBottom:4}}>✨ 伝説の書物を発見！！ ✨</div>}
            <div style={{color:'rgba(200,170,80,.6)',fontSize:10,letterSpacing:3,marginBottom:4}}>📜 巻物を発見！</div>
            <div style={{color:c,fontSize:isLegend?22:18,fontWeight:700,letterSpacing:3,fontFamily:'"Noto Serif SC",serif',textShadow:`0 0 15px ${c}`,marginBottom:6}}>
              {newScroll.icon} {newScroll.name}
            </div>
            <div style={{color:`${c}88`,fontSize:10,letterSpacing:1,marginBottom:8}}>{newScroll.rarity}</div>
            <div style={{height:1,background:`${c}33`,margin:'6px 0 8px'}}/>
            <p style={{color:'rgba(230,210,165,.8)',fontSize:11,lineHeight:1.8,margin:0,letterSpacing:.3}}>{newScroll.desc.slice(0,80)}…</p>
            <div style={{marginTop:6,color:'rgba(160,130,60,.4)',fontSize:9}}>巻物 {scrollsCollected.length}/{SCROLLS.length}</div>
          </div>
        </div>
        );
      })()}
      {/* ── バリアメッセージ ── */}
      {barrierMsg&&(
        <div style={{position:'absolute',top:'35%',left:'50%',transform:'translate(-50%,-50%)',zIndex:80,pointerEvents:'none',textAlign:'center'}}>
          <div style={{background:'rgba(8,4,2,.96)',border:`2px solid ${barrierMsg.color}aa`,borderRadius:10,padding:'16px 28px',boxShadow:`0 0 50px ${barrierMsg.color}44`,maxWidth:340}}>
            <div style={{fontSize:32,marginBottom:8}}>🚧</div>
            <div style={{color:barrierMsg.color,fontSize:15,fontWeight:700,letterSpacing:2,marginBottom:8}}>{barrierMsg.name}に阻まれた！</div>
            <div style={{height:1,background:`${barrierMsg.color}44`,margin:'6px 0 10px'}}/>
            <div style={{color:'rgba(230,205,160,.85)',fontSize:12,lineHeight:1.85,whiteSpace:'pre-line'}}>{barrierMsg.message}</div>
            <div style={{marginTop:8,color:`${barrierMsg.color}99`,fontSize:10,letterSpacing:1}}>必要な仲間：{barrierMsg.reqLabel}</div>
          </div>
        </div>
      )}
      {/* ── 特別仲間ダイアログ（ラクダ等） ── */}
      {specialCompDialog&&(()=>{
        const c=specialCompDialog.color||'#d4a050';
        const isAlready=specialCompanionsRef.current.some(sc=>sc.name===specialCompDialog.name);
        return(
        <div onClick={e=>e.target===e.currentTarget&&setSpecialCompDialog(null)}
          style={{position:'fixed',inset:0,zIndex:100,display:'flex',alignItems:'center',justifyContent:'center',background:'rgba(0,0,0,.78)'}}>
          <div style={{width:'min(400px,90vw)',background:'linear-gradient(160deg,rgba(10,8,4,.98),rgba(16,12,6,.99))',border:`2px solid ${c}55`,borderRadius:12,overflow:'hidden',boxShadow:`0 0 60px ${c}22`}}>
            <div style={{background:`${c}18`,padding:'14px 18px',borderBottom:`1px solid ${c}33`,textAlign:'center'}}>
              <div style={{fontSize:40,lineHeight:1,marginBottom:6}}>{specialCompDialog.emoji}</div>
              <div style={{color:c,fontSize:20,fontWeight:700,letterSpacing:4,fontFamily:'"Noto Serif SC",serif'}}>{specialCompDialog.name}</div>
              <div style={{color:'rgba(150,220,150,.8)',fontSize:11,marginTop:4}}>✨ 特技：{specialCompDialog.skill}</div>
            </div>
            <div style={{padding:'14px 18px 10px'}}>
              <p style={{color:'rgba(232,212,168,.85)',fontSize:12,lineHeight:1.85,margin:0}}>{specialCompDialog.desc}</p>
              {TRIVIA[specialCompDialog.name]&&(
                <div style={{marginTop:8,padding:'7px 10px',background:'rgba(255,200,40,.06)',border:'1px solid rgba(255,200,40,.25)',borderRadius:4}}>
                  <div style={{color:'#ffd700',fontSize:10,fontWeight:700,letterSpacing:1,marginBottom:4}}>💡 {specialCompDialog.name}蘊蓄！</div>
                  <p style={{color:'rgba(220,200,148,.75)',fontSize:11,lineHeight:1.75,margin:0}}>{TRIVIA[specialCompDialog.name]}</p>
                </div>
              )}
            </div>
            <div style={{display:'flex',gap:12,justifyContent:'center',padding:'0 18px 16px'}}>
              {isAlready?(
                <div style={{color:'rgba(150,200,100,.7)',fontSize:12,padding:'8px',textAlign:'center'}}>✅ すでに仲間です！</div>
              ):(
                <>
                  <button onClick={e=>{e.stopPropagation();
                    specialCompanionsRef.current=[...specialCompanionsRef.current,{name:specialCompDialog.name}];
                    acceptSpecialCompRef.current&&acceptSpecialCompRef.current(specialCompDialog.name);
                    setSpecialCompDialog(null);
                    setNewCompanion({name:specialCompDialog.name,title:'特別な仲間',k:-1,color:c,stats:{特技:'エリア解放'},desc:specialCompDialog.desc});
                    setTimeout(()=>setNewCompanion(null),4000);
                  }} style={{background:`${c}22`,border:`1px solid ${c}77`,color:c,fontSize:13,padding:'8px 24px',borderRadius:4,cursor:'pointer',fontFamily:'inherit',fontWeight:700,letterSpacing:2}}>
                    🐾 仲間にする！
                  </button>
                  <button onClick={()=>setSpecialCompDialog(null)} style={{background:'rgba(255,255,255,.06)',border:'1px solid rgba(255,255,255,.12)',color:'rgba(200,175,110,.6)',fontSize:12,padding:'8px 18px',borderRadius:4,cursor:'pointer',fontFamily:'inherit'}}>
                    またあとで
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
        );
      })()}
      {/* ── 仲間ロースターパネル（左下） ── */}
      {companions.length>0&&!showEnding&&(
        <div style={{position:'absolute',bottom:70,left:16,pointerEvents:'none',maxWidth:200}}>
          <div style={{fontSize:10,color:'rgba(255,200,80,.7)',letterSpacing:2,marginBottom:4,fontWeight:700}}>
            🐾 仲間 {companions.length}/{GENERALS.length}人
          </div>
          <div style={{display:'flex',flexWrap:'wrap',gap:4}}>
            {companions.map(g=>{
              const c=g.k===0?'#4a90d9':g.k===1?'#4ade80':'#f87171';
              return(
                <div key={g.name} style={{background:`${c}22`,border:`1px solid ${c}55`,borderRadius:3,padding:'2px 7px',display:'flex',alignItems:'center',gap:4}}>
                  <span style={{width:6,height:6,borderRadius:'50%',background:c,display:'inline-block',flexShrink:0}}/>
                  <span style={{color:'rgba(240,220,160,.9)',fontSize:10,letterSpacing:.5}}>{g.name}</span>
                </div>
              );
            })}
          </div>
          {companions.length<GENERALS.length&&(
            <div style={{marginTop:5,color:'rgba(180,150,60,.4)',fontSize:9,letterSpacing:.5}}>
              あと{GENERALS.length-companions.length}人……きびだんご（クエスト）を渡そう
            </div>
          )}
        </div>
      )}

      {/* ── 仲間加入バナー ── */}
      {newCompanion&&(()=>{
        const c=newCompanion.color||(newCompanion.k===0?'#4a90d9':newCompanion.k===1?'#4ade80':'#f87171');
        const kc=newCompanion.k===0?'rgba(37,99,235,.18)':newCompanion.k===1?'rgba(22,163,74,.18)':'rgba(220,38,38,.18)';
        return(
        <div style={{position:'absolute',top:'28%',left:'50%',transform:'translateX(-50%)',zIndex:60,pointerEvents:'none',textAlign:'center',animation:'fadeInUp .4s ease'}}>
          <div style={{background:`linear-gradient(160deg,rgba(8,6,14,.97),rgba(14,10,8,.98))`,border:`2px solid ${c}88`,borderRadius:10,padding:'14px 28px 12px',boxShadow:`0 0 60px ${c}44,0 0 0 4px ${c}22`,minWidth:280}}>
            <div style={{position:'absolute',inset:0,background:kc,borderRadius:8,pointerEvents:'none'}}/>
            <div style={{color:'rgba(255,220,100,.7)',fontSize:11,letterSpacing:4,marginBottom:4,position:'relative'}}>🐾 なかまになった！</div>
            <div style={{color:c,fontSize:26,fontWeight:700,letterSpacing:5,fontFamily:'"Noto Serif SC",serif',textShadow:`0 0 20px ${c}`,position:'relative',marginBottom:4}}>{newCompanion.name}</div>
            <div style={{color:'rgba(200,175,100,.6)',fontSize:11,letterSpacing:.5,position:'relative'}}>{newCompanion.title}</div>
            <div style={{marginTop:8,display:'flex',justifyContent:'center',gap:6,position:'relative'}}>
              {Object.entries(newCompanion.stats).map(([k,v])=>(
                <div key={k} style={{textAlign:'center'}}>
                  <div style={{color:'rgba(200,175,80,.5)',fontSize:8,letterSpacing:.5}}>{k}</div>
                  <div style={{color:c,fontSize:12,fontWeight:700}}>{v}</div>
                </div>
              ))}
            </div>
            <div style={{marginTop:8,color:'rgba(180,150,60,.45)',fontSize:9,position:'relative'}}>
              仲間 {companionsRef.current.length}/{GENERALS.length}人
            </div>
          </div>
        </div>
        );
      })()}

      {/* ── 全員集合エンディング ── */}
      {showEnding&&(
        <div style={{position:'fixed',inset:0,zIndex:200,background:'rgba(0,0,0,.92)',display:'flex',alignItems:'center',justifyContent:'center'}}>
          <div style={{textAlign:'center',maxWidth:500,padding:24}}>
            <div style={{fontSize:48,marginBottom:16}}>🎉</div>
            <div style={{color:'#ffd700',fontSize:26,fontWeight:700,letterSpacing:6,fontFamily:'"Noto Serif SC",serif',textShadow:'0 0 30px rgba(255,200,0,.8)',marginBottom:12}}>
              全員集合！
            </div>
            <div style={{height:1,background:'linear-gradient(to right,transparent,rgba(255,200,60,.5),transparent)',margin:'10px 0 16px'}}/>
            <div style={{color:'rgba(240,220,160,.85)',fontSize:13,lineHeight:1.9,letterSpacing:.3,marginBottom:16}}>
              おめでとう！三国志の英雄たちが全員あなたの仲間になった。<br/>
              諸葛亮・関羽・曹操・孫権……この豪華すぎる布陣、<br/>史実でこれが実現してたら三国時代は一瞬で終わってた。
            </div>
            <div style={{display:'flex',flexWrap:'wrap',gap:6,justifyContent:'center',marginBottom:20}}>
              {companions.map(g=>{
                const c=g.k===0?'#4a90d9':g.k===1?'#4ade80':'#f87171';
                return(
                  <span key={g.name} style={{color:c,fontSize:13,fontWeight:700,fontFamily:'"Noto Serif SC",serif',border:`1px solid ${c}55`,padding:'3px 10px',borderRadius:4,background:`${c}15`}}>
                    {g.name}
                  </span>
                );
              })}
            </div>
            <div style={{color:'rgba(160,130,70,.55)',fontSize:11,marginBottom:16}}>訪問地：{companions.length}/10人 ✅</div>
            <button onClick={()=>setShowEnding(false)} style={{background:'rgba(255,200,60,.15)',border:'1px solid rgba(255,200,60,.5)',color:'#ffd700',fontSize:13,padding:'8px 28px',borderRadius:4,cursor:'pointer',fontFamily:'inherit',letterSpacing:2}}>
              旅を続ける
            </button>
          </div>
        </div>
      )}
      {/* ── イベントダイアログ（竹・金印・卑弥呼） ── */}
      {eventDialog&&(()=>{
        const c=eventDialog.color||'#ffd700';
        const dlg=eventDialog.pages[eventPage];
        const isLast=eventPage>=eventDialog.pages.length-1;
        const handleClose=()=>{
          if(eventDialog.type==='goldSeal'){hasGoldSealRef.current=true;setHasGoldSeal(true);}
          if(eventDialog.type==='himiko'){
            setHimikoJoined(true);
            specialCompanionsRef.current=[...specialCompanionsRef.current,{name:'卑弥呼'}];
            setNewCompanion({name:'卑弥呼',title:'親魏倭王・邪馬壹國女王',k:-1,color:'#cc88ff',
              stats:{占い:'◎',鬼道:'◎'},desc:'鬼道スキル持ちの倭国女王。邪馬台国の場所は永遠に答えない。'});
            setTimeout(()=>setNewCompanion(null),4500);
          }
          setEventDialog(null);setEventPage(0);eventBlockRef.current=false;
        };
        return(
        <div style={{position:'fixed',inset:0,zIndex:110,display:'flex',flexDirection:'column',justifyContent:'flex-end',background:'rgba(0,0,0,.45)',pointerEvents:'auto'}}>
          {/* 上部タイトル */}
          <div style={{position:'absolute',top:'30%',left:'50%',transform:'translateX(-50%)',textAlign:'center',pointerEvents:'none'}}>
            <div style={{color:c,fontSize:20,fontWeight:700,letterSpacing:4,fontFamily:'"Noto Serif SC",serif',textShadow:`0 0 20px ${c}`}}>
              {eventDialog.icon} {eventDialog.title}
            </div>
          </div>
          {/* ダイアログ本体 */}
          <div style={{background:'linear-gradient(0deg,rgba(6,4,10,.98),rgba(10,8,14,.95))',borderTop:`2px solid ${c}55`,padding:'16px 20px 14px'}}>
            {/* プログレス */}
            <div style={{height:2,background:'rgba(255,255,255,.08)',borderRadius:1,marginBottom:12}}>
              <div style={{height:'100%',width:`${(eventPage+1)/eventDialog.pages.length*100}%`,background:c,borderRadius:1,transition:'width .3s'}}/>
            </div>
            {/* セリフ */}
            <div style={{display:'flex',gap:12,alignItems:'flex-start',marginBottom:10}}>
              <div style={{fontSize:36,lineHeight:1,flexShrink:0}}>{dlg.emoji}</div>
              <div style={{flex:1}}>
                <div style={{color:c,fontSize:12,fontWeight:700,letterSpacing:1,marginBottom:5}}>{dlg.speaker}</div>
                <div style={{color:'rgba(240,222,170,.92)',fontSize:13,lineHeight:1.85,letterSpacing:.3,whiteSpace:'pre-line'}}>{dlg.text}</div>
              </div>
            </div>
            {/* ボタン */}
            <div style={{display:'flex',justifyContent:'flex-end',gap:10}}>
              {eventPage>0&&<button onClick={()=>setEventPage(p=>p-1)} style={{background:'rgba(255,255,255,.06)',border:'1px solid rgba(255,255,255,.15)',color:'rgba(200,175,110,.7)',fontSize:12,padding:'6px 16px',borderRadius:4,cursor:'pointer',fontFamily:'inherit'}}>← 戻る</button>}
              {!isLast
                ?<button onClick={()=>setEventPage(p=>p+1)} style={{background:`${c}22`,border:`1px solid ${c}77`,color:c,fontSize:14,padding:'8px 28px',borderRadius:4,cursor:'pointer',fontFamily:'inherit',fontWeight:700,letterSpacing:2}}>次へ →</button>
                :<button onClick={handleClose} style={{background:`${c}22`,border:`1px solid ${c}77`,color:c,fontSize:14,padding:'8px 28px',borderRadius:4,cursor:'pointer',fontFamily:'inherit',fontWeight:700,letterSpacing:2}}>✅ 了解！</button>
              }
            </div>
          </div>
        </div>
        );
      })()}
      {/* ストーリーモーダル */}
      {storyModal&&(()=>{
        const c='#'+storyModal.color.toString(16).padStart(6,'0');
        const dlg=storyModal.dialogues[storyPage];
        return(
        <div onClick={e=>e.target===e.currentTarget&&setStoryModal(null)}
          style={{position:'fixed',inset:0,zIndex:100,display:'flex',alignItems:'center',justifyContent:'center',background:'rgba(0,0,0,.80)'}}>
          <div style={{width:'min(500px,93vw)',background:'linear-gradient(160deg,rgba(10,8,4,.99),rgba(16,12,6,.99))',border:`2px solid ${c}55`,borderRadius:12,overflow:'hidden',boxShadow:`0 0 80px rgba(0,0,0,.9),0 0 40px ${c}22`}}>
            {/* ヘッダー */}
            <div style={{background:`${c}18`,padding:'12px 16px 10px',borderBottom:`1px solid ${c}33`}}>
              <div style={{display:'flex',alignItems:'center',gap:10}}>
                <span style={{fontSize:22,lineHeight:1}}>{storyModal.icon}</span>
                <div style={{flex:1}}>
                  <div style={{color:c,fontSize:15,fontWeight:700,letterSpacing:3,fontFamily:'"Noto Serif SC",serif'}}>{storyModal.title}</div>
                  <div style={{color:'rgba(200,175,110,.55)',fontSize:10,marginTop:1}}>{storyModal.subtitle}</div>
                </div>
                <span style={{color:'rgba(180,150,70,.45)',fontSize:11,flexShrink:0}}>{storyPage+1}/{storyModal.dialogues.length}</span>
                <button onClick={()=>setStoryModal(null)} style={{background:'none',border:'none',color:'rgba(180,150,70,.5)',fontSize:20,cursor:'pointer',padding:'0 4px',lineHeight:1,marginLeft:4}}>✕</button>
              </div>
              <div style={{height:2,background:'rgba(255,255,255,.08)',borderRadius:1,marginTop:8}}>
                <div style={{height:'100%',width:`${(storyPage+1)/storyModal.dialogues.length*100}%`,background:c,borderRadius:1,transition:'width .3s ease'}}/>
              </div>
            </div>
            {/* 会話エリア */}
            <div style={{padding:'16px 16px 12px',minHeight:150}}>
              <div style={{display:'flex',alignItems:'center',gap:7,marginBottom:9}}>
                <span style={{fontSize:20,lineHeight:1}}>{dlg.emoji}</span>
                <span style={{color:c,fontSize:12,fontWeight:700,letterSpacing:.5}}>{dlg.speaker}</span>
              </div>
              <div style={{background:'rgba(255,255,255,.04)',border:`1px solid ${c}20`,borderRadius:8,padding:'10px 14px'}}>
                <p style={{color:'rgba(242,222,172,.92)',fontSize:13,lineHeight:1.9,margin:0,letterSpacing:.3,whiteSpace:'pre-line'}}>{dlg.text}</p>
              </div>
            </div>
            {/* ボタン */}
            <div style={{display:'flex',justifyContent:'flex-end',gap:10,padding:'0 16px 14px'}}>
              {storyPage>0&&(
                <button onClick={()=>setStoryPage(p=>p-1)} style={{background:'rgba(255,255,255,.06)',border:'1px solid rgba(255,255,255,.15)',color:'rgba(200,175,110,.7)',fontSize:12,padding:'6px 16px',borderRadius:4,cursor:'pointer',fontFamily:'inherit',letterSpacing:1}}>← 戻る</button>
              )}
              {storyPage<storyModal.dialogues.length-1
                ?<button onClick={()=>setStoryPage(p=>p+1)} style={{background:`${c}22`,border:`1px solid ${c}66`,color:c,fontSize:13,padding:'6px 22px',borderRadius:4,cursor:'pointer',fontFamily:'inherit',fontWeight:700,letterSpacing:1}}>次へ →</button>
                :<button onClick={()=>setStoryModal(null)} style={{background:`${c}22`,border:`1px solid ${c}66`,color:c,fontSize:13,padding:'6px 22px',borderRadius:4,cursor:'pointer',fontFamily:'inherit',fontWeight:700,letterSpacing:1}}>✅ 完了！</button>
              }
            </div>
          </div>
        </div>
        );
      })()}
      {/* クエスト完了バナー */}
      {questComplete&&(
        <div style={{position:'absolute',top:'38%',left:'50%',transform:'translate(-50%,-50%)',zIndex:50,pointerEvents:'none',textAlign:'center'}}>
          <div style={{background:'linear-gradient(160deg,rgba(12,10,4,.97),rgba(20,16,6,.98))',border:'2px solid rgba(255,200,60,.7)',borderRadius:8,padding:'18px 28px 16px',boxShadow:'0 0 60px rgba(255,200,0,.3),0 0 0 4px rgba(180,140,40,.15)',maxWidth:380}}>
            <div style={{color:'#ffd700',fontSize:22,fontWeight:700,letterSpacing:6,fontFamily:'"Noto Serif SC",serif',textShadow:'0 0 20px rgba(255,200,0,.8)',marginBottom:6}}>クエスト達成！</div>
            <div style={{height:1,background:'linear-gradient(to right,transparent,rgba(255,200,60,.5),transparent)',margin:'6px 0 10px'}}/>
            <div style={{color:'#fde68a',fontSize:16,fontWeight:700,letterSpacing:2,marginBottom:8}}>🏆 {questComplete.reward}</div>
            <div style={{color:'rgba(230,210,160,.8)',fontSize:11,lineHeight:1.8,letterSpacing:.3}}>{questComplete.rewardDesc}</div>
          </div>
        </div>
      )}
      {/* 武将近接セリフバブル */}
      {nearbyGeneral&&!cityInfo&&(()=>{
        const q=GENERAL_QUESTS[nearbyGeneral.name];
        const kCol=nearbyGeneral.k===0?'#4a90d9':nearbyGeneral.k===1?'#4ade80':'#f87171';
        const kBg=nearbyGeneral.k===0?'rgba(37,99,235,.10)':nearbyGeneral.k===1?'rgba(22,163,74,.10)':'rgba(220,38,38,.10)';
        const dlg=q?.dialogues?.[dialogueIdx%(q?.dialogues?.length||1)]||'';
        const hasQuest=!!q&&!activeQuest;
        return(
        <div style={{position:'absolute',bottom:104,left:'50%',transform:'translateX(-50%)',width:'min(380px,86vw)',zIndex:20}}>
          <div style={{background:'linear-gradient(160deg,rgba(10,8,4,.95),rgba(16,12,6,.97))',border:`1px solid ${kCol}55`,borderRadius:8,padding:'10px 14px 10px',boxShadow:`0 0 30px ${kCol}22`,position:'relative',overflow:'hidden'}}>
            <div style={{position:'absolute',inset:0,background:kBg,pointerEvents:'none'}}/>
            <div style={{position:'absolute',bottom:-8,left:'50%',transform:'translateX(-50%)',width:0,height:0,borderLeft:'8px solid transparent',borderRight:'8px solid transparent',borderTop:`8px solid ${kCol}55`}}/>
            <div style={{display:'flex',alignItems:'center',gap:8,marginBottom:6,position:'relative'}}>
              <span style={{color:kCol,fontSize:14,fontWeight:700,letterSpacing:3,fontFamily:'"Noto Serif SC",serif',textShadow:`0 0 8px ${kCol}66`}}>◆ {nearbyGeneral.name}</span>
              <span style={{color:'rgba(200,175,100,.55)',fontSize:10,letterSpacing:.5}}>{nearbyGeneral.title}</span>
            </div>
            {dlg&&<p style={{color:'rgba(240,220,170,.88)',fontSize:12,lineHeight:1.8,margin:'0 0 8px',position:'relative',letterSpacing:.3}}>「{dlg}」</p>}
            {hasQuest&&(
              <div style={{display:'flex',alignItems:'center',gap:8,position:'relative'}}>
                <span style={{color:'rgba(255,200,80,.7)',fontSize:10,letterSpacing:.5,flex:1}}>📜 {q.questDesc}</span>
                <button onClick={e=>{e.stopPropagation();acceptQuestRef.current&&acceptQuestRef.current(nearbyGeneral);}} style={{background:`${kCol}22`,border:`1px solid ${kCol}66`,color:kCol,fontSize:11,padding:'3px 12px',borderRadius:3,cursor:'pointer',letterSpacing:1,fontFamily:'inherit',flexShrink:0}}>🐾 仲間にする！</button>
              </div>
            )}
            {activeQuest&&activeQuest.gen?.name===nearbyGeneral.name&&(
              <div style={{color:'rgba(150,230,120,.7)',fontSize:10,letterSpacing:.5,position:'relative'}}>⚔ 進行中：{activeQuest.targetCity}へ向かえ</div>
            )}
          </div>
        </div>
        );
      })()}
      {/* アクティブクエストトラッカー */}
      {activeQuest&&(
        <div style={{position:'absolute',top:130,left:16,pointerEvents:'none'}}>
          <div style={{background:'rgba(8,6,14,.88)',border:'1px solid rgba(180,140,50,.4)',borderRadius:4,padding:'7px 10px',maxWidth:180,boxShadow:'0 0 20px rgba(0,0,0,.5)'}}>
            <div style={{color:'rgba(255,200,70,.8)',fontSize:10,fontWeight:700,letterSpacing:2,marginBottom:4}}>📜 クエスト進行中</div>
            <div style={{color:'rgba(230,210,160,.7)',fontSize:10,lineHeight:1.6,letterSpacing:.3}}>{activeQuest.questDesc}</div>
            <div style={{marginTop:4,color:'rgba(150,210,150,.8)',fontSize:11,fontWeight:700}}>→ {activeQuest.targetCity}へ</div>
          </div>
        </div>
      )}
      {cityInfo&&(()=>{
        const kMeta={
          0:{label:'魏',color:'#4a90d9',bg:'rgba(37,99,235,.13)'},
          1:{label:'蜀',color:'#4ade80',bg:'rgba(22,163,74,.13)'},
          2:{label:'呉',color:'#f87171',bg:'rgba(220,38,38,.13)'},
          4:{label:'倭',color:'#fbbf24',bg:'rgba(232,160,32,.13)'},
          5:{label:'異民族',color:'#fb923c',bg:'rgba(192,104,24,.13)'},
          6:{label:'絲綢之路',color:'#f5c842',bg:'rgba(212,170,34,.13)'},
          7:{label:'地形・自然',color:'#7dd3fc',bg:'rgba(125,211,252,.10)'},
          8:{label:'インド',color:'#fb923c',bg:'rgba(224,120,32,.13)'},
          9:{label:'東南アジア',color:'#34d399',bg:'rgba(32,176,144,.13)'},
          '-2':{label:'古戦場',color:'#f97316',bg:'rgba(239,68,68,.13)'},
          '-3':{label:'🚂 時代エラー',color:'#60a5fa',bg:'rgba(37,99,235,.15)'},
        };
        const km=kMeta[cityInfo.k]||{label:'',color:'#aaa',bg:'rgba(255,255,255,.06)'};
        return(
        <div onClick={()=>setCityInfo(null)} style={{position:'absolute',bottom:16,left:'50%',transform:'translateX(-50%)',width:'min(400px,88vw)',cursor:'pointer',zIndex:10}}>
          {/* 外枠（二重罫線風） */}
          <div style={{
            background:`linear-gradient(160deg,rgba(18,14,8,.97) 0%,rgba(12,10,6,.98) 100%)`,
            border:`1px solid rgba(200,165,80,.45)`,
            borderRadius:4,
            boxShadow:`0 0 0 3px rgba(180,140,50,.12), 0 8px 40px rgba(0,0,0,.7), inset 0 0 40px rgba(180,130,40,.04)`,
            padding:'12px 14px 10px',
            position:'relative',
            overflow:'hidden',
          }}>
            {/* 背景の薄い国色 */}
            <div style={{position:'absolute',inset:0,background:km.bg,pointerEvents:'none'}}/>
            {/* 四隅の飾り */}
            {['0 0','0 auto','auto 0','auto auto'].map((m,i)=>(
              <div key={i} style={{position:'absolute',top:i<2?6:'auto',bottom:i>=2?6:'auto',left:i%2===0?6:'auto',right:i%2===1?6:'auto',width:12,height:12,
                borderTop:i<2?'1px solid rgba(200,165,60,.6)':'none',
                borderBottom:i>=2?'1px solid rgba(200,165,60,.6)':'none',
                borderLeft:i%2===0?'1px solid rgba(200,165,60,.6)':'none',
                borderRight:i%2===1?'1px solid rgba(200,165,60,.6)':'none',
              }}/>
            ))}
            {/* ヘッダー行 */}
            <div style={{display:'flex',alignItems:'center',gap:10,marginBottom:10,position:'relative'}}>
              <span style={{color:'#f5dfa0',fontSize:19,fontWeight:700,letterSpacing:4,fontFamily:'"Noto Serif SC","Noto Serif JP",serif',textShadow:`0 0 12px ${km.color}88,0 1px 3px rgba(0,0,0,.8)`}}>{cityInfo.name}</span>
              {cityInfo.sub&&<span style={{color:'rgba(200,175,110,.65)',fontSize:10,letterSpacing:.5,flexShrink:0}}>{cityInfo.sub}</span>}
              <span style={{marginLeft:'auto',color:km.color,fontSize:11,border:`1px solid ${km.color}66`,padding:'1px 8px',borderRadius:2,letterSpacing:1,flexShrink:0,background:`${km.color}18`}}>{km.label}</span>
            </div>
            {/* 区切り線 */}
            <div style={{height:1,background:'linear-gradient(to right,transparent,rgba(200,165,60,.4) 20%,rgba(200,165,60,.4) 80%,transparent)',marginBottom:10}}/>
            {/* 現代地名 */}
            {cityInfo.modern&&(
              <div style={{display:'flex',alignItems:'center',gap:6,marginBottom:8,position:'relative'}}>
                <span style={{color:'rgba(140,185,220,.55)',fontSize:10,letterSpacing:.5,flexShrink:0}}>現代地名</span>
                <div style={{flex:1,height:'1px',background:'rgba(140,185,220,.15)'}}/>
                <span style={{color:'rgba(180,215,245,.8)',fontSize:12,letterSpacing:.5}}>{cityInfo.modern}</span>
              </div>
            )}
            {/* 本文 */}
            <p style={{color:'rgba(230,215,175,.85)',fontSize:12,lineHeight:1.8,margin:0,position:'relative',letterSpacing:.3}}>{cityInfo.desc}</p>
            {TRIVIA[cityInfo.name]&&(
              <div style={{marginTop:10,padding:'8px 10px',background:'rgba(255,200,40,.06)',border:'1px solid rgba(255,200,40,.25)',borderRadius:4,position:'relative'}}>
                <div style={{color:'#ffd700',fontSize:10,fontWeight:700,letterSpacing:1,marginBottom:5}}>💡 {cityInfo.name}蘊蓄！</div>
                <p style={{color:'rgba(225,205,155,.78)',fontSize:11,lineHeight:1.75,margin:0,letterSpacing:.3}}>{TRIVIA[cityInfo.name]}</p>
              </div>
            )}
            <div style={{marginTop:7,textAlign:'right',position:'relative'}}>
              <span style={{color:'rgba(160,130,70,.4)',fontSize:9,letterSpacing:1}}>✕ タップして閉じる</span>
            </div>
          </div>
        </div>
        );
      })()}
    </div>
  );
}
