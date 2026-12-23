import os,time
from pathlib import Path
from playwright.sync_api import sync_playwright
from browser_helpers import synthetic,loopback
from PIL import Image
out=Path('test-results')
out.mkdir(exist_ok=True)
with sync_playwright() as pw:
 b=pw.chromium.launch()
 p=b.new_page(viewport={'width':390,'height':844})
 errors=[]
 def wait(predicate,timeout=7):
  end=time.monotonic()+timeout
  while not p.evaluate(predicate):
   if time.monotonic()>end:raise TimeoutError(predicate)
   p.wait_for_timeout(50)
 p.on('pageerror',lambda e:errors.append(e.name))
 p.route('**/api/**',lambda r:r.abort())
 synthetic(p)
 p.goto(os.getenv('BASE_URL','http://127.0.0.1:5273/'))
 p.wait_for_timeout(400)
 p.mouse.click(10,10)
 assert not p.locator('#grade').count() and not p.locator('.teachers').count() and not p.evaluate('!!window.fake')
 p.locator('#night').click()
 assert p.evaluate('document.documentElement.dataset.theme==="dark"')
 p.keyboard.press('c')
 assert p.locator('.drawer').count()
 p.keyboard.press('Escape')
 assert not p.locator('.drawer').count()
 assert p.evaluate('document.documentElement.scrollWidth<=innerWidth&&!window.fake')
 p.screenshot(path=out/'preferencias.png',full_page=True)
 # Quem já usava tinha personalidade e ano guardados.
 p.evaluate("localStorage.setItem('preferencias-aula',JSON.stringify({teacher:'escaralhado',grade:3,night:true}))")
 p.reload();p.wait_for_timeout(400)
 assert p.evaluate('document.documentElement.dataset.theme==="dark"')
 p.keyboard.press("t")
 p.set_viewport_size({'width':1320,'height':860})
 p.screenshot(path=out/'perfis.png')
 p.keyboard.press("t")
 loopback(p)
 p.evaluate(r"""()=>{
 const request=window.fetch
 window.fetch=async(url,opts)=>{
  if(url==='/api/live')window.saved=JSON.parse(opts.body).settings
  if(url!=='/api/plan')return request(url,opts)
  const q=JSON.parse(opts.body).question
  window.savedPlan=JSON.parse(opts.body).settings
  const row={kind:'text',ink:'O caminho da luz até as folhas',speech:'Observe a luz',highlight:false}
  if(q.includes('conta'))Object.assign(row,{kind:'math',ink:'2x+7-7=19-7'})
  const encoder=new TextEncoder()
  return new Response(new ReadableStream({start(c){
    const preview=ink=>JSON.stringify({mode:'new',row:{...row,ink}})+',\n'
    c.enqueue(encoder.encode('{"stream":[\n'+preview(row.kind==='text'?'O caminho':row.ink)))
    if(row.kind==='text')setTimeout(()=>c.enqueue(encoder.encode(preview(row.ink))),650)
    setTimeout(()=>{window.done=true;c.enqueue(encoder.encode('null],"plan":'+JSON.stringify({mode:'new',singleStep:true,rows:[row]})+'}'));c.close()},2050)
  }}),{headers:{'X-Aula-Stream':'1'}})
 }
 }""")
 p.locator('#power').click();wait('stats.audio&&stats.model')
 assert p.evaluate("saved.grade===0&&!('teacher' in saved)")
 p.keyboard.press("c")
 p.locator('.drawer .settings').wait_for()
 p.keyboard.press("Escape")
 assert p.locator('.dock #night').count()==1
 assert p.locator('#power').inner_text()=='Desligar professor'
 p.evaluate("emit('A luz',true)")
 p.wait_for_timeout(600)
 assert not p.locator('.row').count()
 p.evaluate("emit('Observe a luz chegando')")
 wait("document.querySelectorAll('.written-word').length>=2")
 assert not p.evaluate("!!window.done") and p.evaluate("savedPlan.grade===0")
 wait("document.querySelectorAll('.written-word').length===7")
 visible="Array.from(document.querySelectorAll('.written-word')).filter(x=>+getComputedStyle(x).opacity>.5).length"
 shown=p.evaluate(visible)
 assert 0<shown<7,shown
 p.screenshot(path=out/'escrita-texto.png')
 wait("window.done")
 wait(visible+"===7")
 p.evaluate("window.done=false;emit('Uma conta',true)")
 p.wait_for_timeout(900);p.evaluate("emit('Observe a conta toda')")
 wait("!!document.querySelector('.formula')")
 formula="Array.from(document.querySelectorAll('.katex-html > :is(.katex-base,.base) > :not(.katex-strut,.strut,.mspace)')).filter(x=>+getComputedStyle(x).opacity>.5).length"
 p.wait_for_timeout(520)
 count=p.evaluate(formula)
 assert 0<count<10 and not p.evaluate("!!window.done"),count
 p.screenshot(path=out/'escrita-conta.png')
 wait("window.done")
 p.wait_for_timeout(650)
 assert p.evaluate(formula)>count
 p.screenshot(path=out/'noturno-conta.png')
 p.evaluate("window.done=false;emit('Luz de novo',true)")
 p.wait_for_timeout(940);p.evaluate("emit('Observe a luz chegando')")
 wait("document.querySelectorAll('.written-word').length>7")
 p.evaluate("emit('Pausa',true)")
 wait("!!document.querySelector('.formula')")
 p.wait_for_timeout(2500)
 assert p.locator('.written-word').count()==7 and not errors,errors
 p.locator('#power').click()
 p.wait_for_timeout(1700)
 assert p.evaluate("stats.close&&fake.getTracks()[0].readyState==='ended'")
 assert p.locator('.row').count()==2
 p.mouse.click(50,540)
 assert p.locator('#power').inner_text()=='Ligar professor'
 print('Tema, professor único, transmissão antes do fim, pausa e descarte de trecho tardio OK')
