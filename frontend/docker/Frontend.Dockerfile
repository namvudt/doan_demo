FROM node:24-bookworm-slim AS build
WORKDIR /web
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
ENV VITE_FRONTEND_MODE=api VITE_API_BASE_URL=/api/v1 VITE_ALLOW_LIVE_MODEL_CALLS=true
RUN npm run build

FROM nginx:stable-alpine
COPY docker/frontend.nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /web/dist/ /usr/share/nginx/html/
EXPOSE 8080
