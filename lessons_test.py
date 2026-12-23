# A aula fica guardada, volta depois de recarregar, sai em PDF e pode continuar.
import os,time
from pathlib import Path
from playwright.sync_api import sync_playwright
from browser_helpers import synthetic,loopback
out=Path('test-results');out.mkdir(exist_ok=True)
with sync_playwright() as pw:
 b=pw.chromium.launch();c=b.new_context(viewport={'width':1320,'height':860});p=c.new_page();p.set_default_timeout(9000)
 erros=[];p.on('pageerror',lambda e:erros.append(str(e)[:200]))
 synthetic(p);p.route('**/api/**',lambda r:r.abort())
 url=os.getenv('BASE_URL','http://127.0.0.1:5273/');p.goto(url);p.wait_for_timeout(400);loopback(p)
 def quando(x,t=9):
  fim=time.monotonic()+t
  while not p.evaluate(x):
   if time.monotonic()>fim:raise TimeoutError(x)
   p.wait_for_timeout(60)
 assert not p.locator('.saved').count()
 p.locator('#power').click();quando("stats.model==='simulado'")
 def linha(pergunta,ink,kind='text',**o):
  p.evaluate("r=>{window.fixture={mode:'more',singleStep:true,rows:[r]}}",{'kind':kind,'ink':ink,'speech':ink,'highlight':False,**o})
  p.evaluate("q=>emit(q,true)",pergunta);p.wait_for_timeout(1200);p.evaluate("s=>emit(s)",ink);p.wait_for_timeout(1500)
 linha('Como a planta se alimenta?','A folha usa a luz para produzir açúcar')
 linha('E a conta da energia?','E=mc^2','math')
 linha('Mostra num gráfico','Produção ao longo do dia',kind='bars',labels=['manhã','tarde','noite'],values=[4,9,0],variant='')
 n=p.locator('section .row').count();assert n>=3,n
 p.locator('#power').click();p.wait_for_timeout(900)
 # Recarregar apagava tudo.
 p.reload();p.locator('.saved').wait_for()
 assert p.locator('.saved li').count()==1
 titulo=p.locator('.saved li span').first.inner_text();assert 'planta' in titulo,titulo
 print('guardada como:',titulo)
 p.locator('.saved li button').first.click();quando(f"document.querySelectorAll('section .row').length==={n}")
 assert 'açúcar' in p.locator('section').inner_text() and p.locator('section .katex').count() and p.locator('section svg').count()
 print('reaberta com texto, conta e gráfico')
 # O PDF é o da impressão do navegador: papel claro mesmo no modo noturno.
 p.keyboard.press('t');p.evaluate("()=>{window.print=()=>{window.impresso=(window.impresso||0)+1}}")
 p.get_by_role('button',name='PDF').click();p.wait_for_timeout(1000);assert p.evaluate('impresso')==1
 p.evaluate("dispatchEvent(new Event('beforeprint'))")
 assert p.title().startswith('Giz - ') and 'planta' in p.title() and p.evaluate("document.documentElement.dataset.theme")=='light',p.title()
 pdf=p.pdf(prefer_css_page_size=True,print_background=True);(out/'aula.pdf').write_bytes(pdf)
 p.evaluate("dispatchEvent(new Event('afterprint'))");assert p.title()=='Giz' and p.evaluate("document.documentElement.dataset.theme")=='dark'
 try:
  import pypdf,io
  t=' '.join(x.extract_text() for x in pypdf.PdfReader(io.BytesIO(pdf)).pages)
  assert 'produzir' in t and 'Desligar' not in t and 'Nova aula' not in t,t[:300]
 except ImportError:pass
 print('PDF com',len(pdf)//1024,'KB, sem botões e com o nome da aula')
 # Continua de onde parou, na mesma aula.
 p.unroute('**/api/**');loopback(p);p.locator('#power').click();quando("stats.model==='simulado'")
 linha('E de noite, como fica?','À noite a folha não produz açúcar');p.locator('#power').click();p.wait_for_timeout(900)
 p.get_by_role('button',name='Nova aula').click();p.locator('.saved').wait_for()
 assert p.locator('.saved li').count()==1,'a mesma aula, e não outra'
 p.locator('.saved li button').first.click();quando(f"document.querySelectorAll('section .row').length==={n+1}")
 p.get_by_role('button',name='Nova aula').click()
 p._sim=lambda d:d.accept();p.on('dialog',p._sim);p.locator('.saved-out').click();p.wait_for_timeout(500)
 assert not p.locator('.saved').count() and not erros,erros
 # Uma aula que não dá para ler não esconde as outras nem derruba a página.
 p.evaluate("""()=>new Promise(ok=>{const q=indexedDB.open('aulas-guardadas');q.onsuccess=()=>{const t=q.result.transaction('lousas','readwrite'),s=t.objectStore('lousas'),r=ink=>({kind:'text',ink,speech:'',labels:[],values:[],variant:''});
  s.put({versao:1,id:'a',em:3,titulo:'Sem linhas'},'a');s.put({versao:1,id:'b',em:2,titulo:'Estragada',rows:[null]},'b');s.put({versao:1,id:'c',em:1,titulo:'Boa',rows:[r('Linha boa')],scenes:[],history:[]},'c');t.oncomplete=()=>ok(1)}})""")
 p.reload();p.locator('.saved').wait_for();assert p.locator('.saved li').count()==2
 p.locator('.saved li button').first.click();p.wait_for_timeout(400);assert p.locator('.entry h1').count()
 p.locator('.saved li',has_text='Boa').locator('button').first.click();p.wait_for_timeout(300);assert 'Linha boa' in p.locator('section').inner_text()
 # Já estava escrita: aparece inteira, sem ser escrita de novo.
 assert p.evaluate("getComputedStyle(document.querySelector('section .written-word')||document.body).opacity")=='1'
 # Se o navegador recusa a gravação, a lousa não sai da tela sem o aluno saber.
 p.evaluate("()=>{IDBObjectStore.prototype.put=()=>{throw new DOMException('cheio','QuotaExceededError')}}")
 perguntas=[];p.remove_listener('dialog',p._sim);p.once('dialog',lambda d:(perguntas.append(d.message),d.dismiss()))
 p.get_by_role('button',name='Nova aula').click();p.wait_for_timeout(500)
 assert perguntas and 'não pôde ser salva' in perguntas[0] and p.locator('section .row').count()==1 and not erros,(perguntas,erros)
 print('aula ilegível e armazenamento recusado tratados')
 print('continuada na mesma aula e apagada')
