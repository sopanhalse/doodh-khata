const h=require('fs').readFileSync('/home/claude/khata/index.html','utf8');
const src=h.split('/*PARSER*/')[1].split('/*END*/')[0];
const parse=new Function(src+';return parse')();
const C=[['a','सुनीता शर्मा','sunita sharma','4'],['b','विजय पाटील','vijay patil','7'],['c','मीना जोशी','meena joshi','9'],['d','अनिल कुलकर्णी','anil kulkarni','12'],['e','राजेश शर्मा','rajesh sharma','15'],['f','फातिमा शेख','','18'],['g','सुरेश मोरे','','21']].map(([id,name,en,house])=>({id,name,en,house}));
const X=[
['पाटलांना आज दूध नको','b set 0 0'],['शर्मा एक लिटर जास्त','ae more 1 null'],['घर नंबर 12 दीड लिटर','d set 1.5 null'],['जोशींनी पाचशे रुपये दिले','c pay 500 null'],['उद्या कुलकर्णी दोन लिटर','d set 2 1'],
['पाटिल जी को आज दूध नहीं चाहिए','b set 0 0'],['शर्मा जी एक लीटर ज़्यादा','ae more 1 null'],['घर नंबर 12 डेढ़ लीटर','d set 1.5 null'],['जोशी जी ने पाँच सौ रुपये दिए','c pay 500 null'],['कल कुलकर्णी जी को दो लीटर','d set 2 ask'],
['सुनीता शर्मा अर्धा लिटर कमी','a less 0.5 null'],['मोरे साडेतीन लिटर','g set 3.5 null'],['शेख दोनशे सव्वीस रुपये','E what'],['मोरे साडे तीन लिटर','g set 3.5 null'],['शेख ५०० मिली','f set 0.5 null'],['मोरे जी ₹1,250 जमा','g pay 1250 null'],['जोशी एक लीटर दो','c set 1 null'],['पाटील दोन दिवस दूध नको','E many'],['पाटील जास्त','E amount'],['देसाई दोन लिटर',' set 2 null'],['शर्मा एक लिटर नको','E what'],['राजेश शर्मा 2 लिटर','e set 2 null'],['कुलकर्णी एक हजार दो सौ रुपये','d pay 1200 null'],['पाटील नेहमीप्रमाणे','b usual 0 null'],['patil 2 litre','b set 2 null'],['सुरेश दोनशे पन्नास रुपये','g pay 250 null']];
let bad=0;for(const[s,w]of X){const r=parse(s,C),g=r.err?'E '+r.err:`${r.ids.join('')} ${r.type==='pay'?'pay':r.mode} ${r.n} ${r.day}`;if(g!==w){bad++;console.log(s,'=>',g,'| want',w)}}console.log('mismatch',bad,'of',X.length);
