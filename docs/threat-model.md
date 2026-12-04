# 미식별 입금의 반환 주소

기획안은 미식별 입금을 실제 입금 트랜잭션의 원래 토큰 계정으로 반환한다고 적는다. 프로그램이 직접 확인하는 범위는 입금 기록에 기재한 주소까지다. 출처를 잘못 기록한 경우에도 반환에는 양사 서명이 필요하다. 보관업자 한 명이 단독으로 반환할 수는 없다.

| 단계 | 프로그램이 확인하는 내용 | 따로 대조할 내용 |
| --- | --- | --- |
| 입금 기록 | `handle_record_unidentified`는 미기록 잔액과 기록 금액을 비교한다. 채무자 명세 서명자 또는 보관업자가 제시한 `source`와 `evidence`를 저장한다. | 실제 입금의 출발 토큰 계정, 금액, 거래 증빙이 서로 일치하는지 확인한다. |
| 반환 | `handle_return_unidentified`는 양사 서명, 정지 여부, 반환 이력, 기록 주소와 목적지의 일치를 확인한다. 주소가 다르면 `UnidentifiedSourceMismatch`로 거절한다. | 양사 서명자가 반환 전에 원거래를 확인한다. |

불변식 9 테스트는 실제 출처를 기록한 정상 반환을 확인한다. 이때 테스트가 제출하는 증빙 값은 고정된 값이다. T26은 올바른 출처를 기록한 뒤 반환 목적지를 바꾼 경우를 확인한다. 두 테스트가 확인하는 범위에는 입금 트랜잭션에서 출처를 독립적으로 알아내는 과정이 없다.

P1에서 ‘원래 출처’를 실제 입금의 출발 계정으로 정의하면 프로그램만으로 보장할 수 없다. 사빈님과 양사가 출처 대조를 운영 절차로 맡을지, 다음 배포의 온체인 요구 사항으로 둘지 정해야 한다.

로컬에서는 다음 명령으로 불변식 9의 정상 반환과 T26의 반환 주소 검사를 각각 확인한다.

```sh
anchor build
cargo test --test ledger inv09_unidentified_deposit_kept_apart_and_returned_to_source -- --exact
cargo test --test ledger t26_unidentified_refund_to_other_address_rejected -- --exact
```

근거는 [입금 기록과 반환 처리](../programs/third_ledger/src/instructions.rs), [불변식 9와 T26 테스트](../programs/third_ledger/tests/ledger.rs), [기획안의 미식별 입금 반환 조건](기획안.md)에 있다.
