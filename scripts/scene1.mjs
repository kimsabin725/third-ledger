import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { program, conn, UNIT, TOKEN_PROGRAM_ID, usdc, fmt, sleep, chainTime, waitUntil, send, saveRun, log, balance, versionPda, instrPda } from "./lib.mjs";
import { setupPair } from "./pair.mjs";

export async function runScene1(context) {
  const { k, mint, pair, vault, settlement, a1, bUsdc, note, propose, sign, create, approve, pay, screen, reject, step, DELAY, m } = context;
  const marks = {};
  const snap = async (n) => {
    marks[n] = log.length;
    const dir = process.env.CAPTURE_DIR;
    if (!dir) return;
    await sleep(2_500);
    const chrome = process.env.CHROME ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
    const url = `${process.env.SCREEN_URL ?? "http://localhost:5173"}/?pair=${pair.toBase58()}&period=202611`;
    execFileSync(chrome, ["--headless=new", "--disable-gpu", "--hide-scrollbars", "--window-size=920,950", "--force-device-scale-factor=2", `--user-data-dir=${path.join(dir, ".chrome")}`, `--screenshot=${path.join(dir, `step${String(n).padStart(2, "0")}.png`)}`, url], { stdio: "ignore" });
  };

  step(1, "A사 debit note로 만든 11월 명세 v1에 양사 서명 (2,000, 수취 A-1, USDC 전용)");
  const payableAt = (await chainTime()) + DELAY;
  await propose(k.aSigner1, 1, [[note.운임, 1_000], [note.하역, 600], [note.서류, 400]], payableAt);
  await sign(k.bSigner, 1);
  await send("deposit 2,000 (B사 → 지급 금고)", await m.deposit(usdc(2_000)).accountsPartial({ debtor: k.B.publicKey, pair, mint, from: bUsdc, vault, tokenProgram: TOKEN_PROGRAM_ID }).instruction(), [k.B]);
  console.log(`  지급 가능일: ${new Date(payableAt * 1000).toISOString()} (시연용으로 ${DELAY}초 뒤로 둠, 기획안은 12월 31일)`);
  await screen("지급일 전");
  await snap(1);

  step(2, "지급 가능일 전 B사 경리가 2,000 지급 시도");
  await create("R-0", 2_000, [[note.운임, 1_000], [note.하역, 600], [note.서류, 400]]);
  await approve("R-0");
  reject(await pay("R-0", { expectFail: true }));
  await send("cancel_instruction R-0", await m.cancelInstruction().accountsPartial({ signer: k.approver.publicKey, pair, settlement, instruction: instrPda(settlement, "R-0") }).instruction(), [k.approver]);
  await snap(2);

  await waitUntil(payableAt);

  step(3, "지급 가능일 이후 A사 송금 요청 R-1로 지시 #1(800) 승인·지급");
  await create("R-1", 800, [[note.하역, 600], [note.서류, 200]]);
  await approve("R-1");
  await pay("R-1");
  await screen();
  await snap(3);

  step(4, "전임자가 R-2로 v1 기준 지시 #2(700, 운임) 승인. 아직 집행 전");
  await create("R-2", 700, [[note.운임, 700]]);
  await approve("R-2");
  await screen("변화 없음");
  await snap(4);

  step(5, "B사가 운임 700에 이의 제기");
  await send("hold 운임 700", await m.hold(note.운임, usdc(700)).accountsPartial({ signer: k.bSigner.publicKey, pair, settlement, version: versionPda(settlement, 1) }).instruction(), [k.bSigner]);
  await screen();
  await snap(5);

  step(6, "양사가 v2(1,300)에 서명, 보류 해소");
  await propose(k.aSigner1, 2, [[note.운임, 300], [note.하역, 600], [note.서류, 400]], payableAt);
  await sign(k.bSigner, 2);
  await screen();
  await snap(6);

  step(7, "전임자가 열어 둔 v1 화면에서 지시 #2(700) 지급");
  const before7 = await balance(vault);
  console.log("  옛 화면 v1: 승인 2,000 / 기지급 800 / 오늘 가능 1,200");
  reject(await pay("R-2", { expectFail: true }));
  console.log(`  추가 출금 ${fmt((before7 - (await balance(vault))))}`);
  await snap(7);

  step(8, "후임자가 R-3(300)으로 지시 #3 승인. 같은 요청이 메일과 EMS로 다시 들어와 두 담당자가 각각 처리");
  await create("R-3", 300, [[note.운임, 300]]);
  await approve("R-3");
  reject(await create("R-3", 300, [[note.운임, 300]], { expectFail: true }));
  await pay("R-3", {}, " (담당자 1)");
  reject(await pay("R-3", { expectFail: true }, " (담당자 2)"));
  await screen();
  await snap(8);

  step(9, "A사 송금 요청 R-4로 따로 승인된 지시 #4(200) 지급");
  await create("R-4", 200, [[note.서류, 200]]);
  await approve("R-4");
  await pay("R-4");
  const { s } = await screen();
  const out = BigInt(2_000) * UNIT - (await balance(vault));
  const allocSum = s.notePaid.reduce((t, n) => t + BigInt(n.paid), 0n);
  const received = await balance(a1);
  console.log(`  금고 출금 ${fmt(out)} = 양사 장부 ${fmt(s.paidTotal)} = 화물별 배분 합계 ${fmt(allocSum)} = A사 수취 ${fmt(received)}`);
  if (![BigInt(s.paidTotal), allocSum, received].every((x) => x === out) || out !== BigInt(1_300) * UNIT) throw new Error("1,300 불일치");
  await snap(9);

  step(10, "B사 담당자가 A사 서명 없이 v3(1,000)으로 금액을 낮춰 혼자 서명");
  await propose(k.bSigner, 3, [[note.운임, 300], [note.하역, 600], [note.서류, 100]], payableAt);
  reject(await sign(k.bSigner, 3, { expectFail: true }));
  console.log(`  유효 명세: v${(await program.account.settlement.fetch(settlement)).currentVersion}`);
  await snap(10);

  const f = saveRun("scene1", { pair: pair.toBase58(), vault: vault.toBase58(), mint: mint.toBase58(), payableAt, steps: marks, keys: Object.fromEntries(Object.entries(k).map(([n, x]) => [n, x.publicKey.toBase58()])) });
  console.log(`\n장면 1 끝. 트랜잭션 ${log.length}건 (거절 ${log.filter((x) => !x.ok).length}건) 기록: ${f}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await runScene1(await setupPair("장면 1"));
}
