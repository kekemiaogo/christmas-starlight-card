(function(){
  'use strict';
  var $=function(id){return document.getElementById(id);};
  var defaults={theme:'forest',snow:true,ribbon:false,melody:true,snowEffectVersion:2,density:1,recipient:'亲爱的你',sender:'一个惦记你的人',message:'愿这个冬天的每一份温柔，\n都恰好落在你身上。\n圣诞快乐。',reduceMotion:window.matchMedia('(prefers-reduced-motion: reduce)').matches};
  var key='starlight-christmas-draft-v1';
  var state=Object.assign({},defaults),storageOK=true;
  var themeNames={forest:'森林绿',pink:'梦幻粉',gold:'香槟金'};
  var themeColors={forest:'#9bc7ac',pink:'#e1a6ca',gold:'#dec38a'};
  var sharing=window.StarlightSharing,sharedRequest=/^#card(?:=|$)/.test(window.location.hash),receivedCard=null;
  if(sharedRequest){
    try{receivedCard=sharing.decode(window.location.hash);Object.assign(state,receivedCard);}
    catch(error){receivedCard=null;}
  }
  if(!sharedRequest){
  try{var raw=localStorage.getItem(key);if(raw){var saved=JSON.parse(raw);if(saved&&typeof saved==='object'){if(typeof saved.theme==='string'&&Object.prototype.hasOwnProperty.call(themeNames,saved.theme))state.theme=saved.theme;if(typeof saved.snow==='boolean'&&saved.snowEffectVersion===2)state.snow=saved.snow;if(typeof saved.ribbon==='boolean')state.ribbon=saved.ribbon;if(typeof saved.melody==='boolean')state.melody=saved.melody;if(typeof saved.density==='number'&&isFinite(saved.density))state.density=Math.max(.65,Math.min(1.35,saved.density));['recipient','sender','message'].forEach(function(k){if(typeof saved[k]==='string')state[k]=saved[k].slice(0,k==='message'?150:20);});if(typeof saved.reduceMotion==='boolean')state.reduceMotion=saved.reduceMotion;}}}catch(e){storageOK=false;}
  }
  var gestureController=null,gestureRequested=false,gestureAttempt=0,gestureLoadTimer=null,gestureLoadStarted=0,gestureDetailAt=0,gestureTriggerAt=0,gestureTriggerText='';
  var music=null,musicTimer=null,musicState='idle',musicUserPaused=false;
  var celebrationSound=null,soundEnabled=true;
  var scene,previewScene,spreading=false,rotating=!state.reduceMotion,previewSpreading=false,opened=false,opening=false,exporting=false,toastTimer,saveTimer,wishCloseTimer=null,wishRevealFrame=0;
  function stopMusicSync(){clearInterval(musicTimer);musicTimer=null;}
  function syncMusicStrength(){
    if(!music||musicState!=='playing')return;
    var target=$('previewDialog').open?previewScene:scene;
    var strength=target&&typeof target.getMelodyIntensity==='function'?target.getMelodyIntensity():0;
    music.setIntensity(strength);
  }
  function musicStatus(info){
    musicState=info.state||'stopped';
    var title=info.title||'祝你圣诞快乐 · 欢乐圣诞版';
    var active=musicState==='playing',loading=musicState==='loading';
    var label=active?'暂停音乐':loading?'取消播放':musicState==='error'?'重试音乐':'播放音乐';
    document.querySelectorAll('[data-music-toggle]').forEach(function(button){
      button.querySelector('span').textContent=label;
      button.querySelector('use').setAttribute('href',active?'#icon-pause':'#icon-music');
      button.setAttribute('aria-pressed',String(active));
      button.disabled=musicState==='unsupported';
    });
    var text=active?title+' · 声音随波浪渐强':loading?'正在准备圣诞音乐…':
      musicState==='error'||musicState==='unsupported'?(info.message||'音乐暂时无法播放，请点击重试。'):
      musicState==='paused'?'音乐已暂停 · 点击播放，继续听雪中的旋律':title+' · 点击播放，听雪中的旋律';
    var showNotice=musicState==='error'||musicState==='unsupported';
    $('previewMusicStatus').hidden=!showNotice;$('editorMusicStatus').hidden=!showNotice;
    $('previewMusicStatus').textContent=text;
    $('editorMusicStatus').textContent=active?title+' · 声音随波浪渐强':loading?'正在准备圣诞音乐…':
      musicState==='error'||musicState==='unsupported'?text:title;
    if(active){syncMusicStrength();if(!musicTimer)musicTimer=setInterval(syncMusicStrength,100);}
    else stopMusicSync();
  }
  function startMusic(){
    try{
      if(!music){
        if(!window.StarlightChristmasMusic){musicStatus({state:'error',message:'音乐暂未加载，请刷新后再试。'});return;}
        music=new window.StarlightChristmasMusic({onStatus:musicStatus});
      }
      // start() resumes the audio context synchronously inside this user action.
      music.start().catch(function(){musicStatus({state:'error',message:'音乐暂时无法播放，请点击重试。'});});
    }catch(error){musicStatus({state:'error',message:'音乐暂时无法播放，请点击重试。'});}
  }
  function pauseMusic(){if(music)music.pause();stopMusicSync();}
  document.querySelectorAll('[data-music-toggle]').forEach(function(button){
    button.addEventListener('click',function(){
      if(musicState==='playing'||musicState==='loading'){musicUserPaused=true;pauseMusic();}
      else{musicUserPaused=false;startMusic();}
    });
  });
  function soundStatus(info){
    var unavailable=info.state==='unsupported';
    document.querySelectorAll('[data-sound-toggle]').forEach(function(button){
      button.setAttribute('aria-pressed',String(soundEnabled));
      button.setAttribute('aria-label',soundEnabled?'关闭互动音效':'开启互动音效');
      button.querySelector('use').setAttribute('href',soundEnabled?'#icon-sound':'#icon-muted');
      button.disabled=unavailable;
      button.title=unavailable?(info.message||'当前设备暂时无法播放音效'):soundEnabled?'音效已开启：铃铛、烟花与爱心':'音效已关闭';
    });
    if(info.state==='blocked'||unavailable)toast(info.message||'音效暂时无法开启，可以继续欣赏画面。');
  }
  function ensureSound(){
    if(!celebrationSound&&window.StarlightCelebrationSound){
      celebrationSound=new window.StarlightCelebrationSound({onStatus:soundStatus});
      celebrationSound.setEnabled(soundEnabled);
    }
    return celebrationSound;
  }
  function primeSounds(){
    if(!soundEnabled)return Promise.resolve(false);
    try{var sound=ensureSound();return sound?sound.prime().catch(function(){return false;}):Promise.resolve(false);}
    catch(error){return Promise.resolve(false);}
  }
  function playCelebrationSound(type,prepared,target,inPreview){
    if(!soundEnabled||!celebrationSound)return;
    var sound=celebrationSound;
    function play(){
      if(!soundEnabled||sound!==celebrationSound||document.hidden)return;
      if(inPreview?(!$('previewDialog').open||previewScene!==target):$('previewDialog').open)return;
      if(type==='bell')sound.playBell();else if(type==='fireworks')sound.playFireworks();else if(type==='heart')sound.playHeart();
    }
    if(prepared)prepared.then(function(ready){if(ready)play();});else play();
  }
  document.querySelectorAll('[data-sound-toggle]').forEach(function(button){
    button.addEventListener('click',function(){
      soundEnabled=!soundEnabled;
      var sound=ensureSound();if(sound)sound.setEnabled(soundEnabled);
      soundStatus({state:soundEnabled?'idle':'disabled'});
      if(soundEnabled)primeSounds();
    });
  });
  if(window.StarlightParticleCard&&window.StarlightParticleCard.ensureReady)window.StarlightParticleCard.ensureReady();
  function options(overrides){return Object.assign({theme:state.theme,snow:state.snow,ribbon:state.ribbon,melody:state.melody,density:state.density,motion:!state.reduceMotion},overrides);}
  function toast(message){var target=$('previewDialog').open?$('previewToast'):$('toast');$('toast').classList.remove('visible');$('previewToast').classList.remove('visible');target.textContent=message;target.classList.add('visible');clearTimeout(toastTimer);toastTimer=setTimeout(function(){target.classList.remove('visible');},3200);}
  function save(){if(sharedRequest)return;refreshReceiptLink();clearTimeout(saveTimer);$('saveStatus').textContent='保存中…';saveTimer=setTimeout(function(){try{localStorage.setItem(key,JSON.stringify(state));storageOK=true;$('saveStatus').textContent='草稿已保存';$('saveStatus').classList.remove('error');$('storageNote').textContent='修改会自动保存在当前浏览器。';}catch(e){storageOK=false;$('saveStatus').textContent='未能保存';$('saveStatus').classList.add('error');$('storageNote').textContent='浏览器未允许保存，关闭前请保存纪念图。';}},350);}
  function syncCopy(){var who=state.recipient.trim()||'亲爱的你',from=state.sender.trim();$('displayRecipient').textContent='给 '+who;$('displayMessage').textContent=state.message.trim()||'愿你被这个冬天温柔以待。';$('displaySender').textContent=from;$('displaySender').hidden=!from;$('messageCount').textContent=Array.from(state.message).length+' / 150';$('previewTitle').textContent='给 '+who;$('wishRecipient').textContent=who;$('previewMessage').textContent=state.message.trim()||'愿你被这个冬天温柔以待。';$('previewSender').textContent=from||defaults.sender;}
  function updateRotationUI(){$('rotateButton').setAttribute('aria-pressed',String(rotating));$('rotateButton').querySelector('span').textContent=rotating?'暂停旋转':'继续旋转';$('rotateIcon').setAttribute('href',rotating?'#icon-pause':'#icon-play');}
  function applyState(){document.querySelector('input[name="theme"][value="'+state.theme+'"]').checked=true;$('snowInput').checked=state.snow;$('ribbonInput').checked=state.ribbon;$('melodyInput').checked=state.melody;$('densityInput').value=state.density;$('densityValue').textContent=state.density<.85?'疏朗一点':state.density>1.15?'繁盛一点':'刚刚好';$('recipientInput').value=state.recipient;$('senderInput').value=state.sender;$('messageInput').value=state.message;$('reduceMotionInput').checked=state.reduceMotion;$('themeLabel').textContent=themeNames[state.theme];document.documentElement.style.setProperty('--accent',themeColors[state.theme]);syncCopy();updateRotationUI();}
  applyState();refreshReceiptLink();
  try{scene=new window.StarlightScene($('treeCanvas'),options());scene.setRotation(rotating);scene.onInteraction=function(){rotating=false;updateRotationUI();};}catch(e){$('treeCanvas').setAttribute('aria-label','粒子场景未能加载');toast('画面暂未加载，请刷新页面重试。');console.error(e);}
  if(!sharedRequest){if(storageOK){save();}else{$('saveStatus').textContent='未能保存';$('saveStatus').classList.add('error');$('storageNote').textContent='浏览器未允许保存，关闭前请保存纪念图。';}}
  document.querySelectorAll('input[name="theme"]').forEach(function(input){input.addEventListener('change',function(){state.theme=input.value;document.documentElement.style.setProperty('--accent',themeColors[state.theme]);$('themeLabel').textContent=themeNames[state.theme];if(scene)scene.setTheme(state.theme);save();});});
  $('ribbonInput').addEventListener('change',function(e){state.ribbon=e.target.checked;if(scene)scene.setRibbon(state.ribbon);save();});
  $('snowInput').addEventListener('change',function(e){state.snow=e.target.checked;if(scene)scene.setSnow(state.snow);save();});
  $('melodyInput').addEventListener('change',function(e){state.melody=e.target.checked;if(scene)scene.setMelody(state.melody);save();});
  $('densityInput').addEventListener('input',function(e){state.density=Number(e.target.value);$('densityValue').textContent=state.density<.85?'疏朗一点':state.density>1.15?'繁盛一点':'刚刚好';if(scene)scene.setDensity(state.density);save();});
  ['recipient','sender','message'].forEach(function(k){$(k+'Input').addEventListener('input',function(e){state[k]=e.target.value;syncCopy();save();});});
  $('letterForm').addEventListener('submit',function(e){e.preventDefault();});
  function refreshReceiptLink(){
    try{$('visitShareLink').href=sharing.createURL(state,window.location.href);}
    catch(error){$('visitShareLink').removeAttribute('href');}
  }
  function manualCopyLink(url){
    var input=document.createElement('textarea'),previous=document.activeElement;
    input.value=url;input.readOnly=true;input.className='clipboard-buffer';input.setAttribute('aria-hidden','true');
    ($('previewDialog').open?$('previewDialog'):document.body).appendChild(input);
    try{
      input.focus();input.select();input.setSelectionRange(0,url.length);
      return document.execCommand('copy');
    }catch(error){return false;}
    finally{input.remove();if(previous&&previous.focus)previous.focus({preventScroll:true});}
  }
  async function writeShareLink(url){
    try{
      if(navigator.clipboard&&navigator.clipboard.writeText){await navigator.clipboard.writeText(url);return true;}
    }catch(error){/* Fall back to a temporary selection without displaying a URL. */}
    return manualCopyLink(url);
  }
  var sendFeedbackTimers={};
  function resetSendFeedback(button){
    clearTimeout(sendFeedbackTimers[button.id]);delete sendFeedbackTimers[button.id];
    button.querySelector('[data-send-label]').textContent='送出贺卡';
  }
  async function sendCard(){
    if(sharedRequest)return;
    var button=this&&this.id?this:($('previewDialog').open?$('previewShareButton'):$('sendCardButton'));
    try{
      var copied=await writeShareLink(sharing.createURL(state,window.location.href));
      resetSendFeedback(button);
      if(copied){
        button.querySelector('[data-send-label]').textContent='已复制链接';
        sendFeedbackTimers[button.id]=setTimeout(function(){resetSendFeedback(button);},1800);
      }else toast('暂时无法复制，请允许浏览器访问剪贴板后重试。');
    }catch(error){toast('链接暂未复制，请刷新后重试。');}
  }
  $('sendCardButton').addEventListener('click',sendCard);
  $('previewShareButton').addEventListener('click',sendCard);
  $('visitShareLink').addEventListener('click',refreshReceiptLink);
  $('spreadButton').addEventListener('click',function(){spreading=!spreading;if(scene)scene.setSpread(spreading);this.setAttribute('aria-pressed',String(spreading));this.querySelector('span').textContent=spreading?'聚成圣诞树':'散成星光';});
  $('rotateButton').addEventListener('click',function(){rotating=!rotating;if(scene)scene.setRotation(rotating);updateRotationUI();});
  $('reduceMotionInput').addEventListener('change',function(e){state.reduceMotion=e.target.checked;rotating=!state.reduceMotion;if(scene){scene.setMotion(!state.reduceMotion);scene.setRotation(rotating);}updateRotationUI();save();});
  function hideWishCard(focus){
    clearTimeout(wishCloseTimer);wishCloseTimer=null;
    if(wishRevealFrame){cancelAnimationFrame(wishRevealFrame);wishRevealFrame=0;}
    $('wishCard').hidden=true;$('wishCard').classList.remove('is-leaving');
    $('previewDialog').dataset.wishOpen='false';
    $('wishCardClose').disabled=false;
    syncGestureGuide();
    if(focus&&$('previewDialog').open)$('previewViewport').focus({preventScroll:true});
  }
  function dismissWishCard(){
    if($('wishCard').hidden||wishCloseTimer)return;
    function finish(){
      hideWishCard(true);
      gestureTriggerAt=Date.now();gestureTriggerText='已收下祝福';
      $('previewEffectStatus').textContent='祝福已收下，继续玩吧。';
    }
    if(state.reduceMotion){finish();return;}
    $('wishCard').classList.add('is-leaving');$('wishCardClose').disabled=true;
    wishCloseTimer=setTimeout(finish,380);
  }
  function showWishCard(target){
    if(target!==previewScene||!$('previewDialog').open||!opened||opening)return;
    clearTimeout(wishCloseTimer);wishCloseTimer=null;
    if(wishRevealFrame)cancelAnimationFrame(wishRevealFrame);
    syncCopy();
    $('wishCard').classList.remove('is-leaving');$('wishCardClose').disabled=false;
    $('wishCard').dataset.motion=state.reduceMotion?'reduced':'full';$('wishCard').hidden=false;
    $('previewDialog').dataset.wishOpen='true';
    syncGestureGuide();
    $('previewEffectStatus').textContent='爱心散成星光，一份祝福轻轻浮现在眼前。';
    $('wishCardContent').querySelector('.wish-letter').scrollTop=0;
    wishRevealFrame=requestAnimationFrame(function(){
      wishRevealFrame=0;
      if(target!==previewScene||!$('previewDialog').open||$('wishCard').hidden)return;
      $('wishCardContent').focus({preventScroll:true});
    });
  }
  function currentGuideStage(){
    if(!opened)return opening?'opening':'cover';
    var reveal=previewScene&&previewScene.treeRevealState;
    return reveal==='ready'?'play':reveal==='rising'?'rising':'tree';
  }
  function syncGestureGuide(){
    var step=currentGuideStage();
    var guide=$('wishCard').hidden?step:'receive';
    $('previewDialog').dataset.guideStage=guide;
    var guides={cover:'coverGestureGuide',opening:'openingGestureGuide',tree:'treeGestureGuide',rising:'risingGestureGuide',play:'playGestureGuide',receive:'receiveGestureGuide'};
    Object.keys(guides).forEach(function(name){$(guides[name]).hidden=name!==guide;});
    document.querySelectorAll('#previewInteraction [data-free-play]').forEach(function(button){button.hidden=step!=='play';});
    $('previewRibbon').hidden=step==='play';
    $('previewSpread').hidden=step!=='play';
    $('gestureMeters').hidden=step!=='play';
  }
  function syncPreviewTreeReveal(){
    if(!previewScene)return;
    var stage=previewScene.treeRevealState;
    $('previewDialog').dataset.treeReveal=stage;
    var ribbonButton=$('previewRibbon');
    ribbonButton.disabled=stage!=='waiting';
    ribbonButton.querySelector('span').textContent=stage==='waiting'?'点亮圣诞树':stage==='rising'?'星光正在上升':'圣诞树已点亮';
    $('previewSpread').disabled=stage!=='ready';
    syncGestureGuide();
    if(opened)$('previewCanvas').setAttribute('aria-label',stage==='waiting'?'飘雪中的空场景，食指朝上左右轻摆，让星星点亮圣诞树':stage==='rising'?'星星引着金色彩带上升，圣诞树从下往上逐层亮起':'拖动旋转你的圣诞树，树下有手写的 Merry Christmas');
  }
  function openPreview(config){
    if(!scene)return;
    var passive=!!(config&&config.passive);
    if(celebrationSound)celebrationSound.stop();if(music)music.stop();
    stopMusicSync();stopGestures(true);hideWishCard(false);
    $('previewInteraction').hidden=true;$('previewGestureControls').hidden=false;
    $('previewEffectStatus').textContent=passive?'轻触开卡，或开启摄像头。':'🖐️ 五指朝上，打开贺卡。';
    opened=false;opening=false;$('previewDialog').dataset.stage='cover';previewSpreading=false;syncCopy();
    $('previewLetter').hidden=true;$('openingInvitation').hidden=false;$('openCardButton').disabled=false;
    $('openCardButton').innerHTML='<svg><use href="#icon-spark"/></svg>轻触，打开这份心意';
    $('previewSpread').querySelector('span').textContent='散成星光';$('previewSpread').setAttribute('aria-pressed','false');
    $('previewCanvas').setAttribute('aria-label','写有 Merry Christmas 的粒子贺卡，点击打开');
    if(!$('previewDialog').open)$('previewDialog').showModal();
    document.body.style.overflow='hidden';scene.setMotion(false);
    if(previewScene)previewScene.destroy();
    previewScene=new window.StarlightScene($('previewCanvas'),options({ribbon:false,revealTreeOnRibbon:true}));
    previewScene.setMode('card');previewScene.setRotation(false);syncPreviewTreeReveal();
    $('previewDialog').scrollTop=0;$('openCardButton').focus();
    if(!passive){if(!musicUserPaused)startMusic();primeSounds();toggleGestures();}
  }
  function closePreview(){if(celebrationSound)celebrationSound.stop();pauseMusic();stopGestures(true);hideWishCard(false);opened=false;opening=false;if(previewScene){previewScene.destroy();previewScene=null;}if(scene){scene.setMotion(!state.reduceMotion);scene.setRotation(rotating);}document.body.style.overflow='';$('previewButton').focus();}
  function revealCard(fromGesture){if(opened||opening||!previewScene)return;if(fromGesture!==true){if(!musicUserPaused)startMusic();primeSounds();}opening=true;syncGestureGuide();$('previewDialog').dataset.stage='opening';$('previewEffectStatus').textContent='星光正在展开，稍后再做新的手势。';$('openCardButton').disabled=true;$('openCardButton').textContent='星光正在为你亮起…';var openingScene=previewScene;previewScene.openCard(function(){if(previewScene!==openingScene||!$('previewDialog').open)return;opening=false;opened=true;$('previewDialog').dataset.stage='tree';$('openingInvitation').hidden=true;$('previewLetter').hidden=false;$('previewInteraction').hidden=false;previewScene.setRotation(!state.reduceMotion);syncPreviewTreeReveal();$('previewEffectStatus').textContent=gestureRequested?'☝️ 食指左右摆，点亮圣诞树。':'点击「点亮圣诞树」，或开启手势。';if(gestureRequested)$('gestureStatus').textContent='☝️ 食指左右摆，点亮圣诞树。';});}
  $('previewButton').addEventListener('click',openPreview);
  $('closePreview').addEventListener('click',function(){if(receivedCard){window.location.assign(sharing.editorURL(window.location.href));return;}$('previewDialog').close();});
  $('previewDialog').addEventListener('close',closePreview);
  $('previewDialog').addEventListener('cancel',function(event){if(receivedCard)event.preventDefault();if(!$('wishCard').hidden){event.preventDefault();dismissWishCard();}});
  $('wishCardClose').addEventListener('click',dismissWishCard);
  $('openCardButton').addEventListener('click',revealCard);
  $('previewViewport').addEventListener('click',function(event){if(!opened)revealCard();});
  $('replayButton').addEventListener('click',function(){openPreview();});
  $('previewSpread').addEventListener('click',function(){previewSpreading=!previewSpreading;if(previewScene)previewScene.setSpread(previewSpreading);this.querySelector('span').textContent=previewSpreading?'聚成圣诞树':'散成星光';this.setAttribute('aria-pressed',String(previewSpreading));});
  function playEffect(type,fromGesture){
    var inPreview=$('previewDialog').open;
    if(inPreview&&!opened)return;
    if(inPreview&&currentGuideStage()!=='play'&&type!=='ribbon')return;
    var target=inPreview?previewScene:scene;
    if(!target)return;
    var preparedSound=!fromGesture&&(type==='bell'||type==='fireworks'||type==='heart')?primeSounds():null;
    if((type==='flurry'&&!state.snow)||(type==='melody'&&!state.melody)){
      $(inPreview?'previewEffectStatus':'editorEffectStatus').textContent=type==='flurry'?'先打开「下一场大雪」，再体验飘雪增强。':'先打开「波浪与音符」，再点亮旋律。';return;
    }
    if(type==='melody'&&!fromGesture&&!musicUserPaused)startMusic();
    var methods={fireworks:'triggerFireworks',bell:'triggerBell',heart:'triggerHeart',ribbon:'triggerRibbon',melody:'triggerMelody',flurry:'triggerFlurry'};
    var method=methods[type];
    var played=false;
    if(type==='heart'&&inPreview){hideWishCard(false);$('previewViewport').scrollIntoView({block:'nearest',behavior:state.reduceMotion?'auto':'smooth'});played=target.triggerHeart(function(){showWishCard(target);});}
    else if(type==='ribbon'&&inPreview){
      played=target.triggerRibbon(function(){
        if(target!==previewScene||!$('previewDialog').open||!opened)return;
        syncPreviewTreeReveal();
        if($('wishCard').hidden)$('previewEffectStatus').textContent='星星已抵达树顶，手写的 Merry Christmas 会在树下轻轻浮现。';
      });
      syncPreviewTreeReveal();
    }
    else if(method&&typeof target[method]==='function')played=target[method]();
    if(!played)return;
    if(type==='bell'||type==='fireworks'||type==='heart')playCelebrationSound(type,preparedSound,target,inPreview);
    if(type==='ribbon'&&!inPreview){
      state.ribbon=true;$('ribbonInput').checked=true;
      save();
    }
    var messages={fireworks:'烟花为你点亮了。',bell:'右边的星光铃铛先摇响，左边再轻轻应和。',heart:inPreview?'爱心散开后，有一份祝福送给你。':'把这颗爱心，送给你。',ribbon:inPreview?(target.treeRevealState==='ready'?'圣诞树已点亮，星星稳稳停在树顶。':'星星引着金带往上绕，圣诞树正逐层亮起。松开手也会继续。'):'金色粒子正顺时针一圈圈缠上圣诞树。',melody:'金色波浪扬起，音符为你亮起来。',flurry:'雪花变得更多、更大，正为你慢慢落下。'};
    var gestures={fireworks:'五指张开、指尖朝上',bell:'握拳摇响铃铛',heart:'单手指尖比心',ribbon:'食指左右摆动'};
    var label=messages[type];
    if(fromGesture)label='识别到'+(gestures[type]||'手势')+' · '+label;
    $(inPreview?'previewEffectStatus':'editorEffectStatus').textContent=label;
  }
  document.querySelectorAll('[data-effect]').forEach(function(button){
    button.addEventListener('click',function(){playEffect(button.dataset.effect,false);});
  });
  function updateGestureIntensity(melody,snow){
    melody=state.melody?Math.max(0,Math.min(1,Number(melody)||0)):0;
    snow=state.snow?Math.max(0,Math.min(1,Number(snow)||0)):0;
    if(previewScene){previewScene.setMelodyIntensity(melody);previewScene.setSnowIntensity(snow);}
    $('melodyIntensity').value=Math.round(melody*100);$('snowIntensity').value=Math.round(snow*100);
  }
  function setTextIfChanged(element,text){if(element.textContent!==text)element.textContent=text;}
  function drawGestureLandmarks(hands){
    var canvas=$('gestureLandmarks'),video=$('gestureVideo'),box=video.getBoundingClientRect();
    var width=Math.max(1,box.width),height=Math.max(1,box.height),dpr=Math.min(window.devicePixelRatio||1,2);
    if(canvas.width!==Math.round(width*dpr)||canvas.height!==Math.round(height*dpr)){canvas.width=Math.round(width*dpr);canvas.height=Math.round(height*dpr);}
    var context=canvas.getContext('2d');if(!context)return;
    context.setTransform(dpr,0,0,dpr,0,0);context.clearRect(0,0,width,height);
    if(!hands||!hands.length)return;
    var sourceWidth=video.videoWidth||640,sourceHeight=video.videoHeight||480,scale=Math.min(width/sourceWidth,height/sourceHeight);
    var imageWidth=sourceWidth*scale,imageHeight=sourceHeight*scale,left=(width-imageWidth)/2,top=(height-imageHeight)/2;
    var edges=[[0,1],[1,2],[2,3],[3,4],[0,5],[5,6],[6,7],[7,8],[5,9],[9,10],[10,11],[11,12],[9,13],[13,14],[14,15],[15,16],[13,17],[0,17],[17,18],[18,19],[19,20]];
    hands.slice(0,2).forEach(function(hand,index){
      context.strokeStyle=index?'#ffe2a0':'#9ff3c1';context.fillStyle='#fff8dc';context.lineWidth=1.4;context.beginPath();
      edges.forEach(function(edge){var a=hand[edge[0]],b=hand[edge[1]];if(!a||!b||!isFinite(a.x)||!isFinite(a.y)||!isFinite(b.x)||!isFinite(b.y))return;context.moveTo(left+a.x*imageWidth,top+a.y*imageHeight);context.lineTo(left+b.x*imageWidth,top+b.y*imageHeight);});context.stroke();
      hand.forEach(function(point){if(!point||!isFinite(point.x)||!isFinite(point.y))return;context.beginPath();context.arc(left+point.x*imageWidth,top+point.y*imageHeight,1.6,0,Math.PI*2);context.fill();});
    });
  }
  function updateGestureFrame(frame){
    frame=frame||{};var mode=frame.mode||'starting',count=Number(frame.handCount)||0,now=Date.now();
    drawGestureLandmarks(frame.landmarks||[]);$('gestureLive').dataset.seen=String(count>0);
    if(mode==='video-stalled'||mode==='inference-stalled')$('gestureCameraLabel').textContent='等待画面更新';
    else if(frame.frameCount)$('gestureCameraLabel').textContent=count?'已检测到 '+count+' 只手':'请把手放进镜头';
    if(mode==='starting'||mode==='stopped'||mode==='error'){gestureDetailAt=0;gestureTriggerAt=0;gestureTriggerText='';}
    var names={starting:'正在准备手势',stopped:'摄像头已关闭',error:'识别暂时不可用','no-hands':'还没有检测到手',idle:'还没有检测到手',hands:'已看到你的手',pointing:'食指已识别',ribbon:'正在识别左右摆动',melody:'正在点亮旋律','palm-up':'指尖朝上已识别','palm-down':'指尖朝下已识别','palm-sideways':'手掌朝向还不明确',snow:state.snow?'❄️ 大雪已开启':'指尖朝下已识别，飘雪未开启',heart:'正在识别单手指尖比心',bell:'正在识别握拳','video-stalled':'摄像头画面未更新','inference-stalled':'正在等待识别结果'};
    var hints={starting:'摄像头开启后会显示手部连线',stopped:'可以继续用按钮互动',error:'请查看下方的原因与帮助','no-hands':'手心朝镜头，靠近一点',idle:'手心朝镜头，靠近一点',hands:'手心朝镜头，动作慢一点',pointing:'食指朝上，左右或上下摆动',ribbon:'食指左右摆，点亮圣诞树',melody:'上下摆动，增强旋律','palm-up':'张掌朝上，放烟花','palm-down':'张掌朝下，保持片刻','palm-sideways':'手心朝镜头，指尖朝上或下',snow:state.snow?'保持朝下，持续飘雪':'请在装扮页打开「下一场大雪」',heart:'拇指食指比心，保持 1 秒',bell:'握紧拳头，摇响铃铛','video-stalled':'请保持此页面显示，或重新开启','inference-stalled':'请稍等；持续无变化时重新开启'};
    var guide=currentGuideStage();
    if(guide!=='play'){
      ['hands','pointing','ribbon','melody','palm-up','palm-down','palm-sideways','snow','heart','bell'].forEach(function(name){
        names[name]=guide==='opening'?'贺卡正在打开':guide==='rising'?'圣诞树正在升起':'已看到你的手';
        hints[name]='保持手部清晰入镜';
      });
    }
    if(frame.trigger&&(!opened?frame.trigger==='fireworks'&&!opening:guide==='play'||frame.trigger==='ribbon'&&guide==='tree')){
      gestureTriggerAt=now;
      gestureTriggerText=!opened?'已识别：打开贺卡':{ribbon:'已识别：点亮圣诞树',fireworks:'已触发：圣诞烟花',bell:'已触发：天空铃铛',heart:'已触发：粒子爱心'}[frame.trigger]||'手势已触发';
    }
    setTextIfChanged($('gestureLiveState'),gestureTriggerText&&now-gestureTriggerAt<1400&&mode!=='palm-down'&&mode!=='snow'&&mode!=='palm-sideways'?gestureTriggerText:(names[mode]||'正在识别手势'));
    setTextIfChanged($('gestureLiveHint'),hints[mode]||('已检测到 '+count+' 只手'));
    if(now-gestureDetailAt>700||!frame.frameCount){
      gestureDetailAt=now;var fps=Number(frame.fps)||0,frames=Number(frame.frameCount)||0;
      var detail=frames?'已处理 '+frames+' 帧画面 · 识别速度 '+fps.toFixed(1)+' 次/秒 · 当前检测到 '+count+' 只手。':mode==='starting'?'正在准备识别，还没有处理画面。':'还没有可用的识别结果。';
      if(frames&&fps>0&&fps<3)detail+=' 识别速度较慢，请适当放慢动作。';
      setTextIfChanged($('gestureDiagnosticsText'),detail);
    }
  }
  function clearGestureProgress(){
    clearInterval(gestureLoadTimer);gestureLoadTimer=null;gestureLoadStarted=0;
    $('gestureProgress').hidden=true;
  }
  function showGestureProgress(){
    if(!gestureLoadStarted)gestureLoadStarted=Date.now();
    var update=function(){
      var seconds=Math.floor((Date.now()-gestureLoadStarted)/1000);
      $('gestureProgress').textContent='正在准备手势 · 已等待 '+seconds+' 秒。首次开启可能需要片刻。';
    };
    $('gestureProgress').hidden=false;update();
    if(!gestureLoadTimer)gestureLoadTimer=setInterval(update,1000);
  }
  function gestureStatus(info){
    var message=info.message||'请把手放在摄像头前。';
    if(!opened&&(info.state==='active'||info.state==='tracking'))message=opening?'星光正在展开，稍后再做新的手势。':info.state==='tracking'?'已看到手，五指朝上即可开卡。':'把手放进镜头，五指朝上。';
    $('gestureStatus').textContent=message;
    $('gestureStatus').dataset.state=info.state;
    var label=$('gestureToggle').querySelector('span');
    $('gestureStop').textContent=info.state==='stopped'||info.state==='error'?'收起取景区':'关闭摄像头';
    var stalled=info.stage==='video-stalled'||info.stage==='inference-stalled';
    var preparing=info.state==='loading'||(info.state==='camera'&&!stalled);
    if(preparing)showGestureProgress();else clearGestureProgress();
    $('gesturePanel').setAttribute('aria-busy',String(preparing||info.state==='requesting'));
    if(info.state==='error'){
      gestureRequested=false;label.textContent='重试摄像头';
      updateGestureIntensity(0,0);
      $('gestureLive').hidden=true;
      $('gestureCameraLabel').textContent='摄像头已关闭';
      $('gestureDiagnosticsText').textContent='识别已停止：'+message+(info.detail?' '+info.detail:'');
      $('previewEffectStatus').textContent=message;
      $('gestureHelp').hidden=false;$('gestureHelp').open=true;
      if($('previewDialog').open){
        $('gestureStatus').focus({preventScroll:true});
        $('gesturePanel').scrollIntoView({block:'nearest',behavior:'auto'});
      }
    }else if(stalled){
      label.textContent='关闭摄像头';$('gestureCameraLabel').textContent='等待画面更新';
      $('previewEffectStatus').textContent=message;
    }else if(info.state==='requesting'){
      label.textContent='取消开启';$('gestureCameraLabel').textContent='等待摄像头授权';
      $('gestureLiveState').textContent='等待摄像头授权';$('gestureLiveHint').textContent='请在浏览器提示中选择允许';
      $('previewEffectStatus').textContent=message;
    }else if(preparing){
      label.textContent='取消加载';$('gestureCameraLabel').textContent='摄像头已开启 · 准备手势中';
      $('gestureLiveState').textContent='正在准备手势';$('gestureLiveHint').textContent=info.stage==='preview'?'正在打开摄像头画面':'识别准备好后，会显示手部连线';
      $('previewEffectStatus').textContent=message;
    }else if(info.state==='active'||info.state==='tracking'){
      label.textContent='关闭摄像头';
      if(!opened)$('previewEffectStatus').textContent=message;
      else if(currentGuideStage()!=='play')$('previewEffectStatus').textContent=currentGuideStage()==='rising'?'圣诞树正在升起，可以松手。':'☝️ 食指朝上，左右轻摆，唤起圣诞树。';
      else if(info.state==='active')$('previewEffectStatus').textContent='跟着取景框旁的手势，试试互动。';
      else if(info.stage==='palm-up')$('previewEffectStatus').textContent='🖐️ 烟花绽放，再次触发前先收手。';
      else if(info.stage==='palm-down')$('previewEffectStatus').textContent='🖐️ 保持朝下，开启大雪。';
      else if(info.stage==='palm-sideways')$('previewEffectStatus').textContent='手心朝镜头，指尖朝上或下。';
      else if(info.stage==='snow')$('previewEffectStatus').textContent=state.snow?'🖐️ 保持朝下，持续飘雪。':'四指或五指朝下已识别，请在装扮页打开「下一场大雪」。';
    }else if(info.state==='stopped'){
      label.textContent='开启摄像头 · 用手势互动';$('gestureCameraLabel').textContent='摄像头已关闭';
    }
  }
  function stopGestures(collapse){
    gestureAttempt+=1;gestureRequested=false;clearGestureProgress();
    updateGestureIntensity(0,0);
    if(gestureController)gestureController.stop();
    // Keep the dock's place while the wish card is shown, so the scene never jumps.
    if(collapse)$('gestureLive').hidden=true;
    else if(!$('gestureLive').hidden)updateGestureFrame({mode:'stopped'});
    drawGestureLandmarks([]);
    if(collapse)$('gesturePanel').hidden=true;
    $('gestureToggle').setAttribute('aria-expanded',String(!$('gesturePanel').hidden));
    $('gestureToggle').querySelector('span').textContent='开启摄像头 · 用手势互动';
  }
  async function toggleGestures(){
    if(gestureRequested||(gestureController&&gestureController.active)){
      stopGestures(true);$('previewEffectStatus').textContent=opened?'手势已关闭，仍可点击按钮送出惊喜。':'摄像头已关闭，轻触按钮也能打开贺卡。';return;
    }
    if(!$('previewDialog').open)return;
    if(!musicUserPaused)startMusic();primeSounds();
    var attempt=++gestureAttempt;gestureRequested=true;
    $('gestureLive').hidden=false;updateGestureFrame({mode:'starting'});
    $('gesturePanel').hidden=false;$('gestureToggle').setAttribute('aria-expanded','true');
    $('gestureHelp').hidden=true;$('gestureHelp').open=false;
    gestureStatus({state:'requesting',message:'请在浏览器弹窗中允许摄像头。允许后，会先显示你的画面。'});
    if(opened)$('previewViewport').scrollIntoView({block:'start',behavior:'smooth'});
    try{
      if(!window.StarlightGestures)throw new Error('手势模块未能加载，请刷新页面后再试。');
      if(!gestureController)gestureController=new window.StarlightGestures({
        video:$('gestureVideo'),onStatus:gestureStatus,onFrame:updateGestureFrame,
        onTrigger:function(type){if(!gestureRequested||!$('previewDialog').open||opening)return;if(!opened){if(type==='fireworks')revealCard(true);return;}playEffect(type,true);},
        onMove:function(x,melodyStrength,snowStrength){if(gestureRequested&&opened&&$('previewDialog').open&&previewScene&&currentGuideStage()==='play'){previewScene.setInteractionX(x);updateGestureIntensity(melodyStrength,snowStrength);}}
      });
      var started=await gestureController.start();
      if(attempt!==gestureAttempt)return;
      if(!started){gestureRequested=false;return;}
      if(!$('previewDialog').open)gestureController.stop();
    }catch(error){
      if(attempt!==gestureAttempt)return;
      gestureRequested=false;gestureStatus({state:'error',message:error.message||'手势暂时无法开启，请先用按钮体验。'});
    }
  }
  $('gestureToggle').addEventListener('click',toggleGestures);
  $('gestureStop').addEventListener('click',function(){stopGestures(true);$('previewEffectStatus').textContent=opened?'手势已关闭，仍可点击按钮送出惊喜。':'摄像头已关闭，轻触按钮也能打开贺卡。';});
  document.addEventListener('visibilitychange',function(){
    if(document.hidden){pauseMusic();if(celebrationSound)celebrationSound.stop();}
    if(document.hidden&&(gestureRequested||(gestureController&&gestureController.active))){
      stopGestures(true);$('previewEffectStatus').textContent='离开页面后摄像头已关闭，回来时可重新开启。';
    }
  });
  function wrap(ctx,text,maxWidth){var lines=[];text.split('\n').forEach(function(paragraph){if(!paragraph){lines.push('');return;}var line='';Array.from(paragraph).forEach(function(ch){if(ctx.measureText(line+ch).width>maxWidth&&line){lines.push(line);line=ch;}else line+=ch;});lines.push(line);});return lines;}
  function exportImage(){if(exporting||!scene)return;exporting=true;var buttons=document.querySelectorAll('.export-button');buttons.forEach(function(b){b.disabled=true;});try{var w=1200,treeH=1230,margin=115,bodySize=34,lineH=62;var tree=document.createElement('canvas');tree.width=w;tree.height=treeH;var exportScene=$('previewDialog').open&&opened&&previewScene?previewScene:scene;exportScene.renderTo(tree,{width:w,height:treeH,includeBackground:true});var out=document.createElement('canvas'),c=out.getContext('2d');c.font=bodySize+'px "PingFang SC","Microsoft YaHei",sans-serif';var msg=state.message.trim()||'愿你被这个冬天温柔以待。';var lines=wrap(c,msg,w-2*margin);var height=treeH+275+lines.length*lineH;out.width=w;out.height=height;c.fillStyle='#000000';c.fillRect(0,0,w,height);c.drawImage(tree,0,0);c.textAlign='center';if(!exportScene.treeGreetingVisible){c.fillStyle='#e9d39c';c.font='italic 38px Georgia,serif';c.fillText('Merry Christmas',w/2,treeH+40);}c.font='28px "PingFang SC","Microsoft YaHei",sans-serif';c.fillStyle='#aabebf';var whoLines=wrap(c,'给 '+(state.recipient.trim()||'亲爱的你'),w-2*margin);var y=treeH+104;whoLines.forEach(function(line){c.fillText(line,w/2,y);y+=43;});c.font=bodySize+'px "PingFang SC","Microsoft YaHei",sans-serif';c.fillStyle='#e2e7e1';y+=22;lines.forEach(function(line){c.fillText(line,w/2,y);y+=lineH;});if(state.sender.trim()){c.font='25px "PingFang SC","Microsoft YaHei",sans-serif';c.fillStyle='#bdaa80';y+=16;c.fillText('— '+state.sender.trim(),w/2,y);}c.font='18px "PingFang SC","Microsoft YaHei",sans-serif';c.fillStyle='#6f8590';c.fillText('一封星光  ·  A LITTLE CHRISTMAS MAGIC',w/2,height-44);out.toBlob(function(blob){exporting=false;buttons.forEach(function(b){b.disabled=false;});if(!blob){toast('图片未能生成，请再试一次。');return;}var url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='一封星光-圣诞贺卡.png';document.body.appendChild(a);a.click();a.remove();setTimeout(function(){URL.revokeObjectURL(url);},30000);toast('纪念图已生成，请在下载中查看。');},'image/png');}catch(e){exporting=false;buttons.forEach(function(b){b.disabled=false;});toast('图片未能生成，请再试一次。');console.error(e);}}
  document.querySelectorAll('.export-button').forEach(function(b){b.addEventListener('click',exportImage);});
  // A received card never reads or writes the visitor's editor draft.
  if(sharedRequest){
    document.documentElement.dataset.cardView='received';
    if(receivedCard&&scene){
      document.title='给 '+(state.recipient.trim()||'亲爱的你')+' · 一封星光';
      $('closePreview').textContent='我也要制作';
      $('previewShareButton').hidden=true;
      $('standaloneCardLink').href=window.location.href;
      openPreview({passive:true});
    }else{
      if(scene)scene.setMotion(false);
      $('shareError').hidden=false;
      if(receivedCard){$('shareErrorTitle').textContent='这份星光暂时没有亮起';$('shareError').querySelector('p:not(.eyebrow)').textContent='画面暂未加载，请刷新页面重试，或在 Safari、Chrome 中打开这份链接。';}
      $('shareErrorTitle').focus();
    }
  }
  window.addEventListener('hashchange',function(event){
    if(sharedRequest||/^#card(?:=|$)/.test(window.location.hash))window.location.reload();
  });
  window.addEventListener('pagehide',function(){if(celebrationSound){celebrationSound.destroy();celebrationSound=null;}stopMusicSync();if(music){music.destroy();music=null;}stopGestures(true);if(gestureController){gestureController.destroy();gestureController=null;}if(!sharedRequest){try{localStorage.setItem(key,JSON.stringify(state));}catch(e){}}if(scene)scene.destroy();if(previewScene)previewScene.destroy();});
  window.addEventListener('pageshow',function(e){if(e.persisted)window.location.reload();});
})();
