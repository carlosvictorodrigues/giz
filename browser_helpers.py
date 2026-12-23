def synthetic(p,after=''):
 p.add_init_script("""
 const request=window.fetch;window.fetch=async(...args)=>{const r=await request(...args);if(args[0]==="/api/plan"){if(r.headers.has("x-aula-stream"))stats.times.push(["stream",Math.round(performance.now())]);r.clone().json().then(data=>{stats.plan=data;stats.times.push(["plan",Math.round(performance.now()),stats.plan.route])}).catch(()=>{})}if(!r.ok)stats.failure=await r.clone().json();return r}
 window.stats={times:[],text:'',audio:false,close:false}
 navigator.mediaDevices.getUserMedia=async()=>{
  const ac=new AudioContext(),dest=ac.createMediaStreamDestination(),source=ac.createOscillator(),gain=ac.createGain()
  gain.gain.value=0;source.connect(gain).connect(dest);source.start();window.speak=async data=>{const buf=await ac.decodeAudioData(Uint8Array.from(atob(data),c=>c.charCodeAt(0)).buffer);const src=ac.createBufferSource();src.buffer=buf;src.connect(dest);src.start()};window.fake=dest.stream;return fake
 }
 const create=RTCPeerConnection.prototype.createDataChannel
 RTCPeerConnection.prototype.createDataChannel=function(...args){
  window.pc=this;const ch=create.apply(this,args)
  const transmit=ch.send.bind(ch)
  ch.send=payload=>{
   const e=JSON.parse(payload)
   if(e.type==='session.commentary.append'){
    (stats.cues??=[]).push({time:Math.round(performance.now()),text:e.content,delegated:!!e.delegation_id,rows:document.querySelectorAll('section .row').length})
   }
   return transmit(payload)
  }
  ch.addEventListener('message',({data})=>{
   const e=JSON.parse(data)
   if(e.type==="session.delegation.created")stats.times.push(["delegate",Math.round(performance.now())])
   if(e.type==="session.commentary.appended")stats.times.push(["cue_ack",Math.round(performance.now())])
   if(e.type==='session.started'){stats.model=e.session.model;stats.voice=e.session.audio?.output?.voice}
   if(e.type==='session.output_transcript.delta'){stats.text+=e.delta;if(stats.input&&!stats.first){stats.first=true;stats.times.push(['voice',Math.round(performance.now())])}}
   if(e.type==='session.input_transcript.delta'){stats.times.push(['input',Math.round(performance.now()),e.delta.length]);stats.input=(stats.input||'')+e.delta;stats.first=false}; if(e.type==='error')stats.error=e.error?.code
   if(e.type==='session.closed')stats.close=true
  })
  return ch
 }
 const read=AnalyserNode.prototype.getFloatTimeDomainData
 AnalyserNode.prototype.getFloatTimeDomainData=function(a){read.call(this,a);if(a.some(x=>Math.abs(x)>.008))stats.audio=true}
 """+after)

def loopback(p):
  p.evaluate("""()=>{
  const nativeFetch=window.fetch;
  window.fetch=async(url,opts)=>{
    if(typeof url!=="string"||!url.startsWith("/api/"))return nativeFetch(url,opts);
    if(url==='/api/read')return new Response(JSON.stringify({title:'Página',printed:'',summary:'Exercícios',legible:true,items:[{number:'2',text:'3x',box:[40,250,900,650]}]}))
    if(url==='/api/metrics'||url==='/api/end')return new Response('{}')
    if(url==='/api/plan'){
      if(window.fixture)return new Response(JSON.stringify({plan:fixture}));const q=JSON.parse(opts.body).question
      const row=(ink,speech,highlight=false,kind='math',coefficients=[])=>({ink,speech,highlight,kind,coefficients})
      const plan=q.includes('positivo')?{mode:'aside',rows:[row('(-7)^2=49','Dois fatores negativos',true)]}:q.includes('gráfico')?{mode:'new',rows:[row('y=2x-3','No gráfico',false,'graph',[0,2,-3])]}:{mode:'new',rows:[row('x^2-7x+10=0','Equação com duas raízes'),row('b=-7','Coeficiente negativo',true),row('49-40=9','Discriminante igual a nove'),row('x=2','Primeira solução',true),row('x=5','Segunda solução',true)]}
      return new Response(JSON.stringify({plan}))
    }
    const peer=new RTCPeerConnection()
    window.peer=peer
    const ac=new AudioContext(),osc=ac.createOscillator(),dest=ac.createMediaStreamDestination()
    window.sourceCtx=ac;await ac.resume();osc.connect(dest);osc.start()
    peer.addTrack(dest.stream.getAudioTracks()[0],dest.stream)
    peer.ondatachannel=({channel:c})=>{
      let n=0
      window.pushEvent=e=>c.send(JSON.stringify(e))
      window.emit=(delta,input=false)=>c.send(JSON.stringify({type:input?'session.input_transcript.delta':'session.output_transcript.delta',event_id:String(++n),delta,start_ms:n*100,end_ms:n*100+90}))
      c.onmessage=({data})=>{(window.sent??=[]).push(JSON.parse(data));if(JSON.parse(data).type==='session.close')c.send(JSON.stringify({type:'session.closed'}))}
      c.send(JSON.stringify({type:'session.started',session:{model:'simulado'}}))
    }
    await peer.setRemoteDescription({type:'offer',sdp:JSON.parse(opts.body).sdp})
    await peer.setLocalDescription(await peer.createAnswer())
    await new Promise(resolve=>{if(peer.iceGatheringState==='complete')resolve();else peer.onicecandidate=e=>{if(!e.candidate)resolve()}})
    return new Response(JSON.stringify({ticket:"loopback",sdp:peer.localDescription.sdp}),{status:201})
  }
  }""")
