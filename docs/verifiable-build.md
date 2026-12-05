# 재현 가능한 빌드

Anchor CLI 1.2.2와 Docker가 있는 환경에서 저장소 루트에서 실행한다. 스크립트는 HEAD에 커밋된 빌드 입력만 임시 디렉터리에 풀어 쓴다. 로컬 키와 작업 중인 파일은 빌드 입력에 포함하지 않는다. 임시 디렉터리에는 Rust 의존성을 컴파일할 공간이 필요하다.

```sh
bash scripts/verifiable-build.sh
```

프로그램 소스가 같은 `edca6d59fa12b0f23d97d91318e45b770f0d84bc`에서 다음 값을 얻었다.

| 항목 | 결과 |
|---|---|
| 이미지 | `quay.io/ottersec/anchor@sha256:890d130d703ae9fef27e14bd1e32c70368feb43287b6250da3f08c30e8ea3a0d` |
| 이미지의 Solana CLI | 4.1.2 |
| 이미지 기본 rustc | 1.99.1. 호스트 저장소의 Rust 고정값은 1.89.0이다. |
| 결과 파일 | `target/verifiable/third_ledger.so` |
| SHA-256 | `70d846a0ff23c7de324678028239264f007c0a3578079721ec0fb38ad6a2aa05` |
| 맥에서 빌드한 기존 devnet 배포본의 기록값 | `34568e4636a1583f6fdf752214dc6c0bb0628915d77984d0567062c62eed2d5f` |

첫 `anchor build --verifiable`은 컨테이너에서 위 해시의 바이너리를 만들었다. 이어지는 IDL 단계에서 LiteSVM 테스트가 기대한 `target/deploy/third_ledger.so` 경로가 없어 종료 코드 1을 냈다. 스크립트는 임시 디렉터리 안에 그 경로를 재현 빌드 바이너리로 연결한다. 고정 이미지로 다시 빌드해 같은 해시와 종료 코드 0을 확인했다. 이 환경에는 `solana-verify` 실행 파일이 없었다.

테스트 헬퍼를 분리한 뒤의 커밋 `5db3c6e`에서도 빈 빌드 디렉터리에서 스크립트를 다시 실행했다. SHA-256이 위 결과와 일치했다.

고정 이미지의 기본 rustc는 1.99.1이고 저장소의 `rust-toolchain.toml`은 1.89.0이다. 이 빌드에서 컨테이너 산출물과 체인 바이트를 직접 대조하지 않았다. `devnet.md`에서 체인 프로그램 dump를 배포 파일 길이로 잘라 대조한 SHA-256은 위 맥 빌드 기록값과 같다. 두 빌드의 해시 차이를 만든 원인은 확인하지 않았다. [기존 배포 기록](devnet.md)

## 새 배포를 검증할 때

기존 devnet 주소는 업그레이드 권한이 제거됐다. 예전 키 보유자도 같은 주소를 갱신할 수 없다. 새 주소를 쓰기로 하면 별도 배포 소스에서 프로그램 ID와 설정을 맞추고, 그 커밋에서 재현 빌드를 다시 한 뒤 새 해시를 기록한다. 아래는 권한자가 새 배포에서 실행할 명령의 형태다. 이번 작업에서 실행하지 않았다.

```sh
solana program deploy -u devnet --program-id "$NEW_PROGRAM_KEYPAIR" target/verifiable/third_ledger.so
solana-verify verify-from-repo -u devnet --program-id "$NEW_PROGRAM_ID" \
  --commit-hash "$DEPLOY_COMMIT" --library-name third_ledger \
  --base-image 'quay.io/ottersec/anchor@sha256:890d130d703ae9fef27e14bd1e32c70368feb43287b6250da3f08c30e8ea3a0d' \
  "$PUBLIC_REPOSITORY"
```

검증 시에는 같은 소스·이미지·빌드 인자를 사용해야 한다. 이 명령과 새 주소의 일치는 새 배포에서 확인할 사항이다. [기존 배포 기록](devnet.md), [Solana Verified Builds](https://github.com/solana-foundation/solana-verifiable-build)
