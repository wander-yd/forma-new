// Draws the pictures in this folder: node gen.cjs [names] (Playwright needed). The styles are the planner pictures'.
const fs=require('fs'),path=require('path');const {chromium}=require('playwright');
const OUT=path.join(__dirname,'..');const css=fs.readFileSync(path.join(__dirname,'../../planner-levels/source/common.css'),'utf8');
const O='#e0a13c',G='#3fa776';
const DOT={b:'#9aa0aa',w:'#e8913a',d:'#3fa776'};
const card=(t,x='',s='')=>`<div class="card ${x}" style="--c:${O};${s}"><div class="t">${t}</div></div>`;
const col=(h,k,cards)=>`<div class="col"><div class="ch">${h}<b>${k}</b></div>${cards.join('')}</div>`;
const board=(cols,w=560)=>`<div class="box" style="width:${w}px"><div class="head"><div class="path"><span class="now">Thesis</span></div><span class="range">Kanban view</span><span class="sp"></span><span class="ib">Display</span><span class="ib">⋯</span></div><div class="cols" style="min-height:150px">${cols}</div></div>`;
const nd=(x,y,t,c,W=92)=>`<rect x="${x}" y="${y-17}" width="${W}" height="34" rx="7" fill="#fff" stroke="${c}" stroke-width="1.5"/><text x="${x+W/2}" y="${y+5}" text-anchor="middle" font-weight="600">${t}</text>`;
const ln=(x,y,X,Y)=>`<path d="M${x} ${y}C${(x+X)/2} ${y} ${(x+X)/2} ${Y} ${X} ${Y}" fill="none" stroke="#b9b9b9" stroke-width="1.8"/>`;
const leaf=(t,s,y,hot)=>`${ln(296,110,322,y)}<circle cx="332" cy="${y}" r="5" fill="${DOT[s]}"/>${hot?`<rect x="323" y="${y-13}" width="${t.length*7+26}" height="26" rx="6" fill="none" stroke="#7b6cd9" stroke-width="2"/>`:''}<text x="343" y="${y+5}" ${s==='d'?'fill="#999" text-decoration="line-through"':''}>${t}</text>`;
const map=(leaves,sel)=>`<svg width="470" height="330" style="position:absolute;left:22px;top:22px" font-family="Inter" font-size="13">${ln(66,160,110,110)}${ln(66,160,110,260)}${ln(202,110,224,110)}<rect x="8" y="142" width="58" height="36" rx="8" fill="#2f3b52"/><text x="37" y="165" fill="#fff" text-anchor="middle" font-weight="600">Life</text>${leaves}${nd(110,110,'Academic',O)}${nd(110,260,'Health',G)}${nd(224,110,'Thesis',O,72)}${sel?`<rect x="219" y="88" width="82" height="44" rx="10" fill="none" stroke="#7b6cd9" stroke-width="2"/>`:''}</svg>`;
const note=(t,x,y,w)=>`<div class="note" style="position:absolute;left:${x}px;top:${y}px;width:${w}px;font-size:15px;line-height:1.6">${t}</div>`;
const all=[['Chapter 2','w',44],['Ethics form','d',88],['Interviews','b',132],['Write up','b',176]];
const leaves=(h,skip)=>all.filter(([t])=>t!==skip).map(([t,s,y])=>leaf(t,s,y,t===h)).join('');
const full=board(col('Backlog',2,[card('Interviews'),card('Write up')])+col('WIP',1,[card('Chapter 2')])+col('Done',1,[card('Ethics form','done')]));
const at=(h,x,y)=>`<div style="position:absolute;left:${x}px;top:${y}px">${h}</div>`;
const menu=(rows,x,y,w)=>`<div class="menu" style="position:absolute;left:${x}px;top:${y}px;width:${w}px">${rows.map(r=>r==='-'?'<hr>':`<div class="${r[2]||''}">${r[0]}<span>${r[1]||''}</span></div>`).join('')}</div>`;
const main=`<div class="frame" style="width:1140px;height:510px">${map(leaves(),true)}${at(full,540,30)}
${menu([['Copy link'],['Turn into','›'],['Add view','›','on'],['Branch','›'],['More','›']],262,216,150)}${menu([['Kanban'],['Gantt'],['Daywheel box, this branch only']],414,274,235)}
${note('① 右键 Thesis → Add view → Kanban。<br>② 旁边多一个框，导图里的分支不变。两边是同样四件事。<br>③ 在框里把 Chapter 2 拖到 Done，导图上那一个也变 Done。反过来也一样。<br>④ 删掉这个框，只是少一个样子，四件事都还在。',668,262,450)}</div>`;
const two=board(col('Backlog',1,[card('Write up')])+col('WIP',1,[card('Chapter 2')])+col('Done',1,[card('Ethics form','done')]));
const delReal=`<div class="frame" style="width:1140px;height:400px">${map(leaves(null,'Interviews')+`<text x="343" y="137" fill="#d9534f" font-size="12">（Interviews 也没了）</text>`)}${at(two,540,30)}${note('在框里删掉 Interviews：框里没有了，<b>导图里也没有了</b>。按一次 Ctrl+Z，两边一起回来。',22,330,1090)}</div>`;
const delNo=`<div class="frame" style="width:1140px;height:400px">${map(leaves('Interviews'))}${at(full,540,30)}${menu([['Status','›'],['Priority','›'],['Add subtask'],['Open in map','','on']],640,130,160)}${note('框里的卡片<b>没有 Delete</b>。要删 Interviews，先 Open in map，再到导图里删。',22,330,1090)}</div>`;
const row=(t,s='')=>`<div class="row" style="--c:${O}"><div class="tick" style="${s?'background:#3fa776;border-color:#3fa776':''}"></div><div class="t" style="${s?'color:#999;text-decoration:line-through':''}">${t}</div></div>`;
const phone=`<div class="frame" style="width:850px;display:flex;gap:30px"><div class="phone" style="height:640px"><div class="path" style="border-bottom:1px solid #eee"><span class="now">Thesis</span><span class="range">Kanban view</span></div><div class="sec">WIP <b>1</b></div>${row('Chapter 2')}<div class="sec">Backlog <b>2</b></div>${row('Interviews')}${row('Write up')}<div class="sec">Done <b>1</b></div>${row('Ethics form',1)}</div>
<div class="phone" style="height:640px;background:#e9e9e7"><div style="position:absolute;left:0;right:0;bottom:0;background:#fff;border-radius:20px 20px 0 0;padding:16px"><div style="font-weight:700;font-size:15px;margin-bottom:6px">Add view · Thesis</div>${['Kanban','Gantt','Daywheel box, this branch only'].map(t=>`<div style="height:48px;display:flex;align-items:center;font-size:16px;border-bottom:1px solid #eee">${t}</div>`).join('')}</div></div></div>`;
const pages={main,'delete-real':delReal,'delete-no':delNo,phone};
(async()=>{const b=await chromium.launch();const pg=await b.newPage({deviceScaleFactor:2,viewport:{width:1300,height:900}});
for(const [k,h] of Object.entries(pages)){if(process.argv[2]&&!process.argv[2].split(',').includes(k))continue;await pg.setContent(`<meta charset=utf8><style>${css}</style><body>${h}`);await pg.locator('.frame').first().screenshot({path:`${OUT}/${k}.png`});}
await b.close();})();
