#!/bin/sh
set -eu

exec vllm serve \
    --config /etc/vllm/config.yaml \
    --port "${PORT:-8000}" \
    "$@"