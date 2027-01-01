"""Fridayaway carousel kit: 1080x1350 slides, Inter only, brand colours. Usage: see posts.py"""
import asyncio, os, html
from pathlib import Path
from PIL import Image
from playwright.async_api import async_playwright
HERE = Path(__file__).resolve().parent; ROOT = HERE.parent.parent
def photo(c): return (ROOT/'photos'/f'{c}.jpg').as_uri()
CSS = '''
*{box-sizing:border-box;margin:0}body{width:1080px;height:1350px;overflow:hidden;font-family:Inter,"Noto Color Emoji",sans-serif;font-weight:600;color:#fff;position:relative;letter-spacing:-.01em}
.navy{background:radial-gradient(90% 60% at 50% 45%,#3b1266 0%,#1c0a3d 55%,#0c0524 100%)}
.pink{background:linear-gradient(165deg,#ff5c93,#ff6d6d 50%,#ff8a3d)}.teal{background:linear-gradient(165deg,#1fc3bf,#1a86ae 60%,#0f5a9a)}
.violet{background:linear-gradient(175deg,#7850e6,#4b2a97 55%,#2a1470)}.yellow{background:linear-gradient(170deg,#ffe278,#ffc766 60%,#ff9d4d)}
.hd{position:absolute;top:60px;left:64px;right:64px;display:flex;justify-content:space-between;align-items:center;z-index:9}
.lg{display:flex;align-items:center;gap:18px;font-size:37px;font-weight:700}.lg img{width:58px;height:58px;border-radius:13px;box-shadow:0 0 0 1.5px #ffffff30,0 6px 16px #0006}.lg i{font-style:normal;color:#2DC8C3}
.pink .lg i,.teal .lg i{color:#fff}.pink .lg,.teal .lg,.yellow .lg{color:#04164F}.yellow .lg i{color:#0f8f8b}.pk .lg{color:#04164F}.pk .lg i{color:#fff}.pk .n{background:#0c0524;color:#fff}
.n{background:#fff;color:#0c0524;border-radius:40px;padding:9px 24px;font-size:29px}.pink .n,.teal .n,.yellow .n{background:#0c0524;color:#fff}
.g{background:linear-gradient(95deg,#FF4FB0,#FF8A3D 55%,#FFE278);-webkit-background-clip:text;color:transparent;padding-bottom:.08em}
.chip{display:inline-block;background:linear-gradient(95deg,#FF4FB0,#FF8A3D);border-radius:40px;padding:11px 27px;font-size:28px;color:#fff}
.w{background:#fff;color:#0c0524}.y{background:#FFE278;color:#0c0524}.d{background:#0c0524;color:#fff}
h1{font-weight:800;letter-spacing:-.035em;line-height:1.02}.bub,h1,.jk{text-wrap:balance}.sub{color:#cfc9ea;line-height:1.3}
.cta{display:inline-block;background:#2DC8C3;color:#0c0524;font-weight:700;font-size:40px;border-radius:60px;padding:24px 58px}
.card{position:absolute;border-radius:38px;background-size:cover;background-position:center;box-shadow:0 24px 60px #0008,inset 0 0 0 2px #ffffff40;overflow:hidden}
.card b{position:absolute;left:28px;bottom:22px;font-weight:800;text-shadow:0 3px 14px #000a}.card:after{content:"";position:absolute;inset:45% 0 0;background:linear-gradient(#0000,#000a)}.card b{z-index:2}.nog:after{display:none}
.sw{position:absolute;right:64px;bottom:56px;background:#fff;color:#0c0524;border-radius:40px;padding:15px 32px;font-size:31px;z-index:9}
.top{position:absolute;inset:0 0 auto;height:720px;background-size:cover;background-position:center}.top:after{content:"";position:absolute;inset:0;background:linear-gradient(#0c0524e0,#0c0524a0 16%,#0c052400 36%,#0c052410 50%,#1c0a3d)}
.dk .lg{color:#fff!important}.dk .lg i{color:#2DC8C3!important}.dk .n{background:#fff!important;color:#0c0524!important}.mint{background:linear-gradient(170deg,#3fdcd5,#1fb3bd)}
.row{display:flex;align-items:center;gap:20px}
.bub{max-width:760px;border-radius:34px;padding:22px 32px;font-size:41px;line-height:1.25;background:#fff;color:#1b1633;border-bottom-left-radius:8px;width:max-content}.bub small{display:block;font-size:27px;font-weight:700;margin-bottom:4px}
.bub.me{margin-left:auto;background:#6a56e8;color:#fff;border-radius:34px 34px 8px 34px}.chat{position:absolute;left:64px;right:64px;display:flex;flex-direction:column;gap:20px}
'''
def slide(cls, body, i, n):
    icon=(ROOT/'icons'/'icon-512.png').as_uri()
    return f'<!doctype html><meta charset=utf8><style>{CSS}</style><body class="{cls}">{body}<div class=hd><div class=lg><img src="{icon}"><span>Friday<i>away</i></span></div><div class=n>{i}/{n}</div></div>'
async def _render(name, slides, out):
    out.mkdir(parents=True, exist_ok=True); tmp=out/'_t.html'
    async with async_playwright() as p:
        exe = '/usr/bin/google-chrome' if os.path.exists('/usr/bin/google-chrome') else None
        b=await p.chromium.launch(executable_path=exe, args=['--no-sandbox','--allow-file-access-from-files']); pg=await b.new_page(viewport={'width':1080,'height':1350})
        for i,(cls,body) in enumerate(slides,1):
            tmp.write_text(slide(cls,body,i,len(slides))); await pg.goto(tmp.as_uri()); await pg.evaluate('document.fonts.ready')
            over=await pg.evaluate("[...document.querySelectorAll('body *')].filter(e=>!e.closest('.card,.phone')&&e.children.length==0&&e.textContent.trim()&&(r=>r.right>1050||r.left<30||r.bottom>1330)(e.getBoundingClientRect())).map(e=>e.textContent.slice(0,40))")
            if over: print('OVERFLOW',name,i,over)
            png=out/'_t.png'; await pg.screenshot(path=str(png)); Image.open(png).convert('RGB').save(out/f'{name}_{i:02d}.jpg',quality=93,subsampling=0)
        await b.close()
    tmp.unlink(); (out/'_t.png').unlink()
def render(name, slides, out=HERE): asyncio.run(_render(name, slides, Path(out)))
def end(photo_code, title, small, cta='Try it free · link in bio'):
    return ('navy', f'<div class=top style="height:900px;background-image:url({photo(photo_code)})"></div><div style="position:absolute;top:560px;width:100%;text-align:center;padding:0 60px"><h1 style="font-size:92px;text-shadow:0 4px 30px #0009">{title}</h1><div style="margin:52px 0 38px"><span class=cta>{cta}</span></div><div style="font-size:37px;line-height:1.35">{small}</div></div>')
