# As fatias saem do círculo e chegam à faixa diante do aluno: a mesma figura, em movimento.
import os,time
from playwright.sync_api import sync_playwright
from browser_helpers import synthetic,loopback
with sync_playwright() as pw:
 b=pw.chromium.launch();c=b.new_context(viewport={'width':1200,'height':760});p=c.new_page();p.set_default_timeout(9000)
 erros=[];p.on('pageerror',lambda e:erros.append(str(e)[:200]))
 synthetic(p);p.route('**/api/**',lambda r:r.abort());p.goto(os.getenv('BASE_URL','http://127.0.0.1:5273/'));p.wait_for_timeout(300);loopback(p)
 def quando(x,t=9):
  fim=time.monotonic()+t
  while not p.evaluate(x):
   if time.monotonic()>fim:raise TimeoutError(x)
   p.wait_for_timeout(50)
 mark=lambda t,n=0:{'type':t,'a':0,'b':0,'n':n,'label':''}
 def passo(ink,marcas):
  aid={'kind':'pieces','variant':'circulo_em_fatias','labels':['metade do contorno','raio'],'values':[],'areas':['',''],'run':1,'marks':marcas}
  return {'mode':'more','singleStep':True,'block':'explain','rows':[{'kind':'text','role':'example','ink':ink,'speech':ink,'labels':[],'values':[],'variant':'','highlight':False,'aid':aid}]}
 p.locator('#power').click();quando("stats.model==='simulado'")
 p.evaluate("f=>{window.fixture=f}",{**passo('Cortamos a pizza em 12 fatias iguais',[mark('cortar',12)]),'sequence':[passo('As fatias alternadas formam uma faixa',[mark('cortar',12),mark('arrumar')])]})
 p.evaluate("emit('De onde vem a área do círculo?',true)")
 quando("document.querySelectorAll('.pieces .piece').length===12")
 # O mesmo elemento, seguido do começo ao fim.
 p.evaluate("()=>{window.fatia=document.querySelector('.pieces .piece');window.passos=[];const f=()=>{const m=new DOMMatrix(getComputedStyle(fatia).transform);passos.push([Math.round(m.e),Math.round(m.f)]);requestAnimationFrame(f)};f()}")
 inicio=p.evaluate("passos.at(-1)")
 p.evaluate("emit('Cortamos a pizza em 12 fatias iguais')")
 quando("document.querySelectorAll('.piece-size').length===2",15);p.wait_for_timeout(2600)
 fim=p.evaluate("passos.at(-1)");meio=p.evaluate("new Set(passos.map(String)).size")
 assert p.evaluate("fatia.isConnected"),'a figura foi trocada em vez de se mover'
 assert inicio!=fim and meio>12,(inicio,fim,meio)
 assert 'metade do contorno' in p.locator('.pieces').text_content() and not erros,erros
 print('fatia foi de',inicio,'a',fim,'por',meio,'posições')
