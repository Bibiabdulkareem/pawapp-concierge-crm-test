/* PawApp report export: local-only XLSX and paginated A4 PDF. No API, CDN or report uploads.
 * Workbook cells are values (inline strings or finite numbers), never formula expressions.
 * PDF uses browser-shaped Arabic/English text in high-resolution JPEG pages. */
(function(){
"use strict";
const enc=new TextEncoder(),bytes=s=>enc.encode(s);
const esc=s=>String(s??"").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g,"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&apos;"}[c]));
const ns="http://schemas.openxmlformats.org/spreadsheetml/2006/main",rel="http://schemas.openxmlformats.org/officeDocument/2006/relationships",pkg="http://schemas.openxmlformats.org/package/2006/relationships";
const xml=s=>'<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'+s;
function col(i){let s="";for(i++;i;i=Math.floor((i-1)/26))s=String.fromCharCode(65+(i-1)%26)+s;return s;}
const table=Uint32Array.from({length:256},(_,n)=>{for(let i=0;i<8;i++)n=n&1?0xedb88320^(n>>>1):n>>>1;return n>>>0;});
function crc(a){let c=0xffffffff;for(const b of a)c=table[(c^b)&255]^(c>>>8);return (c^0xffffffff)>>>0;}
function zip(entries){
 const locals=[],central=[];let pos=0,size=0;
 function record(n){const a=new Uint8Array(n);return[a,new DataView(a.buffer)];}
 for(const [name,value] of entries){
  const n=bytes(name),data=bytes(value),sum=crc(data);
  const [l,v]=record(30);v.setUint32(0,0x04034b50,true);v.setUint16(4,20,true);v.setUint16(6,0x800,true);v.setUint16(12,33,true);v.setUint32(14,sum,true);v.setUint32(18,data.length,true);v.setUint32(22,data.length,true);v.setUint16(26,n.length,true);
  const [c,d]=record(46);d.setUint32(0,0x02014b50,true);d.setUint16(4,20,true);d.setUint16(6,20,true);d.setUint16(8,0x800,true);d.setUint16(14,33,true);d.setUint32(16,sum,true);d.setUint32(20,data.length,true);d.setUint32(24,data.length,true);d.setUint16(28,n.length,true);d.setUint32(42,pos,true);
  locals.push(l,n,data);central.push(c,n);pos+=l.length+n.length+data.length;size+=c.length+n.length;
 }
 const [end,d]=record(22);d.setUint32(0,0x06054b50,true);d.setUint16(8,entries.length,true);d.setUint16(10,entries.length,true);d.setUint32(12,size,true);d.setUint32(16,pos,true);
 return new Blob([...locals,...central,end],{type:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"});
}
function styles(){
 const fonts=[[false,"17396D"],[true,"FFFFFF"],[true,"17396D"],[true,"18794E"],[true,"9A5B13"],[false,"53667E"]];
 const fills=["17396D","F1F5FA","E1ECF8","E7F6EC","FFF2DB","EAF1FD"];
 const roles=[[0,0],[0,3],[1,2],[2,4],[3,5],[4,6],[5,0],[2,7]];
 const formats=[0,164,165,1],xfs=roles.flatMap(([font,fill],r)=>formats.map((fmt,i)=>'<xf numFmtId="'+fmt+'" fontId="'+font+'" fillId="'+fill+'" borderId="1" xfId="0" applyNumberFormat="1" applyAlignment="1" applyFill="1" applyFont="1"><alignment vertical="center" wrapText="1" horizontal="'+(r===2?"center":i?"right":"general")+'"/></xf>'));
 return xml('<styleSheet xmlns="'+ns+'"><numFmts count="2"><numFmt numFmtId="164" formatCode="0.000"/><numFmt numFmtId="165" formatCode="0.0%"/></numFmts><fonts count="'+fonts.length+'">'+fonts.map(([b,c])=>'<font>'+(b?'<b/>':'')+'<sz val="11"/><color rgb="FF'+c+'"/><name val="Arial"/></font>').join("")+'</fonts><fills count="'+(fills.length+2)+'"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>'+fills.map(c=>'<fill><patternFill patternType="solid"><fgColor rgb="FF'+c+'"/><bgColor indexed="64"/></patternFill></fill>').join("")+'</fills><borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border><left/><right/><top/><bottom style="thin"><color rgb="FFE1E8F0"/></bottom><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="'+xfs.length+'">'+xfs.join("")+'</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>');
}
function worksheet(s,rtl){
 const rows=s.rows||[],n=Math.max(1,...rows.map(r=>r.length)),h=s.headerRow??0,total=s.totalRow??-1;
 const money=new Set((s.moneyCells||[]).map(x=>x.r+":"+x.c)),pct=new Set((s.pctCells||[]).map(x=>x.r+":"+x.c));
 const widths=Array.from({length:n},(_,c)=>s.widths?.[c]??(c===0?34:n===2?56:23));
 const ref="A1:"+col(n-1)+Math.max(1,rows.length),frozenCols=s.freezeCols??(n>2?1:0),activePane=frozenCols?"bottomRight":"bottomLeft",top=col(frozenCols)+(h+2);
 const view='<sheetViews><sheetView workbookViewId="0" rightToLeft="'+(rtl?1:0)+'"><pane '+(frozenCols?'xSplit="'+frozenCols+'" ':'')+'ySplit="'+(h+1)+'" topLeftCell="'+top+'" activePane="'+activePane+'" state="frozen"/><selection pane="'+activePane+'" activeCell="'+top+'" sqref="'+top+'"/></sheetView></sheetViews>';
 const colXml='<cols>'+widths.map((w,c)=>'<col min="'+(c+1)+'" max="'+(c+1)+'" width="'+w+'" customWidth="1"/>').join("")+'</cols>';
 const rowXml=rows.map((r,i)=>{
  const base=i===h?2:i===total?3:i<h?(i===0?7:6):i%2?0:1;
  let lines=1;
  const cells=r.map((v,c)=>{
   let role=base,fmt=0;const addr=col(c)+(i+1);
   if(i>h&&i!==total&&c===s.statusCol&&typeof v==="string"){
    if(/غير مسددة|غير معتمد|مفتوح|متبقي|مستحق|غير مقفل|قيد|not paid|unpaid|pending|open|due|review/i.test(v))role=5;
    else if(/تم الدفع|مقفلة|معتمدة|معتمد|مسددة|مغلقة|closed|settled|approved|paid/i.test(v))role=4;
   }
   if(typeof v==="number"&&Number.isFinite(v)){fmt=money.has(i+":"+c)||((s.moneyCols||[]).includes(c)&&i>h)?1:pct.has(i+":"+c)?2:Number.isInteger(v)?3:0;return '<c r="'+addr+'" s="'+(role*4+fmt)+'"><v>'+v+'</v></c>';}
   if(v==null||v==="")return '<c r="'+addr+'" s="'+(role*4)+'"/>';
   const str=String(v),width=(i<h&&i===1&&s.mergeNote)?widths.reduce((a,b)=>a+b,0):widths[c];lines=Math.max(lines,str.split("\n").reduce((sum,l)=>sum+Math.max(1,Math.ceil(Array.from(l).length/Math.max(8,width*.83))),0));
   return '<c r="'+addr+'" s="'+(role*4)+'" t="inlineStr"><is><t xml:space="preserve">'+esc(str)+'</t></is></c>';
  }).join("");
  const height=Math.min(409,Math.max(i===h?32:21,lines*15+7));
  return '<row r="'+(i+1)+'" ht="'+height+'" customHeight="1">'+cells+'</row>';
 }).join("");
 const last=total===rows.length-1?total:rows.length,filter=s.noFilter?"":'<autoFilter ref="A'+(h+1)+':'+col(n-1)+Math.max(h+1,last)+'"/>';
 const merge=s.mergeNote&&n>1?'<mergeCells count="1"><mergeCell ref="A2:'+col(n-1)+'2"/></mergeCells>':"";
 return xml('<worksheet xmlns="'+ns+'"><dimension ref="'+ref+'"/>'+view+'<sheetFormatPr defaultRowHeight="21"/>'+colXml+'<sheetData>'+rowXml+'</sheetData>'+filter+merge+'</worksheet>');
}
function workbook(sheets,rtl){
 if(!sheets.length)throw Error("Empty workbook");
 const names=sheets.map(s=>String(s.name).slice(0,31));if(new Set(names).size!==names.length||names.some(n=>!n||/[:\\/?*\[\]]/.test(n)))throw Error("Invalid worksheet name");
 const entries=[
 ["[Content_Types].xml",xml('<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>'+sheets.map((_,i)=>'<Override PartName="/xl/worksheets/sheet'+(i+1)+'.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>').join("")+'</Types>')],
 ["_rels/.rels",xml('<Relationships xmlns="'+pkg+'"><Relationship Id="rId1" Type="'+rel+'/officeDocument" Target="xl/workbook.xml"/></Relationships>')],
 ["xl/workbook.xml",xml('<workbook xmlns="'+ns+'" xmlns:r="'+rel+'"><bookViews><workbookView activeTab="0"/></bookViews><sheets>'+names.map((n,i)=>'<sheet name="'+esc(n)+'" sheetId="'+(i+1)+'" r:id="rId'+(i+1)+'"/>').join("")+'</sheets></workbook>')],
 ["xl/_rels/workbook.xml.rels",xml('<Relationships xmlns="'+pkg+'">'+sheets.map((_,i)=>'<Relationship Id="rId'+(i+1)+'" Type="'+rel+'/worksheet" Target="worksheets/sheet'+(i+1)+'.xml"/>').join("")+'<Relationship Id="rId'+(sheets.length+1)+'" Type="'+rel+'/styles" Target="styles.xml"/></Relationships>')],
 ["xl/styles.xml",styles()],...sheets.map((s,i)=>["xl/worksheets/sheet"+(i+1)+".xml",worksheet(s,rtl)])
 ];
 return zip(entries);
}
function save(blob,name){
 const url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download=name;a.style.display="none";document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);
}
function pdfFromJpegs(images,w,h){
 const parts=[],offsets=[0];let length=0;
 const put=s=>{const a=typeof s==="string"?bytes(s):s;parts.push(a);length+=a.length;};
 const obj=(n,s,raw)=>{offsets[n]=length;put(n+" 0 obj\n"+s);if(raw){put("\nstream\n");put(raw);put("\nendstream");}put("\nendobj\n");};
 put("%PDF-1.4\n%PawApp\n");
 obj(1,"<< /Type /Catalog /Pages 2 0 R >>");
 obj(2,"<< /Type /Pages /Count "+images.length+" /Kids ["+images.map((_,i)=>(3+3*i)+" 0 R").join(" ")+"] >>");
 images.forEach((jpeg,i)=>{
  const p=3+3*i,c=p+1,im=p+2,ops=bytes("q\n595.28 0 0 841.89 0 0 cm\n/Im0 Do\nQ");
  obj(p,"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595.28 841.89] /Resources << /XObject << /Im0 "+im+" 0 R >> >> /Contents "+c+" 0 R >>");
  obj(c,"<< /Length "+ops.length+" >>",ops);
  obj(im,"<< /Type /XObject /Subtype /Image /Width "+w+" /Height "+h+" /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length "+jpeg.length+" >>",jpeg);
 });
 const x=length;put("xref\n0 "+offsets.length+"\n0000000000 65535 f \n"+offsets.slice(1).map(o=>String(o).padStart(10,"0")+" 00000 n \n").join("")+"trailer\n<< /Size "+offsets.length+" /Root 1 0 R >>\nstartxref\n"+x+"\n%%EOF\n");
 return new Blob(parts,{type:"application/pdf"});
}
function reportPdf(markup,rtl){
 const tmpl=document.createElement("template");tmpl.innerHTML=markup;
 const root=tmpl.content,tx=n=>n?.textContent?.trim()||"",head=root.querySelector(".sr-title"),heading=tx(head?.querySelector("h1")),period=tx(head?.querySelector("p"));
 if(!heading||!period)throw Error("Report missing title");
 const W=794,H=1123,S=2,M=42,C=W-M*2,LIMIT=H-54,NAVY="#17396d",TEXT="#263b55",MUTED="#53667e",LINE="#e0e7f0";
 const images=[];let canvas,ctx,y,page=0;
 function font(size,bold){ctx.font=(bold?"bold ":"")+size+"px Arial, sans-serif";ctx.direction=rtl?"rtl":"ltr";ctx.textBaseline="top";}
 function wrap(value,width,size,bold){
  font(size,bold);const result=[];
  for(const para of String(value??"").split("\n")){
   let line="";for(const word of para.split(/\s+/)){
    if(!word)continue;
    if(ctx.measureText(word).width>width){
     if(line){result.push(line);line="";}
     let part="";for(const ch of Array.from(word)){if(part&&ctx.measureText(part+ch).width>width){result.push(part);part=ch;}else part+=ch;}line=part;
    }else if(line&&ctx.measureText(line+" "+word).width>width){result.push(line);line=word;}else line+=(line?" ":"")+word;
   }result.push(line);
  }return result.length?result:[""];
 }
 function text(value,x,yy,width,size=14,bold=false,color=TEXT,align=rtl?"right":"left"){
  const lines=wrap(value,width,size,bold);font(size,bold);ctx.fillStyle=color;ctx.textAlign=align;const xx=align==="right"?x+width:align==="center"?x+width/2:x;
  lines.forEach((l,i)=>ctx.fillText(l,xx,yy+i*(size+5)));return lines.length*(size+5);
 }
 function height(value,width,size,bold){return wrap(value,width,size,bold).length*(size+5);}
 function rect(x,yy,w,h,fill){ctx.fillStyle=fill;ctx.fillRect(x,yy,w,h);}
 function rule(yy){rect(M,yy,C,1,LINE);}
 function start(){
  canvas=document.createElement("canvas");canvas.width=W*S;canvas.height=H*S;ctx=canvas.getContext("2d",{alpha:false});ctx.scale(S,S);rect(0,0,W,H,"#fff");rect(0,0,W,8,NAVY);page++;
  y=M;y+=text(heading,M,y,C,25,true,NAVY)+7;y+=text(period,M,y,C,13,false,MUTED)+13;rule(y);y+=16;
 }
 function finish(){
  rule(H-43);text("PawApp",M,H-34,C/2,11,true,NAVY,"left");text(String(page),M+C/2,H-34,C/2,11,false,MUTED,"right");
  const raw=atob(canvas.toDataURL("image/jpeg",.94).split(",")[1]);images.push(Uint8Array.from(raw,c=>c.charCodeAt(0)));canvas.width=canvas.height=1;
 }
 function ensure(h){if(y+h>LIMIT){finish();start();}if(y+h>LIMIT)throw Error("Report section exceeds A4 page");}
 function sectionTitle(label){const h=height(label,C-20,17,true)+12;ensure(h+22);rect(M,y,C,h,"#edf2fa");text(label,M+10,y+5,C-20,17,true,NAVY);y+=h+8;}
 function note(s){if(!s)return;const h=height(s,C,12,false)+9;ensure(h);y+=text(s,M,y,C,12,false,MUTED)+9;}
 function pair(label,value){
  const gap=16,lw=Math.floor(C*.63),vw=C-lw-gap,hh=Math.max(height(label,lw-12,13,false),height(value,vw-12,13,true))+11;
  ensure(hh);const lx=rtl?M+vw+gap:M,vx=rtl?M:M+lw+gap;
  text(label,lx+6,y+5,lw-12,13,false);text(value,vx+6,y+5,vw-12,13,true,NAVY,rtl?"left":"right");y+=hh;rule(y);y+=2;
 }
 function cards(grid){
  const arr=[...grid.querySelectorAll(".sr-kpi")],gap=10,w=(C-gap)/2;
  for(let i=0;i<arr.length;i+=2){
   const pair=arr.slice(i,i+2),hh=Math.max(...pair.map(k=>height(tx(k.querySelector("span")),w-28,13,false)+height(tx(k.querySelector("strong")),w-28,23,true)+36));
   ensure(hh+gap);pair.forEach((k,j)=>{const x=rtl?M+C-w-j*(w+gap):M+j*(w+gap);rect(x,y,w,hh,k.style.background||"#edf2fa");const h=text(tx(k.querySelector("span")),x+14,y+12,w-28,13,false,k.style.color||NAVY);text(tx(k.querySelector("strong")),x+14,y+20+h,w-28,23,true,k.style.color||NAVY);});y+=hh+gap;
  }
 }
 function chart(el){
  const a=[...el.querySelectorAll(".sr-col")],cw=C/Math.max(1,a.length),barH=104;ensure(153);
  a.forEach((c,i)=>{const x=M+i*cw+4,w=cw-8;const value=tx(c.querySelector("span")),label=tx(c.querySelector("small"));const p=Math.max(0,Math.min(100,parseFloat(c.querySelector(".sr-bar")?.style.height)||0));text(value,x,y,w,11,true,NAVY,"center");rect(x,y+20,w,barH,"#f1f5fa");rect(x+w*.2,y+20+barH*(1-p/100),w*.6,barH*p/100,"#3159a5");text(label,x,y+129,w,11,false,MUTED,"center");});y+=152;
 }
 function drawTable(label,table){
  const headers=[...table.querySelectorAll("thead th")].map(tx),rows=[...table.querySelectorAll("tbody tr")].map(r=>[...r.querySelectorAll("td")].map(tx));if(!headers.length)return;
  const n=headers.length,first=n>1?Math.min(C*.38,Math.max(C*.23,C/n*1.5)):C,widths=Array.from({length:n},(_,i)=>i===0?first:(C-first)/(n-1)),fs=n>=8?11:13;
  const rowHeight=(r,b)=>Math.max(...r.map((v,i)=>height(v,widths[i]-12,fs,b)))+14;
  const renderRow=(r,b,idx)=>{const hh=rowHeight(r,b);let x=rtl?M+C:M;rect(M,y,C,hh,b?"#e9f0fa":idx%2?"#f5f8fc":"#fff");r.forEach((v,i)=>{const w=widths[i];if(rtl)x-=w;text(v,x+6,y+7,w-12,fs,b,b?NAVY:TEXT,i===0?(rtl?"right":"left"):"center");if(!rtl)x+=w;});y+=hh;rule(y);y+=1;};
  const begin=()=>{const needed=height(label,C-20,17,true)+20+rowHeight(headers,true)+(rows.length?rowHeight(rows[0],false):0);ensure(needed);sectionTitle(label);renderRow(headers,true,0);};
  begin();rows.forEach((r,i)=>{if(y+rowHeight(r,false)+1>LIMIT){finish();start();begin();}ensure(rowHeight(r,false)+1);renderRow(r,false,i);});y+=15;
 }
 function block(el){
  const label=tx(el.querySelector("h2")),table=el.querySelector("table");if(table){drawTable(label,table);return;}
  const items=[...el.querySelectorAll(".sr-item")],insights=[...el.querySelectorAll(".sr-insights li")],ch=el.querySelector(".sr-chart"),target=el.querySelector(".sr-target");
  let estimate=height(label,C-20,17,true)+30;
  if(ch)estimate+=155;if(target)estimate+=60;
  items.forEach(v=>estimate+=Math.max(height(tx(v.querySelector("span")),C*.63-12,13,false),height(tx(v.querySelector("b")),C*.37-28,13,true))+13);
  insights.forEach(v=>estimate+=height(tx(v),C-20,13,false)+9);
  [...el.querySelectorAll(".sr-note")].forEach(v=>estimate+=height(tx(v),C,12,false)+9);
  if(estimate<900)ensure(estimate);sectionTitle(label);
  if(target){pair(tx(target.querySelector("span")),tx(target.querySelector("strong")));const p=Math.max(0,Math.min(100,parseFloat(el.querySelector(".sr-track div")?.style.width)||0));ensure(22);rect(M,y+4,C,10,"#e9eef4");rect(rtl?M+C-C*p/100:M,y+4,C*p/100,10,"#26a469");y+=23;}
  if(ch)chart(ch);
  items.forEach(v=>pair(tx(v.querySelector("span")),tx(v.querySelector("b"))));
  insights.forEach(v=>{const s="• "+tx(v),h=height(s,C-20,13,false)+9;ensure(h);y+=text(s,M+10,y,C-20,13,false)+9;});
  if(!target&&!ch&&!items.length&&!insights.length)note(tx(el).slice(label.length).trim());
  [...el.querySelectorAll(".sr-note")].forEach(v=>note(tx(v)));y+=9;
 }
 start();for(const el of root.children){
  if(el===head)continue;
  if(el.classList.contains("sr-grid"))cards(el);
  else if(el.classList.contains("sr-two"))[...el.querySelectorAll(".sr-block")].forEach(block);
  else if(el.classList.contains("sr-block"))block(el);
  else if(el.classList.contains("sr-note"))note(tx(el));
 }
 finish();return pdfFromJpegs(images,W*S,H*S);
}
window.PawReportExport=Object.freeze({workbook,reportPdf,save});
})();
