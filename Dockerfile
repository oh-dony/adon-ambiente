# Ambiente de desenvolvimento: Node + pnpm + CLI do webOS (ares-*)
FROM node:22-bookworm-slim

RUN apt-get update && apt-get install -y --no-install-recommends libatomic1 && rm -rf /var/lib/apt/lists/* \
  && npm install -g @webos-tools/cli@3.2.6 pnpm@10 && npm cache clean --force \
  && mkdir -p /app/node_modules && chown -R node:node /app

USER node
WORKDIR /app
