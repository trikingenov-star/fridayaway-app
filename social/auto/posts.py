import sys
from kit import *
P={}
# ---------- C7 · Ponti 2027 ----------
def ponte(name, when, take, days, code, city, idea):
    return ('navy', f'''<div class=top style="height:720px;background-image:url({photo(code)})"></div>
<div style="position:absolute;top:600px;left:64px;right:64px"><span class=chip>{name}</span>
<h1 class=g style="font-size:104px;margin-top:26px">{when}</h1>
<div class=row style="margin-top:34px"><span class="chip w" style="font-size:38px;font-weight:700;padding:15px 32px">{take}</span><span class="chip y" style="font-size:38px;font-weight:700;padding:15px 32px">→ {days}</span></div>
<div style="margin-top:60px;font-size:34px;color:#cfc9ea">Weekend idea</div><div style="font-size:66px;font-weight:800;letter-spacing:-.03em;margin-top:6px">{city}</div><div style="font-size:39px;margin-top:10px;line-height:1.3">{idea}</div></div>''')
P['c7']=[
('navy', f'''<div style="position:absolute;top:190px;left:64px;right:64px"><span class=chip>SAVE IT NOW</span><h1 style="font-size:178px;margin-top:28px">Ponti<br><span class=g>2027.</span></h1><div style="font-size:44px;margin-top:22px;line-height:1.3">Every long weekend in Italy,<br>with the days to take off.</div></div>
<div class=card style="left:70px;top:880px;width:330px;height:420px;transform:rotate(-7deg);background-image:url({photo('SVQ')})"><b style="font-size:42px">Seville</b></div>
<div class=card style="left:330px;top:850px;width:340px;height:440px;transform:rotate(3deg);background-image:url({photo('LIS')})"><b style="font-size:42px">Lisbon</b></div><div class=sw>Swipe &nbsp;›</div>'''),
ponte('EPIPHANY','2 – 6 Jan','Take Mon 4 + Tue 5','5 days','BUD','Budapest','Hot thermal pools, cold air.'),
ponte('EASTER','27 – 30 Mar','Take Tue 30','4 days','SVQ','Seville','The end of Semana Santa.'),
ponte('2 JUNE','29 May – 2 Jun','Take Mon 31 + Tue 1','5 days','LIS','Lisbon','First beach weekend of the year.'),
ponte('ST FRANCIS · 4 OCT','2 – 5 Oct','Take Tue 5','4 days','MUC','Munich','The last weekend of Oktoberfest.'),
ponte('ALL SAINTS','30 Oct – 2 Nov','Take Tue 2','4 days','DUB','Dublin','Halloween where it all began.'),
ponte('IMMACOLATA','4 – 8 Dec','Take Mon 6 + Tue 7','5 days','VIE','Vienna',"Christmas markets. In Milan, Tue 7 is<br>Sant'Ambrogio, so you only need Mon 6."),
('pink','''<div style="position:absolute;top:220px;left:64px;right:64px;color:#1a0a2e"><div style="font-size:62px;font-weight:800;letter-spacing:-.03em">Lost to the weekend.</div><h1 style="font-size:230px;color:#fff;margin:14px 0 20px">5 😭</h1>
<div style="display:flex;flex-direction:column;gap:22px;align-items:flex-start;margin-top:40px">'''+''.join(f'<span class="chip d" style="font-size:42px;padding:18px 36px">{a}</span>' for a in ['25 April · Sunday','1 May · Saturday','Ferragosto · Sunday','Christmas · Saturday','Santo Stefano · Sunday'])+'</div><div style="font-size:44px;margin-top:52px">We don\'t want to talk about it.</div></div>'),
end('AGP','Every ponte starts<br>with a swipe.','Pick your dates, set a budget, go.')]
# ---------- C8 · The group chat ----------
def msg(who,t,col,me=False): return f'<div class="bub{" me" if me else ""}">'+('' if me else f'<small style="color:{col}">{who}</small>')+f'{t}</div>'
G,M,L,S='#d6338a','#e0701c','#0f8f8b','#6a56e8'
def act(cls,day,title,msgs,foot,dark=False):
    c='#1a0a2e' if dark else '#fff'
    return (cls,f'<div style="position:absolute;top:175px;left:64px;right:64px;color:{c}"><div style="font-size:42px;opacity:.85">{day}</div><h1 style="font-size:92px;margin-top:8px">{title}</h1></div><div class=chat style="top:430px">{"".join(msgs)}</div><div style="position:absolute;bottom:76px;left:64px;right:64px;font-size:44px;font-weight:700;color:{c}">{foot}</div>')
P['c8']=[
('navy','''<div style="position:absolute;top:185px;left:64px;right:64px"><span class=chip>BASED ON EVERY TRUE STORY</span><h1 style="font-size:142px;margin-top:30px">The group chat that never <span class=g>books.</span></h1><div style="font-size:44px;margin-top:20px" class=sub>A tragedy in 5 days.</div></div>
<div class=chat style="top:890px">'''+msg('Giulia','Weekend away?? 🔥',G)+msg('','YESSS I\'m in',S,True)+msg('Marco','👍',M)+'</div><div class=sw>Swipe &nbsp;›</div>'),
act('pink','Monday','Everyone is in.',[msg('Giulia','Ok this time we actually go',G),msg('Marco','finally!!',M),msg('Luca','book it book it book it',L),msg('','already packing 🧳',S,True)],'Hype: 100%. Trips booked: 0.',True),
act('teal','Tuesday','Nobody agrees.',[msg('Giulia','Lisbon 😍',G),msg('Marco','Prague, it\'s cheaper',M),msg('Luca','somewhere warm',L),msg('Marco','Prague has beer',M),msg('','can we do both',S,True)],'<span style="color:#fff">4 people. 5 opinions.</span>',True),
act('violet','Wednesday','The dates.',[msg('Luca','I can only do the 15th',L),msg('Giulia','I can only NOT do the 15th',G),msg('Marco','next month?',M),msg('Luca','which month is next month',L)],'A poll was created. Nobody voted.'),
('navy','<div style="position:absolute;top:175px;left:64px;right:64px"><div style="font-size:42px" class=sub>Thursday</div><h1 style="font-size:92px;margin-top:8px">The question.</h1></div><div class=chat style="top:470px">'+msg('','so… who\'s booking?',S,True)+'<div style="text-align:right;font-size:31px;color:#cfc9ea">Seen by everyone ✓✓</div></div><div style="position:absolute;top:800px;width:100%;text-align:center"><h1 class=g style="font-size:190px">14 h</h1><div style="font-size:44px">of complete silence.</div></div>'),
act('yellow','Friday','The sofa wins.',[msg('Marco','ok next time for sure',M),msg('Giulia','NEXT TIME FOR SURE',G),msg('Luca','👍',L),msg('Giulia','so… pizza?',G)],'See you next Monday.',True),
('navy',f'''<div class=top style="height:640px;background-image:url({photo('ATH')})"></div><div style="position:absolute;top:210px;width:100%;text-align:center"><span class=chip>THE FIX</span><h1 style="font-size:96px;margin-top:24px;text-shadow:0 4px 30px #000a">Stop typing.<br>Start swiping.</h1><div style="font-size:39px;margin-top:22px;line-height:1.3">Decide together: everyone swipes,<br>only the trips you all like stay.</div></div>
<div class=phone style="position:absolute;left:124px;top:770px;width:832px;height:498px;border-radius:40px 40px 0 0;background:url({(HERE/'c6_06.jpg').as_uri()}) -124px -852px"></div><div style="position:absolute;top:1268px;left:124px;width:832px;height:90px;background:#f1eefb"></div><div style="position:absolute;bottom:36px;width:100%;text-align:center"><span class="chip d" style="font-size:25px">Example price · live prices in the app</span></div>'''),
end('NAP','Send this to<br>the group chat.','You know exactly who needs to see it.')]
# ---------- C9 · Weekend horoscope ----------
def sg(e,name,code,city,joke): return f'<div style="display:flex;gap:34px;align-items:center"><div class=card style="position:relative;flex:none;width:296px;height:296px;background-image:url({photo(code)})"><b style="font-size:37px">{city}</b></div><div><div style="font-size:54px;font-weight:800;letter-spacing:-.03em">{e} {name}</div><div class=jk style="font-size:39px;line-height:1.28;margin-top:12px">{joke}</div></div></div>'
def tri(cls,*a): return (cls,'<div style="position:absolute;top:208px;left:64px;right:64px;display:flex;flex-direction:column;gap:52px">'+''.join(sg(*x) for x in a)+'</div>')
P['c9']=[
('navy',f'''<div style="position:absolute;top:185px;left:64px;right:64px"><span class=chip>2027 EDITION</span><h1 style="font-size:154px;margin-top:28px">Weekend<br><span class=g>horoscope.</span></h1><div style="font-size:44px;margin-top:20px;line-height:1.3">Where your sign is going this year.<br>The stars checked your budget.</div></div>
<div class=card style="left:60px;top:860px;width:320px;height:430px;transform:rotate(-7deg);background-image:url({photo('EDI')})"><b style="font-size:40px">Edinburgh</b></div>
<div class=card style="left:385px;top:835px;width:330px;height:450px;transform:rotate(4deg);background-image:url({photo('BCN')})"><b style="font-size:40px">Barcelona</b></div><div class=sw>Find yours &nbsp;›</div>'''),
tri('violet',('♈','Aries','NAP','Naples','Booked it before finishing this sentence.'),('♉','Taurus','PMO','Palermo','Here for the food.<br>Only the food.'),('♊','Gemini','BER','Berlin','Two plans, two outfits, one night.')),
tri('navy',('♋','Cancer','LIS','Lisbon','Cried at the sunset. Twice. Would go again.'),('♌','Leo','BCN','Barcelona','The trip has a photo schedule.'),('♍','Virgo','VIE','Vienna','Shared a spreadsheet. Colour-coded.')),
tri('violet',('♎','Libra','PRG','Prague','Still deciding. It has been three weeks.'),('♏','Scorpio','EDI','Edinburgh','Foggy, dramatic, slightly haunted. Perfect.'),('♐','Sagittarius','RAK','Marrakech','Already at the gate. Where are you?')),
tri('navy',('♑','Capricorn','BUD','Budapest','Found the best deal. Told everyone.'),('♒','Aquarius','REK','Reykjavik','Wanted somewhere nobody else picked.'),('♓','Pisces','AGP','Málaga','Got lost. Found a better beach.')),
end('PRG','Tag your sign.<br>Then go.','The stars suggest. You swipe.')]
# ---------- Affiliate posts: humour first, no prices on slides, ADV line on the cover, never repeat an activity already posted ----------
def adv(brand='Viator'): return f'<div style="position:absolute;top:132px;left:64px;font-size:28px;font-weight:700;color:#fff">ADV · Link affiliato {brand}</div>'
def stk(e,x,y,s=190,r=-8): return f'<div style="position:absolute;left:{x}px;top:{y}px;width:{s}px;height:{s}px;border-radius:50%;background:#fff;display:flex;align-items:center;justify-content:center;font-size:{int(s*.56)}px;transform:rotate({r}deg);box-shadow:0 14px 34px #0007;z-index:5;letter-spacing:0">{e}</div>'
def friend(cls,code,e,n,name,joke,act):
    dk=cls in('pink','teal','yellow'); c='#1a0a2e' if dk else '#fff'
    return (cls,f'<div class="card nog" style="left:64px;top:170px;width:952px;height:590px;background-image:url({photo(code)})"></div>'+stk(e,800,650)+f'<div style="position:absolute;top:810px;left:64px;right:64px;color:{c}"><div style="font-size:36px;opacity:.85">Friend no. {n}</div><h1 style="font-size:88px;margin-top:8px">{name}</h1><div class=jk style="font-size:42px;line-height:1.28;margin-top:20px">{joke}</div><span class="chip {"d" if dk else "w"}" style="font-size:36px;font-weight:700;padding:16px 32px;margin-top:34px">{act}</span></div>')
P['c10']=[
('navy',adv()+f'''<div style="position:absolute;top:205px;left:64px;right:64px"><span class=chip>TAG THEM</span><h1 style="font-size:136px;margin-top:26px">Every friend group has <span class=g>these 5.</span></h1><div class=sub style="font-size:44px;margin-top:20px">And a weekend for each of them.</div></div>'''+stk('🍕',64,960,210,-10)+stk('👻',250,1040,210,6)+stk('🍫',440,950,210,-4)+stk('🎨',625,1035,210,9)+'<div class=sw>Swipe &nbsp;›</div>'),
friend('pink','NAP','🍕',1,'The one who "can cook".','Owns one pan. Has opinions about dough.','Pizza-making class · Naples'),
friend('navy','EDI','👻',2,'The "I\'m not scared" one.','Booked it as a joke. Slept with the light on.','Underground ghost tour · Edinburgh'),
friend('yellow','BRU','🍫',3,'The sweet tooth.','Made 30 chocolates. Brought home 4.','Chocolate workshop · Brussels'),
friend('violet','BUD','🪩',4,'The "just one drink" one.','It has never been one drink.','Ruin bar tour · Budapest'),
friend('teal','LIS','🎨',5,'The artsy one.','Painted one tile. Now "works in ceramics".','Tile painting workshop · Lisbon'),
end('PRG','Tag all five.<br>Then swipe.','Flight + hotel + things to do, in one app.')]
def swap(cls,code,e,old,new,where):
    return (cls,f'''<div style="position:absolute;top:175px;left:64px;right:64px"><div style="font-size:36px" class=sub>Your Saturday</div><div style="font-size:58px;font-weight:700;letter-spacing:-.03em;line-height:1.14;margin-top:8px;color:#d6cff2;text-decoration:line-through;text-decoration-color:#FF4FB0;text-decoration-thickness:6px;text-wrap:balance">{old}</div></div>
<div class="card nog" style="left:64px;top:425px;width:952px;height:560px;background-image:url({photo(code)})"></div>'''+stk(e,800,880)+f'''<div style="position:absolute;top:1030px;left:64px;right:64px"><div style="font-size:36px" class=sub>Better version</div><h1 class=g style="font-size:82px;margin-top:6px;display:inline-block">{new}</h1><br><span class="chip w" style="font-size:36px;font-weight:700;padding:14px 30px;margin-top:20px">{where}</span></div>''')
P['c11']=[
('navy',adv()+f'''<div style="position:absolute;top:205px;left:64px;right:64px"><span class=chip>WEEKEND UPGRADE</span><h1 style="font-size:122px;margin-top:26px;text-wrap:nowrap">Same Saturday.<br><span class=g>Better version.</span></h1></div>
<div class="card nog" style="left:74px;top:690px;width:900px;height:520px;transform:rotate(-2deg);background-image:url({photo('PAR')})"></div>'''+stk('🛵',90,600,180,-10)+'<div class=sw>Swipe &nbsp;›</div>'),
swap('navy','REK','🌌','A night-sky wallpaper on your phone','Chasing the real one.','Northern lights tour · Reykjavik'),
swap('violet','ROM','🛵','Waiting for the 90 bus','Rome by Vespa.','Vespa tour · Rome'),
swap('navy','OPO','🍷','Supermarket wine, plastic cups','A 300-year-old cellar.','Port wine tasting · Porto'),
swap('violet','PMO','🧆','Delivery. Again. Cold.','Street food, hot.','Street food tour · Palermo'),
swap('navy','PAR','🌸','Free perfume samples at the mall','Your own perfume.','Perfume workshop · Paris'),
end('AGP','Swap your Saturday.','Flight + hotel + things to do, in one app.')]
# ---------- C12 · Out / In 2027 (year end) ----------
def outin(out,inn,bg,small,code):
    c='#fff' if bg=='violet' else '#1a0a2e'; ch='w' if bg=='violet' else 'd'
    return (bg+' dk',f'''<div style="position:absolute;inset:0 0 auto;height:640px;background:#0c0524"></div>
<div style="position:absolute;top:205px;left:64px;right:64px"><span class=chip style="background:#ffffff22;color:#fff;font-weight:700">OUT</span><div style="font-size:76px;font-weight:700;letter-spacing:-.035em;line-height:1.1;margin-top:26px;color:#bdb4dc;text-decoration:line-through;text-decoration-color:#FF4FB0;text-decoration-thickness:7px;text-wrap:balance">{out}</div></div>
<div style="position:absolute;top:705px;left:64px;right:64px;color:{c}"><span class="chip {ch}" style="font-weight:700">IN</span><h1 style="font-size:124px;margin-top:26px">{inn}</h1><div class=jk style="font-size:42px;margin-top:26px;line-height:1.28;max-width:560px">{small}</div></div><div class="card nog" style="right:56px;bottom:-40px;width:380px;height:330px;transform:rotate(5deg);background-image:url({photo(code)})"></div>''')
P['c12']=[
('navy',f'''<div class=top style="height:1350px;background-image:url({photo('LIS')});opacity:.38"></div><div style="position:absolute;top:215px;left:64px;right:64px"><span class=chip>WEEKEND EDITION</span><h1 style="font-size:210px;margin-top:30px"><span style="color:#bdb4dc;text-decoration:line-through;text-decoration-color:#FF4FB0;text-decoration-thickness:14px">Out</span><br><span class=g>&amp; in 2027.</span></h1><div style="font-size:46px;margin-top:30px;line-height:1.3">What stays in 2026.<br>What gets a boarding pass.</div></div><div class=sw>Swipe &nbsp;›</div>'''),
outin('"We should totally go somewhere."','"We land at&nbsp;9."','yellow','Same friends. Different Friday.','LIS'),
outin('14 open tabs and a headache','One total price.','mint','Flight + hotel, already added up.','PMO'),
outin('Landing, then googling "things to do"','Plans before takeoff.','violet','Activities, concerts, events: in the same app.','BCN'),
outin('Waiting for the perfect moment','This Friday.','pink','It was never going to text you first.','AMS'),
outin('Asking the group chat 11 times','The match wins.','yellow','Everyone swipes. Nobody argues.','ATH'),
outin('Sunday scaries on the sofa','Sunday at the&nbsp;gate.','mint','Still scary. Better view.','NAP'),
outin('New year, new me','New year, new&nbsp;city.','pink','You were fine already.','PRG'),
end('BUD','Your turn:<br>1 out, 1 in.','Flights, hotels, activities, events. One app.<br>Happy 2027 🎆')]
if __name__=='__main__':
    for k in (sys.argv[1:] or P): render(k,P[k])
