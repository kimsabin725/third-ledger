# Devnet 감시자 시연 기록

2026년 12월 4일 19시 31분 05초(한국 시각)에 새 거래 쌍을 만들었다. 채무자의 생성과 채권자의 수락을 한 거래에 담았다. 슬롯 529354480에서 거래가 확정됐다. 수수료는 10,000 lamports였다. 확정 뒤 거래 쌍의 `active` 값과 등록 수취 계정을 조회했다. [거래 기록](https://explorer.solana.com/tx/2hkjCbUzHY5kzHjJfrF5v8HPigrQepn5PFDn6iHMq4kwrcQSX2qbPJKLXy3wxxdm6AHouCxMrnYC9RB17vnVWbRo?cluster=devnet)

관리자 콘솔에서 조회할 거래 쌍 주소는 `DNcsTXfLsoHBHnTS2EE52U47XStosqK8AwKWxjyxvyYD`다. 이번 거래에서는 수취 계정을 등록하고 빈 금고를 열었다. USDC 지급, 감시자 정지, 실제 모델 판단은 이번 거래의 검증 범위 밖이다. [거래 쌍 계정](https://explorer.solana.com/address/DNcsTXfLsoHBHnTS2EE52U47XStosqK8AwKWxjyxvyYD?cluster=devnet)

## 송금 키 교체 제안과 감시자 판단

로컬 거래 쌍에서 채무자가 송금 키 교체를 제안했다. 감시자가 R4를 감지하고 `openai/gpt-6-luna`가 `none`을 반환했다. 관리자 알림의 거래 서명이 제안 서명과 일치했다.

devnet에서도 같은 순서를 실행했다. 2026년 12월 4일 19시 40분(한국 시각)에 감시자 알림을 확인했다. 같은 모델이 `none`을 반환했다. 보관업자가 제안을 취소한 뒤 대기 중인 교체가 없고 기존 송금 키가 유지된 것을 확인했다. [교체 제안](https://explorer.solana.com/tx/44NZR7gskPRCGyfSHDYYUbqBRemynxP3KfJu4w9RTyG5DYPb5ujajesvt1G4p9RGXJh8scaPWLf2XAi5izXh6VBE?cluster=devnet) · [제안 취소](https://explorer.solana.com/tx/wCUsdw6jX9NYKmgKGdD9P4FHjhb5Df4yxnSgRBGdZPSk8hXqRKjkKvwVNEcU5H1EsCaz42Y9fMDYiKEqakqyF1v?cluster=devnet)

![시연 거래 쌍의 관리자 화면](devnet-watcher-alert.png)

## 테스트 USDC 지급

Circle에서 받은 devnet USDC 20개 중 1개를 사용했다. 202612 정산 건에 명세 v1과 지급 지시 `PAY-DEMO-1204`를 등록했다.

| 순서 | 확정된 거래 |
|---|---|
| 1 | [1 USDC 금고 입금, 노트 등록, 정산 개설](https://explorer.solana.com/tx/3T9aYNg5DYBvGkASFfPTfrjmd5uuv15h2EtHFKg74bV27paJ9DkkejaDztXnapBhMpaTbmwbBUfzdmSB8nBAW38F?cluster=devnet) |
| 2 | [명세 제안과 양사 서명](https://explorer.solana.com/tx/3axwGvZSz4osnBAkff2jbWTPe4rEJcEmYv5YARBYkmLAPGoQNerAf2r9qLDcD53MjZ8RQUPbcGMLsXFkFx6kXgQV?cluster=devnet) |
| 3 | [지급 지시 생성과 승인](https://explorer.solana.com/tx/GjJT8Qjb5uWhXt8uTduToNJC5R1vUQXSX1rodcAfXkftQwgHbkXgHHqSHt1K3zU7e2Xd6d2oqPY42Ydw32V8c1g?cluster=devnet) |
| 4 | [등록 수취 계정에 1 USDC 지급](https://explorer.solana.com/tx/5QfAYGWZMCM2GBi2duQAaweVMnp8icstNNM7UxuNYP9E6RGoRP3NY74npaJw8Kt5PaxCCHp9VapNNMhJ2qnQDbdh?cluster=devnet) |

지급 뒤 확정 상태에서 채무자 토큰 계정 19 USDC, 금고 0 USDC, 채권자 토큰 계정 1 USDC를 확인했다. 장부의 기지급액도 1 USDC였다. 수취 계정은 `D1mwFyqCLG7d7oQ3WAbZKVbL6QRe384cwmjrVcNe6EZU`다.

![시연 정산 건의 지급 장부](devnet-watcher-payment.png)
