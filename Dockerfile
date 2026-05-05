# stage 1: Build
FROM node:20-alpine AS builder

WORKDIR /app

COPY package*.json ./
RUN npm install

COPY . .
RUN npm run build

# stage 2: Production
FROM node:20-alpine

WORKDIR /app

# Chỉ copy những thứ cần thiết từ giai đoạn builder
COPY --from=builder /app/package*.json ./
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/dist ./dist

EXPOSE 8001

# Chạy file main.js từ thư mục dist đã copy sang
CMD ["node", "dist/src/main.js"]