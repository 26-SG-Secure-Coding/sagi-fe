# ---- build ----
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
# .env/.env.* are excluded from the build context (.dockerignore), so VITE_GOOGLE_CLIENT_ID
# has to come in as a build arg instead — pass it via docker-compose's `build.args`.
ARG VITE_GOOGLE_CLIENT_ID
ENV VITE_GOOGLE_CLIENT_ID=$VITE_GOOGLE_CLIENT_ID
RUN npm run build

# ---- run ----
# nginx 가 정적 파일을 서빙하고 /api 를 backend 컨테이너로 프록시한다.
# (vite dev 프록시는 빌드 결과물에는 적용되지 않으므로 여기서 대신한다.)
FROM nginx:alpine
COPY --from=build /app/dist /usr/share/nginx/html
COPY nginx.conf /etc/nginx/conf.d/default.conf
EXPOSE 80
