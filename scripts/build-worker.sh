#!/usr/bin/env bash
# Rebuilds the committed crates/worker/build, which production deploys
# (wrangler.toml [build]). CI's "worker build" job runs this and fails when the
# result differs from what is committed. Needs worker-build 0.8.7:
#   cargo install worker-build --version 0.8.7 --locked
#
# Panic locations in dependency crates embed their source path under
# CARGO_HOME (/root/.cargo here, /home/runner/.cargo on CI), so the wasm would
# differ by machine. Remapping CARGO_HOME to a fixed prefix makes the build
# byte for byte the same wherever it runs.
set -euo pipefail
# Remap both the path as given and its resolved form, in case it is a symlink.
cargo_home="${CARGO_HOME:-$HOME/.cargo}"
real_home="$(cd "$cargo_home" && pwd -P)"
remap="--remap-path-prefix=${cargo_home}=/cargo"
if [ "$real_home" != "$cargo_home" ]; then
  remap="$remap --remap-path-prefix=${real_home}=/cargo"
fi
export RUSTFLAGS="${remap}${RUSTFLAGS:+ $RUSTFLAGS}"
cd "$(dirname "$0")/../crates/worker"
worker-build --release
