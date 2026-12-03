# 로컬 체인 실행 기록

이 기록은 첫 판 코드(커밋 `31da080`, 프로그램 주소 `2vGg…PQH9`)로 돌린 것이다. 그 뒤 보강한 코드의 devnet 실행은 `docs/devnet.md`에 있다.

`solana-test-validator`에 이 프로그램(빌드 결과 그대로)과 devnet의 Squads v4 프로그램(`SQDS4ep65T869zMMBKyuUq6aD6EgTu8psMjkvj52pCf`, 설정 계정 포함)을 복제해 올리고 스크립트를 돌린 출력이다. 시험용 USDC mint를 만들어 허용 목록에 넣었다. 지급 가능일은 기획안의 12월 31일 대신 실행 시각 30초 뒤로 두었다. 각 실행의 트랜잭션 서명은 `.keys/runs/`에 남지만 로컬 체인이라 저장소에는 넣지 않는다.

키 교체는 24시간을 기다려야 해서, 장면 2의 뒷부분(교체 확정, 양사 해제, 새 키로 지급)과 Squads로 하는 교체 확정은 로컬 체인에서 돌리지 않았다. 이 부분은 `cargo test`의 `scene2_leaked_payer_key`가 시계를 옮겨 확인한다. devnet에서는 두 부분 모두 실행했다(`docs/devnet.md`).

```
solana-test-validator --reset --url https://api.devnet.solana.com \
  --clone-upgradeable-program SQDS4ep65T869zMMBKyuUq6aD6EgTu8psMjkvj52pCf \
  --clone BSTq9w3kZwNwpBXJEvTZz2G9ZTNyKBvoSeXMvwb4cNZr \
  --upgradeable-program 2vGgdoCRNGGGEUh1kacARNJgh6B8dt2XFjcJw7nYPQH9 target/deploy/third_ledger.so <배포 키>
RPC_URL=http://127.0.0.1:8899 node scripts/scene1.mjs
RPC_URL=http://127.0.0.1:8899 node scripts/scene2.mjs
RPC_URL=http://127.0.0.1:8899 node scripts/squads.mjs
```

## 장면 1

```
장면 1 · 로컬 · 프로그램 2vGgdoCRNGGGEUh1kacARNJgh6B8dt2XFjcJw7nYPQH9 · 금액 단위 1000000 (기획안 숫자 1 = 1 USDC)

1. A사 debit note로 만든 11월 명세 v1에 양사 서명 (2,000, 수취 A-1, USDC 전용)
  지급 가능일: 2026-12-02T05:03:03.000Z (시연용으로 30초 뒤로 둠, 기획안은 12월 31일)
  화면 v1: 승인 2,000 / 기지급 0 / 보류 0 / 오늘 가능 0  (지급일 전)
  화물별 입금: 운임 0 · 하역 0 · 서류 0

2. 지급 가능일 전 B사 경리가 2,000 지급 시도
  거절: BeforePayableDate

3. 지급 가능일 이후 A사 송금 요청 R-1로 지시 #1(800) 승인·지급
  화면 v1: 승인 2,000 / 기지급 800 / 보류 0 / 오늘 가능 1,200
  화물별 입금: 운임 0 · 하역 600 · 서류 200

4. 전임자가 R-2로 v1 기준 지시 #2(700, 운임) 승인. 아직 집행 전
  화면 v1: 승인 2,000 / 기지급 800 / 보류 0 / 오늘 가능 1,200  (변화 없음)
  화물별 입금: 운임 0 · 하역 600 · 서류 200

5. B사가 운임 700에 이의 제기
  화면 v1: 승인 2,000 / 기지급 800 / 보류 700 / 오늘 가능 500
  화물별 입금: 운임 0 · 하역 600 · 서류 200

6. 양사가 v2(1,300)에 서명, 보류 해소
  화면 v2: 승인 1,300 / 기지급 800 / 보류 0 / 오늘 가능 500
  화물별 입금: 운임 0 · 하역 600 · 서류 200

7. 전임자가 열어 둔 v1 화면에서 지시 #2(700) 지급
  옛 화면 v1: 승인 2,000 / 기지급 800 / 오늘 가능 1,200
  거절: InstructionVersionClosed
  추가 출금 0

8. 후임자가 R-3(300)으로 지시 #3 승인. 같은 요청이 메일과 EMS로 다시 들어와 두 담당자가 각각 처리
  거절: InstructionExists
  거절: InstructionAlreadyExecuted
  화면 v2: 승인 1,300 / 기지급 1,100 / 보류 0 / 오늘 가능 200
  화물별 입금: 운임 300 · 하역 600 · 서류 200

9. A사 송금 요청 R-4로 따로 승인된 지시 #4(200) 지급
  화면 v2: 승인 1,300 / 기지급 1,300 / 보류 0 / 오늘 가능 0
  화물별 입금: 운임 300 · 하역 600 · 서류 400
  금고 출금 1,300 = 양사 장부 1,300 = 화물별 배분 합계 1,300 = A사 수취 1,300

10. B사 담당자가 A사 서명 없이 v3(1,000)으로 금액을 낮춰 혼자 서명
  거절: CounterpartySignatureRequired
  유효 명세: v2

장면 1 끝. 트랜잭션 34건 (거절 5건) 기록: .keys/runs/scene1-local-2026-12-02T05-04-29-116Z.json
```

## 장면 2 (앞부분)

```
장면 2 · 로컬 · 프로그램 2vGgdoCRNGGGEUh1kacARNJgh6B8dt2XFjcJw7nYPQH9 · 금액 단위 1000000 (기획안 숫자 1 = 1 USDC)
  화면 v1: 승인 2,000 / 기지급 0 / 보류 0 / 오늘 가능 2,000  (지급 가능일 이후, 승인된 지시 R-1 500 · R-2 100)
  화물별 입금: 운임 0 · 하역 0 · 서류 0

1. 털린 B사 송금 키로 UI 없이 트랜잭션을 직접 만들어 수취 계정을 자기 계정으로 바꿔 지급
  거절: PayeeMismatch

2. 같은 키로 A사 수취 계정을 자기 계정으로 바꾸는 요청
  거절: CreditorTwoSignersRequired

3. 같은 키로 B사 명의 명세 서명이나 지시 승인
  거절: Unauthorized
  거절: Unauthorized

4. 공격자가 할 수 있는 최대치: 이미 승인된 지시를 A사 계정으로 집행
  A사 수취 500 / 공격자 수취 0

5. 보관업자 긴급 정지 → B사 Squads로 송금 키 교체(24시간 대기, 정지 중)
  거절: Paused
  거절: RotationWaiting

변형. 명세 서명 키까지 털려 다음 달 명세에 공격자 계정을 넣는 경우
  거절: PayeeNotRegistered

장면 2 앞부분 끝. 트랜잭션 28건 (거절 7건) 기록: .keys/runs/scene2-local-2026-12-02T05-06-07-869Z.json
24시간 뒤: node scripts/scene2.mjs --finish .keys/local/scene2-mx5nvqec.json
```

## Squads v4 금고 연결

```
Squads 연결 · 로컬(devnet Squads v4 프로그램 복제) · 프로그램 2vGgdoCRNGGGEUh1kacARNJgh6B8dt2XFjcJw7nYPQH9
  B사 Squads 금고 주소(=채무자 권한자): E6o4DC3k5PZPhvWmBD3sLfWXjhUUv3AgeD1BN1nfuaG8
  지급 금고 +100 / 장부 잔액(identified) 100
  대기 중 교체: 4wZ8nMrZ5xQNHxJgCrA9tzhfkumJKQLesUmQRXwi9KcK (확정 가능 시각 2026-12-03T05:02:08.000Z)
  거절: NotOwnCompanyRole

Squads 연결 끝. 트랜잭션 23건 기록: .keys/runs/squads-local-2026-12-02T05-02-39-835Z.json
```
