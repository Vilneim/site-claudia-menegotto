'use strict';
(()=>{
const el=id=>document.getElementById(id), deck=el('daily-deck'), shuffle=el('daily-shuffle'), status=el('daily-status'), result=el('daily-result');
const key='lenormand-gaucho-carta-dia-v1';
const today=()=>{const d=new Date();return `${d.getFullYear()}-${d.getMonth()+1}-${d.getDate()}`};
const eligible=CARTAS.filter(c=>![28,29].includes(c.numero));
let selected=null, busy=false, date=today();
function load(){try{const x=JSON.parse(localStorage.getItem(key));return x?.date===today()?eligible.find(c=>c.numero===x.numero):null}catch{return null}}
let audioContext;
const shuffleAudio=new Audio(new URL('embaralhar2.mp3',document.currentScript.src));
shuffleAudio.preload='auto';
async function sound(kind="tone"){
 if(!el('daily-sound').checked)return;
 try{
  if(kind==='shuffle'){
   shuffleAudio.currentTime=0;
   await shuffleAudio.play();
   return;
  }
  const Audio=window.AudioContext||window.webkitAudioContext;if(!Audio)return;
  if(!audioContext||audioContext.state==='closed')audioContext=new Audio();
  if(audioContext.state!=='running')await audioContext.resume();
  if(!el('daily-sound').checked)return;
  const a=audioContext,t=a.currentTime;
  [523.25,659.25].forEach((frequency,i)=>{
   const o=a.createOscillator(),g=a.createGain(),start=t+i*.12;
   o.type='sine';o.frequency.value=frequency;
   g.gain.setValueAtTime(.001,start);g.gain.exponentialRampToValueAtTime(.22,start+.025);g.gain.exponentialRampToValueAtTime(.001,start+.55);
   o.connect(g);g.connect(a.destination);o.start(start);o.stop(start+.56);o.onended=()=>{o.disconnect();g.disconnect()};
  });
 }catch(e){console.warn('Áudio da Carta do Dia indisponível:',e)}
}
el('daily-sound').addEventListener('change',()=>{if(el('daily-sound').checked)sound();else shuffleAudio.pause()});
function reveal(c,animate){selected=c;deck.hidden=true;shuffle.hidden=true;result.hidden=false;el('daily-image').src=`imagens/${String(c.numero).padStart(2,'0')}.webp`;el('daily-image').alt=c.nome;el('daily-number').textContent=`Carta ${String(c.numero).padStart(2,'0')}`;el('daily-name').textContent=c.nome;el('daily-traditional').textContent=c.tradicional;el('daily-regional').textContent=c.regional;el('daily-keywords').textContent=c.palavras.join(' · ');el('daily-reflection').textContent=c.sintese;status.textContent='A tua carta de hoje.';if(animate){result.querySelector('.lg-flip').classList.add('reveal');el('daily-name').focus();sound()}}
function reset(){date=today();selected=null;busy=false;deck.hidden=true;deck.replaceChildren();result.hidden=true;result.querySelector('.lg-flip').classList.remove('reveal');shuffle.hidden=false;shuffle.disabled=false;status.textContent='Embaralhe as cartas para começar.';const saved=load();if(saved)reveal(saved,false)}
function checkDate(){if(date!==today())reset()}
shuffle.addEventListener('click',()=>{checkDate();if(selected||busy)return;const saved=load();if(saved){reveal(saved,false);return}busy=true;shuffle.disabled=true;const cards=[...eligible];for(let i=cards.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[cards[i],cards[j]]=[cards[j],cards[i]]}deck.replaceChildren();cards.forEach((c,i)=>{const b=document.createElement('button');b.type='button';b.disabled=true;b.setAttribute('aria-label',`Escolher carta ${i+1} de ${cards.length}`);b.style.setProperty('--i',i);const img=document.createElement('img');img.src='imagens/verso.webp';img.alt='';b.append(img);b.onclick=()=>{checkDate();if(selected||busy||deck.hidden)return;const existing=load();if(existing){reveal(existing,false);return}try{localStorage.setItem(key,JSON.stringify({date:today(),numero:c.numero}))}catch{}reveal(c,true)};deck.append(b)});deck.hidden=false;deck.classList.add('shuffling');status.textContent='Embaralhando…';sound('shuffle');setTimeout(()=>{deck.classList.remove('shuffling');busy=false;if(deck.hidden)return;shuffle.disabled=false;deck.querySelectorAll('button').forEach(b=>b.disabled=false);status.textContent=`Escolhe uma das ${cards.length} cartas.`;deck.querySelector('button')?.focus()},window.matchMedia('(prefers-reduced-motion: reduce)').matches?0:1200)});
window.addEventListener('focus',checkDate);document.addEventListener('visibilitychange',()=>{if(!document.hidden)checkDate()});setInterval(checkDate,30000);window.addEventListener('storage',e=>{if(e.key===key){const c=load();if(c)reveal(c,false)}});reset();
})();
