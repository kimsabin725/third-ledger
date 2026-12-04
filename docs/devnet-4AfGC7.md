# devnet 실행 기록: 두 번째 배포본 4AfGC7…(커밋 df450a5)

이 문서는 12월 2일–4일 두 번째 배포본의 기록이다. 이 배포본에는 X09·X10 검사가 없다. 지금 쓰는 배포본은 [`devnet.md`](devnet.md)에 있다. 이 배포본의 계정을 스크립트로 읽으려면 `IDL=idl/third_ledger-devnet-df450a5.json`을 붙인다.

## 배포

| 항목 | 값 |
|---|---|
| 프로그램 ID | [`4AfGC7uUPQ3fM9K7AVD7LXASzsxxHTLPm4L811endrPu`](https://explorer.solana.com/address/4AfGC7uUPQ3fM9K7AVD7LXASzsxxHTLPm4L811endrPu?cluster=devnet) |
| 소스 | 커밋 `df450a5` |
| 배포 트랜잭션 | [`3US82Fy3…`](https://explorer.solana.com/tx/3US82Fy3wLChVuznoyoe9A5Lo5pAnbMH2tbjVvknoQvY16WieRR9hc44WYs3oUTM8UE6fx8cPctQMpuS2wSr4eCj?cluster=devnet) |
| initialize (허용 mint 고정) | [`DtzotAh8…`](https://explorer.solana.com/tx/DtzotAh8yCBJXKSVo4F97jhUej2mCPn168TuXE7FHDCDrShi1uQtueQqBoCxhexdzPM82WYzUQtEP9N5WCeg5JN?cluster=devnet) |
| 업그레이드 권한 제거 (`--final`) | [`5zkZSXp9…`](https://explorer.solana.com/tx/5zkZSXp9RZmojfM7arr6q8hMYyorrxyYL6DsE6LzjYSXdsb5A5baqgFkdXoVdMbfvWA3H9tjjxjVTjV7JvChbo1W?cluster=devnet) |
| 허용 mint | Circle devnet USDC `4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU` |
| 금액 | 기획안 숫자 1 = 0.001 USDC (`UNIT=1000`). 장면 1의 2,000은 2 USDC |

devnet 배포본(커밋 df450a5)에는 X09·X10 검사가 없다. 이 배포본에서는 송금 키 범위로 정지를 풀 때 교체를 확인하지 않고, `NoKeyLeaked` 범위도 없다. 업그레이드 권한을 없앴으므로 이 두 검사를 체인에 올리려면 새 주소로 배포해야 하고, 그 전까지는 로컬(LiteSVM)에서만 확인한다. `cfc4d27`부터 Pair 계정 구조와 `resume` 계정이 배포본과 다르므로, 스크립트와 화면은 devnet에서 배포본 IDL(`idl/third_ledger-devnet-df450a5.json`, `df450a5`에서 빌드)을 `IDL` 환경 변수로 지정해 읽는다. 화면의 판정 수정(`0be6ba0`)은 체인 밖 코드라 배포본과 상관없다.

체인의 프로그램이 이 커밋의 빌드와 같은지는 이렇게 확인했다. 내려받은 데이터는 빌드 결과 길이만큼 잘라 비교했다(CLI 판에 따라 뒤에 0이 붙어 나올 수 있어서다).

```
git checkout df450a5
anchor build
solana program dump 4AfGC7uUPQ3fM9K7AVD7LXASzsxxHTLPm4L811endrPu onchain.so -u devnet
head -c $(wc -c < target/deploy/third_ledger.so) onchain.so | shasum -a 256
shasum -a 256 target/deploy/third_ledger.so
# 둘 다 8a905322ae6d898d9489a2baa85dbb6939cc6152cc65b8eb542779df35c517d8

solana program show 4AfGC7uUPQ3fM9K7AVD7LXASzsxxHTLPm4L811endrPu -u devnet
# Authority: none
```

리눅스에서는 `shasum -a 256` 대신 `sha256sum`을 쓴다. 해시는 배포본의 소스인 `df450a5`에서 빌드해야 맞는다. `cfc4d27`부터는 프로그램이 바뀌어 해시가 다르다.

빌드 해시는 빌드 환경(경로, 툴체인)에 따라 달라질 수 있다. 위 해시는 배포한 맥에서 `anchor build`로 만든 것이다. 제3자가 다른 환경에서 재현하려면 `solana-verify`로 고정된 컨테이너에서 빌드해 비교한다. 이번 배포본은 그 방식으로 빌드하지 않아서, 재현 빌드 해시가 위 값과 같다고 확인하지는 않았다.

```
solana-verify build
solana-verify get-executable-hash target/deploy/third_ledger.so
solana-verify get-program-hash -u devnet 4AfGC7uUPQ3fM9K7AVD7LXASzsxxHTLPm4L811endrPu
```

권한을 없앤 뒤 다시 배포하려 하면 CLI가 "is no longer upgradeable"로 멈춘다. 이 거절은 CLI가 체인의 권한 상태를 읽고 보내기 전에 낸 것이다. 체인에서 거절되는 업그레이드 트랜잭션은 LiteSVM 테스트 T23으로 확인했다.

아래 실행은 모두 권한을 없앤 뒤에 했다. 지급 가능일은 기획안의 12월 31일 대신 실행 시각 75초 뒤로 두었다. 장면 표에는 준비 트랜잭션(역할 키 수수료 충전, USDC 이체, 토큰 계정 생성)을 뺐다. Squads 표에는 Squads 금고에 수수료와 USDC를 넣는 두 건을 남겼다(금고 주소가 그 실행에서 처음 생겨서다).

### 첫 배포본 (쓰지 않음)

처음 배포한 `2vGgdoCRNGGGEUh1kacARNJgh6B8dt2XFjcJw7nYPQH9`(커밋 `fbb79dc`)도 업그레이드 권한을 없앴다. 그런데 공개 전 검토에서 X05–X08이 막는 우회 경로가 남아 있는 것을 찾았고, 권한이 없어 고칠 수 없어서 고친 코드를 위 주소로 다시 배포했다. 첫 배포본에서 돌린 장면 기록은 이 문서에 넣지 않았다. 같은 이유로 장면 1·2와 Squads는 새 주소에서 한 번 더 돌렸고, 장면 2는 변형 단계를 정지 앞으로 옮긴 뒤 한 번 더 돌린 것을 실었다.

## 장면 1. 담당자가 바뀐 날의 명세 정정

거래 쌍 `vQE4Q1k5wfrwPqt92MPjHWdCdrEFhg2J83jB3TPppKr`. 트랜잭션 35건(준비 3건 포함), 거절 5건. 스크립트가 단계마다 계정을 읽어 찍은 화면 숫자는 아래와 같고, 9단계의 1,300 네 값이 다르면 스크립트가 멈추게 되어 있다.

```
장면 1 · devnet · 프로그램 4AfGC7uUPQ3fM9K7AVD7LXASzsxxHTLPm4L811endrPu · 금액 단위 1000 (기획안 숫자 1 = 0.001 USDC)

1. A사 debit note로 만든 11월 명세 v1에 양사 서명 (2,000, 수취 A-1, USDC 전용)
  지급 가능일: 2026-12-02T06:29:55.000Z (시연용으로 75초 뒤로 둠, 기획안은 12월 31일)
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

장면 1 끝. 트랜잭션 35건 (거절 5건) 기록: .keys/runs/scene1-devnet-2026-12-02T06-30-29-623Z.json
```

| 단계 | 결과 | 트랜잭션 |
|---|---|---|
| create_pair (B사 → A사) | 성공 | [`AJMbZVDg…`](https://explorer.solana.com/tx/AJMbZVDgouNWgqMrFJN3Gdi9tGSZDsF7jfpqrjVaGszKFGcyL1PqGhbjdZ1HJx1Mo8ifgV1ZRrP5z3dRb4u45iH?cluster=devnet) |
| accept_pair (A사, 수취 계정 A-1 등록) | 성공 | [`3vVdoDFy…`](https://explorer.solana.com/tx/3vVdoDFyvGjSfX4tHDaQyYeMwE471MtRc4KGzruhpHtzwkKeAPszf35WTK8ENQGQGscTSL5pHiAHMsAsA5xk2K8v?cluster=devnet) |
| register_note DN-1101 운임 1000 | 성공 | [`3dTqfm7s…`](https://explorer.solana.com/tx/3dTqfm7scA8Pw7hbgSiXTdb8LK94BR64fbVf9cVWycax6KxoysmehL7xFgKwBQTteA1rDbv8uGuwApwKTkMppwyu?cluster=devnet) |
| register_note DN-1102 하역 600 | 성공 | [`4MMNEzJq…`](https://explorer.solana.com/tx/4MMNEzJqsusYPzVQECT5fi8VFL7XucEkbLvQwPzxsc8VqG3VA8Uiwj2gyN6wYSQcsS5gHWm92Li6gnPU5ipRRSMU?cluster=devnet) |
| register_note DN-1103 서류 400 | 성공 | [`3Vibwq2W…`](https://explorer.solana.com/tx/3Vibwq2WqpbE5FtQTBs1ZRreEyCNCw56CA2rQBqveYWinEWpT6aNNficQ6WEP6QWGVXN2MVTL8va6ToPxXhXxbk9?cluster=devnet) |
| open_settlement 2026-11 | 성공 | [`4Ltr1ycf…`](https://explorer.solana.com/tx/4Ltr1ycfBsRdXygfarxEKEc3soGzq9bS97f6YGMkHzstJwtNogQNNnBxW2MMSjzAwAT2m13jGvjkG6E2Yhqoj6nk?cluster=devnet) |
| propose_statement v1 | 성공 | [`5RSzhd4Y…`](https://explorer.solana.com/tx/5RSzhd4YKL2JhEkJ4GxCkqEBpoiHnFhu3RqoXkgnsUS8JiN2StsK8ho8d3WBAHUV25YbUbsRv7QPXxDDeKcapaYW?cluster=devnet) |
| sign_statement v1 (B사) | 성공 | [`BLy4Ac1t…`](https://explorer.solana.com/tx/BLy4Ac1tEtQ5DyNbGLuFygtz3Xs87djWP3uNL3kQacd6SihzkXFxMHzKM59oUcKuEqGiqKT7wtzGH4U3feqnhN1?cluster=devnet) |
| deposit 2,000 (B사 → 지급 금고) | 성공 | [`2yDJpULa…`](https://explorer.solana.com/tx/2yDJpULaBGjtyrkaJa98qMW5qxndCNHakxPWH4hN7kBCr8bWf4iZMJWDwNeqb2AbmszetuqRSmpsKMCFyGd7PA45?cluster=devnet) |
| create_instruction R-0 2000 | 성공 | [`5PRiTJcG…`](https://explorer.solana.com/tx/5PRiTJcGC8bGk5FpWhhtXvjHW5BbfMi4cH2AiJzUfhwC9BfUcy62H1pNMCLB2CEBNmbwqAeMJKnrzMarqvpAhV3z?cluster=devnet) |
| approve_instruction R-0 | 성공 | [`39Razmfc…`](https://explorer.solana.com/tx/39RazmfcXgRgN7KxH1aLz4hDybcFRuYmG7di5ozXgRhCoqsiydrXHxEJAqMFBRi3eTdFShud55fD1C4vUJJoH1L1?cluster=devnet) |
| pay R-0 | 거절 `BeforePayableDate` | [`4jxp1dGo…`](https://explorer.solana.com/tx/4jxp1dGoVACGTHikKazot1G45unN2TDQ9jozVnn7itrJxEvhDe3V5GLQ3vrV5Ezsx2RMspq26dCR7XcVYFRPWkPR?cluster=devnet) |
| cancel_instruction R-0 | 성공 | [`DoCaenSN…`](https://explorer.solana.com/tx/DoCaenSNvXkP4Gsfaum3gqMWVcUKiJeM2rbUU4m3nJztQ1YpsBdc2wSQFQZdhrDjETGLGWXnGsqJ8cJNURxnpSG?cluster=devnet) |
| create_instruction R-1 800 | 성공 | [`3B7mbG1t…`](https://explorer.solana.com/tx/3B7mbG1tw9iXkZtHx4FbVRbKtHaHgnNwdh53tHDKM1V6X1yr824PzZNpVq4tS7KukcTVaQHdyNq2nWsjLRPdSBAq?cluster=devnet) |
| approve_instruction R-1 | 성공 | [`ufnS7Y5H…`](https://explorer.solana.com/tx/ufnS7Y5HfeNZpYNETTqHoxJmnQDJEaV7aZSye53gBNo8eWPCEZffsQgQQSVdhvU1VKWkcmJTjJLaBD9vYQwDjKk?cluster=devnet) |
| pay R-1 | 성공 | [`4NsTrwvW…`](https://explorer.solana.com/tx/4NsTrwvWohy9JLtGeq87DMt1N7JgQpkU5dEp7PQBBxKwq9DdSkZqRfGkhpf6N5gE36qYqR9qsYR8YgeBm66MhkYP?cluster=devnet) |
| create_instruction R-2 700 | 성공 | [`nbrrhJqk…`](https://explorer.solana.com/tx/nbrrhJqkq7DRGdWykddc4iqNTg5CCrdQPciYeGqatDcoF9d6M59nUotQ2dZhkdsoP6fDZ1mC1oNaBYGt3mGqCjE?cluster=devnet) |
| approve_instruction R-2 | 성공 | [`deEmYo31…`](https://explorer.solana.com/tx/deEmYo319kAozaxdqgP9UNUeQY8wYFBn6gx3QRx2p4MrpTvV9AXgyQAv5pwvV7DjcHgMGrjwJZLhiswSgTG6DUA?cluster=devnet) |
| hold 운임 700 | 성공 | [`5dT2P9Ac…`](https://explorer.solana.com/tx/5dT2P9AcxvH9Bco8fKFwY7rhgrpmWPjNPvcREMdgLqiB4TRXfgGRKPDLdRfdTrjwvyaPiQbGmitrPwGQ6MDPW1mi?cluster=devnet) |
| propose_statement v2 | 성공 | [`3rqqtBZS…`](https://explorer.solana.com/tx/3rqqtBZS2ehxER7t3cYqBRCLc3mYCqNkXiMRvti6KFrLqdwDNEe3aKMJVjq8wJvNNQJmkWd4qciq13apk861CXfR?cluster=devnet) |
| sign_statement v2 (B사) | 성공 | [`4CL3WWpV…`](https://explorer.solana.com/tx/4CL3WWpV21snUiwizuWJnR5fS2cZouxWZN93LBeZJrPFfFep34HyftgWJzDnH36hiRgxx6jJKWQ1Xwv7uguvsex3?cluster=devnet) |
| pay R-2 | 거절 `InstructionVersionClosed` | [`2qeuxnws…`](https://explorer.solana.com/tx/2qeuxnwsPsPWRirNBFgY24VtNQZw4FWtBtYVwKRVLfVECz3EgCut5bq55zsSZF7XTsBwTeSUuo9QTrZgGPxap9zp?cluster=devnet) |
| create_instruction R-3 300 | 성공 | [`5MFK9T1a…`](https://explorer.solana.com/tx/5MFK9T1aS3aQdR4AYLBgjm8dL38SkA1L267RVLSJ6BC5HtEfeLJYeYHvjGosNMBcRskW4q9jdx7mPKdu5jmVFDG5?cluster=devnet) |
| approve_instruction R-3 | 성공 | [`3nW1muAX…`](https://explorer.solana.com/tx/3nW1muAXdQCtiw4CT5kPmVWcdMrKhZs7HiTYh8ycfsdssy5SuzppZZcdFNd6S9JjkvcWbzz9xLZ2xySuXTrBDYmU?cluster=devnet) |
| create_instruction R-3 300 | 거절 `InstructionExists` | [`eEzM3imV…`](https://explorer.solana.com/tx/eEzM3imVXxY4he8ESmgXFz1gHDFqFhG5ppEHghcg83W71evPT2dUxbUnwTLqBYGRUQQuoxhC6u2xoTwVLu8VuRu?cluster=devnet) |
| pay R-3 (담당자 1) | 성공 | [`rctgept9…`](https://explorer.solana.com/tx/rctgept9RHAuD8wNTUxXeBr1Q5Yoihr5UsSr9EqWiVHj4BLBsXMJQDdoeP6KyqccWnt9txJQkaTgfmyAky2zKnK?cluster=devnet) |
| pay R-3 (담당자 2) | 거절 `InstructionAlreadyExecuted` | [`3WjZoDDD…`](https://explorer.solana.com/tx/3WjZoDDDWFzJ5MwkphG11xrTS8WdQfwt4PGpS1YqjdUef5VWzwRD4dniT6fD6TqvFpifPH12eDs6EXFJkfMyx6k4?cluster=devnet) |
| create_instruction R-4 200 | 성공 | [`5N7x5gPH…`](https://explorer.solana.com/tx/5N7x5gPHVYN9inWdPN69ivdjUSd81tyTYcGZhWDg5i7XkSL6dve8Yf7k6dru4b72rfHrX6f8zWBXXiQVZRV5xstP?cluster=devnet) |
| approve_instruction R-4 | 성공 | [`4UqDYeCy…`](https://explorer.solana.com/tx/4UqDYeCyyGLiekJnMKtXcB6sRdVsMtEcNhg98frZeGwZ5qEH2AQiiGShD9etXiTGFqMMGiDTThoRV3yFyJSALNp1?cluster=devnet) |
| pay R-4 | 성공 | [`3tdFNMXE…`](https://explorer.solana.com/tx/3tdFNMXEfw8syRqLZVCnXLZXD2YEU5b8rEkbj4Fi1wy61BNjQJCNK1x1gbFGx8DJYGXDbohtwgc7U8dzVQ83cdhp?cluster=devnet) |
| propose_statement v3 | 성공 | [`4eAVbwzR…`](https://explorer.solana.com/tx/4eAVbwzRxZn9j3NK7PUSvFb4LUsztPgUyAhHTNdVL4ZyxaXrqLDSj7c1fcwRyBMYmCmhnR6D12rvF8V8yVmg8DBE?cluster=devnet) |
| sign_statement v3 (B사) | 거절 `CounterpartySignatureRequired` | [`gv5yyHr3…`](https://explorer.solana.com/tx/gv5yyHr3Xfzgj3ScmiVDfYYnwNvUE5nZSeio8Ux3QA41z5pZ8Kui1L1VNd8F32iqZWmDYdBhRGVnKHXgDggMBdB?cluster=devnet) |

## 장면 2. 경리 송금 키 유출

거래 쌍 `CPk8JMMBGRiq1krf9nM1YDVoDokkrBirv3ssYyKeGjFU`. 1–4단계, 명세 서명 키 유출 변형, 5단계의 정지와 송금 키 교체 제안까지 실행했다. 교체 확정, 양사 해제, 새 키로 지급은 24시간 대기가 지난 뒤, 정지가 72시간 만료로 풀리기 전인 12월 4일 07:46(KST)에 `--finish`로 이어서 실행했다(정지는 12월 2일 15:35에 걸었고 12월 5일 15:35에 만료). 표는 이 절 끝에 있다. 앞부분 트랜잭션 31건(준비 6건 포함), 거절 7건.

| 단계 | 결과 | 트랜잭션 |
|---|---|---|
| create_pair (B사 → A사) | 성공 | [`3mGAgK6C…`](https://explorer.solana.com/tx/3mGAgK6CC3CeTTodqr2qkYyKzN1ip2Wn5JpLN4Vbuy5uJWPxL5xMWsAjdNkjK9HuM5QGJpNUubFGHsWyVo6kPQ9u?cluster=devnet) |
| accept_pair (A사, 수취 계정 A-1 등록) | 성공 | [`5M5Ct6ia…`](https://explorer.solana.com/tx/5M5Ct6ia1x8c51gYvG3JUNLeGKgrKUQtSkwr8FXjTjyv5e4bnXXPQKQua7AYndpvRS1dM8avj53KFpeVKSQ7PGiw?cluster=devnet) |
| register_note DN-1101 운임 1000 | 성공 | [`3CHquVYZ…`](https://explorer.solana.com/tx/3CHquVYZupcdfkimAeNprstLHM98YmEZ2otGCawVnrcZDQEvkHA3UMQ798oSQr7iyfFt6pCcFPv18eB5dYwApZEq?cluster=devnet) |
| register_note DN-1102 하역 600 | 성공 | [`4Hm5HLGe…`](https://explorer.solana.com/tx/4Hm5HLGeZMmBcnqpAFe7ioRJSCW665BANv4g3Bi3Pz3pXaqQcTaMXwA6EMQB2ZNcJoW7LPRcA4cHa6CsHH1GSNw6?cluster=devnet) |
| register_note DN-1103 서류 400 | 성공 | [`2Pb2UufP…`](https://explorer.solana.com/tx/2Pb2UufPGnnArrztw8oYkE9kxEMWZq7Hdv7MCQahZoWukiw41tx9o1EVq5p26bMDtkBQLntG5a4j2ZAPVY7VDPpq?cluster=devnet) |
| open_settlement 2026-11 | 성공 | [`5hb3rUBi…`](https://explorer.solana.com/tx/5hb3rUBicz9HaXFr8gMNn8qg6TKaNFYrbqCvv2bfizQVZ6xyXTyzCUM4YGLhSu9NKhki23mHbGhNFXRG7Mz9TpZ2?cluster=devnet) |
| propose_statement v1 | 성공 | [`3DLrLU4z…`](https://explorer.solana.com/tx/3DLrLU4zNdAS75Dvb1yRuaFudK7h3gWpUDht74joZ9PtdgTDZiynn8AZMKGuruQPhA57J3CXhxnnreazpLYHPfos?cluster=devnet) |
| sign_statement v1 (B사) | 성공 | [`5uFY95YH…`](https://explorer.solana.com/tx/5uFY95YHmwKfn3CREzWKZSVUwGJpw9Dv67XLqpoCGZqCqqvij3DqmMa2rvZ13TXc626q4ppseSYSnb9pM68txYhs?cluster=devnet) |
| deposit 2,000 | 성공 | [`4G77JuMf…`](https://explorer.solana.com/tx/4G77JuMfJ4a43wpyHjMAgg2GcByXnaugEovjqKr6Wt1KEHsbDK3kFHxTNwiZNuzJa1voxiSLqtjPiiWj4FyQYyDZ?cluster=devnet) |
| create_instruction R-1 500 | 성공 | [`2jrzSwNS…`](https://explorer.solana.com/tx/2jrzSwNSWpjtZgRGP2duBLaP7QCnHhx9ymXhE134tHTFnsMMCbYVtbH6LbzdhRozR4XG8wZWZnZziejcQEbAj4ik?cluster=devnet) |
| approve_instruction R-1 | 성공 | [`J3yBRt4r…`](https://explorer.solana.com/tx/J3yBRt4rtfouyS3jKidJV1WnncGkEc4WXUumoVNMk4WC4fDxBZqP8K7KVwHPcNm7Q3EhKCm2z5kkwRdNmGd3E4H?cluster=devnet) |
| create_instruction R-2 100 | 성공 | [`5fiZXtdY…`](https://explorer.solana.com/tx/5fiZXtdYgFWhLvtXWvjdiE3DDBWDNmFNLuvFmuUENrD28jc1hmTRDBYsQR59gR4K3fD19z8QY25KWdHjugXZfz3e?cluster=devnet) |
| approve_instruction R-2 | 성공 | [`5kkckJf6…`](https://explorer.solana.com/tx/5kkckJf6gx9EChPxg78Kfn52RVKaonsRPtELi25UJufzLguQAJNLdYSjcRVeuUyPZcn79siutTT1HrEKYN3eFYPs?cluster=devnet) |
| pay R-1 → 공격자 계정 | 거절 `PayeeMismatch` | [`2whV6KXN…`](https://explorer.solana.com/tx/2whV6KXNwCzZGCoMrJinrxksFH9g7TzLVQSZSvAboaXGdtuyJKxne8k5fp2FPz4HDBhxRKt6ER8W9hxsspTuQLC4?cluster=devnet) |
| propose_payee (송금 키 혼자) | 거절 `CreditorTwoSignersRequired` | [`59cn5CSK…`](https://explorer.solana.com/tx/59cn5CSKn6jUnkDgbe97dyr1Dt9N16WMhsne7QDX4jhXMocZkWbL5JU4pjnG9JTUYNq1RnexCrYe5aPRruiwfibS?cluster=devnet) |
| propose_statement v2 (송금 키) | 거절 `Unauthorized` | [`5TAFndxH…`](https://explorer.solana.com/tx/5TAFndxHrHKv1SpifS98iBf7DyXLPHRFQ8juDududMj33sZHxmswySTT5SbZV66gFFbi4Fw52na2u6eUrUJhNTSC?cluster=devnet) |
| create_instruction R-9 100 | 성공 | [`3cgHFSto…`](https://explorer.solana.com/tx/3cgHFStoHFVZXN4eoF3WKcGMFfkhwCpKQdoFLxEgXve9Uy8w2qNmmL8U9w75mVy1gXjnumE3gxKPmWw7HV647dMk?cluster=devnet) |
| approve_instruction R-9 (송금 키) | 거절 `Unauthorized` | [`jtMmLRac…`](https://explorer.solana.com/tx/jtMmLRacYhJSBcwDtzx9Nwg2RhF4vVgCERSmH3LQ3zZJV6wM4QouuQ99ZfhU8qMQ5TSujfwzgDpczFLUABifDba?cluster=devnet) |
| pay R-1 → A-1 | 성공 | [`VCQkPeTi…`](https://explorer.solana.com/tx/VCQkPeTiEZrNW3BFVkTvVhQ36fkv2JDdQWiexKXE9mkUNMhkqxTJJ7XiWhfpiM3P15j4XVbCDiYa78mmopWPjus?cluster=devnet) |
| open_settlement 2026-12 (B사 서명 키) | 성공 | [`3GGdvjHX…`](https://explorer.solana.com/tx/3GGdvjHXFWpSqc5MaCVYeuo8VNqKg4wVisCFqxr9YtJwo84jK1qXtF5LffT5U8r75bvboqe9k5H3hRfzsE4nXeT?cluster=devnet) |
| propose_statement 12월 v1 → 공격자 계정 | 거절 `PayeeNotRegistered` | [`H8ggLPet…`](https://explorer.solana.com/tx/H8ggLPetf6SyV391HDxEMYyL5mbtm6EnAjJS1Nu4eAFoX4rqQ1dEhxS7UTknGzngd1QPHw7QUHCg8RA1VKxeh55?cluster=devnet) |
| pause (보관업자) | 성공 | [`52MnhDFB…`](https://explorer.solana.com/tx/52MnhDFBKyAFMXXkrSzjWTsRYmXSnuAAqE7chna6GfDqEPNp3XYyGxhSoVCScCy2nsQAKZaJN1RkKpaiasJwj1sW?cluster=devnet) |
| pay R-2 (정지 중) | 거절 `Paused` | [`2XJV3LYa…`](https://explorer.solana.com/tx/2XJV3LYa1rL9VJcZn5J8qpdiq9BKHiEuQKyXuQPAhJ4AhRUTDWtrHSx6Y5Y2itH8jGwSffBG8bTFeEAJ44RwxfGN?cluster=devnet) |
| propose_rotation (B사 송금 키 → 새 키) | 성공 | [`3Rmcas9v…`](https://explorer.solana.com/tx/3Rmcas9vvGrFxxs6DiqHeNdHZYzMob1zzoGcf6panCuWjKwF3fX3knL2WYYiA4sLvFEKvUmjdT7XLo5km22365Wc?cluster=devnet) |
| confirm_rotation (대기 전) | 거절 `RotationWaiting` | [`Ba541QqY…`](https://explorer.solana.com/tx/Ba541QqYmvDt7JF16NJ4gaeWnyZSatUhF5qeEtmCQUFWDgLw8pY8MSRVDXXenc5wjpjtKFoPVbiJUepbF9Z6NbJ?cluster=devnet) |

### 장면 2 이어서: 키 교체 확정, 양사 해제, 새 키로 지급

정지 중에는 새 송금 키로도 지급이 거절되고(`Paused`), 양사 서명자 각 1인이 송금 키 유출 범위로 해제한 뒤에는 유출된 옛 키가 권한 없음으로 거절되며 새 키로 A사 계정에 지급된다(+100). 송금 키만 유출됐으므로 기존 명세 v1을 그대로 집행했다.

| 단계 | 결과 | 트랜잭션 |
|---|---|---|
| confirm_rotation (B사 송금 키) | 성공 | [`UC28V7gt…`](https://explorer.solana.com/tx/UC28V7gtcQdByHbNrnjzZwcq9mogAUiufQqL4UGUrT4bdvbgSYnRGjzpwRbJJMUD1GwvQxrvJUvcwpngvCp6mRJ?cluster=devnet) |
| pay R-2 (새 송금 키, 정지 중) | 거절 `Paused` | [`5QzADzjU…`](https://explorer.solana.com/tx/5QzADzjUAqzhY3e3pA8PL3e3Z4o2jYxhfkiacQHspViAw4HPqNjxrgDmnuw9DjEfQ9rSMg1sFMW2Gio4m6A7uCU?cluster=devnet) |
| resume (B사 서명자 + A사 서명자, 범위: 송금 키) | 성공 | [`22knajYo…`](https://explorer.solana.com/tx/22knajYoJ3PTi9TmVngEtsvAbHh2jcoCCjuhAR92iP66iztF3BCMqW1VJ1Jr8gUk5pkFErGnUdsQCnwC6X2SMexM?cluster=devnet) |
| pay R-2 (유출된 옛 송금 키) | 거절 `Unauthorized` | [`4gmSCErT…`](https://explorer.solana.com/tx/4gmSCErTmffnURh52zQSNJVXJu8AvkF8mEXoVWZiNJzy8J2Ju6bkLx7sgRfFuJqM71epEPD3mb1g9Xv8GqyBTHtC?cluster=devnet) |
| pay R-2 (새 송금 키) | 성공 | [`5WJZCM4z…`](https://explorer.solana.com/tx/5WJZCM4zakYKxG1dTy9ZBFwmAXTsP8gXDdokcfqdR8HX26rVSoS2RLrW4z3e77zmXUkTidT6RYwFd6vDsbG4JTxz?cluster=devnet) |

## Squads v4 금고 연결

B사 법인 지갑을 Squads v4 2-of-3 멀티시그로 만들고, 그 금고 주소(`DStnhRiVsgq6xnuMZ3EevYnNJHjNTyDrufsQuJeBJVX5`)를 거래 쌍(`2CACRK3sKypX2z1dH6HGgZ1vk5fvGekmHn7mz4aQSKs1`)의 채무자 권한자로 썼다. 거래 쌍 생성, 지급 금고 입금 0.1 USDC(기획안 숫자 100), 송금 키 교체 제안을 Squads 거래 생성, 제안, 승인 2건, 실행으로 처리했다. Squads 멤버 키 하나로 직접 보낸 키 교체는 거절된다. 24시간 대기 뒤 같은 Squads 금고로 교체를 확정했고(거래 #4), 거래 쌍의 B사 송금 키가 제안했던 새 키 `C5NuSuXpAUg5bdS1WDqNrReeMRcQMkxr9YWZSJfw8SuQ`로 바뀌었다. 확정 표는 이 절 끝에 있다.

| 단계 | 결과 | 트랜잭션 |
|---|---|---|
| Squads 멀티시그 생성 (B사, 2-of-3) | 성공 | [`4zxjLquE…`](https://explorer.solana.com/tx/4zxjLquEdDk2MiUWHf7DqjPh1fjQfKMLkCyG7CLZiLWwKCXdVeB7Ss3qSiG3MG5xqeBkFtNW7YKn9918PY8sQRXC?cluster=devnet) |
| B사 Squads 금고에 수수료용 SOL | 성공 | [`2zdyAtGz…`](https://explorer.solana.com/tx/2zdyAtGz5HrFMonbBpRBZErpgsvzyNKoB8XbYfzmkp3gJQqrw9JsXUaV9JzDMsTdAUdKqiq1DUKrLr5eqV4TQ5V8?cluster=devnet) |
| B사 Squads 금고에 USDC | 성공 | [`5E4FkkDw…`](https://explorer.solana.com/tx/5E4FkkDwwHvVYKUweBuRU2z9jR9r7kjgKr8CKJ7D91VWggGXmokpmKuLDmQ2pauj7Mho95pJrt8owhBjFekrNmBW?cluster=devnet) |
| Squads #1 거래 생성: create_pair | 성공 | [`2aCq2yXV…`](https://explorer.solana.com/tx/2aCq2yXVpegzVAvUXmkvXmgsXrdNJSMrgqSsZKgQpiLKNYKKd1To9GsipGMGnbyXyx3PdoxpDYwD6a3xzm8vv2LX?cluster=devnet) |
| Squads #1 제안 | 성공 | [`XnW2crG3…`](https://explorer.solana.com/tx/XnW2crG3C9zZU5qhd5gzXGKj8WkRFJghSyJDGLLUJjRMRk17JsXNMDgQ57GP3PttTSuHMPTQb26qu2EoWadayDk?cluster=devnet) |
| Squads #1 승인 1/2 | 성공 | [`3jQiq6Dk…`](https://explorer.solana.com/tx/3jQiq6DkPVFA7NDx3Nkf7MDqQ4hJNPHjpXJE6x2fHg2Qxy8UL7eGJE2fBVisTJfuasEnTN5pMeEJ1GM22VvWufK8?cluster=devnet) |
| Squads #1 승인 2/2 | 성공 | [`42fpLXMT…`](https://explorer.solana.com/tx/42fpLXMTDDiQ3yJzEem9NGg14QCsTGzo5uYbBVeH5y7bHVEghKZi6GDPcg5T4y14HkkKsvQxqbZkfonDUN42or29?cluster=devnet) |
| Squads #1 실행: create_pair | 성공 | [`2hgv6XTN…`](https://explorer.solana.com/tx/2hgv6XTNZqRXDqr7YtF7sNN1Gcu6zRdviEmpUW22GzHoohCutg98e9wH39AY1kzTmXFTtim2dBHu9MZi2C9Beyss?cluster=devnet) |
| accept_pair (A사) | 성공 | [`3fxFDPoq…`](https://explorer.solana.com/tx/3fxFDPoqMooQ7u35f7sndGXnkVHVxgNcAci1q9Pj8qdaMKGh4VHWqxdTjX7VTqCRypefji9bcGdszovY4uNk4uTG?cluster=devnet) |
| Squads #2 거래 생성: deposit 100 (Squads 금고 → 지급 금고) | 성공 | [`3rosSGYX…`](https://explorer.solana.com/tx/3rosSGYXHopJiagMv5oBo6YZRQfsREvow7pbVreupwbH1vXRHoEeKKHskTwY2daAubGL81UJpq7Luw8qQBzr88dM?cluster=devnet) |
| Squads #2 제안 | 성공 | [`5XNibh9n…`](https://explorer.solana.com/tx/5XNibh9nUFoKy3DiDW6DgM8r4LmMgfe8xPy6Gd3BvbGRNFZGbgSizzRRcKXSCtZ29in5LvSH5Rcy62VEjwYbXoDn?cluster=devnet) |
| Squads #2 승인 1/2 | 성공 | [`4dq4RLNV…`](https://explorer.solana.com/tx/4dq4RLNVwibvDTF1SkeciG3hsQxTeFCScsrxTvTxDihGJvZgAs3KgF9MmZTREcmhcUm8UAUgEsFKHonKuPiAFYNF?cluster=devnet) |
| Squads #2 승인 2/2 | 성공 | [`3zG8fi3y…`](https://explorer.solana.com/tx/3zG8fi3yPVssJGsWRhtQbn3m7eZYLSkFxRBCc2KzrDG1zq8jUztHih1bSjX5xVuqgPqQuGZpapTyAavdDAPmrav1?cluster=devnet) |
| Squads #2 실행: deposit 100 (Squads 금고 → 지급 금고) | 성공 | [`4Jm9GPRJ…`](https://explorer.solana.com/tx/4Jm9GPRJ1X79GoTqnf4NABrL1XyNrnCfFb1bB7KSQcLwgNwExHh1er1aSNzrsWnC1mNfDj3h7xgdEdgKGbTpCS3i?cluster=devnet) |
| Squads #3 거래 생성: propose_rotation (B사 송금 키 교체, 24시간 대기) | 성공 | [`BadKiPM7…`](https://explorer.solana.com/tx/BadKiPM7YXNhqSbHQuJ8HyHWUYxY6crxEvAjLSPw7ukVUzym1du5NWgC5v2tozKkTGEkiPLGYwmEnqnBRUAFaHd?cluster=devnet) |
| Squads #3 제안 | 성공 | [`ij3Dh1i9…`](https://explorer.solana.com/tx/ij3Dh1i9p4iSiNLZaqzK5PLx962WyFpgSm14UoU6ZNg8txx9N3hJfAPx5mKRWMQzdczpwtWon3X23VQiCjZY9oa?cluster=devnet) |
| Squads #3 승인 1/2 | 성공 | [`38GVhzXW…`](https://explorer.solana.com/tx/38GVhzXW8LPcd9e6vLxaSg121pfdfrb5ej7dmLddyziZ8U9Y47eSqxiTRprvMWDkTEABW2CGWYXCKjCyUAi6rHBd?cluster=devnet) |
| Squads #3 승인 2/2 | 성공 | [`4vpeePPz…`](https://explorer.solana.com/tx/4vpeePPzPBRKwGEsD1sS2VTDqQ7V3fEkB1teDo5EXtmi35DGY9kQMUTQYHaBm8SRBAgMFu86JHGmEujVX49K5fPs?cluster=devnet) |
| Squads #3 실행: propose_rotation (B사 송금 키 교체, 24시간 대기) | 성공 | [`5fuWrwDz…`](https://explorer.solana.com/tx/5fuWrwDzN9niFNtCYD6wQgKcWp1xzBahizNx899CEvte2UCTXS5mpCFYyBxDjyRdYG9nPzpb4yLXBGCsYX94rz1e?cluster=devnet) |
| propose_rotation을 Squads 멤버 키 하나로 직접 시도 | 거절 `NotOwnCompanyRole` | [`5jahCK27…`](https://explorer.solana.com/tx/5jahCK27QKxBQffMqw6uWTrCReJvARg1N7wbB1XXU8vXj1wuCv4B8dnYRzB2d3Utk9CaLf9Nqf1BsPEi8gLR3iiG?cluster=devnet) |

### Squads 이어서: 송금 키 교체 확정 (12월 4일)

| 단계 | 결과 | 트랜잭션 |
|---|---|---|
| Squads #4 거래 생성: confirm_rotation (B사 송금 키 교체 확정) | 성공 | [`2SVm5VQz…`](https://explorer.solana.com/tx/2SVm5VQzHFKymuNYRUHfQWJVgYhL5bkhrWN1woJ2d2QWRsP2ghbWAuRzZJ3o4iENXX25cPZ54JZVZRmCTUAmtvVj?cluster=devnet) |
| Squads #4 제안 | 성공 | [`27fofcvR…`](https://explorer.solana.com/tx/27fofcvRqZtZ36n5aPAC5LM1kjtfrPJ41XmdyiynEsdQQ94zawWh4Gbqc9sBcFmvSFvnqwccPi5L3UnkmCUb2fu4?cluster=devnet) |
| Squads #4 승인 1/2 | 성공 | [`2GjKwqRq…`](https://explorer.solana.com/tx/2GjKwqRqfUXK35JT9PvoYbTw9d33nsKJgogvTvpEyoeY8Z7BchDDf3JqoGwFVogAjdpfyp2oe5KvxmNXgrtJ55AV?cluster=devnet) |
| Squads #4 승인 2/2 | 성공 | [`3PBeVxTQ…`](https://explorer.solana.com/tx/3PBeVxTQuxoNqZJ8QiX7rmgiXdwZr811QetUuLKXh6NbVDFRzD1EYTKFeVftUqU9RpRu2oVxtAvNDXp1z5BtYFo?cluster=devnet) |
| Squads #4 실행: confirm_rotation (B사 송금 키 교체 확정) | 성공 | [`28t3JEXv…`](https://explorer.solana.com/tx/28t3JEXvW2WkJrEzhfVppzudWQZEcow7bPv4d4UgZuuWqG8D84AE8q26Bh5mQ51491qZeufzJv7uJ6MYBcRzd4td?cluster=devnet) |
