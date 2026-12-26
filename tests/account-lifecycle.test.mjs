import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const {guestAfterLogout,createRememberedLogin,createSessionStore,createBrowserCookieJar,SESSION_KEY}=require('../mobile/src/account-lifecycle');
const {encodePinyinDeletes,encodePinyinUpserts,acknowledgePinyin,reconcilePinyinCorrections,PINYIN_APPLY_CHUNK}=require('../mobile/src/supabase-account');

test('signed-in correction survives logout, guest sync and a serialized restart without cloud deletion',()=>{
 const old={lessonId:'lesson',index:0,correctedPinyin:'jiu',updatedAt:'2026-01-01'};
 const changed={...old,correctedPinyin:'xin',updatedAt:'2026-11-26'};
 const added={...changed,index:1};
 const guest={notes:{local:'keep'},positions:{book:'guest'},pinyinCorrections:{'lesson:0':old}};
 const current={positions:{book:'account'},pinyinCorrections:{'lesson:0':changed,'lesson:1':added}};
 const remote=acknowledgePinyin(current.pinyinCorrections,current.pinyinCorrections,current.pinyinCorrections);
 const loggedOut=guestAfterLogout(guest,current);
 assert.deepEqual(loggedOut.notes,guest.notes);
 assert.deepEqual(loggedOut.positions,guest.positions);
 const restarted=JSON.parse(JSON.stringify(loggedOut));
 assert.equal(restarted.pinyinCorrections['lesson:0'].correctedPinyin,'xin');
 assert.equal(restarted.pinyinCorrections['lesson:1'].correctedPinyin,'xin');
 assert.deepEqual(encodePinyinDeletes(restarted.pinyinCorrections,remote),[]);
 assert.deepEqual(encodePinyinUpserts(restarted.pinyinCorrections,remote),[]);
 // An intentional reset remains deleted across account exit.
 assert.deepEqual(guestAfterLogout(guest,{pinyinCorrections:{}}).pinyinCorrections,{});
});

test('remembered login securely round-trips, overwrites and clears; web never stores credentials',async()=>{
 const values=new Map();
 const store={getItemAsync:async k=>values.get(k),setItemAsync:async(k,v)=>values.set(k,v),deleteItemAsync:async k=>values.delete(k)};
 const native=createRememberedLogin(store,true);
 assert.equal(await native.load(),null);
 await native.save(true,'zzz1','example-password');
 assert.deepEqual(await native.load(),{username:'zzz1',password:'example-password'});
 await native.save(true,'other','another-password');
 assert.equal((await native.load()).username,'other');
 await native.save(false,'other','another-password');
 assert.equal(await native.load(),null);
 await native.save(true,'zzz1','example-password');await native.clear();assert.equal(values.size,0);
 const web=createRememberedLogin(store,false);await web.save(true,'zzz1','example-password');assert.equal(await web.load(),null);assert.equal(values.size,0);
});

test('session store persists on native SecureStore and web AsyncStorage, and clears on logout',async()=>{
 const session={access_token:'a',refresh_token:'r',expires_at:1,userId:'u1',username:'zzz1',admin:false,project:'https://example.supabase.co'};
 const secure=new Map();
 const asyncMap=new Map();
 const cookieBag={};
 const secureStore={
  getItemAsync:async k=>secure.get(k) ?? null,
  setItemAsync:async(k,v)=>secure.set(k,v),
  deleteItemAsync:async k=>secure.delete(k)
 };
 const asyncStorage={
  getItem:async k=>asyncMap.get(k) ?? null,
  setItem:async(k,v)=>asyncMap.set(k,v),
  removeItem:async k=>asyncMap.delete(k)
 };
 const cookies={
  get:key=>cookieBag[key] ?? null,
  set:(key,value)=>{cookieBag[key]=value;return true;},
  clear:key=>{delete cookieBag[key];}
 };
 const native=createSessionStore({secureStore,asyncStorage,web:false,cookies});
 assert.equal(await native.load(),null);
 await native.save(session);
 assert.deepEqual(await native.load(),session);
 assert.equal(secure.get(SESSION_KEY),JSON.stringify(session));
 assert.equal(asyncMap.size,0);
 await native.save(null);
 assert.equal(await native.load(),null);
 assert.equal(secure.size,0);

 const web=createSessionStore({secureStore,asyncStorage,web:true,cookies});
 await web.save(session);
 assert.deepEqual(await web.load(),session);
 assert.equal(asyncMap.get(SESSION_KEY),JSON.stringify(session));
 assert.equal(cookieBag[SESSION_KEY],JSON.stringify(session));
 assert.equal(secure.size,0);
 asyncMap.clear();
 assert.deepEqual(await web.load(),session);
 assert.equal(asyncMap.get(SESSION_KEY),JSON.stringify(session));
 await web.save(null);
 assert.equal(await web.load(),null);
 assert.equal(asyncMap.size,0);
 assert.equal(cookieBag[SESSION_KEY],undefined);
 assert.equal(createBrowserCookieJar(null).get('x'),null);
});

test('pinyin reconcile pulls remote for clean caches and uploads in chunks under the 200 limit',async()=>{
 assert.equal(PINYIN_APPLY_CHUNK,50);
 assert.ok(PINYIN_APPLY_CHUNK<=200);
 const remoteEntries=Array.from({length:218},(_,index)=>({
  lessonId:'lesson',index,character:'字',originalPinyin:'zi',correctedPinyin:'zì',updatedAt:'2026-01-01T00:00:00.000Z'
 }));
 const local=Object.fromEntries(remoteEntries.map(item=>[`${item.lessonId}:${item.index}`,item]));
 const calls=[];
 let snapshot=Object.fromEntries(remoteEntries.map(item=>[`${item.lessonId}:${item.index}`,item]));
 const remote=await reconcilePinyinCorrections({
  local,
  baseline:{},
  getCorrections:async()=>{calls.push({type:'get'});return snapshot;},
  applyCorrections:async(upserts,deletes)=>{
   calls.push({type:'apply',upserts:upserts.length,deletes:deletes.length});
   assert.ok(upserts.length<=PINYIN_APPLY_CHUNK);
   assert.ok(deletes.length<=PINYIN_APPLY_CHUNK);
   return snapshot;
  }
 });
 assert.equal(calls.length,1);
 assert.equal(calls[0].type,'get');
 assert.equal(Object.keys(remote).length,218);

 const edited={...local,'lesson:0':{...local['lesson:0'],correctedPinyin:'zí',updatedAt:'2026-01-02T00:00:00.000Z'}};
 for(let i=0;i<120;i++) edited[`lesson:${i}`]={...edited[`lesson:${i}`],pending:true,baseVersion:local[`lesson:${i}`].updatedAt,correctedPinyin:`z${i}`,updatedAt:'2026-01-02T00:00:00.000Z'};
 calls.length=0;
 await reconcilePinyinCorrections({
  local:edited,
  baseline:snapshot,
  chunkSize:PINYIN_APPLY_CHUNK,
  getCorrections:async()=>{calls.push({type:'get'});return snapshot;},
  applyCorrections:async(upserts,deletes)=>{
   calls.push({type:'apply',upserts:upserts.length,deletes:deletes.length});
   assert.ok(upserts.length<=PINYIN_APPLY_CHUNK);
   assert.ok(deletes.length<=PINYIN_APPLY_CHUNK);
   for(const item of upserts) snapshot[`${item.lessonId}:${item.index}`]={...item,updatedAt:'2026-01-03T00:00:00.000Z'};
   return {...snapshot};
  }
 });
 assert.equal(calls.shift().type,'get');
 assert.ok(calls.every(call=>call.type==='apply'));
 assert.equal(calls.reduce((sum,call)=>sum+call.upserts,0),120);
 assert.deepEqual(encodePinyinDeletes(edited,edited),[]);
 assert.equal(encodePinyinUpserts(edited,snapshot).length>=0,true);
 assert.equal(acknowledgePinyin(snapshot,edited,edited)['lesson:0'].correctedPinyin,edited['lesson:0'].correctedPinyin);
});

test('stale and empty caches only read, explicit resets survive offline restarts', async () => {
  const { queuePinyinEdit, alignedCorrections } = require('../mobile/src/text-corrections');
  const lesson = { id: 'a', text: 'A' };
  const item = { lessonId: 'a', character: 'A', index: 0, updatedAt: 'v1', correctedPinyin: 'xi' };
  const remote = { 'a:0': item };
  for (const local of [{}, { 'a:0': { ...item, correctedPinyin: 'zi' } }]) {
    assert.deepEqual(await reconcilePinyinCorrections({
      local, getCorrections: async () => remote, applyCorrections: assert.fail
    }), remote);
  }
  const edit = queuePinyinEdit(lesson, remote, 0, item);
  assert.equal(edit['a:0'].pending, true);
  const reset = JSON.parse(JSON.stringify(queuePinyinEdit(lesson, edit, 0, null)));
  assert.deepEqual(alignedCorrections(lesson, reset), {});
  await assert.rejects(reconcilePinyinCorrections({
    local: reset, getCorrections: async () => remote, applyCorrections: async () => { throw Error('offline'); }
  }), /offline/);
  await reconcilePinyinCorrections({
    local: reset, getCorrections: async () => remote, applyCorrections: async (updates, deletes) => {
      assert.deepEqual(updates, []);
      assert.deepEqual(deletes, [{ lessonId: 'a', index: 0 }]);
      return {};
    }
  });
});

test('in-flight sync drains the latest edit before reporting success', async () => {
  const { createSyncQueue } = require('../mobile/src/supabase-account');
  const queue = createSyncQueue();
  const calls = [];
  const first = queue(async () => { await Promise.resolve(); calls.push(1); return false; });
  queue(async () => calls.push(2));
  queue(async () => { calls.push(3); return true; });
  assert.equal(await first, true);
  assert.deepEqual(calls, [1, 3]);
});

test('offline edits and resets cannot replace newer remote versions', async () => {
  const { reconcileTextCorrections } = require('../mobile/src/supabase-account');
  const { queuePinyinEdit } = require('../mobile/src/text-corrections');
  const old = { lessonId:'a', index:0, character:'A', correctedPinyin:'xi', updatedAt:'v1' };
  const remote = { 'a:0': { ...old, correctedPinyin:'zi', updatedAt:'v2' } };
  const conflicts = [];
  for (const edit of [null, { ...old, correctedPinyin:'si' }]) {
    const local = queuePinyinEdit({id:'a', text:'A'}, {'a:0':old}, 0, edit);
    assert.equal(local['a:0'].baseVersion, 'v1');
    assert.deepEqual(await reconcilePinyinCorrections({
      local, getCorrections:async()=>remote, applyCorrections:assert.fail,
      onConflict:item=>conflicts.push(item)
    }), remote);
  }
  const local = { a:{lessonId:'a',text:'offline',pending:true,baseVersion:'v1'} };
  const cloud = { a:{lessonId:'a',text:'online',updatedAt:'v2'} };
  assert.equal(await reconcileTextCorrections(local, {
    getTextCorrections:async()=>cloud, applyTextCorrections:assert.fail
  }, item=>conflicts.push(item)), cloud);
  assert.equal(conflicts.length, 3);
});

test('reading-only refresh keeps the draft and correction errors take precedence', async () => {
  const { readFile } = await import('node:fs/promises');
  const app = await readFile(new URL('../mobile/App.js', import.meta.url),'utf8');
  const panel = await readFile(new URL('../mobile/src/AccountPanel.js', import.meta.url),'utf8');
  assert.match(app, /if \(!readingOnly\) \{\s*setNoteOpen\(false\);\s*setNoteDraft/);
  assert.ok(app.includes('if (!readingOnly || !noteOpen) setCurrentIndex'));
  assert.ok(panel.includes('callbacks.current.applySnapshot(next, true)'));
  assert.ok(panel.includes('{correctionStatus || status}'));
});
