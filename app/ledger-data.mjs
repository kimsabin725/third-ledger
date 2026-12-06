import { getAccount, TokenAccountNotFoundError, TokenInvalidAccountOwnerError, TOKEN_PROGRAM_ID } from "@solana/spl-token";
import { conn, readProgram as program, idl, PID, PublicKey, chainTime, settlementPda, RPC } from "../scripts/read-client.mjs";
import { availableToday, verdict } from "./verdict.mjs";
import { clusterFor } from "./cluster.mjs";
import { resultBadge } from "./admin/display.mjs";
import { orderEvents, payableHistory } from "./payment-history.mjs";

const children = key => [{memcmp:{offset:8,bytes:String(key)}}];
async function periodData({publicKey:key,account:s}, pair, now) {
  const [versionRows, instructions] = await Promise.all([
    program.account.version.all(children(key)), program.account.payInstruction.all(children(key))
  ]);
  const versions = versionRows.map(row=>row.account).sort((a,b)=>a.number-b.number);
  const current = versions.find(v=>v.number===s.currentVersion);
  const paid = new Map(s.notePaid.map(n=>[String(n.note),BigInt(n.paid)]));
  const lines = new Map((current?.lines ?? []).map(l=>[String(l.note),l]));
  const keys = [...new Set([...lines.keys(),...paid.keys()])];
  const notes = keys.length ? await program.account.note.fetchMultiple(keys) : [];
  let payeeState = "ok";
  if (current) {
    try {
      const account = await getAccount(conn,current.payee);
      if (!account.mint.equals(pair.mint)) payeeState="wrong-mint";
      else if (account.isFrozen) payeeState="frozen";
    } catch (error) {
      if (!(error instanceof TokenAccountNotFoundError || error instanceof TokenInvalidAccountOwnerError)) throw error;
      payeeState="missing";
    }
  }
  return { period:s.period, version:s.currentVersion, paid:String(s.paidTotal), notesPaid:String([...paid.values()].reduce((sum,n)=>sum+n,0n)),
    approved:String(current?.approvedTotal ?? 0), held:String(current?.heldTotal ?? 0), today:String(current ? availableToday(current,s,now) : 0),
    due:Number(current?.payableAt ?? 0), payee:current ? String(current.payee) : null,
    timeline:versions.map(v=>({number:v.number,status:Object.keys(v.status)[0],debtor:Number(v.debtorSignedAt),creditor:Number(v.creditorSignedAt)})),
    notes:keys.map((k,i)=>({number:notes[i]?.number ?? k,approved:String(lines.get(k)?.approved ?? 0),held:String(lines.get(k)?.held ?? 0),paid:String(paid.get(k) ?? 0)})),
    instructions:instructions.map(({account:i})=>({request:i.requestNo,amount:String(i.amount),version:i.version,
      result:resultBadge(verdict(i,s,versions,now,pair,paid,payeeState))})).sort((a,b)=>a.request.localeCompare(b.request, "ko",{numeric:true}))
  };
}

export async function readLedger(address) {
  const key = new PublicKey(address);
  const [p, settlements, now, genesis] = await Promise.all([program.account.pair.fetch(key),program.account.settlement.all(children(key)),chainTime(),conn.getGenesisHash()]);
  const [vault, periods] = await Promise.all([conn.getTokenAccountBalance(p.vault),Promise.all(settlements.map(s=>periodData(s,p,now)))]);
  const cluster = clusterFor(genesis,RPC);
  return {pair:address,cluster,localOrigin:cluster==="local" ? new URL(RPC).origin : undefined,now, balance:vault.value.amount, vault:String(p.vault),identified:String(p.identified),
    committed:String(p.committed),collected:String(p.collectedOutstanding),unidentified:String(p.unidentifiedRecorded),
    pauseUntil:Number(p.pauseUntil),periods:periods.sort((a,b)=>b.period-a.period)};
}

// Only immutable finalized transactions are cached. A missing RPC response is retried.
const receipts = new Map();
async function transaction(signature) {
  if (receipts.has(signature)) {
    const tx = receipts.get(signature);
    receipts.delete(signature);
    receipts.set(signature,tx);
    return tx;
  }
  const tx = await conn.getParsedTransaction(signature,{commitment:"finalized",maxSupportedTransactionVersion:0});
  if (tx?.meta) {
    if (receipts.size >= 256) receipts.delete(receipts.keys().next().value);
    receipts.set(signature,tx);
  }
  return tx;
}

function ledgerIx(ix) {
  let decoded;
  try { decoded = ix.data && program.coder.instruction.decode(ix.data,"base58"); }
  catch { return null; }
  if (!decoded) return null;
  const name = decoded.name.replace(/[A-Z]/g,c=>"_"+c.toLowerCase());
  const schema = idl.instructions.find(row=>row.name===name);
  return {name, args:decoded.data, accounts:Object.fromEntries(schema.accounts.map((a,i)=>[a.name,String(ix.accounts[i])]))};
}

// A finalized address head identifies an immutable history. Role changes must
// invalidate the failed-payment count even if the settlement head did not move.
const summaries = new Map();

export async function readPayments(address,period) {
  const key = new PublicKey(address), settlement = settlementPda(key,period);
  const [p, snapshot] = await Promise.all([
    program.account.pair.fetch(key,"finalized"),
    program.account.settlement.fetchNullableAndContext(settlement,"finalized")
  ]);
  const finalizedPaid = snapshot.data ? String(snapshot.data.paidTotal) : null;
  if (!snapshot.data) return {out:null, finalizedPaid, complete:false, history:[], historyPartial:true, failures:[]};
  const payer = String(p.debtorRoles.payer);
  const account = String(settlement);
  const cached = summaries.get(account);
  const query = {minContextSlot:snapshot.context.slot};
  if (cached && cached.payer===payer && cached.result.finalizedPaid===finalizedPaid) {
    const [latest] = await conn.getSignaturesForAddress(settlement,{...query,limit:1},"finalized");
    if (latest && latest.slot<=snapshot.context.slot && latest.signature===cached.head) return cached.result;
  }
  let head, headSlot;
  let reusable = cached?.payer===payer;
  let priorEvents=[];
  let out=0n, opened=false, complete=true, before;
  const failures=[];
  const batches=[];
  let historyKnown=true;
  do {
    const page=await conn.getSignaturesForAddress(settlement,{...query,before,limit:100},"finalized");
    for (const entry of page) {
      if (entry.slot>snapshot.context.slot) continue;
      head ??= entry.signature;
      headSlot ??= entry.slot;
      if (reusable && entry.signature===cached.head) {
        out+=BigInt(cached.result.out);
        for (const failure of cached.result.failures) failures.push(failure);
        priorEvents=cached.events;
        opened=true;
        break;
      }
      // Replay the boundary slot in full if it contains additional signatures.
      if (reusable && entry.slot<=cached.headSlot) reusable=false;
      const tx=await transaction(entry.signature);
      if (!tx?.meta) { complete=false; continue; }
      const events=[];
      for (const [index,top] of tx.transaction.message.instructions.entries()) {
        if (!tx.meta.err && !tx.meta.innerInstructions && String(top.programId)!==String(PID) &&
            top.accounts?.some(key=>String(key)===String(settlement))) historyKnown=false;
        if (tx.meta.err && tx.meta.err.InstructionError?.[0]!==index) continue;
        const inner=tx.meta.innerInstructions?.find(group=>group.index===index)?.instructions ?? [];
        // Rejected attempts are attributable only to the failed top-level pay.
        const group=tx.meta.err ? [top] : [top,...inner];
        for (const [j,ix] of group.entries()) {
          if (String(ix.programId)!==String(PID)) continue;
          const op=ledgerIx(ix);
          if (!op) {
            if (!tx.meta.err) complete=false;
            continue;
          }
          if (op.accounts.settlement!==String(settlement) || op.accounts.pair!==address) continue;
          if (!tx.meta.err && ["open_settlement","propose_statement","sign_statement","resign_statement","hold","pay"].includes(op.name)) {
            // The timeline currently reconstructs direct ledger calls only.
            if (j!==0) historyKnown=false;
            if (op.name!=="pay") events.push({kind:op.name,number:op.args.number,
              approved:op.args.terms?.approvedTotal?.toString(),due:op.args.terms?.payableAt?.toString(),
              amount:op.args.amount?.toString()});
          }
          if (op.name==="open_settlement" && !tx.meta.err) opened=true;
          if (op.name!=="pay") continue;
          if (tx.meta.err) {
            if (op.accounts.payer!==payer || !tx.transaction.message.accountKeys.some(
              account=>account.signer && String(account.pubkey)===payer
            )) continue;
            const fail=tx.meta.err.InstructionError;
            const code=idl.errors.find(e=>e.code===fail[1]?.Custom);
            failures.push({time:tx.blockTime,signature:entry.signature,reason:code?.msg ?? "지급 명령 실행 실패",code:code?.name ?? "InstructionError"});
            events.push({kind:"rejected",code:code?.name ?? "InstructionError"});
            continue;
          }
          // Count the token transfer beneath this pay invocation only.
          const height=j===0 ? 1 : ix.stackHeight;
          if (!height) {complete=false;continue;}
          const transfers=[];
          for(let k=j+1;k<group.length;k++){
            const child=group[k];
            if ((child.stackHeight ?? 2)<=height) break;
            const info=child.parsed?.info;
            if (String(child.programId)===String(TOKEN_PROGRAM_ID) && ["transfer","transferChecked"].includes(child.parsed?.type)
              && info.source===String(p.vault) && info.destination===op.accounts.payee) transfers.push(BigInt(info.amount ?? info.tokenAmount.amount));
          }
          if(transfers.length===1) {
            out+=transfers[0];
            events.push({kind:"pay",amount:String(transfers[0])});
          } else complete=false;
        }
      }
      if(events.length) batches.push({slot:entry.slot,time:tx.blockTime,signature:entry.signature,events});
    }
    if (page.length<100 || opened) break;
    before=page.at(-1).signature;
  } while(before);
  let history=[], historyPartial=!historyKnown || !complete || !opened;
  if (complete && opened && historyKnown) {
    const ordered=await orderEvents(batches,async slot=>{
      try { return (await conn.getBlockSignatures(slot,"finalized")).signatures; }
      catch { return []; }
    });
    historyPartial=ordered.partial;
    priorEvents=priorEvents.concat(ordered.events);
    history=payableHistory(priorEvents);
  }
  const result = {out:complete && opened ? String(out) : null, finalizedPaid,
    complete:complete && opened, failures, history, historyPartial};
  if (result.complete && !historyPartial) {
    if (!summaries.has(account) && summaries.size>=32) summaries.delete(summaries.keys().next().value);
    summaries.set(account,{payer,head,headSlot,result,events:priorEvents});
  }
  return result;
}
