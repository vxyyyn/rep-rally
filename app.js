const $ = (id) => document.getElementById(id);
const home = $('home-screen'), fight = $('fight-screen');
const video = $('camera-video'), canvas = $('camera-canvas'), ctx = canvas.getContext('2d');
const FIGHT_REPS = 12;
let poseLandmarker, stream, animationId, poseBusy = false;
let reps = 0, goingDown = false, lastRepAt = 0, toastTimer;
let progress = loadProgress();

function loadProgress(){ try { return JSON.parse(localStorage.getItem('rep-rally-progress')) || {total:0,bosses:0,streak:0,lastDay:''}; } catch { return {total:0,bosses:0,streak:0,lastDay:''}; } }
function saveProgress(){ localStorage.setItem('rep-rally-progress', JSON.stringify(progress)); renderProgress(); }
function renderProgress(){ $('total-reps').textContent=progress.total; $('bosses-defeated').textContent=progress.bosses; $('day-streak').textContent=progress.streak; }
function notify(message){ const el=$('toast'); el.textContent=message; el.classList.add('show'); clearTimeout(toastTimer); toastTimer=setTimeout(()=>el.classList.remove('show'),2300); }
function showFight(){ home.classList.add('hidden'); fight.classList.remove('hidden'); window.scrollTo(0,0); }
async function goHome(){ await stopCamera(); fight.classList.add('hidden'); home.classList.remove('hidden'); window.scrollTo(0,0); }

function updateFightUI(){
  $('rep-count').textContent=reps;
  const left=Math.max(0,FIGHT_REPS-reps);
  $('boss-hp-label').textContent=`${left} HP`;
  $('boss-hp-bar').style.width=`${(left/FIGHT_REPS)*100}%`;
  $('fight-banner').textContent=left===0?'BOSS DEFEATED!':reps===0?'READY WHEN YOU ARE':`${left} MORE ${left===1?'REP':'REPS'} TO WIN`;
  if(left===0){$('finish-fight').classList.remove('hidden'); $('camera-status').textContent='Amazing work! The cave rat is defeated.';}
}
function countRep(){
  if(reps>=FIGHT_REPS)return;
  reps++; updateFightUI();
  const boss=$('arena-boss'); boss?.classList.add('hit'); setTimeout(()=>boss?.classList.remove('hit'),130);
  if(navigator.vibrate) navigator.vibrate(22);
  if(reps===FIGHT_REPS){
    progress.total += reps; progress.bosses++;
    const today=new Date().toISOString().slice(0,10);
    if(progress.lastDay!==today){const y=new Date(Date.now()-86400000).toISOString().slice(0,10); progress.streak=progress.lastDay===y?progress.streak+1:1; progress.lastDay=today;}
    saveProgress(); notify('Boss defeated! Great work.');
  }
}

async function startCamera(){
  if(!navigator.mediaDevices?.getUserMedia){notify('Open this app over HTTPS or localhost to use the camera.');return;}
  $('camera-status').textContent='Asking for camera access…';
  try{
    stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:'user',width:{ideal:640},height:{ideal:480}},audio:false});
    video.srcObject=stream; await video.play(); $('camera-placeholder').classList.add('hidden');
    $('camera-start').classList.add('hidden'); $('finish-fight').classList.remove('hidden');
    $('camera-status').textContent='Loading on-device pose tracking…';
    const {FilesetResolver,PoseLandmarker}=await import('https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.18');
    const vision=await FilesetResolver.forVisionTasks('https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.18/wasm');
    poseLandmarker=await PoseLandmarker.createFromOptions(vision,{baseOptions:{modelAssetPath:'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task',delegate:'GPU'},runningMode:'VIDEO',numPoses:1});
    $('camera-status').textContent='Camera ready — move down, then press back up.';
    trackPose();
  }catch(err){
    console.error(err); await stopCamera(); $('camera-placeholder').classList.remove('hidden'); $('camera-start').classList.remove('hidden');
    $('camera-status').textContent=err?.name==='NotAllowedError'?'Camera permission was blocked. Allow camera access in your browser settings.':'Camera setup failed. Check your connection and try again.';
  }
}
function angle(a,b,c){const ab=[a.x-b.x,a.y-b.y], cb=[c.x-b.x,c.y-b.y]; const dot=ab[0]*cb[0]+ab[1]*cb[1];const mag=Math.hypot(...ab)*Math.hypot(...cb);return Math.acos(Math.max(-1,Math.min(1,dot/mag)))*180/Math.PI;}
function trackPose(){
  if(!stream||video.readyState<2){animationId=requestAnimationFrame(trackPose);return;}
  if(!poseBusy){
    poseBusy=true;
    try{
      const result=poseLandmarker.detectForVideo(video,performance.now());
      canvas.width=video.videoWidth;canvas.height=video.videoHeight;ctx.clearRect(0,0,canvas.width,canvas.height);
      const p=result.landmarks?.[0];
      if(p){
        const pairs=[[11,13,15],[12,14,16]];
        let candidates=pairs.map(([s,e,w])=>({s:p[s],e:p[e],w:p[w]})).filter(x=>x.s.visibility>.35&&x.e.visibility>.35&&x.w.visibility>.35);
        for(const x of candidates){for(const q of [x.s,x.e,x.w]){ctx.beginPath();ctx.arc(q.x*canvas.width,q.y*canvas.height,7,0,Math.PI*2);ctx.fillStyle='#c9f56b';ctx.fill();}ctx.beginPath();ctx.moveTo(x.s.x*canvas.width,x.s.y*canvas.height);ctx.lineTo(x.e.x*canvas.width,x.e.y*canvas.height);ctx.lineTo(x.w.x*canvas.width,x.w.y*canvas.height);ctx.strokeStyle='#c9f56b';ctx.lineWidth=4;ctx.stroke();}
        if(candidates.length){const x=candidates.sort((a,b)=>b.e.visibility-a.e.visibility)[0], a=angle(x.s,x.e,x.w), now=performance.now();
          if(a<95)goingDown=true;
          if(a>155&&goingDown&&now-lastRepAt>850){goingDown=false;lastRepAt=now;countRep();}
          $('camera-status').textContent=a<95?'Good depth — press back up!':goingDown?'Keep moving through the rep.':'Lower your chest, then press back up.';
        }else $('camera-status').textContent='Move to the side of the camera and keep your shoulders, elbows and hands visible.';
      }else $('camera-status').textContent='Step back until your upper body is visible.';
    }catch(err){console.warn('Pose tracking frame skipped',err);}
    poseBusy=false;
  }
  animationId=requestAnimationFrame(trackPose);
}
async function stopCamera(){if(animationId)cancelAnimationFrame(animationId);animationId=null;poseLandmarker?.close();poseLandmarker=null;if(stream){stream.getTracks().forEach(t=>t.stop());stream=null;}video.srcObject=null;}

$('start-fight').addEventListener('click',()=>{reps=0;goingDown=false;updateFightUI();showFight();});
$('back-home').addEventListener('click',goHome);
$('camera-start').addEventListener('click',startCamera);
$('demo-rep').addEventListener('click',()=>{if(reps<FIGHT_REPS){countRep();notify('Demo rep added. Camera reps count automatically.');}});
$('finish-fight').addEventListener('click',async()=>{await goHome();});
window.addEventListener('beforeunload',()=>{stream?.getTracks().forEach(t=>t.stop());});
renderProgress();

if('serviceWorker' in navigator){window.addEventListener('load',()=>navigator.serviceWorker.register('./sw.js').catch(()=>{}));}
