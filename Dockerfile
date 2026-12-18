FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --include=dev --ignore-scripts --no-audit --no-fund
COPY index.html vite.config.ts tsconfig.json ./
COPY public/ public/
COPY src/ src/
RUN npm run build

FROM node:24-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY package.json tsconfig.json server.ts openai.ts entitlements.ts stripePlans.ts ./
COPY src/services/ src/services/
COPY src/data/ src/data/
RUN mkdir -p /app/data && chown node:node /app/data
USER node
EXPOSE 10000
CMD ["node","--import","tsx","server.ts"]
