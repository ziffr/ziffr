# The Sales Agent image (spec 0099). Build from the repository root so the docs are in the context:
#   docker build -f apps/agent/Dockerfile -t ziffr-agent .
# Memory limit is set where it runs (see compose.snippet.yml), not here.
FROM node:22-slim AS build
WORKDIR /repo
RUN corepack enable
COPY . .
RUN pnpm install --filter @ziffr/agent... --frozen-lockfile \
 && pnpm --filter @ziffr/agent run build:digest

FROM node:22-slim
WORKDIR /app
ENV NODE_ENV=production NODE_OPTIONS=--max-old-space-size=160
COPY --from=build /repo/apps/agent/package.json ./
COPY --from=build /repo/apps/agent/src ./src
COPY --from=build /repo/apps/agent/scripts ./scripts
COPY --from=build /repo/apps/agent/build ./build
COPY --from=build /repo/apps/agent/content ./content
COPY --from=build /repo/apps/agent/node_modules ./node_modules
COPY --from=build /repo/node_modules/.pnpm ./node_modules/.pnpm
USER node
EXPOSE 8787
HEALTHCHECK CMD node -e "fetch('http://127.0.0.1:8787/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "--experimental-strip-types", "src/server.ts"]
