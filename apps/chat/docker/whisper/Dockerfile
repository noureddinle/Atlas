# syntax=docker/dockerfile:1

FROM vllm/vllm-openai:v0.26.0@sha256:ffb2d59b1c059a5bd8d781320c9f5189de8293693b7d95da54befddaa54abf52

RUN uv pip install --system --no-cache "vllm[audio]==0.26.0"

ENV PORT=8000 \
    HF_HOME=/models/huggingface \
    VLLM_CACHE_ROOT=/models/vllm \
    VLLM_NO_USAGE_STATS=1

RUN groupadd --gid 10001 model \
    && useradd --uid 10001 --gid model --create-home model \
    && mkdir -p /models/huggingface /models/vllm \
    && chown -R model:model /models

COPY config.yaml /etc/vllm/config.yaml
COPY --chmod=0555 entrypoint.sh /usr/local/bin/serve-whisper

USER 10001:10001

EXPOSE 8000

ENTRYPOINT ["/usr/local/bin/serve-whisper"]