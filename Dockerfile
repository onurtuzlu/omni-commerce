# syntax=docker/dockerfile:1
# ============================================================
# Omni Commerce - tum mikroservisler icin ortak cok asamali imaj.
# APP_NAME build arg'i ile hangi servisin derlenecegi secilir:
#   docker build --build-arg APP_NAME=api-gateway .
# ============================================================

# ----------------------- Builder asamasi --------------------
FROM node:18-alpine AS builder
# bcrypt native modulu icin derleme araclari
RUN apk add --no-cache python3 make g++
WORKDIR /app

COPY package*.json tsconfig*.json nest-cli.json ./
RUN npm install

COPY apps ./apps
COPY libs ./libs

ARG APP_NAME
RUN npx nest build ${APP_NAME}
# Calisma zamani icin sadece production bagimliliklarini birak
RUN npm prune --omit=dev

# ----------------------- Runtime asamasi --------------------
FROM node:18-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production
ARG APP_NAME
ENV APP_NAME=${APP_NAME}

COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/package.json ./package.json

# Gercek portlar compose/k8s tarafindan belirlenir
EXPOSE 3000
CMD ["sh", "-c", "node dist/apps/${APP_NAME}/main"]
