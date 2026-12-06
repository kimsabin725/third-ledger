import assert from "node:assert/strict";
import test from "node:test";

// Exercise the read path with parsed RPC records. No network or signing client.
process.env.IDL = "idl/third_ledger-devnet.json";
const {conn,readProgram,PID,PublicKey,settlementPda,idl} = await import("../scripts/read-client.mjs");
const {readPayments} = await import("./ledger-data.mjs");
const pair = PublicKey.default;
const payer = "current payer";

function historyFixture(t, period, records) {
  const settlement = settlementPda(pair,period);
  const rows = [...records, {name:"openSettlement",signature:"open"+period}];
  let cursorLimit, currentPayer=payer;
  t.mock.method(readProgram.account.pair,"fetch",async (_key,level) => {
    assert.equal(level,"finalized");
    return {debtorRoles:{payer:currentPayer},vault:"vault"};
  });
  t.mock.method(readProgram.account.settlement,"fetchNullableAndContext",async (_key,level) => {
    assert.equal(level,"finalized");
    return {data:{paidTotal:0},context:{slot:100}};
  });
  const txBySignature = new Map();
  const entryFor = (row,i) => {
    const schema = idl.instructions.find(ix => ix.name === (row.name === "openSettlement" ? "open_settlement" : "pay"));
    const accounts = {pair,settlement,payer:row.payer};
    txBySignature.set(row.signature, {
      transaction:{message:{accountKeys:[{pubkey:row.signer,signer:true}, {pubkey:payer,signer:false}],
        instructions:[{programId:PID,data:row.name,accounts:schema.accounts.map(field => accounts[field.name])}]}},
      blockTime:100-i,meta:{innerInstructions:[],err:row.error ? {InstructionError:[0,"InvalidArgument"]} : null}
    });
    return {signature:row.signature,slot:row.slot ?? Math.max(1,80-i)};
  };
  const entries=rows.map(entryFor);
  t.mock.method(readProgram.coder.instruction,"decode",label => {
    if (label==="undecodable") throw new RangeError("unreadable instruction");
    return {name:label,data:{}};
  });
  const reads=t.mock.method(conn,"getParsedTransaction",async sig => txBySignature.get(sig));
  t.mock.method(conn,"getSignaturesForAddress",async (_key,options) => {
    cursorLimit=options.limit;
    const start=options.before ? entries.findIndex(e=>e.signature===options.before)+1 : 0;
    return entries.slice(start,start+options.limit);
  });
  return {append:row=>entries.unshift(entryFor(row,0)),reads,read:()=>readPayments(String(pair),period),lastLimit:()=>cursorLimit,rotate:()=>{currentPayer="new payer";}};
}

test("성공 거래의 명령을 해석할 수 없으면 이력과 대조가 미확인이 된다",async t => {
  const fixture=historyFixture(t,202601,[{signature:"unknown-success",name:"undecodable"}]);
  const result=await fixture.read();
  assert.equal(result.complete,false);
  assert.equal(result.historyPartial,true);
  assert.equal(result.out,null);
  assert.deepEqual(result.history,[]);
  assert.deepEqual(result.failures,[]);
});

test("현재 지급자가 지급자 자리에 있고 서명한 확정 실패만 근거와 이력에 포함한다",async t => {
  const fixture=historyFixture(t,202602,[
    {signature:"newer-than-snapshot",name:"pay",error:true,payer,signer:payer,slot:101},
    {signature:"authorized",name:"pay",error:true,payer,signer:payer},
    {signature:"other",name:"pay",error:true,payer:"other",signer:"other"},
    {signature:"unsigned",name:"pay",error:true,payer,signer:"other"},
    {signature:"wrong-role-account",name:"pay",error:true,payer:"other",signer:payer}
  ]);
  const result=await fixture.read();
  assert.equal(result.complete,true);
  assert.deepEqual(result.failures.map(r=>r.signature),["authorized"]);
  assert.deepEqual(result.history.map(r=>r.signature),["authorized"]);
  assert.equal(result.history[0].today,"0");
});

test("확정 이력이 같으면 최신 서명 하나로 대조 결과를 재사용한다",async t => {
  const fixture=historyFixture(t,202603,[{signature:"before-rotation",name:"pay",error:true,payer,signer:payer}]);
  const first=await fixture.read();
  assert.equal(first.complete,true);
  assert.deepEqual(await fixture.read(),first);
  assert.equal(fixture.lastLimit(),1);
  fixture.rotate();
  assert.deepEqual((await fixture.read()).failures,[]);
  assert.equal(fixture.lastLimit(),100);
});

test("실패 거래의 해석 오류 뒤에도 확인된 근거·이력과 캐시를 유지한다",async t => {
  const fixture=historyFixture(t,202604,[
    {signature:"unknown-failure",name:"undecodable",error:true},
    {signature:"known-failure",name:"pay",payer,signer:payer,error:true}
  ]);
  const result=await fixture.read();
  assert.equal(result.complete,true);
  assert.equal(result.out,"0");
  assert.equal(result.historyPartial,false);
  assert.deepEqual(result.failures.map(f=>f.signature),["known-failure"]);
  assert.deepEqual(result.history.map(row=>row.signature),["known-failure"]);
  assert.deepEqual(await fixture.read(),result);
  assert.equal(fixture.lastLimit(),1);
});

test("거래가 256건을 넘은 정산도 새 슬롯이 붙으면 추가분만 읽는다",async t => {
  const records=Array.from({length:270},(_,i)=>({signature:"old-"+i,name:"pay",error:true,slot:80}));
  const fixture=historyFixture(t,202605,records);
  const first=await fixture.read();
  assert.equal(first.complete,true);
  const calls=fixture.reads.mock.callCount();
  fixture.append({signature:"increment",name:"pay",payer,signer:payer,error:true,slot:81});
  const updated=await fixture.read();
  assert.equal(fixture.reads.mock.callCount()-calls,1);
  assert.equal(updated.history.at(-1).signature,"increment");
  assert.equal(updated.complete,true);
});
