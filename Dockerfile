FROM node:24-bookworm-slim AS build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY package*.json ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN STANDALONE=1 npm run build

FROM node:24-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1
COPY --from=build /app/.next/standalone ./
COPY --from=build /app/.next/static ./.next/static
COPY --from=build /app/public ./public
RUN mkdir -p data .next/cache && chown node:node data .next/cache
USER node
ENV HOSTNAME=0.0.0.0
HEALTHCHECK --interval=10s --timeout=4s CMD node -e "fetch('http://127.0.0.1:3000/api/health').then(r=>process.exit(+!r.ok))"
CMD ["node","server.js"]
