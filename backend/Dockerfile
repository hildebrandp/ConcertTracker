FROM node:25.3-alpine AS build
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY tsconfig.json ./
COPY src ./src

RUN npm run bundle:openapi && npm run tsc

FROM node:25.3-alpine
WORKDIR /app
ENV NODE_ENV=production

COPY package.json package-lock.json ./
RUN npm ci --omit=dev

COPY --from=build /app/dist ./dist
COPY database/concert_tracker.sql ./database/concert_tracker.sql

USER node
EXPOSE 4242
CMD ["node", "dist/index.js"]
