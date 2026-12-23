# A aula inteira num celular: entra pelo código do computador, uma vez só, e a figura fica à vista.
import os,time
from playwright.sync_api import sync_playwright
from browser_helpers import synthetic,loopback
with sync_playwright() as pw:
 b=pw.chromium.launch();erros=[]
 g=b.new_page(viewport={'width':1280,'height':760});g.set_default_timeout(9000);g.on('pageerror',lambda e:erros.append(str(e)[:200]))
 g.goto(os.getenv('BASE_URL','http://127.0.0.1:5273/'));g.wait_for_timeout(500)
 with g.expect_response('**/api/phone') as r:g.get_by_role('button',name='Fazer a aula no celular').click()
 url=r.value.json()['url'];g.locator('.phone-link img').wait_for()
 iphone={**pw.devices['iPhone 15'],'ignore_https_errors':True}
 c=b.new_context(**iphone);p=c.new_page();p.set_default_timeout(9000);p.on('pageerror',lambda e:erros.append(str(e)[:200]))
 synthetic(p);p.goto(url);p.wait_for_timeout(500)
 assert 'convite' not in p.url and [k['name'] for k in c.cookies()]==['giz_celular'] and p.evaluate('isSecureContext')
 assert not p.get_by_label('Configurações').count() and not p.get_by_text('Enviar fotos pelo celular').count() and p.locator('#night').count()
 assert p.evaluate("Promise.all(['key','models','settings','phone'].map(x=>fetch('/api/'+x,{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'}).then(r=>r.status)))")==[403]*4
 # O mesmo código não serve a outro aparelho.
 o=b.new_context(**iphone).new_page();assert o.goto(url).status==403 and 'já foi usado' in o.inner_text('body')
 g.wait_for_timeout(2300);assert g.locator('.phone-link strong').inner_text()=='Celular conectado'
 def quando(x,t=12):
  fim=time.monotonic()+t
  while not p.evaluate(x):
   if time.monotonic()>fim:raise TimeoutError(x)
   p.wait_for_timeout(60)
 # A aula, com a figura presa no alto enquanto as linhas passam por baixo dela.
 loopback(p);p.locator('#power').click();quando("stats.model==='simulado'")
 aid={'kind':'pieces','variant':'circulo_em_fatias','labels':['metade do contorno','raio'],'values':[],'areas':['',''],'run':1,'marks':[{'type':'cortar','a':0,'b':0,'n':12,'label':''}]}
 passo=lambda i:{'mode':'more','singleStep':True,'block':'explain','rows':[{'kind':'text','role':'example','ink':f'A linha {i} da aula fala das fatias desta pizza','speech':f'A linha {i} da aula fala das fatias desta pizza','labels':[],'values':[],'variant':'','highlight':False,'aid':aid}]}
 p.evaluate("f=>{window.fixture=f}",{**passo(0),'sequence':[passo(i) for i in range(1,9)]});p.evaluate("emit('De onde vem a área?',true)")
 for i in range(9):
  quando(f"document.querySelectorAll('section .row').length>{i}");p.evaluate("s=>emit(s)",f'A linha {i} da aula fala das fatias desta pizza');p.wait_for_timeout(1500)
 q=p.evaluate("""()=>{const r=s=>document.querySelector(s).getBoundingClientRect(),l=[...document.querySelectorAll('section .row')].at(-1).getBoundingClientRect(),f=r('.lesson-aid svg'),d=r('.dock'),s=r('.session-bar');
  return {figura:[f.top,f.bottom],linha:[l.top,l.bottom],dock:d.top,barra:s.bottom,rolou:scrollY,lateral:document.documentElement.scrollWidth>innerWidth}}""")
 assert q['rolou']>40 and q['figura'][0]>=q['barra']-2 and q['linha'][0]>=q['figura'][1] and q['linha'][1]<=q['dock'] and not q['lateral'],q
 p.locator('#power').click()
 # Desconectar no computador fecha a porta na hora.
 g.get_by_role('button',name='Desconectar').click();g.wait_for_timeout(500)
 try:assert c.new_page().goto(url.split('?')[0],timeout=3000) is None
 except Exception as e:assert 'REFUSED' in str(e) or 'CLOSED' in str(e),e
 assert not erros,erros;print('celular: entra uma vez, dá a aula, figura à vista, sai quando o computador manda')
