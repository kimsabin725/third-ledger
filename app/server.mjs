import http from "node:http";
import { serveAdmin } from "./admin/router.mjs";
import { readLedger, readPayments } from "./ledger-data.mjs";
import { PublicKey } from "../scripts/read-client.mjs";

const port=Number(process.env.PORT ?? 5173);
http.createServer(async (req,res)=>{
  if (!/^(localhost|127\.0\.0\.1)(:\d+)?$/i.test(req.headers.host ?? "")) {res.writeHead(403).end();return;}
  let url;
  try {url=new URL(req.url,"http://localhost");} catch {res.writeHead(400).end();return;}
  if(await serveAdmin(req,res,url))return;
  if(!["/api/ledger","/api/payments"].includes(url.pathname)){res.writeHead(404).end();return;}
  if(req.method!=="GET"){res.writeHead(405).end();return;}
  const headers={"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff"};
  const pair=url.searchParams.get("pair"),period=Number(url.searchParams.get("period"));
  try {new PublicKey(pair || "");}
  catch {res.writeHead(400,headers).end(JSON.stringify({error:"거래 쌍 주소를 확인하세요."}));return;}
  if(url.pathname==="/api/payments" && !Number.isSafeInteger(period)){res.writeHead(400,headers).end(JSON.stringify({error:"잘못된 정산 기간"}));return;}
  try {
    const result=url.pathname==="/api/ledger" ? await readLedger(pair) : await readPayments(pair,period);
    res.writeHead(200,headers).end(JSON.stringify(result));
  } catch(error){
    const missing=String(error.message).includes("Account does not exist") || String(error.message).includes("discriminator");
    res.writeHead(missing?404:503,headers).end(JSON.stringify({error:missing?"이 네트워크에서 거래 쌍을 찾지 못했습니다.":"RPC에서 장부 데이터를 읽지 못했습니다. 다시 조회하세요."}));
  }
}).listen(port,"127.0.0.1",()=>console.log("장부 서버 http://127.0.0.1:"+port+"/"));
