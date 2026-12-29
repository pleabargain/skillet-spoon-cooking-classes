#!/bin/sh
# Build the Blood engine to WebAssembly and place it in the site folder.
# Needs Blood 0.0.26+ (https://github.com/anomalyco/blood), Clang 18+ and wasm-ld.
set -eu
cd "$(dirname "$0")/.."
blood test
blood check
blood lint
blood build cookcalc --emit cdylib --target wasm32-unknown-unknown -o site/blood.wasm
echo "built site/blood.wasm"
