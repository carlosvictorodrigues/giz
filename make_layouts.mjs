// Resolve restrições uma vez, sem mandar expressões do aluno para um compilador.
import {variable,sub,add,addN,mul,squared,problem,ops} from "@penrose/core";
import {writeFileSync} from "node:fs";
async function layout(n,relation){
 const points=Array.from({length:n},(_,i)=>[variable(420+i*155),variable(228+i*84)]);
 const costs=[],constraints=[];
 const target=(a,b)=>costs.push(squared(sub(a,b)));
 const gap=relation==="pair"?252:relation==="apart"?465:0;
 points.forEach(([x,y],i)=>{
 const t=i*2*Math.PI/n-Math.PI/2;
 const [cx,cy]=relation==="ring"?[500+300*Math.cos(t),320+215*Math.sin(t)]:[500+gap*(i-.5),332];
 target(x,cx);target(y,cy);
 if(i&&gap)constraints.push(sub(gap,sub(x,points[0][0])));
 if(relation==="ring")for(let k=0;k<i;k++)constraints.push(sub(150,ops.vdist([x,y],points[k])));
 })
 const p=await problem({objective:addN(costs),constraints});
 let pass=0;const solution=p.start({}).run({until:()=>pass++>500});
 const pts=points.map(ps=>ps.map(x=>Math.round(solution.vals.get(x))));
 if(pts.flat().some(v=>!Number.isFinite(v)))throw Error('layout');
 return pts;
}
const data={pair:await layout(2,"pair"),apart:await layout(2,"apart")};
for(let i=3;i<=8;i++)data["ring"+i]=await layout(i,"ring");
writeFileSync("assets/layouts.json",JSON.stringify(data));console.log(data);
