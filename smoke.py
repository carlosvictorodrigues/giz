from browser_helpers import synthetic,loopback
import os,sys,base64
from pathlib import Path
from playwright.sync_api import sync_playwright
from PIL import Image
out=Path(os.getenv('OUTPUT_DIR','test-results'))
out.mkdir(exist_ok=True,parents=True)
with sync_playwright() as pw:
 b=pw.chromium.launch()
 p=b.new_page(viewport=dict(width=1440,height=960))
 def wait(expression,timeout):
  import time
  deadline=time.monotonic()+timeout/1000
  while not p.evaluate(expression):
   if time.monotonic()>deadline: raise TimeoutError(expression)
   p.wait_for_timeout(60)
 p.on('pageerror',lambda e:print(e))
 synthetic(p)
 if '--live' not in sys.argv:
  p.route('**/api/**',lambda route:route.abort())
 p.goto(os.getenv('BASE_URL','http://127.0.0.1:5273/'))
 p.wait_for_timeout(500)
 for w in [390,1440]:
  p.set_viewport_size(dict(width=w,height=844 if w==390 else 960))
  path=out/('celular.png' if w==390 else 'aula.png')
  p.screenshot(path=path)
  assert not p.locator('.teachers').count() and p.locator('#power').inner_text()=='Ligar professor'
  assert p.evaluate("[...document.querySelectorAll('*')].every(e=>getComputedStyle(e).borderTopLeftRadius==='0px')"),'canto arredondado'
  assert not p.evaluate('!!window.fake')
 print('entrada desktop/mobile, desligada, cantos retos')
 if '--live' in sys.argv:
  topic=sys.argv[-1]
  assert topic in ['volume','voz','bio','imagem','passo','esfera','segundo','interromper','pendulo']
  def speak(name):
   p.evaluate('d=>speak(d)',base64.b64encode(Path('test-results/'+name+'.wav').read_bytes()).decode())
  p.on("response",lambda r:print(r.url.split('/')[-1],r.status) if '/api/' in r.url else None)
  try:
   p.locator("#power").click()
   wait("stats.model||stats.failure",timeout=18000)
   assert p.evaluate("stats.model==='gpt-live-1.2'"),p.evaluate('stats')
   p.wait_for_timeout(6500 if '--humor' in sys.argv else 1800)
   speak('voz' if topic=='interromper' else topic)
   if topic=='imagem':
    p.wait_for_selector('section .row',timeout=22000)
    p.wait_for_timeout(1350)
    p.screenshot(path=out/'previa-visual.png')
    wait('!!stats.plan',timeout=29000)
    p.wait_for_timeout(3400)
    print('recurso',p.evaluate("stats.plan.plan.rows[0]?.kind"))
   elif topic=='passo':
    p.wait_for_selector('section .row',timeout=26000)
    wait("stats.cues?.length>=1",timeout=18000)
    p.wait_for_timeout(12000)
    assert p.locator('section .row').count()==1
    initial=p.locator('section').inner_text()
    p.screenshot(path=out/'primeira-etapa.png')
    speak('erro')
    wait('stats.times.filter(x=>x[0]==="plan").length>=2',timeout=18000)
    wait('stats.cues?.length>=2',timeout=14000)
    p.wait_for_timeout(14500)
    print('erro',p.locator('main').inner_text())
    assert p.locator('section .row').first.inner_text()==initial
    p.screenshot(path=out/'revisao.png')
    speak('acerto')
    wait('stats.times.filter(x=>x[0]==="plan").length>=3',timeout=18000)
    wait('stats.cues?.length>=3',timeout=14000)
    p.wait_for_timeout(12500)
    assert p.locator('section .row').count()<=3
    assert p.evaluate("stats.times.filter(x=>x[0]==='plan').at(-1)[2].stage==='advance'")
   elif topic=='interromper':
    p.wait_for_selector('section .row',timeout=23000)
    speak('duvida')
    wait("stats.input.includes('sete')&&stats.input.length>55",timeout=10000)
    frozen=p.locator('section').inner_text()
    p.wait_for_selector('section .row:nth-child(2)',timeout=17000)
    p.wait_for_timeout(1600)
    assert p.locator('section').inner_text().startswith(frozen)
    p.screenshot(path=out/'lateral-real.png')
    speak('continue')
    p.wait_for_selector('aside',state='detached',timeout=14000)
    assert p.locator('section').inner_text().startswith(frozen)
    p.wait_for_timeout(4800)
   else:
    if '--perfil' in sys.argv:
     p.wait_for_selector('.row',timeout=23000)
     p.wait_for_timeout(450)
     p.screenshot(path=out/'escrita-real.png')
     p.wait_for_timeout(6800)
    else:p.wait_for_timeout(16500 if topic=='volume' else 25000)
   assert p.evaluate("stats.audio&&stats.input.length>0") and p.locator('section .row').count()
   if topic=="volume":
    assert p.locator('svg[data-shape=sphere] [data-part=radius]').count()==1
   p.screenshot(path=out/(topic+('-perfil' if '--perfil' in sys.argv else '-humor' if '--humor' in sys.argv else '')+'.png'))
  finally:
   print(p.evaluate('({...stats,times:stats.times.filter(x=>x[0]!=="input"),plan:stats.plan?.tokens})'),p.evaluate('document.querySelector("main")?.innerText'))
   p.keyboard.press('Escape')
   wait("pc.connectionState==='closed'&&fake.getTracks()[0].readyState==='ended'",timeout=5500)
   p.wait_for_timeout(180)
   result=p.evaluate("[stats.close,pc.connectionState,fake.getTracks()[0].readyState]")
   print(result)
   if p.evaluate('!!stats.model'):assert result==[True,'closed','ended']
 else:
  loopback(p)
  p.locator('#power').click()
  wait("stats.model==='simulado'&&stats.audio",timeout=8000)
  if '--visuals' in sys.argv:
   from visual_tests import exercise
   exercise(p,out,wait)
   p.set_viewport_size(dict(width=1440,height=960))
  def speak(q):
   p.evaluate('q=>emit(q,true)',q)
   p.wait_for_timeout(1200)
  speak('Resolva a equação')
  assert not p.locator('.row').count() or '--visuals' in sys.argv
  p.evaluate("emit('Equação com duas raízes. Coeficiente negativo')")
  p.wait_for_selector('.focus',timeout=3000)
  speak('Por que positivo?')
  p.evaluate("emit('Dois fatores negativos')")
  wait("document.querySelectorAll('.row').length===3",timeout=2500)
  p.wait_for_timeout(750)
  assert p.locator('section .row').count()==3
  p.screenshot(path=out/'duvida.png')
  speak('continue')
  p.evaluate("emit('Discriminante igual a nove. Primeira solução. Segunda solução.')")
  wait("document.querySelectorAll('.row').length===6",timeout=6500)
  p.wait_for_timeout(750)
  p.screenshot(path=out/'quadro.png')
  speak('Quero o gráfico')
  p.evaluate("emit('No gráfico')")
  p.wait_for_selector('section svg')
  p.set_viewport_size(dict(width=390,height=844))
  p.wait_for_timeout(800)
  assert p.locator('.row').count()==7 and p.evaluate('document.documentElement.scrollWidth===innerWidth')
  p.screenshot(path=out/'grafico.png')
  def command(mode,target,rows=[]):
   p.evaluate('o=>{window.fixture=o;emit("Ação solicitada",true)}',dict(mode=mode,target=target,rows=rows))
   p.wait_for_timeout(1300)
  command('point',7)
  assert p.locator('.pointing').count()==1
  command('zoom',7)
  assert p.locator('.zoom').count()==1
  command('zoom',0)
  assert p.locator('.zoom').count()==0
  command('erase',7)
  assert p.locator('.row').count()==6
  command('back',1)
  assert p.locator('section svg').count()==1
  command('replace',7,[dict(kind='math',ink='y=3x+2',speech='Reta',highlight=True)])
  assert p.locator('.row:last-child .focus .katex').count()==1
  command('erase',0)
  print('apontar, ampliar, reduzir, apagar, recuperar e corrigir OK')
  packed=r'V=\int_{-R}^{R}\pi(R^2-x^2)\,dx=\pi\left[R^2 x-\frac{x^3}{3}\right]_{-R}^R=\frac43\pi R^3'
  p.evaluate('ink=>{window.fixture={mode:"new",singleStep:true,rows:[{kind:"math",ink,speech:"Primeira integral",highlight:true}]};emit("Um passo",true)}',packed)
  p.wait_for_timeout(1000)
  p.evaluate("emit('Primeira integral e todo o restante dos cálculos')")
  p.wait_for_timeout(3000)
  for width in (320,390,1440):
   p.set_viewport_size(dict(width=width,height=844))
   p.wait_for_timeout(200)
   assert p.evaluate('''()=>{const x=document.querySelector(".formula");return x&&document.querySelectorAll(".row").length===1&&!x.innerText.includes("3")&&x.scrollWidth<=x.clientWidth+1&&document.documentElement.scrollWidth<=innerWidth&&getComputedStyle(x).overflowY==="visible"}'''),p.locator("main").inner_text()
   p.screenshot(path=out/("integral"+str(width)+".png"))
  print('integral sem antecipação e sem rolagem interna em três larguras')
  p.evaluate('''()=>{window.fixture={mode:"new",singleStep:true,rows:[{kind:"flow",ink:"Luz → folhas",labels:["luz","folhas"],speech:"A luz chega às folhas",highlight:false}]};emit("Apresente a relação",true)}''')
  p.wait_for_timeout(1000);p.evaluate("emit('A luz chega às folhas')")
  p.wait_for_selector(".flow")
  p.wait_for_timeout(1300)
  assert p.locator(".row").last.inner_text().lower().count("folhas")==1
  p.screenshot(path=out/"fluxo-unico.png")
  p.mouse.move(20,400);p.mouse.down();p.wait_for_timeout(1000);p.mouse.up()
  assert p.locator('#power').inner_text()=='Desligar professor','segurar o dedo na lousa não encerra a aula'
  p.locator('#power').click()
  wait("stats.close&&pc.connectionState==='closed'&&fake.getTracks()[0].readyState==='ended'",timeout=3000)
  print('RTC local, sinal, interrupção, retomada, troca e gráfico móvel, encerramento OK')
  p.reload()
  p.wait_for_timeout(400)
  p.evaluate("window.fetch=async()=>new Response(JSON.stringify({code:'credit_balance_exhausted'}),{status:429})")
  p.locator('#power').click()
  p.get_by_text('saldo',exact=False).wait_for(timeout=3000)
  print('saldo OK')
  p.reload()
  p.wait_for_timeout(400)
  p.evaluate("void (navigator.mediaDevices.getUserMedia=async()=>{throw new DOMException('','NotAllowedError')})")
  p.locator('#power').click()
  p.get_by_text('bloqueou o microfone',exact=False).wait_for(timeout=3000)
  print('permission denied OK')





