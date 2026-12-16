FROM node:20-slim AS deps
RUN apt-get update -y && apt-get install -y --no-install-recommends openssl ca-certificates && apt-get clean
# Trust the Cloudflare CA (TLS inspection on the build network), otherwise prisma generate
# fails downloading its engine. Node ignores the system store, so point it at the CA too.
COPY certs/Cloudflare_CA.crt /usr/local/share/ca-certificates/Cloudflare_CA.crt
RUN update-ca-certificates
ENV NODE_EXTRA_CA_CERTS=/usr/local/share/ca-certificates/Cloudflare_CA.crt
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

FROM deps AS build
COPY tsconfig.json tsconfig.build.json ./
COPY prisma ./prisma
COPY src ./src
RUN npx prisma generate && npm run build

FROM node:20-slim AS runtime
RUN apt-get update -y && apt-get install -y --no-install-recommends openssl && apt-get clean
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY --from=build /app/prisma ./prisma
COPY package.json docker-entrypoint.sh ./
USER node
CMD ["./docker-entrypoint.sh"]
