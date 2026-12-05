# devnet 배포와 실행 기록

## 배포

| 항목 | 값 |
|---|---|
| 프로그램 ID | [`BLVrLLxUTJPiJJtvHMp4FSrfXGrX3rrRk8Sd9HdMd9Rx`](https://explorer.solana.com/address/BLVrLLxUTJPiJJtvHMp4FSrfXGrX3rrRk8Sd9HdMd9Rx?cluster=devnet) |
| 소스 | 커밋 `9b8c17b` (X01–X10 검사 포함) |
| 배포 트랜잭션 | [`2opvh3dn…`](https://explorer.solana.com/tx/2opvh3dnXsBhPZvo7es3iKTqJbPRuGCnxVJgUH5m2ZdTqfqN7dUfQX4KFZXkioAWkEvpFMdhqnsR31xc2Kp8zYE1?cluster=devnet) |
| initialize (허용 mint 고정) | [`tUacmadC…`](https://explorer.solana.com/tx/tUacmadCqhbaJbaM9nzqRkbfaojjsmYyiy7XGNgcpmT9dGZ2W8ZhJxxWrgbh3RSr3LP2KzjWo3JXtdu7GUVUCgE?cluster=devnet) |
| 업그레이드 권한 제거 (`--final`) | [`3J9V8RyY…`](https://explorer.solana.com/tx/3J9V8RyY1VrKM8K3Vwd5bedbs1cAw1gUhqEXrhr4ZkyCwe5EnWprwtTKfRzqdvoZ7HfjimkACE8En6hGAYxLZm17?cluster=devnet) |
| 허용 mint | Circle devnet USDC `4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU` |
| 금액 | 기획안 숫자 1 = 0.001 USDC (`UNIT=1000`). 장면 1의 2,000은 2 USDC |

스크립트와 화면은 devnet에서 이 배포본의 IDL(`idl/third_ledger-devnet.json`, 커밋 `9b8c17b`에서 빌드)을 읽는다.

체인의 프로그램이 이 커밋의 빌드와 같은지는 이렇게 확인했다. 내려받은 데이터는 빌드 결과 길이만큼 잘라 비교했다(CLI 판에 따라 뒤에 0이 붙어 나올 수 있어서다).

```
git checkout 9b8c17b
anchor build
solana program dump BLVrLLxUTJPiJJtvHMp4FSrfXGrX3rrRk8Sd9HdMd9Rx onchain.so -u devnet
head -c $(wc -c < target/deploy/third_ledger.so) onchain.so | shasum -a 256
shasum -a 256 target/deploy/third_ledger.so
# 둘 다 34568e4636a1583f6fdf752214dc6c0bb0628915d77984d0567062c62eed2d5f

solana program show BLVrLLxUTJPiJJtvHMp4FSrfXGrX3rrRk8Sd9HdMd9Rx -u devnet
# Authority: none
```

리눅스에서는 `shasum -a 256` 대신 `sha256sum`을 쓴다. 해시는 배포본의 소스인 `9b8c17b`에서 빌드해야 맞는다.

빌드 해시는 빌드 환경(경로, 툴체인)에 따라 달라질 수 있다. 위 해시는 배포한 맥에서 `anchor build`로 만든 것이다. 제3자가 다른 환경에서 재현하려면 `solana-verify`로 고정된 컨테이너에서 빌드해 비교한다. 이번 배포본은 그 방식으로 빌드하지 않아서, 재현 빌드 해시가 위 값과 같다고 확인하지는 않았다.

자세한 방법과 결과: [재현 가능한 빌드](verifiable-build.md)

```
solana-verify build
solana-verify get-executable-hash target/deploy/third_ledger.so
solana-verify get-program-hash -u devnet BLVrLLxUTJPiJJtvHMp4FSrfXGrX3rrRk8Sd9HdMd9Rx
```

권한을 없앤 뒤 다시 배포하려 하면 CLI가 "is no longer upgradeable"로 멈춘다. 이 거절은 CLI가 체인의 권한 상태를 읽고 보내기 전에 낸 것이다. 체인에서 거절되는 업그레이드 트랜잭션은 LiteSVM 테스트 T23으로 확인했다.

아래 실행은 모두 권한을 없앤 뒤에 했다. 지급 가능일은 기획안의 12월 31일 대신 실행 시각 75초 뒤로 두었다. 장면 표에는 준비 트랜잭션(역할 키 수수료 충전, USDC 이체, 토큰 계정 생성)을 뺐다. Squads 표에는 Squads 금고에 수수료와 USDC를 넣는 두 건을 남겼다(금고 주소가 그 실행에서 처음 생겨서다).

### 이전 배포본

| 주소 | 소스 | 쓰지 않는 이유 | 기록 |
|---|---|---|---|
| `2vGgdoCRNGGGEUh1kacARNJgh6B8dt2XFjcJw7nYPQH9` | `fbb79dc` | X05–X08이 막는 우회 경로가 남아 있었다 | 저장소에 싣지 않음 |
| `4AfGC7uUPQ3fM9K7AVD7LXASzsxxHTLPm4L811endrPu` | `df450a5` | X09·X10 검사가 없다 | [`devnet-4AfGC7.md`](devnet-4AfGC7.md) (장면 1·2와 Squads 키 교체 확정까지 전부) |

세 배포본 모두 업그레이드 권한을 없앴다.

## 장면 1. 담당자가 바뀐 날의 명세 정정

거래 쌍 `DvC4aQtqZaDV3PSp9BzMcEyT4sgru9WdFCTfrGxGbc8j`. 트랜잭션 35건(준비 3건 포함), 거절 5건. 스크립트가 단계마다 계정을 읽어 찍은 화면 숫자는 아래와 같고, 9단계의 1,300 네 값이 다르면 스크립트가 멈추게 되어 있다.

```
장면 1 · devnet · 프로그램 BLVrLLxUTJPiJJtvHMp4FSrfXGrX3rrRk8Sd9HdMd9Rx · 금액 단위 1000 (기획안 숫자 1 = 0.001 USDC)

1. A사 debit note로 만든 11월 명세 v1에 양사 서명 (2,000, 수취 A-1, USDC 전용)
  지급 가능일: 2026-12-04T01:32:15.000Z (시연용으로 75초 뒤로 둠, 기획안은 12월 31일)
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

장면 1 끝. 트랜잭션 35건 (거절 5건) 기록: .keys/runs/scene1-devnet-2026-12-04T01-32-50-571Z.json
```

| 단계 | 결과 | 트랜잭션 |
|---|---|---|
| create_pair (B사 → A사) | 성공 | [`3jA4uUsc…`](https://explorer.solana.com/tx/3jA4uUscQiywaTussCvXKcXR7aUyDPA1AYnmxovByp617PF4Sf1zZ7fCFAdeGszXQFHokSwKBMJRxmMVyoSyUgCy?cluster=devnet) |
| accept_pair (A사, 수취 계정 A-1 등록) | 성공 | [`42faMako…`](https://explorer.solana.com/tx/42faMakoNPDLFYKWi26ga3j7fKYtLnXBpVYt9SpQP1m5K4L1zSzqaw9qsjyuJpBcDZH9haS5P71qGCGxTRrVnHiP?cluster=devnet) |
| register_note DN-1101 운임 1000 | 성공 | [`2B7d5gni…`](https://explorer.solana.com/tx/2B7d5gniyHQbDrQZh7fQnjhLKwSyAB2LkAWMLicDSCjRT5vGGCmMNUTXERhmj91ouHVmQHkKq4gQFxgR3UeXdFWP?cluster=devnet) |
| register_note DN-1102 하역 600 | 성공 | [`5S6MoMxp…`](https://explorer.solana.com/tx/5S6MoMxph8GA6HUtL1AKTkU85ZPjfyK77gqn53ULiRLjfe4UaH24BuB4Dq8tFBh3QXoYYz83XiB6jdv36hN5TsER?cluster=devnet) |
| register_note DN-1103 서류 400 | 성공 | [`2KXjSArj…`](https://explorer.solana.com/tx/2KXjSArjrgogeXvJCReAju2MqfoexszqYwxyvECFcwG5ciWhJWhCJd8uNJF4x7qMUQif9ZLg7nTSD56FQ833CoYp?cluster=devnet) |
| open_settlement 2026-11 | 성공 | [`3Kpx1Hxf…`](https://explorer.solana.com/tx/3Kpx1HxfeYZEiQ4AbEyxSQHoqPpNcf8VpcZBfBUcnBQp3VF3bGeqaf1cUp1zz6sp3zeAi1jg6njg3q9ZDoRsGpx2?cluster=devnet) |
| propose_statement v1 | 성공 | [`4gch3SiJ…`](https://explorer.solana.com/tx/4gch3SiJhbqge6UaqciA7TFEo7vu2cqk6are6zLy4yFaKW4xAvWzPVFPwU1C8E5ALPFqRX8uXRuGZMvoiwcsfkPK?cluster=devnet) |
| sign_statement v1 (B사) | 성공 | [`44SsqvPR…`](https://explorer.solana.com/tx/44SsqvPRUgKb2DxDdZjX7j6HJbUBHDQcotSWWdDTUx3oHctKUK6eyQHncHqH5WxhnqJWdStAtFRR9ieCnKR9At9d?cluster=devnet) |
| deposit 2,000 (B사 → 지급 금고) | 성공 | [`3i3N46WP…`](https://explorer.solana.com/tx/3i3N46WPxq95qTLRjJtUEL1wBh1v5MCx3Fb7FjePpKkcDdDyE1EisL8LAkPFWpDkFgWkY9WGNsNQGTmBj3jRPcG1?cluster=devnet) |
| create_instruction R-0 2000 | 성공 | [`3ckFzeQ7…`](https://explorer.solana.com/tx/3ckFzeQ7NtbEu4L9FYoCRuwhrQHmA8wvKsmpKFxih7Q8CUh9h9HJwQpXds82fNYK22WKKvTHahVJGZA3T986s45z?cluster=devnet) |
| approve_instruction R-0 | 성공 | [`2Apnb7FT…`](https://explorer.solana.com/tx/2Apnb7FT7wwx7R3djawsW5GAs5nsMzUdPoDrbXKQReNMA3nzjfF1QQKgiJZ2WaB2TNBf5g1GHvcU3hsskuoAHrNH?cluster=devnet) |
| pay R-0 | 거절 `BeforePayableDate` | [`fBSLTYrp…`](https://explorer.solana.com/tx/fBSLTYrpeTU7wvJ1uN5Ww7usK1bo3dPEpYt8K1f2DRTevaPBy5c4VVHiDkrymC5EmNAX6R6WHDZdQreApAyYwrZ?cluster=devnet) |
| cancel_instruction R-0 | 성공 | [`5jqGnpio…`](https://explorer.solana.com/tx/5jqGnpioAmm7UdmLnbd2NRKvPzKCYhqR8HvfCBZmPWcVc7SpH7iTt3usCzTCAs1HXd9r1tFwPjd5CkWLCXGeGJjJ?cluster=devnet) |
| create_instruction R-1 800 | 성공 | [`yw2MvVqP…`](https://explorer.solana.com/tx/yw2MvVqPKKmxgowd2pdCjHBF6TZoVpi1pgNPEs8nm19Nv2vb18GbyLZvGQq5xdajAFMHkNtageupXgTWZBfc4P7?cluster=devnet) |
| approve_instruction R-1 | 성공 | [`4D4cpjxa…`](https://explorer.solana.com/tx/4D4cpjxaMtEQHTEhEhutV1ar7YAv7ZEXDB5qwwS7Hj2B377dmrn5ki13uYBvasgmz5Py21rDQ2MRZVJDky4yuHtx?cluster=devnet) |
| pay R-1 | 성공 | [`4njiF78D…`](https://explorer.solana.com/tx/4njiF78DqhkM6NTGPLX5xFbQsEmv6yd7TzuUSUwse1wB1LuCuyWuBP3aDEWgj7G7jTNL77vibXezVyUBQ4Hsg6bf?cluster=devnet) |
| create_instruction R-2 700 | 성공 | [`edAvoVYU…`](https://explorer.solana.com/tx/edAvoVYULD9BK3PJdYuhWkdB6XBfD7ThysCgKDzF2u7XnWrcKLSJ6eAEftH4qRzexmgh2RpRGcKgntwRoTvD3bX?cluster=devnet) |
| approve_instruction R-2 | 성공 | [`4UTDJmas…`](https://explorer.solana.com/tx/4UTDJmas5Lfx6t9AazVkc4Mg4ke656U6uqpGXbk3kbXaKxkxaaDnXQi9zMwZR2WspMhiGWraZbCgqF8xB88Z1NzH?cluster=devnet) |
| hold 운임 700 | 성공 | [`4zxM2fVZ…`](https://explorer.solana.com/tx/4zxM2fVZMpsvQ6onrXjTtRTDfTWHDfvwGUww3rpg8KQWq1P8Nh9KYQyazXEmbN8bpemsykjv9W6j1rYvC6nCUjwX?cluster=devnet) |
| propose_statement v2 | 성공 | [`7AFSqHT9…`](https://explorer.solana.com/tx/7AFSqHT9HNZsMaLBx1HPfUAFoazypxn4K4ZabKYrKwXQ8W1sAxN3Xne1tNzxBuaRgPScBoQPfj1nrhdkut6Jm3C?cluster=devnet) |
| sign_statement v2 (B사) | 성공 | [`3LMFGDzJ…`](https://explorer.solana.com/tx/3LMFGDzJvbBohmutffvJE61WPQ8BKGJnXgvbdTUcoomBc9JiSEL2ypnoJJEhcJhP5TDDKWdpPuDmn1rBgPbpLxzy?cluster=devnet) |
| pay R-2 | 거절 `InstructionVersionClosed` | [`3thbrZoA…`](https://explorer.solana.com/tx/3thbrZoAvyQ2dtyF5NnkrDM2tBrDyYTM9JJmi9nyczp8rnwHLyMKWY1rijvhfDpEyLepF7HKuZ9CdKYtLQFjt1VP?cluster=devnet) |
| create_instruction R-3 300 | 성공 | [`3gNyBqGq…`](https://explorer.solana.com/tx/3gNyBqGq5Ey1kT198pwUBvwLNekHE1sVtJL9qAttejEWgbVnRUyGoFYYLiNyLuuN1BgozhfAkDUw3wp5SLrjwiBF?cluster=devnet) |
| approve_instruction R-3 | 성공 | [`2AATVBKu…`](https://explorer.solana.com/tx/2AATVBKu45adVTz6MVu7isjxhDGogq7g8xoE1N5GeHEnyrqLuNM7oYDz7d7yt65kFgZfowCSnHmSqiT2h3egGS5q?cluster=devnet) |
| create_instruction R-3 300 | 거절 `InstructionExists` | [`AZmgKo6A…`](https://explorer.solana.com/tx/AZmgKo6AFXpoVYTGdd9fuvcGAwZPxHszkZxRrrVkFfkbVv7Q9o3jD5HYnAuxrieVNUEdxjvEDtLVM6ovRt4wgxV?cluster=devnet) |
| pay R-3 (담당자 1) | 성공 | [`41K8yHN1…`](https://explorer.solana.com/tx/41K8yHN1eyggjzEfwUy42hZUavTdyFVjVxTQiF26AThqgzKLxFFXMMhBhrBMrvXRopCWfXa79AfTF65fb9KeF5Wj?cluster=devnet) |
| pay R-3 (담당자 2) | 거절 `InstructionAlreadyExecuted` | [`3kSpzswf…`](https://explorer.solana.com/tx/3kSpzswfPBZ4jaG89ECU4cMLt9LDTv8AfEQFijchBA2foByuYYRiVK4f93QYfR5CQK1iwAhsYd67mL33AUwQJZ2p?cluster=devnet) |
| create_instruction R-4 200 | 성공 | [`4ntHaMCk…`](https://explorer.solana.com/tx/4ntHaMCkBYqcwQw3Zkex2oxqskFVBAkmL9ThzKbRFyRKK94tFchkvWtzGNcREhKBiysSBvvbW5H7N4Eq1Kxk6ypr?cluster=devnet) |
| approve_instruction R-4 | 성공 | [`5aDWr345…`](https://explorer.solana.com/tx/5aDWr34514aEhtvLn9HVbjuGYqWJFASUSm5N7e1hGQR1e63Zx6VxBeg9tzYReMpsPpEz4ENREt45Ts9jrErRqL5J?cluster=devnet) |
| pay R-4 | 성공 | [`5ZNLwoDs…`](https://explorer.solana.com/tx/5ZNLwoDsi1j7imNHLfBBwjiHHjdFdBJ1oUjgGyK3RY97cCq39Ebhi778KQ7Quh44jaPvkEr4U7HUWzGrHLuW4EMj?cluster=devnet) |
| propose_statement v3 | 성공 | [`359mBoSs…`](https://explorer.solana.com/tx/359mBoSsr9W3pzktGXt4RfUwnqjnLP2qMNSmfwwZ3SWAKGcGte2EMeyBZD3cRwUQu2kV66eac36Yn9y8YGzxZy9E?cluster=devnet) |
| sign_statement v3 (B사) | 거절 `CounterpartySignatureRequired` | [`3c5QKkL5…`](https://explorer.solana.com/tx/3c5QKkL5eRvRZrYhX61xbMNVNnX235x1ps76uGvTZHB5HFMt6qRPj7eAHZGYi6YsQPWX3aEjSMBJEb9TeDg3Bbtc?cluster=devnet) |

## 장면 2. 경리 송금 키 유출

거래 쌍 `Ajk3yHnJGqSMCQpxwtXnzXQhzXEaW7sH2TwHuDrqhvJp`. 1–4단계, 명세 서명 키 유출 변형, 5단계의 정지와 송금 키 교체 제안까지 실행했다. 이 장면은 지시 두 건(500, 100)만 지급하므로 입금은 1,000으로 했다. 송금 키 교체는 12월 5일 10:35(KST)부터 확정할 수 있었고, 12월 5일 14:46(KST)에 `--finish`로 교체 전 해제 시도(X09), 교체 확정, 양사 해제, 새 키로 지급을 이어서 실행했다. 표는 이 절 끝에 있다. 트랜잭션 31건(준비 6건 포함), 거절 7건.

| 단계 | 결과 | 트랜잭션 |
|---|---|---|
| create_pair (B사 → A사) | 성공 | [`5LNwywMn…`](https://explorer.solana.com/tx/5LNwywMndWU1HFNABeB2RtcvEntEh621U7a3AvRufV8QurWjfkkwoDwMgAuHvJDNNgQz4P4zje7hj9BZsNdMeHY1?cluster=devnet) |
| accept_pair (A사, 수취 계정 A-1 등록) | 성공 | [`3zUfZTeo…`](https://explorer.solana.com/tx/3zUfZTeouCLYEduTSjuixozMDgngbqwbNG7RsUUgdPpXa7JDzysipHtkSZcKhdgd2sqgvaBcemy9xdHaNeznq12P?cluster=devnet) |
| register_note DN-1101 운임 1000 | 성공 | [`2H5UmQUh…`](https://explorer.solana.com/tx/2H5UmQUhdx15ux21bYGqUrC9aP1NXUuehRFjVry1zqFWTZaTkAkJAG6oLqBENhhsm3gKycBt3hBfVADqsyvXg66X?cluster=devnet) |
| register_note DN-1102 하역 600 | 성공 | [`37r2yaqA…`](https://explorer.solana.com/tx/37r2yaqALBfwU1j81b4LNhy7w2it3rGkHPRyGjvkXEMrdPTMWKqgJ47FR1TBxoxXRaZZMqV8V2ENmzozVbeQgZZR?cluster=devnet) |
| register_note DN-1103 서류 400 | 성공 | [`5xcPb1mG…`](https://explorer.solana.com/tx/5xcPb1mGJZ33ikmW85YDiH648ar5KU1gnwDDD77Vd4fHWjq9dNC83Bx6pDmwEqHPKMXueEwQbnAh7DKCfeAXyNjE?cluster=devnet) |
| open_settlement 2026-11 | 성공 | [`2sSvtXxH…`](https://explorer.solana.com/tx/2sSvtXxHZh1QPXmaS5jx77JraZUVwvpmoFMvN2iHkw7NsH4HExKCaSc4ppatLkR4BiREuNCjnprFmxBAaHgE31EH?cluster=devnet) |
| propose_statement v1 | 성공 | [`64bxAw1D…`](https://explorer.solana.com/tx/64bxAw1DcQHb8S6fW2o8YxNn9nHfPFK8a1zZ2TcWwP7hNvuXbxsZSirsDRyefWDbsLmEWbh1moUntJR98behtdwW?cluster=devnet) |
| sign_statement v1 (B사) | 성공 | [`5eswa75z…`](https://explorer.solana.com/tx/5eswa75zRK7sFX9noMsRhXBytvMACF6ou2ZB64eGqLGXDyduFa8ewomnjmNecK4Rv3qdFdcUwZ9tXPE4RJgZ565n?cluster=devnet) |
| deposit 1,000 | 성공 | [`XTxo4rLh…`](https://explorer.solana.com/tx/XTxo4rLhq2tbwwQ2H6kAy5pZ39aUvDCiabDQ2RusR9LMid1szLfNmpZzryHCBrh5m5y3pcLukeUUEJVJcts31R1?cluster=devnet) |
| create_instruction R-1 500 | 성공 | [`4MVUkbpr…`](https://explorer.solana.com/tx/4MVUkbprtaQBU93FQnpcWgPZ25PsU6U8W3c8ytN72UxuKnSgJLGc9k2ainRQqA8ZFNdTe2ChjmnYbKiwbsFYPAKH?cluster=devnet) |
| approve_instruction R-1 | 성공 | [`2QvwsfsK…`](https://explorer.solana.com/tx/2QvwsfsKad8rPNVphNP2etP8igYE9srcVJZXAcJt5kYDuasZkaEQJvAG4wzPzwsn9iSwhrgeooSpft3JzQ6QvYoj?cluster=devnet) |
| create_instruction R-2 100 | 성공 | [`3axQZ3M5…`](https://explorer.solana.com/tx/3axQZ3M5kvPC528c8CCwvkQbrLwdaG5CFudLz5yGG8CvcJBeyToNKjeudTVcGS7rcKGRydAn1fYQVZu68anqM5eQ?cluster=devnet) |
| approve_instruction R-2 | 성공 | [`4JYAD3Yj…`](https://explorer.solana.com/tx/4JYAD3Yjg5gQVfuzQdpcxSBVfr2bpGwrwsZ9p3SddJFzvBjhwSKyEQzJzw3e4jKwRZQimSvmZ8tmyoUXeG6dsmZa?cluster=devnet) |
| pay R-1 → 공격자 계정 | 거절 `PayeeMismatch` | [`5XKtqPzm…`](https://explorer.solana.com/tx/5XKtqPzmswMzYaeUDyV1HApoc7YoBDbwkPnDZHcTbhdk49RJ3S6682H67sDPBYxn4eFt9z4SvivQaNNijh249uf8?cluster=devnet) |
| propose_payee (송금 키 혼자) | 거절 `CreditorTwoSignersRequired` | [`5MTbxiAa…`](https://explorer.solana.com/tx/5MTbxiAaqhou2twa9N6GHjEiGU89KeaZwRT9sJYNvWXDK7G4j3HJuA77v8Kp5VaVU1ENMdxNvHEphBLBk9eCXM6P?cluster=devnet) |
| propose_statement v2 (송금 키) | 거절 `Unauthorized` | [`4DEphXdw…`](https://explorer.solana.com/tx/4DEphXdwS6iiPqYSRyXf1UfYMcSoQVCeemohKeReGu1T2NXcDkjuEcbrr3ARCsXXQRBAXQrdERTJQVts1RP4viv6?cluster=devnet) |
| create_instruction R-9 100 | 성공 | [`2Duh8E9L…`](https://explorer.solana.com/tx/2Duh8E9LzbuaSGdw4Fi4NRxJbWdqR5WRKepKCFhxvH3iu1zZXnW71qf9ghGDajCH7wvd3ywG3PD7QH9FhGYcNbRq?cluster=devnet) |
| approve_instruction R-9 (송금 키) | 거절 `Unauthorized` | [`4VJi6JAb…`](https://explorer.solana.com/tx/4VJi6JAbVCLUVTz6dMmJty2CsoHo91CnBXRVje2755TH4ujjMCiJ8vWdP1vwvknWLhsqHx1i42igEZng2TcNQpHB?cluster=devnet) |
| pay R-1 → A-1 | 성공 | [`2G2xAr3W…`](https://explorer.solana.com/tx/2G2xAr3WzRRnsyHNVA1GNY8giUJcoeUmjjtqGGLUPJ5HADnoLQ4DR946uDReEF4UpDBqndq4gbt569eXd2TPLp3W?cluster=devnet) |
| open_settlement 2026-12 (B사 서명 키) | 성공 | [`3cxKVDiQ…`](https://explorer.solana.com/tx/3cxKVDiQ4cU4jeenVQhxHCSQY6uBoggxawfmkPFDXz9W4bKsQEm97YWsY3XSrXSmiD2FXNHpwVnjPvA8KgLrTvyW?cluster=devnet) |
| propose_statement 12월 v1 → 공격자 계정 | 거절 `PayeeNotRegistered` | [`4eqhL5q3…`](https://explorer.solana.com/tx/4eqhL5q3jPCDA29iqARWGRpsaxmqiy9XP7ob6VZYc2N93HcD67GKVz8XYDS1LWDPfvNLiQUtN7ufUtdRajYPm1LT?cluster=devnet) |
| pause (보관업자) | 성공 | [`2SGvW9L2…`](https://explorer.solana.com/tx/2SGvW9L2c3JFuFEdVpSK6xqdvbrbXb2q3dWk4q3mcgka5qaEbvVGWTRcp4Qx5gPxkYecjRoJwrUqwbDqYjpJ6LYa?cluster=devnet) |
| pay R-2 (정지 중) | 거절 `Paused` | [`37JdYVdi…`](https://explorer.solana.com/tx/37JdYVdiFiErpE9b2cWGMaJonUReS3K9iRnNMPN1XrGueF7kxP2hJNpxx67aVJ3kqfig5A1XEDQWS5vx65JZVVRj?cluster=devnet) |
| propose_rotation (B사 송금 키 → 새 키) | 성공 | [`2ju2eYsj…`](https://explorer.solana.com/tx/2ju2eYsjbnB2bZzA8DtbP527EjqWiiHUdaDHAg6cMmsh6VrKMsvaD1nWcEGvSBSaA8Rb9ztcnpEZ5eAwsAo78R6G?cluster=devnet) |
| confirm_rotation (대기 전) | 거절 `RotationWaiting` | [`5tnGjMfo…`](https://explorer.solana.com/tx/5tnGjMfo1PWz3aQK3DvLi7iqyFiAdxgUaGfAPnxKTyFJS2iNq3czACcZR5kvZbMDo6ZzQUx6CHubyC5Cq5AhCsAd?cluster=devnet) |

### 장면 2 이어서: 교체 전 해제 시도, 키 교체 확정, 양사 해제, 새 키로 지급

교체를 확정하기 전에 송금 키 범위로 해제하면 거절된다(`LeakedKeyNotRotated`, X09). 교체를 확정해도 정지 중에는 새 키 지급이 거절되고(`Paused`), 양사 서명자 각 1인이 해제한 뒤에는 유출된 옛 키가 권한 없음으로 거절되며 새 키로 A사 계정에 지급된다(+100).

| 단계 | 결과 | 트랜잭션 |
|---|---|---|
| resume (송금 키 교체 전) | 거절 `LeakedKeyNotRotated` | [`3S3uVPmG…`](https://explorer.solana.com/tx/3S3uVPmGHGRiRGYDA7oAVQXGkdX3hmMNKHKZQqJKoYBGDhaKdmeZcwQc18azMTGxAeQggBwR4Pmvo9ZuYGu7CDst?cluster=devnet) |
| confirm_rotation (B사 송금 키) | 성공 | [`4iMTeWwz…`](https://explorer.solana.com/tx/4iMTeWwzZ9aqwa6Ckc81z7a3KdU5kPwoPiR9UQzGv7Haz6M6spsC4fpX4KfRjADgLnb3f52wctbeSbpYjHnkFub4?cluster=devnet) |
| pay R-2 (새 송금 키, 정지 중) | 거절 `Paused` | [`2q1YVFeB…`](https://explorer.solana.com/tx/2q1YVFeBHTegPdyAF8YaXEmXFf5Kn34nhfTQr6Kj7WuR4zofpxAXRTuBiNMoYctpiBzd4sPdRjyvL1gAvZa2KbAo?cluster=devnet) |
| resume (B사 서명자 + A사 서명자, 범위: 송금 키) | 성공 | [`2ioMYFK4…`](https://explorer.solana.com/tx/2ioMYFK4X6cFB8tYdcMWvwaxDWqHmhR3rkogT8DRmZExceRZi377EjKsKVzqrM2uyVGhJXGwqKD3AMdYdAFV6VxS?cluster=devnet) |
| pay R-2 (유출된 옛 송금 키) | 거절 `Unauthorized` | [`ntzQTqUJ…`](https://explorer.solana.com/tx/ntzQTqUJMPWqXbAosGy69wdA7KuvdDwFEdiYfsThzTeY7udETgd4LSeVmRwzWTzsSNKv8Hpdy5ZFEbLCWLPYz1m?cluster=devnet) |
| pay R-2 (새 송금 키) | 성공 | [`2dnoeyM7…`](https://explorer.solana.com/tx/2dnoeyM7UgJU2fCKngHwMTaFCeHEnnGCJ6cqgfem8ic6QWBfrD3eitLTXmeAwkCHBKtr8KMkxoEAdXN2s3yrQ9Wt?cluster=devnet) |

## Squads v4 금고 연결

B사 법인 지갑을 Squads v4 2-of-3 멀티시그로 만들고, 그 금고 주소(`4nm7dhL9jV171QRshhccv49gu3PfKru9MU2LcSroeUYE`)를 거래 쌍(`1sjtpxzxbEP6cgMh12T8iAYe2GqpTHW2zbyEpfP1hZh`)의 채무자 권한자로 썼다. 거래 쌍 생성, 지급 금고 입금 0.1 USDC(기획안 숫자 100), 송금 키 교체 제안을 Squads 거래 생성, 제안, 승인 2건, 실행으로 처리했다. Squads 멤버 키 하나로 직접 보낸 키 교체는 거절된다. 교체 확정은 12월 5일 14:47(KST)에 같은 Squads 금고로 실행했고(거래 #4), 거래 쌍의 B사 송금 키가 제안했던 새 키 `CapovrKUoMTWGk6YxzyvrRns76CC395Z28yCg8UGtVoJ`로 바뀌었다. 표는 이 절 끝에 있다.

| 단계 | 결과 | 트랜잭션 |
|---|---|---|
| Squads 멀티시그 생성 (B사, 2-of-3) | 성공 | [`aKojg9Dh…`](https://explorer.solana.com/tx/aKojg9DhDQvjgrdE36s8mQDYiWeEPZ1UVNAM2BJzqFKhPUsLFgCqqEKWYwnaZJpPTeM5MQDwwTGpcUFGznysJR8?cluster=devnet) |
| B사 Squads 금고에 수수료용 SOL | 성공 | [`5N2jWDJh…`](https://explorer.solana.com/tx/5N2jWDJhP3ciKhfDq3YxtLi6ovZCZYK71fWSzTV2PBemZ9WYZrkhG11yLoHgsafvwSCuHFwCkauQwBcpdjwzxaP5?cluster=devnet) |
| B사 Squads 금고에 USDC | 성공 | [`2nYiShes…`](https://explorer.solana.com/tx/2nYiShesmZYvxWUdSXDw6p5yVi1a3uWDTigQvWcZ68tbBHJm8C1HQn7bLvdWNQv7qrYgr6GWy5xDMgtDxhvfs58D?cluster=devnet) |
| Squads #1 거래 생성: create_pair | 성공 | [`7fNtNN8C…`](https://explorer.solana.com/tx/7fNtNN8CrtriKE1AnUnVkdNSGYf8WaXUKEG4AxLhjyVsFKPNRDL5Gzxp2zsro1idLZ2wq85Fep8RrAdFGDLNYgV?cluster=devnet) |
| Squads #1 제안 | 성공 | [`4kB9UvKN…`](https://explorer.solana.com/tx/4kB9UvKNwtNEFJPWtBEVRyxSJkrGaAoyKTeu2n18pBdvSF4zTXSriampuKXwxD9pW9uPnoyLT3ZkJzxtkUkqoAx1?cluster=devnet) |
| Squads #1 승인 1/2 | 성공 | [`3XUL9zY3…`](https://explorer.solana.com/tx/3XUL9zY3N5Qh8ZdHiFbYzxiH3E2TBUSQdGCuVrzLLGrPymYemEqTFwxFZ9jGRyVxYhRSX6555ft8KkEN9XyCeM6c?cluster=devnet) |
| Squads #1 승인 2/2 | 성공 | [`5K3yccxG…`](https://explorer.solana.com/tx/5K3yccxGAQxHGSg3i45xhs414GnksrCqH65bqnRj2KioHbdVmeWrJbKSjEHhvFBfRchqUAGV3KrM36YGcaFv2XXG?cluster=devnet) |
| Squads #1 실행: create_pair | 성공 | [`56UKE5tj…`](https://explorer.solana.com/tx/56UKE5tjwSdUMso7Z3tM1v8F3NYUmDdQHfqszNANv4g5rFQ6Heaokqik3FJ4hyUi8eaHNKFDLNkryw3rW4PiH4xM?cluster=devnet) |
| accept_pair (A사) | 성공 | [`5z8F9Q3a…`](https://explorer.solana.com/tx/5z8F9Q3aHocZWtBzQm6p6kCoRJaQjsD1hCVSNF4TjvT526NSeW8Zs8JpVcdf242vFWTwF6TiEmXRD8yxmWqtYpYT?cluster=devnet) |
| Squads #2 거래 생성: deposit 100 (Squads 금고 → 지급 금고) | 성공 | [`28vbABvF…`](https://explorer.solana.com/tx/28vbABvF8JLXzsHzjz6bstQWZ7VzSDpn8EGPhMuNAHuSZqFFUeqGv1UGifzPaKG7G24f5tiSJSPfuyeCosoZLxca?cluster=devnet) |
| Squads #2 제안 | 성공 | [`3nAGNycX…`](https://explorer.solana.com/tx/3nAGNycXDKaqd3RVQwXf8Vp4CUf4kaCT28vZs3cJAK5Gu8fKwpVDCaXYuyhdgNzyygLTFNS8nHvZ2nPadvSpu9uw?cluster=devnet) |
| Squads #2 승인 1/2 | 성공 | [`L8XxxE7S…`](https://explorer.solana.com/tx/L8XxxE7SU1iwn51XQ4VnBvgUMWxvrwMDKaYGnK8QfFPC6EZm7K22Cp67RFHfWSgeEJfjrvXmQ1ksc7d49v5WUpm?cluster=devnet) |
| Squads #2 승인 2/2 | 성공 | [`4CyKVuCZ…`](https://explorer.solana.com/tx/4CyKVuCZ5cD33Lb2ynTzMW2NxHvPe5GdPb4H1kjgCyCkxfxzjzrseDSAGnUGLJpq7bJnJAX5Qmu9amf76VPStGmd?cluster=devnet) |
| Squads #2 실행: deposit 100 (Squads 금고 → 지급 금고) | 성공 | [`2enwkL3p…`](https://explorer.solana.com/tx/2enwkL3pWBSqUNjtwx4ao3ZvV6Bs4T1H6SwMxzV11TVvuy9E9Pii3bJTNTrZ2nQphc4sZu3WHAxxuvw1mZM8yc2y?cluster=devnet) |
| Squads #3 거래 생성: propose_rotation (B사 송금 키 교체, 24시간 대기) | 성공 | [`2AhTyR4g…`](https://explorer.solana.com/tx/2AhTyR4gKWXr5M2sTmmYCeuEie1zyn8zBoaX1dasDNs3rETXDsQku3RHFDLV9x4rBEY62fCnx3ecgHz5MKrVzTGy?cluster=devnet) |
| Squads #3 제안 | 성공 | [`4tbjbMnL…`](https://explorer.solana.com/tx/4tbjbMnLHuLi1N2HLK7Uvxqo7LEKm2HH7bbgepG8WepqqFYPR9j2eAYzaH65x5STJCydXfEmN7gNQBWGhva1c5YV?cluster=devnet) |
| Squads #3 승인 1/2 | 성공 | [`3TWLUBjk…`](https://explorer.solana.com/tx/3TWLUBjktkZjxYby9pYfn5vk5YQMaGGzmuXspwF7VZwRESXQRXCzZk1N1XWVUif9CiHGEkpfrpVkaPbEdQMWFrbx?cluster=devnet) |
| Squads #3 승인 2/2 | 성공 | [`4aTAFMLa…`](https://explorer.solana.com/tx/4aTAFMLavSVKv4TSB5uER5u7xfN2GChwMice24cWMhBkmXUPxVhUsnNnEFC758LxspshcbihmYEe4cnjBqYWfjmB?cluster=devnet) |
| Squads #3 실행: propose_rotation (B사 송금 키 교체, 24시간 대기) | 성공 | [`QjQR69CQ…`](https://explorer.solana.com/tx/QjQR69CQCRhY9YwYRpaVVmBNci9Q1UMkqLY7Psh5uKtAekrAwnJV6PaQ7jNHKoHm6mpHQcK1r3H4WmRxMtrJwFr?cluster=devnet) |
| propose_rotation을 Squads 멤버 키 하나로 직접 시도 | 거절 `NotOwnCompanyRole` | [`3ypEL2ST…`](https://explorer.solana.com/tx/3ypEL2STANfjZeUasdNjsTSnw1f1mqbxatG4rDDbuXdvPPaNuZNx6dfYmiK1XsDn3HaqxHo1r5K3S11AonEb8ZXf?cluster=devnet) |

### Squads 이어서: 송금 키 교체 확정 (12월 5일)

| 단계 | 결과 | 트랜잭션 |
|---|---|---|
| Squads #4 거래 생성: confirm_rotation (B사 송금 키 교체 확정) | 성공 | [`4KMK71rb…`](https://explorer.solana.com/tx/4KMK71rb1Q2yWkPAF1KYiJnr5bDyzbiLYNaxBouhprRsD7gmuMouU9iGjpFK1iermtPVhrZWCUoy4ukAdpKz19ZW?cluster=devnet) |
| Squads #4 제안 | 성공 | [`2dwMnh7D…`](https://explorer.solana.com/tx/2dwMnh7DBDCQXZCnGqGnzt8Q4KSNkwEGXeNTB9xhQGqUVardVyr6o8zrcUc2kv2nNDPHYAiPEbAE9TyJzswr7q3S?cluster=devnet) |
| Squads #4 승인 1/2 | 성공 | [`2dJjYxFe…`](https://explorer.solana.com/tx/2dJjYxFe5cgNJ6QPbxvzBqgHk3vTT9FwxtKyyibjr9E74NRdLkVBCLe2pNBxFsMTaNdJj15FQwpJA7KZHQn5Er9f?cluster=devnet) |
| Squads #4 승인 2/2 | 성공 | [`cLUvkVHr…`](https://explorer.solana.com/tx/cLUvkVHr623XWsWk12hwFyQiFcu4zpZxMHpyZddzftdMbH3jA7fj2LvZcUK5J95M64ie4Hp9Acr5kMadHmwVCvz?cluster=devnet) |
| Squads #4 실행: confirm_rotation (B사 송금 키 교체 확정) | 성공 | [`jfVkHsWH…`](https://explorer.solana.com/tx/jfVkHsWHq76stLTy3SoDkQ574pMygBfRfUeeWVahVhUNC9AZc1MUvQdtm4HPHscAsnenWg17uKaupCCTA4s3t6e?cluster=devnet) |
