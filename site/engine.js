// Plays the rest of the season many times. State: G = games [{home,away,hs,as}], ded = {club:points}.
// Each club's scoring and conceding rate this season, pulled toward the league average (K games' worth).
(function(root){
const K=30,SD=.15;
function rng(s){return()=>{s|=0;s=s+0x6D2B79F5|0;let t=Math.imul(s^s>>>15,1|s);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}
function cdf(l){const c=[];let p=Math.exp(-l),s=p;for(let k=1;k<9;k++){c.push(s);p*=l/k;s+=p}return c}
function run(G,ded,ME,n,forced,seed){
  const R=rng(seed||7),clubs=[...new Set(G.flatMap(g=>[g.home,g.away]))],ix=Object.fromEntries(clubs.map((c,i)=>[c,i])),N=clubs.length;
  const pt=new Float64Array(N),gd=new Float64Array(N),f=new Float64Array(N),a=new Float64Array(N),p=new Float64Array(N);let H=0,A=0,m=0;
  clubs.forEach((c,i)=>pt[i]=-(ded[c]||0));
  const add=(i,j,x,y,P,D)=>{D[i]+=x-y;D[j]+=y-x;if(x>y)P[i]+=3;else if(x<y)P[j]+=3;else{P[i]++;P[j]++}};
  const left=[],low0=new Set,had=new Set;for(const g of G)if(g.stage){const i=ix[g.home],j=ix[g.away];had.add(i*N+j).add(j*N+i);if(g.stage==='bottom')low0.add(i).add(j)}
  for(const g of G){const i=ix[g.home],j=ix[g.away];if(g.hs===null){left.push([i,j,g]);continue}
    add(i,j,g.hs,g.as,pt,gd);f[i]+=g.hs;a[i]+=g.as;f[j]+=g.as;a[j]+=g.hs;p[i]++;p[j]++;H+=g.hs;A+=g.as;m++}
  const h0=(H+1.45*60)/(m+60),a0=(A+1.2*60)/(m+60),av=(h0+a0)/2;
  const at=clubs.map((_,i)=>(f[i]+K*av)/((p[i]+K)*av)),df=clubs.map((_,i)=>(a[i]+K*av)/((p[i]+K)*av));
  // form is uncertain: every third run draws a new world, nudging every club's strength by a random amount
  const nrm=()=>Math.sqrt(-2*Math.log(R()+1e-12))*Math.cos(6.283185*R());let T,z;const world=()=>{T=[];z=clubs.map(()=>SD*nrm())};world();
  const pair=(i,j)=>T[i*N+j]||(T[i*N+j]=[cdf(h0*at[i]*df[j]*Math.exp(z[i]-z[j])),cdf(a0*at[j]*df[i]*Math.exp(z[j]-z[i]))]);
  const draw=c=>{const u=R();let k=0;while(k<c.length&&u>=c[k])k++;return k};
  const me=ix[ME],out={safe:0,n,pts:[],w:{},by:{}};let safePts={};
  for(let s=0;s<n;s++){if(s%3===0)world();
    const P=pt.slice(),D=gd.slice(),mineK=[];
    for(const[i,j,g]of left){const[x0,y0]=pair(i,j),want=forced&&(i===me||j===me)?forced[g.round+'|'+g.home+'|'+g.away]:null;let x,y,t=0,c;
      do{x=draw(x0);y=draw(y0);if(!want)break;const mine=i===me?x-y:y-x;if((want==='w'&&mine>0)||(want==='d'&&!mine)||(want==='l'&&mine<0))break}while(++t<400);
      if(i===me||j===me){c=i===me?x-y:y-x;mineK.push(g.round+'|'+g.home+'|'+g.away+'|'+(c>0?'w':c?'l':'d'))}
      add(i,j,x,y,P,D)}
    const o=clubs.map((_,i)=>i).sort((x,y)=>P[y]-P[x]||D[y]-D[x]);
    let rel;
    const low=low0.size===8?o.filter(i=>low0.has(i)):o.slice(N-8);for(let q=0;q<8;q++)for(let r=q+1;r<8;r++){if(had.has(low[q]*N+low[r]))continue;const hq=(q+r)%2===1?low[q]:low[r],hr=hq===low[q]?low[r]:low[q],[x0,y0]=pair(hq,hr);add(hq,hr,draw(x0),draw(y0),P,D)}
    low.sort((x,y)=>P[y]-P[x]||D[y]-D[x]);rel=low.slice(6);
    const ok=!rel.includes(me);if(ok)out.safe++;for(const k of mineK){const b=out.by[k]||(out.by[k]=[0,0]);b[0]++;if(ok)b[1]++}const z=P[me];(safePts[z]=safePts[z]||[0,0])[0]++;if(ok)safePts[z][1]++;
    for(const r of rel)out.w[clubs[r]]=(out.w[clubs[r]]||0)+1;
  }
  out.p=out.safe/n;out.pts=safePts;return out}
root.simulate=run;if(typeof module!=='undefined')module.exports=run;
})(typeof window!=='undefined'?window:globalThis);
