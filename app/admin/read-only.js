import { mountStory, installCopy } from "./story.mjs";
import { clusterFor } from "../cluster.mjs";
const story=document.querySelector("#story"),{load}=mountStory(story);
const params=new URLSearchParams(location.search);
document.querySelector("#pair").value=params.get("pair") ?? "";
installCopy();
async function showNetwork() {
  try {
    const {rpc}=await (await fetch("/admin/config")).json();
    const response=await fetch(rpc,{method:"POST",headers:{"content-type":"application/json"},
      body:JSON.stringify({jsonrpc:"2.0",id:1,method:"getGenesisHash"})});
    const {result}=await response.json();
    if(!result)throw Error();
    const cluster=clusterFor(result,rpc);
    document.querySelector("#network").textContent=cluster==="devnet"?"devnet 시연 금액: 기획안의 1 = 0.001 USDC":"Solana · "+cluster;
  } catch {document.querySelector("#network").textContent="RPC 연결 실패";}
}
void showNetwork();
async function refresh(background=false) {
  const pair=params.get("pair");
  if(!pair)return;
  const period=new URLSearchParams(location.search).get("period")?.split(",")[0];
  try {
    const model=await load(pair,period,background);
    document.querySelector("#network").textContent=model.cluster==="devnet"?"devnet 시연 금액: 기획안의 1 = 0.001 USDC":"Solana · "+model.cluster;
    setTimeout(()=>refresh(true),model.cluster==="local"?3000:15000);
  } catch {setTimeout(()=>refresh(true),15000);}
}
await refresh();
