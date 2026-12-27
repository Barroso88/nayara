FROM node:24-bookworm-slim AS build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build && npm prune --omit=dev && rm -rf .next/cache

FROM node:24-bookworm-slim
WORKDIR /app
# Links the package on ghcr.io to the repository, which is what lets the workflow publish it.
LABEL org.opencontainers.image.source="https://github.com/Barroso88/nayara"
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 TZ=Europe/Lisbon PUID=99 PGID=100
# src, scripts and tsconfig are needed by the command line tools (password reset, restore).
COPY --from=build /app/package.json /app/tsconfig.json /app/next.config.ts ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/.next ./.next
COPY --from=build /app/drizzle ./drizzle
COPY --from=build /app/scripts ./scripts
COPY --from=build /app/src ./src
COPY --from=build /app/public ./public
COPY docker-entrypoint.sh /usr/local/bin/
VOLUME /app/data
EXPOSE 3000
HEALTHCHECK --interval=60s --timeout=5s --start-period=60s \
  CMD node -e "fetch('http://127.0.0.1:3000/login').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
ENTRYPOINT ["sh", "/usr/local/bin/docker-entrypoint.sh"]
CMD ["node_modules/.bin/next", "start", "-H", "0.0.0.0", "-p", "3000"]
