# Builds innova.html (plan-B UI) from the city data in index.html. Run: python3 scripts/build-innova.py
import re, json, subprocess, os
s = open('index.html').read()
def block(name):
    i = s.index('const ' + name + '='); j = i + len('const ' + name + '=')
    oc = s[j]; cc = {'[': ']', '{': '}'}[oc]; d = 0; k = j; q = None
    while True:
        c = s[k]
        if q:
            if c == '\\': k += 1
            elif c == q: q = None
        else:
            if c in '"\'`': q = c
            elif c == oc: d += 1
            elif c == cc:
                d -= 1
                if d == 0: break
        k += 1
    return s[j:k + 1]
js = "const ORIGINS=" + block('ORIGINS') + ";const DATA=" + block('DATA') + ";const GEO=" + block('GEO') + ";const PHOTO=" + block('PHOTO') + ";const TQ=" + block('TQ') + ";"
js += "const out={};DATA.forEach(d=>{const p=Math.min(...d.h.map(x=>x[6]));out[d.code]={c:d.city,k:d.country,fly:d.fly,dir:d.direct,tags:d.tags,g:GEO[d.code],img:PHOTO[d.code]||'',est:Math.round(p),tq:(TQ[d.code]||[])[1]||''}});const ORG={};Object.keys(ORIGINS).forEach(k=>{ORG[k]=GEO[k]});console.log(JSON.stringify({C:out,O:ORG}))"
open('/tmp/_innova_data.js', 'w').write(js)
data = subprocess.run(['node', '/tmp/_innova_data.js'], capture_output=True, text=True, check=True).stdout.strip()
aff = re.search(r'const AWIN=\{mid:"\d+",aff:"(\d+)"\}', s).group(1)
tpl = open('scripts/innova.tpl.html').read()
open('innova.html', 'w').write(tpl.replace('/*DATA*/{}', data).replace('/*AFF*/', aff))
print('ok', len(data))
