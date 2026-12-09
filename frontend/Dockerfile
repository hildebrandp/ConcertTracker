FROM node:25.3-alpine AS build
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY . .

ARG VITE_API_BASE_URL=/api
ARG VITE_USE_MOCK=false
ENV VITE_API_BASE_URL=$VITE_API_BASE_URL
ENV VITE_USE_MOCK=$VITE_USE_MOCK

RUN npm run build

FROM nginx:1.28.1-alpine-slim
ENV TRUSTED_EDGE_PROXY_CIDR=192.0.2.255/32
ENV NGINX_ENVSUBST_FILTER=^TRUSTED_EDGE_PROXY_CIDR$
COPY --from=build /app/dist /usr/share/nginx/html
COPY nginx.conf /etc/nginx/templates/default.conf.template

EXPOSE 80
