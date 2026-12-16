function testStorage() {
 const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),{webcrypto}=require('node:crypto');
 const html=fs.readFileSync((process.argv[2] || require('node:path').join(__dirname,'..','Cure.html')),'utf8'),script=html.match(/<script>([\s\S]*?)<\/script>/)[1];
 let items=new Map(),denyWrites=false,net=true,dropReply=false,apiCalls=0,profile=null,authUser=null,session=null;
 const store={getItem:k=>items.get(k)??null,setItem:(k,v)=>{if(denyWrites)throw Error('QuotaExceeded');items.set(k,v)}};
 function call(){apiCalls++;if(!net)throw Error('Offline')}
 const sbMock={
  auth:{
    getSession:async()=>{call();return {data:{session}}},
    signInWithPassword:async ({password})=>{call();if(!authUser || authUser.password!==password)return {data:{},error:{code:'invalid_credentials',message:'Invalid login credentials'}};session={user:{id:'profile-user'}};return {data:{session,user:session.user}}},
    signUp:async creds=>{call();authUser=creds;session={user:{id:'profile-user'}};return {data:{session,user:session.user}}},
    signOut:async()=>{session=null;return {error:null}}
  },
  rpc:async(action)=>{call();assert.equal(action,'login_info');return {data:profile?[{ix_i:profile.ix_i,salt:profile.salt}]:[]}},
  from:(name)=>{assert.equal(name,'profiles');let write=null,match='',filterId;
   return {select(){return this},eq(k,v){assert.equal(k,'user_id');filterId=v;return this},like(k,v){assert.equal(k,'blob');match=v.slice(0,-1);return this},
    maybeSingle:async()=>{call();return {data:profile?{blob:profile.blob}:null,error:null}},
    insert(data){write={kind:'insert',data};return this},update(data){write={kind:'update',data};return this},
    single:async()=>{call();if(!write)return {data:profile};if(write.kind==='insert'){if(profile)return {error:{message:'duplicate'}};profile=write.data}else{if(!profile?.blob.startsWith(match)||filterId!==profile.user_id)return {error:{}};Object.assign(profile,write.data)};if(dropReply){dropReply=false;throw Error("Lost reply")};return {data:{user_id:profile.user_id},error:null}}
   }
  }
 };
 const stub={innerHTML:'',append(){},getAttribute(){return null},setAttribute(){},remove(){},classList:{toggle(){}},style:{setProperty(){}}};
 const dom={addEventListener(){},documentElement:stub,querySelector:s=>s==='#shell'?stub:null,querySelectorAll:()=>[],createElement:()=>({...stub}),createTextNode:s=>s};
 const factory={createClient:()=>sbMock};
 const ctx=vm.createContext({console,crypto:webcrypto,TextEncoder,TextDecoder,btoa,atob,document:dom,setInterval:()=>0,clearInterval(){},setTimeout(){},localStorage:store,supabase:factory,window:{supabase:factory},assert});
 for(const name of ['pulse.js','plan.js','band.js']){
   const moduleFile=require('node:path').join(__dirname,'..',name);
   vm.runInContext(fs.readFileSync(moduleFile,'utf8'),ctx);
 }
 vm.runInContext(script,ctx);
 const run=src=>vm.runInContext(src,ctx);
 return (async()=>{
 await run(`(async()=>{
   const salt=crypto.getRandomValues(new Uint8Array(16)),k=await kdf('Example123',salt),p={iin:'test-1',first:'Демо',last:'Тест',phone:'100',email:''};
   const data={p,s:{cloud:false},log:{},e:[]};
   const u={id:'local',ix:await profileIndexes(p),salt:b64(salt),blob:await seal(k.key,data),cloudConsent:false};
   writeAccount(u);await openDiary('i',u.ix.i,'Example123',false);
   S.data.e.push({m:2});assert.equal(await saveData(),true);assert.equal(storageLabel(),localMessage);
   assert.equal((await unseal(S.key,currentRecord().blob)).e[0].m,2);
 })()`);
 assert.equal(apiCalls,0);console.log('Local encrypted creation, login and save without cloud calls OK');
 await run(`(async()=>{S.data.s.cloud=true;assert.equal(await saveData(),true);assert.equal(storageLabel(),cloudMessage);S.data.e.push({m:3});await saveData();assert.equal(storageLabel(),cloudMessage)})()`);
 assert.equal(profile.user_id,'profile-user');console.log('Consent provisions encrypted cloud profile and subsequent conditional update OK');

 dropReply=true;
 await run("(async()=>{await saveData();assert.match(storageLabel(),/Lost reply/);await saveData();assert.equal(storageLabel(),cloudMessage)})()");
 console.log('Retry after server committed but response was lost OK');
 const previous=profile.blob;
 await run(`(async()=>{S.data.s.cloud=false;await saveData();S.data.e.push({m:1});await saveData();assert.equal(storageLabel(),localMessage)})()`);
 assert.equal(profile.blob,previous);console.log('Disabling cloud preserves remote snapshot without disclosing new entries OK');
 net=false;
 await run(`(async()=>{S.data.s.cloud=true;assert.equal(await saveData(),true);assert.match(storageLabel(),/Сохранено на устройстве/);assert.notEqual(storageLabel(),cloudMessage);assert.equal((await unseal(S.key,currentRecord().blob)).e.length,3)})()`);
 net=true;
 await run(`(async()=>{await saveData();assert.equal(storageLabel(),cloudMessage)})()`);
 console.log('Offline backup preserves local entry and recovers on retry OK');
 denyWrites=true;
 await run(`(async()=>{S.data.e.push({m:0});assert.equal(await saveData(),false);assert.equal(S.data.e.length,3);assert.match(storageLabel(),/Сбой записи/)})()`);
 denyWrites=false;
 console.log('Local storage failure rolls back and reports failure OK');
 const cloudCopy=profile.blob;items.clear();session=null;
 await run(`(async()=>{await openDiary('i',await sha('i|test-1'),'Example123',true);assert.equal(S.data.e.length,3);assert.equal(S.data.s.cloud,false);assert.equal(storageLabel(),localMessage)})()`);
 assert.equal(profile.blob,cloudCopy);console.log('Existing cloud account restores locally without enabling future uploads OK');
 const count=apiCalls; net=false;
 await run(`(async()=>{await openDiary('i',await sha('i|test-1'),'Example123',false);assert.equal(S.data.e.length,3)})()`);
 assert.equal(apiCalls,count);console.log('Subsequent login works offline OK');
 net=true;
 const conflict='different-IV.fake';profile.blob=conflict;
 await run(`(async()=>{S.data.s.cloud=true;await saveData();assert.match(storageLabel(),/другая версия/)})()`);
 assert.equal(profile.blob,conflict);console.log('Remote conflict preserves newer backup and local edits OK');
 })();
}
testStorage().catch(e=>{console.error(e);process.exitCode=1});
