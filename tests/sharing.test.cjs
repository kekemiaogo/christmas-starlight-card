const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const sharing = require('../dist/share.js');
const origin = 'https://example.test/christmas-starlight/';
const gift = {theme:'pink', snow:true, ribbon:false, melody:true, density:1.25,
  recipient:'小星 🎄', sender:'莉莉', message:'愿你平安喜乐。\nMerry Christmas! ❤️\n"雪 & 星光" # + / ='};
const pack = data => '#card=' + Buffer.from(JSON.stringify(data)).toString('base64url');

test('Chinese, emoji, newlines and punctuation survive a cross-device URL round trip', () => {
  const url = sharing.createURL(gift, origin + '?preview=1#old');
  assert.deepEqual(sharing.decode(new URL(url).hash), gift);
  assert.equal(new URL(url).search, '');
  assert.match(new URL(url).hash, /^#card=[A-Za-z0-9_-]+$/);
});
test('a sent URL remains an immutable snapshot when the editor changes', () => {
  const draft = {...gift};
  const url = sharing.createURL(draft, origin);
  draft.recipient = '另一个朋友'; draft.message = '新的祝福';
  assert.deepEqual(sharing.decode(new URL(url).hash), gift);
  assert.equal(sharing.editorURL(url), origin);
});
test('maximum-length Chinese and emoji messages fit within the supported URL budget', () => {
  for (const message of ['愿'.repeat(150), '🎄'.repeat(75)]) {
    const card = {...gift, recipient:'星'.repeat(20), sender:'光'.repeat(20), message};
    const url = sharing.createURL(card, origin);
    assert.ok(url.length < 2000);
    assert.deepEqual(sharing.decode(new URL(url).hash), card);
  }
});
test('malformed, truncated, oversized, invalid UTF-8 and future links are rejected', () => {
  for (const hash of ['#card=', '#card=@@', '#card=a', '#card='+'a'.repeat(4096),
    '#card=_w', pack({v:2,...gift}), pack({...gift,v:1,message:'长'.repeat(151)}),
    pack({...gift,v:1,theme:'<script>'}), pack({...gift,v:1,density:100}),
    pack({...gift,v:1,snow:'false'}), pack({v:1,...gift,sender:null})]) {
    assert.throws(() => sharing.decode(hash), undefined, hash.slice(0,50));
  }
  assert.throws(() => sharing.createURL(gift, 'javascript:alert(1)'));
});
test('unknown fields and sender accessibility preferences do not enter the snapshot', () => {
  assert.deepEqual(sharing.decode(pack({v:1,...gift,reduceMotion:true,privateDraft:'secret',__proto__:{bad:true}})), gift);
  assert.deepEqual(sharing.decode('#card='+sharing.encode({...gift,reduceMotion:true})), gift);
});

// Exercise the real app controller with device/rendering boundaries replaced.
// These tests verify storage isolation and interaction routing, not GPU rendering
// or camera accuracy; those still need a real browser and device.
function boot(hash = '', {clipboardFails = false, storageDenied = false, deferredTree = false, deferredOpening = false, reducedMotion = false, draft = {...gift,recipient:'本机草稿',reduceMotion:true}} = {}) {
  class Element {
    constructor(id) { this.id=id; this.hidden=false; this.dataset={}; this.style={}; this.value='';
      this.textContent=''; this.innerHTML=''; this.children=new Map(); this.listeners={};
      this.classList={add(){},remove(){}}; }
    setAttribute(k,v) { this[k]=v; }
    removeAttribute(k) { delete this[k]; }
    appendChild() {} remove() {}
    addEventListener(k,fn) { (this.listeners[k] ||= []).push(fn); }
    async fire(k,extra={}) { await Promise.all((this.listeners[k]||[]).map(fn => fn.call(this,{target:this,preventDefault(){},...extra}))); }
    querySelector(k) { if(!this.children.has(k))this.children.set(k,new Element(k));return this.children.get(k); }
    getBoundingClientRect() { return {width:320,height:240}; }
    getContext() { return {setTransform(){},clearRect(){}}; }
    showModal() { this.open=true; }
    close() { this.open=false;this.fire('close'); }
    focus() {} scrollIntoView() {} select() { this.selected=true; } setSelectionRange() {}
  }
  const html=fs.readFileSync(path.join(__dirname,'../dist/index.html'),'utf8');
  const elements=new Map([...html.matchAll(/\bid="([^"]+)"/g)].map(m=>[m[1],new Element(m[1])]));
  for(const id of ['wishCard','gestureLive','gesturePanel','shareError'])elements.get(id).hidden=true;
  const themes=['forest','pink','gold'].map(value=>Object.assign(new Element(value),{value}));
  const effects=[...html.matchAll(/<button[^>]*data-effect="([^"]+)"[^>]*>/g)]
    .map((m,i)=>{
      const id=m[0].match(/\bid="([^"]+)"/);
      return Object.assign(id?elements.get(id[1]):new Element('effect-'+i),{
        dataset:{effect:m[1]},freePlay:m[0].includes('data-free-play'),hidden:/\bhidden\b/.test(m[0])});
    });
  let reads=0,writes=0,gesturesStarted=0,musicStarted=0,copied='',reloaded=0,assigned='';
  const timers=new Map();let timerId=0;
  const scenes=[], controllers=[];
  const document={documentElement:{dataset:{},style:{setProperty(){}}},body:{style:{},appendChild(){}},hidden:false,
    getElementById(id) { assert.ok(elements.has(id),'missing HTML element '+id);return elements.get(id); },
    querySelector(selector) { return themes.find(t=>selector.includes('"'+t.value+'"')); },
    querySelectorAll(selector) { return selector==='input[name="theme"]'?themes:selector==='[data-effect]'?effects:selector==='#previewInteraction [data-free-play]'?effects.filter(e=>e.freePlay):[]; },
    createElement:tag=>new Element(tag),addEventListener(){},execCommand(){return false;}};
  class Scene {
    constructor(canvas,options) { this.canvas=canvas;this.options=options;this.calls=[];this.treeRevealState='waiting';scenes.push(this); }
    setRotation(){} setMotion(){} setMode(){} setTheme(){} setRibbon(){} setSnow(){} setMelody(){} setDensity(){}
    setSpread(){} setInteractionX(){} setMelodyIntensity(){} setSnowIntensity(){} destroy(){this.destroyed=true;}
    openCard(fn){this.openingDone=fn;if(!deferredOpening)this.finishOpening();}
    finishOpening(){if(this.openingDone){const fn=this.openingDone;this.openingDone=null;fn();}}
    triggerRibbon(fn){if(this.treeRevealState!=='waiting')return false;this.calls.push('ribbon');this.treeRevealState='rising';this.treeDone=fn;if(!deferredTree)this.finishTree();return true;}
    finishTree(){this.treeRevealState='ready';if(this.treeDone){const fn=this.treeDone;this.treeDone=null;fn();}}
    triggerHeart(fn){this.calls.push('heart');if(fn)fn();return true;}
    triggerFireworks(){this.calls.push('fireworks');return true;}
    triggerBell(){this.calls.push('bell');return true;}
  }
  class Gestures {
    constructor(options){this.options=options;controllers.push(this);}
    async start(){gesturesStarted++;this.active=true;return true;}
    stop(){this.active=false;} destroy(){}
  }
  class Music {async start(){musicStarted++;} stop(){} pause(){} destroy(){}}
  const winEvents={};
  const window={StarlightSharing:sharing,StarlightScene:Scene,StarlightGestures:Gestures,StarlightChristmasMusic:Music,
    matchMedia:()=>({matches:reducedMotion}),devicePixelRatio:1,
    location:{hash,href:origin+hash,assign:url=>{assigned=url;},reload:()=>{reloaded++;}},
    addEventListener:(k,fn)=>{(winEvents[k] ||= []).push(fn);}};
  const context={window,document,console,navigator:{clipboard:{async writeText(url){if(clipboardFails)throw Error('blocked');copied=url;}}},
    localStorage:{getItem(){reads++;if(storageDenied)throw Error('blocked');return JSON.stringify(draft);},setItem(){writes++;if(storageDenied)throw Error('blocked');}},
    setTimeout:fn=>{timers.set(++timerId,fn);return timerId;},clearTimeout:id=>timers.delete(id),
    setInterval:()=>0,clearInterval(){},requestAnimationFrame:fn=>{timers.set(++timerId,fn);return timerId;},cancelAnimationFrame:id=>timers.delete(id),URL};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../dist/app.js'),'utf8'),context,{filename:'app.js'});
  return {elements,scenes,controllers,effects,window,
    flush(){for(const [id,fn] of [...timers]){timers.delete(id);fn();}},
    event(name){for(const fn of winEvents[name]||[])fn({});},
    stats:()=>({reads,writes,gesturesStarted,musicStarted,copied,reloaded,assigned})};
}
test('received links ignore existing drafts, open the personalized cover and wait for a click', () => {
  const app=boot('#card='+sharing.encode(gift),{storageDenied:true});
  assert.equal(app.elements.get('previewDialog').open,true);
  assert.equal(app.elements.get('previewTitle').textContent,'给 '+gift.recipient);
  assert.equal(app.elements.get('previewMessage').textContent,gift.message);
  assert.equal(app.elements.get('previewShareButton').hidden,true);
  assert.equal(app.elements.get('closePreview').textContent,'我也要制作');
  assert.equal(app.scenes.at(-1).options.theme,'pink');
  assert.equal(app.scenes.at(-1).options.motion,true);
  app.flush();app.event('pagehide');
  assert.equal(app.stats().reads,0);assert.equal(app.stats().writes,0);
  assert.equal(app.stats().gesturesStarted,0);assert.equal(app.stats().musicStarted,0);
});
test('received cards keep camera, open-card, tree, fireworks, bell and heart routing', async () => {
  const app=boot('#card='+sharing.encode({...gift,recipient:'<img src=x>'}));
  assert.equal(app.elements.get('wishRecipient').innerHTML,'');
  assert.equal(app.elements.get('wishRecipient').textContent,'<img src=x>');
  await app.elements.get('gestureToggle').fire('click');
  assert.equal(app.stats().gesturesStarted,1);assert.equal(app.stats().musicStarted,1);
  const gesture=app.controllers[0];gesture.options.onTrigger('fireworks');
  assert.equal(app.elements.get('previewDialog').dataset.stage,'tree');
  for(const type of ['ribbon','fireworks','bell','heart'])gesture.options.onTrigger(type);
  assert.deepEqual(app.scenes.at(-1).calls,['ribbon','fireworks','bell','heart']);
  assert.equal(app.elements.get('wishCard').hidden,false);
  assert.equal(gesture.active,true);
  app.event('pagehide');assert.equal(app.stats().writes,0);
});
test('invalid links display an error without reading or overwriting a local draft', () => {
  const app=boot('#card=broken');
  assert.equal(app.elements.get('shareError').hidden,false);
  assert.ok(!app.elements.get('previewDialog').open);
  app.flush();app.event('pagehide');
  assert.equal(app.stats().reads,0);assert.equal(app.stats().writes,0);
});
test('send card copies the current draft in one click and refreshes the receipt preview', async () => {
  const app=boot();app.flush();
  assert.equal(app.elements.get('recipientInput').value,'本机草稿');
  await app.elements.get('sendCardButton').fire('click');
  const originalURL=app.stats().copied;
  assert.equal(sharing.decode(new URL(originalURL).hash).recipient,'本机草稿');
  assert.equal(app.elements.get('sendCardButton').querySelector('[data-send-label]').textContent,'已复制链接');
  app.elements.get('messageInput').value='后来修改的草稿';
  await app.elements.get('messageInput').fire('input');app.flush();
  assert.equal(sharing.decode(new URL(app.elements.get('visitShareLink').href).hash).message,'后来修改的草稿');
  await app.elements.get('sendCardButton').fire('click');
  assert.equal(sharing.decode(new URL(app.stats().copied).hash).message,'后来修改的草稿');
  assert.equal(sharing.decode(new URL(originalURL).hash).message,gift.message);
  assert.ok(app.stats().writes>0);
});
test('blocked clipboard reports a failure instead of claiming success', async () => {
  const app=boot('',{clipboardFails:true});
  await app.elements.get('sendCardButton').fire('click');
  assert.equal(app.stats().copied,'');
  assert.match(app.elements.get('toast').textContent,/暂时无法复制/);
});
test('received card standalone help keeps the payload and making a card leaves the gift', async () => {
  const hash='#card='+sharing.encode(gift),app=boot(hash);
  assert.equal(app.elements.get('standaloneCardLink').href,origin+hash);
  await app.elements.get('closePreview').fire('click');
  assert.equal(app.stats().assigned,origin);
  app.event('hashchange');assert.equal(app.stats().reloaded,1);
});
test('owner delivery buttons show local copy feedback and restore their labels', async () => {
  const app=boot();app.flush();
  await app.elements.get('sendCardButton').fire('click');
  assert.equal(app.elements.get('sendCardButton').querySelector('[data-send-label]').textContent,'已复制链接');
  await app.elements.get('previewButton').fire('click');
  assert.ok(!app.elements.get('previewShareButton').hidden);
  await app.elements.get('previewShareButton').fire('click');
  assert.equal(sharing.decode(new URL(app.stats().copied).hash).recipient,'本机草稿');
  assert.equal(app.elements.get('previewShareButton').querySelector('[data-send-label]').textContent,'已复制链接');
  app.flush();
  for(const id of ['sendCardButton','previewShareButton']){
    assert.equal(app.elements.get(id).querySelector('[data-send-label]').textContent,'送出贺卡');
  }
});
test('guidance follows card opening and the actual tree completion before enabling free play', async () => {
  const app=boot('#card='+sharing.encode(gift),{deferredTree:true,deferredOpening:true});
  const guides=['coverGestureGuide','openingGestureGuide','treeGestureGuide','risingGestureGuide','playGestureGuide'];
  const onlyGuide=id=>assert.deepEqual(guides.filter(g=>!app.elements.get(g).hidden),[id]);
  onlyGuide('coverGestureGuide');
  await app.elements.get('gestureToggle').fire('click');
  const gesture=app.controllers[0],scene=app.scenes.at(-1);
  gesture.options.onTrigger('fireworks');onlyGuide('openingGestureGuide');
  scene.finishOpening();onlyGuide('treeGestureGuide');
  gesture.options.onTrigger('heart');assert.deepEqual(scene.calls,[]);
  gesture.options.onMove(.5,1,1);assert.equal(app.elements.get('melodyIntensity').value,0);
  assert.ok(app.effects.filter(e=>e.freePlay).every(e=>e.hidden));
  gesture.options.onTrigger('ribbon');onlyGuide('risingGestureGuide');
  gesture.options.onTrigger('bell');assert.deepEqual(scene.calls,['ribbon']);
  gesture.options.onFrame({mode:'bell',handCount:1,frameCount:1});
  assert.equal(app.elements.get('gestureLiveState').textContent,'圣诞树正在升起');
  scene.finishTree();onlyGuide('playGestureGuide');
  assert.ok(app.effects.filter(e=>e.freePlay).every(e=>!e.hidden));
  assert.equal(app.elements.get('previewSpread').hidden,false);
  gesture.options.onTrigger('fireworks');gesture.options.onTrigger('bell');
  assert.deepEqual(scene.calls,['ribbon','fireworks','bell']);
  gesture.options.onMove(.5,.8,.9);assert.equal(app.elements.get('melodyIntensity').value,80);
});
test('replaying during tree growth resets guidance and ignores the previous tree completion', async () => {
  const app=boot('#card='+sharing.encode(gift),{deferredTree:true});
  await app.elements.get('openCardButton').fire('click');
  await app.elements.get('previewRibbon').fire('click');
  const previous=app.scenes.at(-1);
  assert.equal(app.elements.get('previewDialog').dataset.guideStage,'rising');
  await app.elements.get('replayButton').fire('click');
  assert.equal(previous.destroyed,true);
  previous.finishTree();
  assert.equal(app.elements.get('previewDialog').dataset.guideStage,'cover');
  assert.equal(app.elements.get('playGestureGuide').hidden,true);
  await app.elements.get('openCardButton').fire('click');
  assert.equal(app.elements.get('previewDialog').dataset.guideStage,'tree');
});
test('a fist keeps the wish open and only the button accepts it, with the camera preserved', async () => {
  for(const reducedMotion of [false,true]){
    const app=boot('#card='+sharing.encode(gift),{reducedMotion});
    await app.elements.get('gestureToggle').fire('click');
    const controller=app.controllers[0],scene=app.scenes.at(-1);
    for(const action of ['fireworks','ribbon','heart'])controller.options.onTrigger(action);
    assert.equal(controller.active,true);
    assert.equal(app.elements.get('previewDialog').dataset.guideStage,'receive');
    for(const id of ['gestureLive','previewInteraction','previewGestureControls','previewLetter']){
      assert.equal(app.elements.get(id).hidden,false);
      assert.ok(!app.elements.get(id).inert);
    }
    controller.options.onTrigger('bell');app.flush();
    assert.equal(app.elements.get('wishCard').hidden,false);
    assert.deepEqual(scene.calls,['ribbon','heart','bell']);
    await app.elements.get('wishCardClose').fire('click');app.flush();
    assert.equal(app.elements.get('wishCard').hidden,true);
    assert.equal(app.elements.get('previewDialog').dataset.guideStage,'play');
    assert.equal(controller.active,true);
    assert.equal(app.stats().gesturesStarted,1);
  }
});
test('accepting by button keeps other controls and camera available while the wish is open', async () => {
  const app=boot('#card='+sharing.encode(gift));
  await app.elements.get('gestureToggle').fire('click');
  const controller=app.controllers[0],scene=app.scenes.at(-1);
  for(const action of ['fireworks','ribbon','heart'])controller.options.onTrigger(action);
  controller.options.onTrigger('fireworks');
  assert.equal(app.elements.get('wishCard').hidden,false);
  assert.deepEqual(scene.calls,['ribbon','heart','fireworks']);
  await app.elements.get('wishCardClose').fire('click');app.flush();
  assert.equal(app.elements.get('wishCard').hidden,true);
  assert.equal(controller.active,true);
  assert.equal(app.stats().gesturesStarted,1);
  await app.elements.get('previewShareButton').fire('click');
  assert.equal(app.stats().copied,'');
  assert.equal(app.elements.get('previewShareButton').hidden,true);
});
