# devnet 배포와 실행 기록

## 배포

| 항목 | 값 |
|---|---|
| 프로그램 ID | [`2vGgdoCRNGGGEUh1kacARNJgh6B8dt2XFjcJw7nYPQH9`](https://explorer.solana.com/address/2vGgdoCRNGGGEUh1kacARNJgh6B8dt2XFjcJw7nYPQH9?cluster=devnet) |
| 배포 트랜잭션 | [`55Thcy8k…`](https://explorer.solana.com/tx/55Thcy8kkoWrYAvWL5GY4sbVd6w435eiPBFgBC5ASnaY8G7Dh8KN4DWntRFp5SBK4Xky6q1Zfz5cwh5pmxbBj1fy?cluster=devnet) |
| 업그레이드 권한 제거 (`--final`) | [`57axXN5b…`](https://explorer.solana.com/tx/57axXN5bJQSzKr3GuZjAVUD7PGp4ytQAWxvvyRXNR621QdZEGGTzRitz1WKdEXazez7eTPmShKT4eens71uDuPxT?cluster=devnet) |
| 현재 업그레이드 권한 | 없음 (`solana program show`의 Authority: none) |
| 바이너리 | 체인에서 내려받은 프로그램과 `anchor build` 결과의 SHA-256이 같다 (`bca65182…8925c`, 커밋 `fbb79dc` 기준 빌드) |
| 허용 mint | Circle devnet USDC `4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU` |
| 금액 | 기획안 숫자 1 = 0.001 USDC (`UNIT=1000`). 장면 1의 2,000은 2 USDC |

업그레이드 권한을 없앤 뒤 다시 배포하려 하면 CLI가 "is no longer upgradeable"로 멈춘다. 이 거절은 CLI가 체인의 권한 상태를 읽고 보내기 전에 낸 것이다. 체인에서 거절되는 업그레이드 트랜잭션은 LiteSVM 테스트 T23으로 확인했다.

아래 실행은 모두 업그레이드 권한을 없앤 뒤에 했다. 지급 가능일은 기획안의 12월 31일 대신 실행 시각 75초 뒤로 두었다. 실행한 스크립트: `RPC_URL=https://api.devnet.solana.com MINT=4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU UNIT=1000 node scripts/<장면>.mjs`.

## 장면 1. 담당자가 바뀐 날의 명세 정정

거래 쌍 `CQmdShFUQEAWXEivzi5UfHDm65DLWCgHKr67T2y1fCTo`. 열 단계 모두 기획안 표의 숫자대로 나왔고, 끝에서 금고 출금 1,300 = 양사 장부 1,300 = 화물별 배분 합계 1,300 = A사 수취 1,300이다. 트랜잭션 35건, 거절 5건.

| 단계 | 결과 | 트랜잭션 |
|---|---|---|
| create_pair (B사 → A사) | 성공 | [`x6FDd7Jk…`](https://explorer.solana.com/tx/x6FDd7JkQaiBJnhaBgs5coqwe6ZCGEaRWyQvYhh6HzQWzXjr8ujeTfsYhsvDGqdsGw6AzndA9fw4coQCafdvpZa?cluster=devnet) |
| accept_pair (A사, 수취 계정 A-1 등록) | 성공 | [`2QsrKDGs…`](https://explorer.solana.com/tx/2QsrKDGsjCQWTZSNqB12vMH8PLmv29BL17txR2mtgs1Tk6cdmV32MUwtzwX8J16hRo5vqp1gMifgixsLabUa8Mvg?cluster=devnet) |
| register_note DN-1101 운임 1000 | 성공 | [`4ULmjNCi…`](https://explorer.solana.com/tx/4ULmjNCiyyqpMw5geYRnjh4eNcajtkKB7q2sMw9EhUnSapHLy8tT566LCA2m8ENjp7Fs6U3swdq741U2P6yTkYmN?cluster=devnet) |
| register_note DN-1102 하역 600 | 성공 | [`5XhFqA5z…`](https://explorer.solana.com/tx/5XhFqA5zjkWSkksTJzjKZUrPZjQU31q6KJgAW5ZRAbHkW81ooDZxfJMyXXq8739icF96c4TtjF2A1u121Gdop2e8?cluster=devnet) |
| register_note DN-1103 서류 400 | 성공 | [`4oqhZ1YP…`](https://explorer.solana.com/tx/4oqhZ1YPJwH7MifZH6G3vP72AWmMQR5eK5Mc1s4SnBDUCkfHKur2CXA1FGWjLfWXiumyFE8njQRxZrin9VgMSwgL?cluster=devnet) |
| open_settlement 2026-11 | 성공 | [`2L1Y9pDQ…`](https://explorer.solana.com/tx/2L1Y9pDQi65w7GvU9aHRBatCLXWtTE3GfG375Apk9uW3ssCYVgUmZDr5FodPyYikfQpUA5Jsn2sufDTnHdKQV9uF?cluster=devnet) |
| propose_statement v1 | 성공 | [`4kmc8LzN…`](https://explorer.solana.com/tx/4kmc8LzNHw2EcVznraxMAzkvzRm86aiFFVP8Yv3JMnDtiu22j4Y2e2FvvwJzhq7hHR57BXXNzdr4c2wRD54KHfn4?cluster=devnet) |
| sign_statement v1 (B사) | 성공 | [`3qeKtBnM…`](https://explorer.solana.com/tx/3qeKtBnMfVbcY6i4s2rRvqhXLtkcQFGF2UFeHammKsRvuCb6k7CdBysZidRhMocycCWWt4PkccyVCnVWz1mmxqJR?cluster=devnet) |
| deposit 2,000 (B사 → 지급 금고) | 성공 | [`2Bsv66jM…`](https://explorer.solana.com/tx/2Bsv66jM52Z3dmWzWyupLAGPUNJRyAVCwYfW1Vfy2h3wMQF2iGYTiKbnYmjwkDw76mkz4qmwZHgxB3tWCAacLJYQ?cluster=devnet) |
| create_instruction R-0 2000 | 성공 | [`n5Xof14W…`](https://explorer.solana.com/tx/n5Xof14Wio4CKxTovCTzXPqL77a53fm5VT2f1Uj6EEiTbTa4VfJLysGCa38Pz88Li83J1fFB6XXKBRK8uXqnTTx?cluster=devnet) |
| approve_instruction R-0 | 성공 | [`33MqYYcQ…`](https://explorer.solana.com/tx/33MqYYcQFTsNZBLs6vNo37pYfbn5Ha4ijxjQ9nJPiLvXtgLUcBerf7V3AZXZexF2SMCGvcCg2AgumTbeiqh7qe7L?cluster=devnet) |
| pay R-0 | 거절 `BeforePayableDate` | [`2XzbN538…`](https://explorer.solana.com/tx/2XzbN538zgM2pWzbqKzkBgrJ8QsLeSTEfL36ajdSPh5xgAEVsw6a5gJUWHdzE1uxGu8EHy71EKinjoj2gFswEiad?cluster=devnet) |
| cancel_instruction R-0 | 성공 | [`5nAzEQZz…`](https://explorer.solana.com/tx/5nAzEQZzBpUbtDXadQTZ3rAyVQYn7we5ee3M8kXiYexkC3tWqrPvN3cwZh81m2n47WTD5ECqWPP9ifVkGEcAowce?cluster=devnet) |
| create_instruction R-1 800 | 성공 | [`2QSFYppe…`](https://explorer.solana.com/tx/2QSFYppehWnuUQsZFVnoJ32Wb1JdmHMEY7itoWkQTWQ4hR82JL1CVHmRCuzHJ6PqfkXJDtzhJJgXDUP7N3PFz5zD?cluster=devnet) |
| approve_instruction R-1 | 성공 | [`phxQVTG2…`](https://explorer.solana.com/tx/phxQVTG2hw1hXm9mZntwJjL9Yni1PNrEZJbCd1fFqBixMDSR2hBLQDASqQuWVPfJqRF83oTPQhUmSZswwaH799G?cluster=devnet) |
| pay R-1 | 성공 | [`2CC5RtZr…`](https://explorer.solana.com/tx/2CC5RtZrLqi4uQeyLo2pyEPtxREFPcrVtiUr4BrA3xPrzSZfW97GmXUBf78usmhXYdT76aWnHrMU8eFA7QxQs1xu?cluster=devnet) |
| create_instruction R-2 700 | 성공 | [`5a5bPJpd…`](https://explorer.solana.com/tx/5a5bPJpd7DTrPNPb6DV2DqT1DhggyiGTAVr9B3q6mScZyKNGq56fiqn6gNf1RfewDpHWJ9utCoTuqsXMJuLkNoPx?cluster=devnet) |
| approve_instruction R-2 | 성공 | [`3wnxt79N…`](https://explorer.solana.com/tx/3wnxt79NPUzHDGEhhWHQVnrVc6d4AW3T6de4LvQNQfKqShQUk7cVcD4NUG61rE3ReB4sczJcRQGmakUfy2t4m1XD?cluster=devnet) |
| hold 운임 700 | 성공 | [`3XhvLAEy…`](https://explorer.solana.com/tx/3XhvLAEymiQ5fkmiv2wnhqrLd19E17c3naEbKZRouHgk4htTMdu8iSTRUrewLjkfyr3FsGrM42wH48VaAS8re1qn?cluster=devnet) |
| propose_statement v2 | 성공 | [`44tTxVmt…`](https://explorer.solana.com/tx/44tTxVmt9LEUhqcRWQGYSmqQ1rZ4YMuaGnXfqmTA3cAe4stXNMosiqXReYch94FqbUaAzuKT26ueYraxkHQi6Q7t?cluster=devnet) |
| sign_statement v2 (B사) | 성공 | [`4NrMzYF4…`](https://explorer.solana.com/tx/4NrMzYF4tR94EVsNNuojDECymKrUVjmt7vocYTiNtbR3kS4uhC23k85GysKckvwNZuBcDGD3Y6fkKxzDee9wRS3s?cluster=devnet) |
| pay R-2 | 거절 `InstructionVersionClosed` | [`5jo3vevm…`](https://explorer.solana.com/tx/5jo3vevmQRunv5SzDiujPSFeRLj3F1YirqNVz8h5yEvjbSTP4H1tsoxkX4CeXnXoyLEm6ht6Z37YJsuxq9GPKREg?cluster=devnet) |
| create_instruction R-3 300 | 성공 | [`3SbAKMDR…`](https://explorer.solana.com/tx/3SbAKMDR9vTiYU7iqUafxZKZJ8CLWhHq5L5H9eb8AbzN5MmurXfFGhrq2ujKboWKjMBD66SLbDMm6Ugq45DHJWQF?cluster=devnet) |
| approve_instruction R-3 | 성공 | [`hf7NAApa…`](https://explorer.solana.com/tx/hf7NAApaLDtCcaWJjJfCshdRL9sN7P83kDbbJsaVkEvFd6Pw2LcPNe4RruthPC9j1Hzd5JG6R71CoMCf4gorzZM?cluster=devnet) |
| create_instruction R-3 300 | 거절 `InstructionExists` | [`2Ut4jNc4…`](https://explorer.solana.com/tx/2Ut4jNc4HbiCrVdkAp4AhoCd1NAgZQQDz2KyLQUmPhcanE57JWYfQ9wvquLTfZg2Wcz8QTSHKrJfzBgqD2Y7SSxa?cluster=devnet) |
| pay R-3 (담당자 1) | 성공 | [`3C8fN2ny…`](https://explorer.solana.com/tx/3C8fN2nynaGL7ZzUxtLzLCW1GDdskwsYy4d6icP7NW8fmN4CPVtb5gMz1zXbfLqdVoHBxp9zRHmb4WuDBwoZYs9N?cluster=devnet) |
| pay R-3 (담당자 2) | 거절 `InstructionAlreadyExecuted` | [`28SFbG7j…`](https://explorer.solana.com/tx/28SFbG7j2YzjmWMkF2u8AoexQXeY7E7s8R4e4QbvTKuDTjEVDgzVqbQEpiR8Dmd7hHQFLihf4EnFze8sYct1tRj8?cluster=devnet) |
| create_instruction R-4 200 | 성공 | [`2vUS97nC…`](https://explorer.solana.com/tx/2vUS97nCKtMqa4fdVm3WH59QnRT24Ds6egMae2JziMRbUb9xUa8TFpZRxCuLFQ1KCh4RxpQ5Dgv1GKrGRpM4Lb9A?cluster=devnet) |
| approve_instruction R-4 | 성공 | [`cXnEEYyz…`](https://explorer.solana.com/tx/cXnEEYyzgJDN23xWnU1ezTz1UGhTZqhZ3WHTKC8nygnX93Dg4pBXf31MhTjs9tt87bA134LGpQYRyzLwhEUPKAw?cluster=devnet) |
| pay R-4 | 성공 | [`5tNSBH1q…`](https://explorer.solana.com/tx/5tNSBH1qBxizoxifZrUY8GHj7YBNLQDywAc9No18wpjxLN25nhW5DDSvUPKB574ibJUzadGzjsN4XETGcfZieCAQ?cluster=devnet) |
| propose_statement v3 | 성공 | [`2RFgE9jr…`](https://explorer.solana.com/tx/2RFgE9jrC7EiMdvyWaxnCa6SayUGxz37Nh1uZErqxaKZT29v2yoLYVssNhiRtkRPFgpzxy6hvmAriHBNJfJddqbT?cluster=devnet) |
| sign_statement v3 (B사) | 거절 `CounterpartySignatureRequired` | [`64V9mSMA…`](https://explorer.solana.com/tx/64V9mSMAgkfviFrMgaLy5kpRmwd1rceypRCH6jGeHFibGJc6Y7wekyo2viBQhkBjKq2UWZiwCR97wpz2jdwQBiaG?cluster=devnet) |

## 장면 2. 경리 송금 키 유출 (앞부분)

거래 쌍 `CRzPw2cwQzq6fdULp1NrK8bzDNei3W32RGEUNJ225Rig`. 1–4단계와 5단계의 정지, 송금 키 교체 제안까지 실행했다. 교체 확정, 양사 해제, 새 키로 지급은 24시간 대기 뒤 `--finish`로 이어서 실행하고 아래에 붙인다.

| 단계 | 결과 | 트랜잭션 |
|---|---|---|
| create_pair (B사 → A사) | 성공 | [`FpLpR5iu…`](https://explorer.solana.com/tx/FpLpR5iuCGeteKUymsVJ9PSz6ZMvpjR98btUQTpdHx7xzWEuj7qgrWsAkqBVoRRShykXni45DuXVfYW25dqmukQ?cluster=devnet) |
| accept_pair (A사, 수취 계정 A-1 등록) | 성공 | [`5BQDngYU…`](https://explorer.solana.com/tx/5BQDngYUGdGMP8EHZoudG5x2kuh3hVsVrmRvVnQtKA8VJEUtzeZCYhCMdyE873bdnrEkC6RG39JiDokyDezFGuRv?cluster=devnet) |
| register_note DN-1101 운임 1000 | 성공 | [`vQqAEtzg…`](https://explorer.solana.com/tx/vQqAEtzgY6h33rrZkwSQUk321DAAwPEty6Luc1DBQE4cxf34nDfVdoa6ihx1weVzntu4Sof4teRThQU7xPhdmQ7?cluster=devnet) |
| register_note DN-1102 하역 600 | 성공 | [`49TtY2MK…`](https://explorer.solana.com/tx/49TtY2MKQ1wPQc6qW5owih81Z3Wvyh33UGZY7MR8SQFKp2v82xpXAgERxRFKcMT51FSF13r4Eb7WYXWHC19cpAMt?cluster=devnet) |
| register_note DN-1103 서류 400 | 성공 | [`3yWwZfpv…`](https://explorer.solana.com/tx/3yWwZfpvxDzzSns8S32YT1qtF2cJ7bCXSJ1sSa6zq95NSbDkq5Ty3LMqkV1pBZfrbeUYBzNB1XygdamDjmiEkpdb?cluster=devnet) |
| open_settlement 2026-11 | 성공 | [`XE7dSbYM…`](https://explorer.solana.com/tx/XE7dSbYMR1Jj7F8vmNVUZ1J69mJEWAYrJFbLRNPGRg6WHsuc4DMz6FW6qJ2EEY4LgYZcLiYXbFqV1vbTFR3a1Z1?cluster=devnet) |
| propose_statement v1 | 성공 | [`51Do48z5…`](https://explorer.solana.com/tx/51Do48z5g44ibTrpbGKrCr8UMrq2TeZoRreG7XLQKVAqqStvdUvitdx7pLbvGbApisynXXQjSw1nEcHbQZtznrd7?cluster=devnet) |
| sign_statement v1 (B사) | 성공 | [`2v5WJkYQ…`](https://explorer.solana.com/tx/2v5WJkYQnM3MKir2YuXR5sUXkKycuuzLcGLZTtpCDSkd5fj4BeQD151ggzXp3w6AUaZqLg9cDbesEApD4ARMdzsC?cluster=devnet) |
| deposit 2,000 | 성공 | [`2zmc22X3…`](https://explorer.solana.com/tx/2zmc22X3rpcvv7oKX8VnY6xhsjMTz6ASVEzqfDStnYtpYNdQcyn7eMHe7RRFXiCmFGVsNGXYcP9VaETMS7vSF5Gm?cluster=devnet) |
| create_instruction R-1 500 | 성공 | [`45h4jzKb…`](https://explorer.solana.com/tx/45h4jzKbnFicLiF7oMe8G5Dub77JvGTAXZHfGm6pjyZQeuWkHpR6iKgVETGF9SchPT6eJ7gcq5bKPiD5R1pyHsRv?cluster=devnet) |
| approve_instruction R-1 | 성공 | [`37CLqXir…`](https://explorer.solana.com/tx/37CLqXirsYro8AyQSpk3Sp2kR8ieeby1tPrZajwYUasaHXKWepfA9tba5DsKLMbJYR9o66wVjMrgf9ExTjAsdBpV?cluster=devnet) |
| create_instruction R-2 100 | 성공 | [`2XiR43Aw…`](https://explorer.solana.com/tx/2XiR43AwsPpFnM6HDYQY2YLsG2FR9khnoZT9cUyz1KQe3KFQmwg2Gi3WPPBNQRqM1YGeqZqGgtdbx9iERc2KSpES?cluster=devnet) |
| approve_instruction R-2 | 성공 | [`5ZCgCuXK…`](https://explorer.solana.com/tx/5ZCgCuXKGaXux6qyWPMwcB7mEe9qNA3V6AAYdszpEHth2hcWxy52WVWBb5iJNoZ8X1nbuXWTFRYXxxGPPXxbvShg?cluster=devnet) |
| pay R-1 → 공격자 계정 | 거절 `PayeeMismatch` | [`4NztxvSX…`](https://explorer.solana.com/tx/4NztxvSXSt8jDH8vqp5w2x7vkctAjexLADAmU87BLTHVuqchYiLTv5MF71YsbmNgwg14y5UjR7Lkfcfc1XvCKCnd?cluster=devnet) |
| propose_payee (송금 키 혼자) | 거절 `CreditorTwoSignersRequired` | [`5JbpGTrc…`](https://explorer.solana.com/tx/5JbpGTrcQFhHGSMH2JC9eeMmF4kKR1Rt9dMuZm1oyBNggwj1NUVrXf5ctj1tdQJuBwdM5GhJj24cX6gTajY7QRwM?cluster=devnet) |
| propose_statement v2 (송금 키) | 거절 `Unauthorized` | [`wCJN9h6Y…`](https://explorer.solana.com/tx/wCJN9h6YZXpAU3fCHK6T7Wowj68dPhtSJLMKraBZU3gZCv848XXJ5bAdM9HXxTRtkADAMiAUat2QZ6bGLd8aZAj?cluster=devnet) |
| create_instruction R-9 100 | 성공 | [`Bf85ePvu…`](https://explorer.solana.com/tx/Bf85ePvuRMV7AzHPa8kczRXxkz3eV2VTP9P85EU8WvjxdSyWrJcZUgkeXNKf6TxcokU8SG7yaRsfmV94SwgDpjS?cluster=devnet) |
| approve_instruction R-9 (송금 키) | 거절 `Unauthorized` | [`UaZ4JFbD…`](https://explorer.solana.com/tx/UaZ4JFbDHW3ceJCosZfJy2WwdyuLP4t7ZPzd8E7tpzYZAtSUaLRtwinmnqTdrz8cTTNAt4tswzNeKLVnN4fWYKK?cluster=devnet) |
| pay R-1 → A-1 | 성공 | [`5pMBsyMP…`](https://explorer.solana.com/tx/5pMBsyMPr6VxsTASBKaVyk9k3tRt2iYthKFcKFTCKKeffveavJmCvwgDw57TKDuq7mqhyeFxrLbXB4WuePmzgSsA?cluster=devnet) |
| pause (보관업자) | 성공 | [`52FaKHeT…`](https://explorer.solana.com/tx/52FaKHeTDtavAwwoQjWHsjL6yecwqvEjZVYhUhrTMBDpSoS6ogrFj2hAK8QuFk1tUJ7YDejThiKMuqvjszUWLWTf?cluster=devnet) |
| pay R-2 (정지 중) | 거절 `Paused` | [`4TfYP8xU…`](https://explorer.solana.com/tx/4TfYP8xUGHDp9JeKzT3zrd3sn8smtd3PZuYKhagxfSeRjNaHWf9CXVvxHyUFe8ysDQUcTaQCjE2TDP9jp5dzXBZb?cluster=devnet) |
| propose_rotation (B사 송금 키 → 새 키) | 성공 | [`3ikS2DDg…`](https://explorer.solana.com/tx/3ikS2DDgjGnUaajRXpL98YHZ8HmJwa6VWJEX7DdkQtEhceCn2uoij5ix9w8T86JuMmjxMETJhGRfZwiApiTue9JA?cluster=devnet) |
| confirm_rotation (대기 전) | 거절 `RotationWaiting` | [`4DWktUkb…`](https://explorer.solana.com/tx/4DWktUkbpJ8dnGyfVetsWB9121H6Kyp5x7XjJvUdzVDfNrfKno2KvmzWKFavdeC3YqCnbJYiJmmn9t33h5rS51UX?cluster=devnet) |
| open_settlement 2026-12 (B사 서명 키) | 성공 | [`4Zf79eYL…`](https://explorer.solana.com/tx/4Zf79eYLNeppGib4abkAu2Qz5CEWtRWZX2wJZTRyoa4dJrgA7BWQ1F9zsv8TEwEK4WptRpgyjYHQEnEnhYv6twUc?cluster=devnet) |
| propose_statement 12월 v1 → 공격자 계정 | 거절 `PayeeNotRegistered` | [`5eaka1Wb…`](https://explorer.solana.com/tx/5eaka1WbS8HdbCjQJW4dyg6UHnq31qU5VeFBdzCWEG9T9RmqnmyRPDLx8BcMh3ofz1jr53D3q7SS3eNBGjW8ids?cluster=devnet) |

## Squads v4 금고 연결

B사 법인 지갑을 Squads v4 2-of-3 멀티시그로 만들고, 그 금고 주소(`8kBeLuQj7e6zwpbxzPBwPBcQkoe5ixJ9gX8gLa8nnH7E`)를 거래 쌍(`5B4Xv8H2huXj8Mx5GTVjNNLpY99W3mwmJoF6hsJbzMqq`)의 채무자 권한자로 썼다. 거래 쌍 생성, 지급 금고 입금 0.1 USDC(기획안 숫자 100), 송금 키 교체 제안을 Squads 거래 생성, 제안, 승인 2건, 실행으로 처리했다. Squads 멤버 키 하나로 직접 보낸 키 교체는 거절된다. 교체 확정은 24시간 뒤 Squads로 실행하고 아래에 붙인다.

| 단계 | 결과 | 트랜잭션 |
|---|---|---|
| Squads 멀티시그 생성 (B사, 2-of-3) | 성공 | [`37hvVz3K…`](https://explorer.solana.com/tx/37hvVz3KyVDNfZYHNt3phUzxRZK8AfXcHa77vsHxpgWaESqfyyjg2A6axHgxgKkUN9Umy3YBvKzt59nM92rzPK3n?cluster=devnet) |
| B사 Squads 금고에 수수료용 SOL | 성공 | [`gHqbT1N2…`](https://explorer.solana.com/tx/gHqbT1N2aBmVESgv1KnyedKj9Duz2HXxMzCGa2ZfuG21otkwPwJ65UQgBGEnAJMJi6gTvB5U9a6DxjTTqgHYCKk?cluster=devnet) |
| B사 Squads 금고에 USDC | 성공 | [`42msY7Y8…`](https://explorer.solana.com/tx/42msY7Y8UTEUfG5VauGQ2PquFJ9UaB2uLN76Ks6q7H3exYCbtkbLtnicr4qM7Vedqm3Xmr2tQHvF5uPciyCYySVP?cluster=devnet) |
| Squads #1 거래 생성: create_pair | 성공 | [`4xHLWxKQ…`](https://explorer.solana.com/tx/4xHLWxKQWjUvwwydYhQvNrQaKkUfMjqhCD1fTjCP8jQxAu9VnnZNjX8DMFMwtQj9GhQFYrf18BD9RCAFTvPwfs42?cluster=devnet) |
| Squads #1 제안 | 성공 | [`2tg2mi3v…`](https://explorer.solana.com/tx/2tg2mi3vTyf2xmqyXwVTD5gv9d6wHPz9TYxbkdYhEDDXnRLm3F85AyMLKnmRcUqUjETezsopdYPMh6SEfv7Qv16o?cluster=devnet) |
| Squads #1 승인 1/2 | 성공 | [`571GZ5Pg…`](https://explorer.solana.com/tx/571GZ5PgBmddcadnxQhWyMHdjnd273satMn5MyjbT7k1P8iS66nLuFRvTpnSRDWp3PfJm2BfvpWRES9uK2YJDk2o?cluster=devnet) |
| Squads #1 승인 2/2 | 성공 | [`2mJHxRWx…`](https://explorer.solana.com/tx/2mJHxRWx2xzLuwjv1bqXkwDfKqV9CYoZJJnADyXxnqcmLDqhYCCYqAkU2u54ytKNR82LYxqdD7ZX1hYcV32meWB8?cluster=devnet) |
| Squads #1 실행: create_pair | 성공 | [`2uGSw4da…`](https://explorer.solana.com/tx/2uGSw4daoGrirGLnU3d9SghmtfX7sE8QL4JvnSnqHhosQUZm3e3ZayDYzXRyHmdC4WkeCKPbDot6Dtsv6Dk1juN8?cluster=devnet) |
| accept_pair (A사) | 성공 | [`5dJBAfLh…`](https://explorer.solana.com/tx/5dJBAfLhbhDZsvMRWNAiUVhRuHWs8VmirkPusBrdkDewNtUKsds7ceUYhHjW8xmDn3GgqmLdSjvSo7PfJJTCrcyR?cluster=devnet) |
| Squads #2 거래 생성: deposit 100 (Squads 금고 → 지급 금고) | 성공 | [`4rr2Mx7N…`](https://explorer.solana.com/tx/4rr2Mx7N892Bu8Jw683uMrFyss5aPj8ajH1WXcM94uKwUXtwz3hZQJiB9cNCgPFN3VvNcg4QU7nWP9NTGn5KSFpg?cluster=devnet) |
| Squads #2 제안 | 성공 | [`3x2GY84X…`](https://explorer.solana.com/tx/3x2GY84X8iX5yXBoqouNQVroQDoBG3EzxdohLmFk5ygYo8xfHGD23w48VXyDB1nDxHx49d8iEiQMdfsM2g8NH88E?cluster=devnet) |
| Squads #2 승인 1/2 | 성공 | [`526R15Nn…`](https://explorer.solana.com/tx/526R15NnGp3ZKq3HhfmuwazYwEjdJtcA64RC6GaiWfG21TsLhhzAPtqAVCFqLTwXiEvvJDtWFGV99RkznMXxCw5f?cluster=devnet) |
| Squads #2 승인 2/2 | 성공 | [`3RbTp7oZ…`](https://explorer.solana.com/tx/3RbTp7oZB5Vg9D4whr16LteReXEkig7VhyBjHiJAConRTwqKCTQ74D1CDicUTGbNat48mKoHHaLjEDBz47jEej27?cluster=devnet) |
| Squads #2 실행: deposit 100 (Squads 금고 → 지급 금고) | 성공 | [`4E4KKNng…`](https://explorer.solana.com/tx/4E4KKNngSPEoZ8RPyfxDu3TKH76ZNng4BjVM6Y2T1oppUQ237wSL5QG1E8ABrkcqBGGRSjJsrpy5Hbwg6Cb4KtLA?cluster=devnet) |
| Squads #3 거래 생성: propose_rotation (B사 송금 키 교체, 24시간 대기) | 성공 | [`3TNq6f24…`](https://explorer.solana.com/tx/3TNq6f24n7VgnM6dr7BKCAC2PdcEa8AwFUnTPKkgdF9eEWBUw8ozPPhyCGs2jTDo43Vd82YFTBpvhRFH5YUcyPQg?cluster=devnet) |
| Squads #3 제안 | 성공 | [`2crkkJK7…`](https://explorer.solana.com/tx/2crkkJK7KS5CABMbK3Nss1v7PNnCP2DRG6rubGt64sEHW5C92daAvmDqUGvL947xxE3epmj7DUDfgjTVfeEuUpoo?cluster=devnet) |
| Squads #3 승인 1/2 | 성공 | [`4qDAwu3E…`](https://explorer.solana.com/tx/4qDAwu3EADLpM7G6udoN3tTpVsJ4g368SQ91Brk8kamPj1nXD8RL2XuCsrVayi62crbC19od5nQrtQbxeJ23Zr3w?cluster=devnet) |
| Squads #3 승인 2/2 | 성공 | [`619j24qF…`](https://explorer.solana.com/tx/619j24qFuyDibkQiUE7ee2zc1MzpGGcXQ43VBaCwru5HpR4kGGtFVNH5gmt2ooAKgLmMQiYnT21gqgB2u27N8xDr?cluster=devnet) |
| Squads #3 실행: propose_rotation (B사 송금 키 교체, 24시간 대기) | 성공 | [`3grtXKzT…`](https://explorer.solana.com/tx/3grtXKzTwnMeWFP68zPcxHk4bjUM8dQBdqfCEzLV5UVamHihMyjJGyHHd22dbY1UNc7EW9eqiAxUdZN3JJfp7Gq?cluster=devnet) |
| propose_rotation을 Squads 멤버 키 하나로 직접 시도 | 거절 `NotOwnCompanyRole` | [`5s2ZCabs…`](https://explorer.solana.com/tx/5s2ZCabsFSdKmLnGjFo2A2r1qSEscp5jmMhPZcU5VnHDNyg2zhXEj7UqRUAHjFskbumoAtJwhK58sL4iBotkWWLK?cluster=devnet) |
