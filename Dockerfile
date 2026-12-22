# 1) Compila el frontend (React + Vite). Nada de esta etapa llega a la imagen final salvo dist/.
FROM node:26-alpine AS web
WORKDIR /app
ENV STORYBOOK_DISABLE_TELEMETRY=1 PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1
COPY package.json package-lock.json ./
RUN npm ci
COPY vite.config.ts tsconfig.json ./
COPY web ./web
# la portada enseña capturas reales de la app
COPY docs/screenshots ./docs/screenshots
RUN npm run build

# 2) Servidor: solo las dependencias de producción
FROM node:26-alpine
ENV NODE_ENV=production
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY src ./src
COPY --from=web /app/dist ./dist
RUN mkdir -p /app/data && chown node:node /app/data
USER node
EXPOSE 3000
CMD ["node", "src/server.js"]
