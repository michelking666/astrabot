FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts --no-audit --no-fund
COPY client client
COPY build.mjs .
RUN npm run build && npm prune --omit=dev --ignore-scripts --no-audit --no-fund

FROM node:24-bookworm-slim
WORKDIR /app
COPY --from=build /app/node_modules node_modules
COPY --from=build /app/dist dist
COPY package.json LICENSE NOTICE ./
COPY server server
COPY client/index.html client/markdown.ts client/
RUN mkdir -p /data && chown node:node /data
USER node
ENV ASTRABOT_HOST=0.0.0.0 ASTRABOT_PORT=3080 ASTRABOT_STATE_DIR=/data
EXPOSE 3080
CMD ["node", "server/server.mjs"]
