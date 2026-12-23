# Fotos durante a aula: tirar uma não derruba a tela, não traz de volta a que
# estava sendo lida e não manda a pergunta para a folha errada.
import os,json,time
from pathlib import Path
from playwright.sync_api import sync_playwright
from PIL import Image,ImageDraw
from browser_helpers import synthetic,loopback
out=Path('test-results');out.mkdir(exist_ok=True)
fotos=[]
for n in range(1,5):
 im=Image.new('RGB',(600,800),(240,240-n*8,230));ImageDraw.Draw(im).text((40,40),'folha %d'%n,fill='black');f=out/f'folha-{n}.jpg';im.save(f);fotos.append(str(f))
def item(n):return {'kind':'question','number':str(n),'text':f'Calcule o valor pedido na questão {n}. a) o dobro b) o triplo','box':[40,130,900,600],'legible':True,'related':[],'continues':False}
with sync_playwright() as pw:
 b=pw.chromium.launch();p=b.new_page(viewport={'width':1320,'height':860});p.set_default_timeout(9000)
 erros=[];p.on('pageerror',lambda e:erros.append(str(e)[:200]))
 synthetic(p);p.route('**/api/**',lambda r:r.abort())
 p.goto(os.getenv('BASE_URL','http://127.0.0.1:5273/'));p.wait_for_timeout(400);loopback(p)
 # Cada foto é lida pela sua cor: a resposta diz de que folha é.
 p.evaluate("""()=>{const f=window.fetch;window.lidas=0;window.atraso=0;window.pedidos=[];
 window.fetch=async(u,o)=>{
  if(u==='/api/read'){const img=new Image();img.src=JSON.parse(o.body).image;await img.decode();const c=document.createElement('canvas').getContext('2d');c.drawImage(img,0,0,1,1);const g=c.getImageData(0,0,1,1).data[1],n=Math.round((240-g)/8);await new Promise(r=>setTimeout(r,atraso));lidas++;return new Response(JSON.stringify({title:'Folha '+n,printed:String(100+n),summary:'x',legible:true,items:[ITEM(n)]}))}
  if(u==='/api/plan')pedidos.push(JSON.parse(o.body));
  return f(u,o)}}""".replace('ITEM(n)',json.dumps(item(0)).replace('"number": "0"','"number": String(n)').replace('quest\\u00e3o 0','quest\\u00e3o "+n+"')))
 def quando(x,t=9):
  fim=time.monotonic()+t
  while not p.evaluate(x):
   if time.monotonic()>fim:raise TimeoutError(x)
   p.wait_for_timeout(50)
 p.locator('#power').click();quando("stats.model==='simulado'")
 p.locator('.dock button').first.click();p.locator('input[multiple]').set_input_files(fotos[:3]);quando('lidas===3')
 # 1. Com a voz falando e a foto na lousa.
 p.evaluate("window.fixture={mode:'new',singleStep:true,rows:[{kind:'text',ink:'A folha traz um número e o dobro dele',speech:'A folha traz um número e o dobro dele',highlight:false}]};emit('Explica',true)");p.wait_for_timeout(1300)
 p.evaluate("()=>{let k=0;window.fala=setInterval(()=>emit(' folha número dobro '.split(' ')[k++%4]+' '),40)}")
 p.keyboard.press('p');p.get_by_label('Remover a foto 3').click();p.wait_for_timeout(700)
 p.evaluate("clearInterval(fala)")
 assert not erros,erros
 assert p.locator('.print').count()==2 and p.locator('#power').inner_text()=='Desligar professor'
 print('remover com a voz falando não derruba a tela')
 # 2. Removida no meio da leitura.
 p.evaluate("atraso=1500");p.locator('input[multiple]').set_input_files([fotos[3]]);p.keyboard.press('p')
 p.get_by_label('Remover a foto 3').click();n=p.evaluate('window.sent.length');p.wait_for_timeout(2300)
 assert p.locator('.print').count()==2
 assert not p.evaluate("n=>sent.slice(n).some(e=>JSON.stringify(e).includes('\\\\\"pagina\\\\\":\\\\\"104'))",n),'a foto removida foi anunciada'
 print('foto removida durante a leitura não volta')
 # 3. A questão continua sendo a da folha 2, que passou a ser a foto 1.
 p.keyboard.press('Escape');p.evaluate("delete window.fixture;atraso=0;emit('Vamos para a questão 2',true)");quando("pedidos.some(x=>JSON.parse(x.context).tarefa?.rotulo?.includes('Questão 2'))");p.wait_for_timeout(500)
 if p.get_by_text('Ocultar').count():p.get_by_text('Ocultar').first.click()
 p.keyboard.press('p');p.get_by_label('Remover a foto 1').click();p.wait_for_timeout(400);p.keyboard.press('Escape')
 p.evaluate("pedidos.length=0;emit('Agora a letra b',true)");quando('pedidos.length>0')
 t=p.evaluate("JSON.parse(pedidos.at(-1).context).tarefa")
 assert t and 'Questão 2' in t['rotulo'] and t['foto']==1,t
 print('a letra b continua na folha certa depois da renumeração')
 p.locator('#power').click();p.wait_for_timeout(600);p.reload();p.wait_for_timeout(700)
 p.unroute('**/api/**')
 assert p.locator('.print').count()==1,p.locator('.print').count()
 assert not erros,erros
 print('ao recarregar, só a foto que ficou')
