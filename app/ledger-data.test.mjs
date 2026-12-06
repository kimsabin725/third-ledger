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
  t.mock.method(readProgram.account.pair,"fetch",async () => ({debtorRoles:{payer:currentPayer},vault:"vault"}));
  t.mock.method(readProgram.account.settlement,"fetchNullableAndContext",async (_key,level) => {
    assert.equal(level,"finalized");
    return {data:{paidTotal:0},context:{slot:100}};
  });
  const txBySignature = new Map();
  const entries = rows.map((row,i) => {
    const schema = idl.instructions.find(ix => ix.name === (row.name === "openSettlement" ? "open_settlement" : "pay"));
    const accounts = {pair,settlement,payer:row.payer};
    txBySignature.set(row.signature, {
      transaction:{message:{accountKeys:[{pubkey:row.signer,signer:true}, {pubkey:payer,signer:false}],
        instructions:[{programId:PID,data:row.name,accounts:schema.accounts.map(field => accounts[field.name])}]}},
      blockTime:100-i,meta:{innerInstructions:[],err:row.error ? {InstructionError:[0,"InvalidArgument"]} : null}
    });
    return {signature:row.signature,slot:row.slot ?? 80-i};
  });
  t.mock.method(readProgram.coder.instruction,"decode",label => {
    if (label==="undecodable") throw new RangeError("unreadable instruction");
    return {name:label,data:{}};
  });
  t.mock.method(conn,"getParsedTransaction",async sig => txBySignature.get(sig));
  t.mock.method(conn,"getSignaturesForAddress",async (_key,options) => {
    cursorLimit=options.limit;
    return entries.slice(0,options.limit);
  });
  return {read:()=>readPayments(String(pair),period),lastLimit:()=>cursorLimit,rotate:()=>{currentPayer="new payer";}};
}

test("해석할 수 없는 장부 명령은 조회 전체의 예외 대신 미확인 근거가 된다",async t => {
  const fixture=historyFixture(t,202601,[{signature:"undecodable",name:"undecodable",error:true}]);
  const result=await fixture.read();
  assert.equal(result.complete,false);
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
