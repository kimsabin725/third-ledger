# 감시자

감시자는 출금 권한을 갖지 않는다. 규칙이 정지를 요구하면 AI가 이를 취소할 수 없다. 실행기는 정지, 수취 변경 취소, 키 교체 취소만 만든다.

## 보관업자 권한

보관업자 키는 `pause`, 다른 서명자가 건 정지의 `extend_pause`, `cancel_payee`, 양측의 `cancel_rotation`, `record_unidentified`에 서명할 수 있다. `resume(NoKeyLeaked)`에서는 양사와 함께 서명한다. `pay`, `return_unidentified`, `withdraw_excess`에는 다른 역할이 필요하다. 현재 역할 열거형에 보관업자가 없어 이 키를 교체할 수 없다. 상시 서버의 키가 유출되면 정지와 취소로 운영을 막을 수 있다. 다음 배포에는 양사가 교체할 수 있는 정지 전용 역할을 제안한다. [명령과 계정 제약](../programs/third_ledger/src/instructions.rs), [역할 정의](../programs/third_ledger/src/state.rs)

## 판단

| 규칙 | 조건 | 처리 |
|---|---|---|
| R1 | 10분 안에 역할 없음·과거 역할 키의 거절이 서로 다른 거래 3건 이상 | 정지 |
| R2 | 수취 주소 불일치 또는 미등록 오류 | 정지 |
| R3 | 수취 계정 변경 제안 | 알림과 모델 검토. 같은 쌍의 R1과 R2가 모두 있을 때만 모델의 수취 변경 취소를 허용한다. |
| R4 | 키 교체 제안 | 알림과 모델 검토 |
| R5 | SPL Token 직접 입금 | 알림 |
| R6 | 서울 업무 시간 09–18시 밖에 현재 지급 가능액의 80% 이상 지시 | 모델 검토 |

수치는 `watcher/policy.json`에 있다. 보관업자가 건 정지는 72시간이다. 같은 키는 열린 사건에서 연속 재정지·연장을 할 수 없다. 다른 서명자가 연장할 수 있다. 오경보 해제는 양사와 보관업자의 서명이 필요하다. 정지 직전 7일 서명은 해제 때까지 의심 대상으로 남는다. 같은 쪽에서 여러 번 유출이 발생한 경우 저장 구간의 동작은 [위협 모델](threat-model.md)에 있다.

## 모델과 실행

`OPENROUTER_API_KEY`가 없으면 결정적 규칙만 사용한다. 주모델 기본값은 `openai/gpt-6-luna`, 예비 모델은 `anthropic/claude-haiku-5.5`다. `WATCHER_MODEL`과 `WATCHER_FALLBACK_MODEL`로 바꿀 수 있다. 타임아웃·HTTP 오류·잘못된 JSON이나 스키마 오류가 나면 예비 모델을 한 번 시도하고, 끝까지 실패하면 알림으로 남긴다. 설정한 모델 ID의 실제 제공 여부는 호출로 확인하지 않았다.

구조화된 이벤트만 `data`로 전달한다. 요청 번호·노트 문자열은 길이를 제한한다. 두 필드가 모두 필수인 strict JSON Schema를 보낸 뒤 응답도 직접 검사한다. `provider.require_parameters`를 켜고 `provider.only`로 OpenAI, Azure, Vertex, Bedrock, Anthropic만 허용한다. 로그에는 요청 본문과 응답이 들어간다. 인증 헤더는 기록하지 않는다. [OpenRouter 제공처 설정](https://openrouter.ai/docs/guides/routing/provider-selection)

```sh
RPC_URL=http://127.0.0.1:18999 PAIRS='<거래 쌍 주소>' WATCHER_KEY='/저장소밖/보관업자.json' node watcher/run.mjs
```

같은 거래 쌍에는 감시자 한 인스턴스를 실행한다. 로그는 `watcher/log/<genesis>.jsonl`에 쌓인다. 관리자 콘솔은 선택한 체인과 거래 쌍의 최근 알림만 보여 준다. 최상위 장부 명령과 성공한 거래의 내부 CPI를 읽는다. 실패한 Squads 내부 호출의 세부 오류는 따로 복원하지 않는다. R6의 분모와 역할은 조회 시점 계정 상태다. 감시를 시작하기 전에 교체된 키는 과거 역할로 식별할 수 없다. RPC 이력에서 관측되지 않은 거절도 보이지 않는다.

## 로컬 결과

[관리자 콘솔의 로컬 검증](admin-console.md) 환경에서 `node scripts/watcher-demo.mjs`를 실행한다. 기본은 목 모드다. 장면 1 전체에서 정지는 0회였다. 별도 거래 쌍에서 정상 송금 키로 잘못된 수취 계정을 선택한 지급이 거절됐다. 거절을 확인하고 감시자를 호출한 뒤 정지를 확인하기까지 마지막 실행에서 400ms였다. 다음 정상 목적지 지급은 `Paused`로 거절됐다. 키 교체 제안은 목 모델이 검토했다. 폴링 대기까지 포함한 서비스 지연 보장은 아니다.

실제 호출은 키를 환경 변수로 설정한 뒤 `node scripts/watcher-demo.mjs --live`로 실행한다. 이번 실행 환경에는 키가 없어 목 모드만 확인했다. devnet 시연 때는 자기 키로 새 거래 쌍을 만들고 Circle Faucet에서 devnet USDC를 받는다. 팀원이 기록한 쌍은 사용하지 않는다. 시연 결과는 별도 `docs/devnet-watcher.md`에 기록한다. 이번 작업에서는 devnet 거래를 보내지 않았다.
