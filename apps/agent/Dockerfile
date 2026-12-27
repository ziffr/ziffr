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
# The folder layout of the repository is kept (/repo/apps/agent): pnpm's links in apps/agent/node_modules point at ../../../../node_modules/.pnpm.
WORKDIR /repo/apps/agent
ENV NODE_ENV=production NODE_OPTIONS=--max-old-space-size=160
COPY --from=build /repo/apps/agent/package.json ./
COPY --from=build /repo/apps/agent/src ./src
COPY --from=build /repo/apps/agent/scripts ./scripts
COPY --from=build /repo/apps/agent/build ./build
COPY --from=build /repo/apps/agent/content ./content
# The mail layout (src/mail-layout.ts) takes its colours and the wordmark from these two files of other packages; their
# package.json files say they are ES modules.
COPY --from=build /repo/packages/design-tokens/package.json /repo/packages/design-tokens/
COPY --from=build /repo/packages/design-tokens/generated/email.ts /repo/packages/design-tokens/generated/
COPY --from=build /repo/packages/core/package.json /repo/packages/core/
COPY --from=build /repo/packages/core/src/email-wordmark.generated.ts /repo/packages/core/src/
COPY --from=build /repo/apps/agent/node_modules ./node_modules
COPY --from=build /repo/node_modules/.pnpm /repo/node_modules/.pnpm
# The named volume at /data takes its owner from this folder; without it the volume is root's and SQLite cannot open the database as `node`.
RUN mkdir -p /data && chown node:node /data
USER node
# Nothing is published on the host (compose.snippet.yml): the proxy reaches the service over a private Docker network.
EXPOSE 8787
# Asks the address the service itself listens on: HOST (0.0.0.0 inside the container, so 127.0.0.1 works) and PORT.
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s CMD node -e "const h=process.env.HOST,a=!h||h==='0.0.0.0'?'127.0.0.1':h;fetch('http://'+(a.includes(':')?'['+a+']':a)+':'+(process.env.PORT||8787)+'/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "--experimental-strip-types", "src/server.ts"]
