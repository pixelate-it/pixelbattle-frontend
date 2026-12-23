FROM node:26-bookworm-slim AS build
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN npm install -g "$(node -p 'require("./package.json").packageManager')" @bufbuild/buf@1.75.0 \
    && pnpm install --frozen-lockfile
COPY . .
RUN pnpm proto:generate

ARG VITE_BACKEND
ARG VITE_SOCKET
ARG VITE_HELP_URL
ARG VITE_SOURCE_URL
RUN pnpm build

FROM nginx:alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
