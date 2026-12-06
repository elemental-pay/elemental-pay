# syntax=docker/dockerfile:1
FROM node:24-bookworm-slim AS build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY --from=workspace /package.json /pnpm-lock.yaml /pnpm-workspace.yaml ./
COPY package.json ./packages/web/package.json
RUN npm install --global pnpm@11.25.0 && pnpm install --frozen-lockfile
COPY . ./packages/web/
RUN pnpm --filter @elemental-pay/web checkout:build && pnpm docs:build

FROM node:24-bookworm-slim
WORKDIR /app/packages/web
ENV NODE_ENV=production HOST=0.0.0.0 PORT=3000
COPY --from=build /app/packages/web/server ./server
COPY --from=build /app/packages/web/till ./till
COPY --from=build /app/packages/web/fixtures ./fixtures
COPY --from=build /app/packages/web/spec ./spec
COPY --from=build /app/packages/web/licenses ./licenses
COPY --from=build /app/packages/web/public ./public
COPY --from=build /app/packages/web/docs/out ./docs/out
RUN mkdir .local && chown node:node .local
USER node
EXPOSE 3000
CMD ["node", "server/server.mjs"]
