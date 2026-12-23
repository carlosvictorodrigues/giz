# O custo na tela, contra a conta feita à mão com o consumo que a simulação informa.
import os,time,re
from playwright.sync_api import sync_playwright
from browser_helpers import synthetic,loopback
DOLAR=5.5
with sync_playwright() as pw:
 b=pw.chromium.launch();p=b.new_page(viewport={'width':1320,'height':860});p.set_default_timeout(8000)
 erros=[];p.on('pageerror',lambda e:erros.append(str(e)[:200]))
 synthetic(p);p.route('**/api/**',lambda r:r.abort())
 p.goto(os.getenv('BASE_URL','http://127.0.0.1:5273/'));p.wait_for_timeout(400);loopback(p)
 p.evaluate("""dolar=>{const f=window.fetch;window.servidor={texto:0,imagens:0,estimado:0,semPreco:[]};
 window.fetch=async(u,o)=>{
  if(u==='/api/metrics'||u==='/api/end')return new Response(JSON.stringify({custo:servidor}));
  const r=await f(u,o);
  if(u!=='/api/live')return r;
  return new Response(JSON.stringify({...await r.json(),ticket:'x',modelo:'gpt-live-1.2',tarifa:{minuto:.05,video:.02},cambio:{valor:dolar,data:'2026-12-22'}}),{status:201})}}""",DOLAR)
 valor=lambda:float(re.sub(r'[^\d,]','',p.locator('.cost > button').inner_text()).replace(',','.'))
 def usado(s):p.evaluate("s=>pushEvent({type:'session.usage.updated',usage:{seconds:s}})",s)
 assert not p.locator('.cost').count()
 p.locator('#power').click();p.locator('.cost').wait_for()
 usado(300);p.evaluate("servidor={texto:.031,imagens:.0255,estimado:.002,semPreco:[]}");p.wait_for_timeout(8500)
 # 300 s e o que correu desde o aviso, mais texto e imagens.
 lido=valor();minimo=(300*.05/60+.031+.0255)*DOLAR
 assert minimo<=lido<=minimo+14*.05/60*DOLAR+.006,(lido,minimo)
 print('em andamento: R$',lido,'| conta à mão a partir de R$',round(minimo,4))
 p.locator('.cost > button').click();t=p.locator('.cost dl').inner_text()
 assert 'R$ 5,50' in t and '22/12/2026' in t,t
 linhas=[float(x.replace('.','').replace(',','.')) for x in re.findall(r'R\$\s*([\d.,]+\d)',t)[:3]]
 assert abs(linhas[1]-.031*DOLAR)<.006 and abs(linhas[2]-.0255*DOLAR)<.006,linhas
 p.screenshot(path='test-results/custo.png');p.keyboard.press('Escape');p.wait_for_timeout(150)
 assert not p.locator('.cost dl').count() and p.locator('#power').inner_text()=='Desligar professor','Esc fecha o detalhe, e não a aula'
 # O último número da OpenAI é o que fica.
 p.locator('#power').click()
 p.wait_for_timeout(2500);fim=valor();p.wait_for_timeout(2500)
 assert valor()==fim,'desligada, não corre'
 print('desligada: R$',fim,'parado')
 assert not erros,erros
