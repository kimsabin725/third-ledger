#!/usr/bin/env bash
set -euo pipefail

root=$(git rev-parse --show-toplevel)
image='quay.io/ottersec/anchor@sha256:890d130d703ae9fef27e14bd1e32c70368feb43287b6250da3f08c30e8ea3a0d'
stage=$(mktemp -d)
trap 'rm -rf -- "$stage"' EXIT
git -C "$root" archive HEAD Anchor.toml Cargo.toml Cargo.lock rust-toolchain.toml programs | tar -x -C "$stage"
cd "$stage"
# Anchor 1.2.2의 IDL 단계가 컴파일하는 LiteSVM 테스트는 이 경로를 참조한다.
mkdir -p target/deploy
ln -s ../verifiable/third_ledger.so target/deploy/third_ledger.so
anchor build --verifiable --docker-image "$image" --no-idl
mkdir -p "$root/target/verifiable"
install -m 644 target/verifiable/third_ledger.so "$root/target/verifiable/third_ledger.so"
sha256sum "$root/target/verifiable/third_ledger.so"
