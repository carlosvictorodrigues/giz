import os,sys,base64
from pathlib import Path
from playwright.sync_api import sync_playwright
from PIL import Image,ImageDraw,ImageFont
import cv2,numpy as np
from browser_helpers import synthetic,loopback
out=Path('test-results')
out.mkdir(exist_ok=True)
live='--live' in sys.argv
def wait(expression,timeout=9000):
 import time
 end=time.monotonic()+timeout/1000
 while not p.evaluate(expression):
  if time.monotonic()>end:raise TimeoutError(expression)
  p.wait_for_timeout(80)
base=os.getenv('BASE_URL','http://127.0.0.1:5273/')
sources=[]
for n,lines in enumerate([['Álgebra    ·    Página 15','1. Calcule o dobro de 14.','2. Resolva 3x + 8 = 23.'],['Geografia    ·    Página 32','4. O que é uma bacia hidrográfica?','5. Explique o que é um afluente.']]):
 im=Image.new('RGB',(1200,740),'white')
 pen=ImageDraw.Draw(im)
 for j,label in enumerate(lines):
  pen.text((64,65+j*175),label,fill='#163048',font=ImageFont.load_default(52))
 path=out/f'sheet-{n}.jpg';im.save(path,quality=95);sources.append(str(path))
camera="""const original=navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices)
navigator.mediaDevices.getUserMedia=async opts=>{
 if(!opts.video)return original(opts)
 if(opts.audio)throw Error('mic')
 const c=document.createElement('canvas');c.width=800;c.height=480;const ctx=c.getContext('2d')
 function draw(){ctx.fillStyle='#eff6ff';ctx.fillRect(0,0,800,480);ctx.fillStyle='#15304a';ctx.font='56px sans-serif';ctx.fillText('3x + 8 = 23',104,180);ctx.fillRect(100,260,100+Math.round(performance.now()/10)%280,5)}
 draw();const t=setInterval(draw,140);window.cam=c.captureStream(6);const track=cam.getVideoTracks()[0];const stop=track.stop.bind(track);track.stop=()=>{clearInterval(t);stop()}
 return cam
}"""
def check(status,text):
 assert status,text
 print(text,flush=True)
def speak(name):
 p.evaluate('d=>speak(d)',base64.b64encode(Path('test-results/'+name+'.wav').read_bytes()).decode())
def linked(q):
 q.get_by_text("Conectado à aula").wait_for(timeout=6000)
with sync_playwright() as pw:
 b=pw.chromium.launch()
 p=b.new_page(viewport={'width':1320,'height':860})
 errors=[]
 def pageerror(e):errors.append(e.name)
 p.on('pageerror',pageerror)
 synthetic(p,camera)
 if not live:p.route('**/api/**',lambda r:r.abort())
 p.goto(base);p.wait_for_timeout(400)
 p.get_by_text('Enviar fotos pelo celular').click()
 qr=p.locator('.phone-link img');qr.wait_for(timeout=7000)
 url=''
 for _ in range(12):  # a imagem pode ainda estar aparecendo
  raw=qr.screenshot();url=cv2.QRCodeDetector().detectAndDecode(cv2.imdecode(np.frombuffer(raw,dtype=np.uint8),1))[0]
  if url:break
  p.wait_for_timeout(250)
 check(url.startswith('https://') and '#' in url,'QR local legível')
 phone=b.new_page(viewport={'width':390,'height':844},ignore_https_errors=True)
 phone.on('pageerror',pageerror)
 phone.add_init_script(camera)
 try:phone.goto(url,timeout=6000)
 except Exception:raise RuntimeError('Sem acesso ao endereço local') from None
 linked(phone)
 check(phone.request.get(phone.url+'api/status').status==404,'API protegida na interface de pareamento')
 other=b.new_page(ignore_https_errors=True)
 try:other.goto(url,timeout=6000)
 except Exception:raise RuntimeError('Falha de conexão') from None
 other.get_by_text('Sem conexão',exact=False).wait_for(timeout=5000)
 other.close()
 print('reuso do convite recusado')
 phone.reload();linked(phone)
 phone.locator('#pick').set_input_files(sources)
 phone.get_by_text('As 2 fotos foram recebidas',exact=False).wait_for(timeout=8000)
 p.get_by_text('Foto 2',exact=True).wait_for()
 phone.screenshot(path=out/'celular-caderno.png')
 p.screenshot(path=out/'materiais.png')
 check(not p.evaluate('!!window.fake||!!window.cam') and not phone.evaluate("!!window.cam"),'duas páginas recebidas, câmeras e áudio desligados')
 if not live:loopback(p)
 p.evaluate("""()=>{
 const request=window.fetch;window.audit={reads:[],plans:[],pages:[]}
 window.fetch=async(url,o)=>{
 const r=await request(url,o)
 if(url==='/api/read'){const data=await r.clone().json();audit.reads.push([r.status,data.printed,data.items?.map(x=>x.number)])}
 if(url==='/api/plan'){const data=await r.clone().json();audit.plans.push([r.status,data.route?.stage,JSON.parse(o.body).photos?.length,data.plan?.rows[0]?.ink])}
 if(url==='/api/locate')audit.pages.push((await r.clone().json()).page)
 return r
 }
 }""")
 p.locator("#power").click()
 try:
  wait('stats.model||stats.failure',timeout=19000)
  print('modelo',p.evaluate('stats.model'))
  wait('audit.reads.length===2',timeout=43000)
  print(p.evaluate("audit.reads"))
  assert p.evaluate("audit.reads.every(x=>x[0]===200)")
  if live:
   assert p.evaluate("audit.reads[0][1]==='15'&&audit.reads[1][1]==='32'")
   speak('foto')
  else:p.evaluate("emit('Volte na primeira foto',true)")
  p.locator('canvas[aria-label="Foto 1"]').wait_for(timeout=11000)
  if live:
   p.wait_for_timeout(2000)
   speak('calculo')
   wait("audit.plans.some(x=>x[2]===1)",timeout=24000)
   p.wait_for_timeout(2000)
   print('consulta',p.evaluate('audit.plans'))
  else:
   p.evaluate("emit('Compare as fotos um e dois',true)")
   wait("document.querySelectorAll('.pages canvas').length===2")
   p.evaluate("emit('Amplie a questão dois da primeira foto',true)")
   wait("document.querySelectorAll('.pages canvas').length===1&&document.querySelector('.pages canvas').height<600")
  p.screenshot(path=out/('consulta-real.png' if live else 'consulta.png'))
  phone.locator('#on').click()
  p.locator('.camera video').wait_for(timeout=8000)
  wait("pc.getSenders().some(x=>x.track?.kind==='video')")
  if live:
   wait("async()=>Array.from((await pc.getStats()).values()).some(x=>x.type==='outbound-rtp'&&x.kind==='video'&&x.bytesSent>0)",timeout=8000)
   print('WebRTC vídeo enviado')
  if not live:
   p.evaluate("audit.plans=[];emit('Explique o que estou mostrando na câmera ao vivo',true)")
   wait("audit.plans.some(x=>x[2]===1)")
   check(p.locator('.drawer .print').count()==0,'quadro da câmera chegou ao planejador sem criar uma página')
  phone.screenshot(path=out/'filmar.png')
  phone.locator('#off').click()
  wait("!pc.getSenders().some(x=>x.track?.kind==='video')")
  assert phone.evaluate('cam.getTracks()[0].readyState==="ended"')
  p.locator('.dock button').first.click();p.get_by_text("Filmar ao vivo").click()
  wait("document.querySelector('.camera video')?.videoWidth>0")
  p.locator(".camera").get_by_text("Parar").click()
  check(p.evaluate('cam.getTracks()[0].readyState==="ended"&&fake.getTracks()[0].readyState==="live"'),'alternância de vídeo sem derrubar voz, duas origens')
 finally:
  if live:print('síntese',p.evaluate('[stats.text,stats.input,stats.error,audit.plans]'))
  p.keyboard.press('Escape');p.wait_for_timeout(1800)
  print('fechamento',p.evaluate("[stats.close,pc.connectionState,fake?.getTracks()[0].readyState]"))
 p.reload();p.wait_for_timeout(500)
 wait("document.querySelectorAll('.print').length===2")
 p.set_viewport_size({'width':390,'height':844})
 p.screenshot(path=out/'materiais-mobile.png')
 p.locator('input[multiple]').set_input_files(sources)
 p.get_by_label('Ampliar a foto 4').wait_for()
 p.get_by_label('Remover a foto 1').click()
 wait("document.querySelectorAll('.print').length===3")
 check(not p.get_by_label('Ampliar a foto 4').count(),'uma foto removida, as outras renumeradas')
 p.on("dialog",lambda d:d.accept())
 p.get_by_text('Remover todas').click()
 p.wait_for_timeout(400);p.reload();p.wait_for_timeout(500)
 assert not p.locator('.print').count()
 check(not errors,'recarga e exclusão local, envio direto no próprio aparelho, sem erros de página')
