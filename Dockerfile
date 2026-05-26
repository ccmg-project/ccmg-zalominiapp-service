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

# Cài đặt Chromium và các thư viện cần thiết để chạy Puppeteer trên hệ điều hành Alpine
RUN apk update && apk add --no-cache \
    chromium \
    nss \
    freetype \
    harfbuzz \
    ca-certificates \
    ttf-freefont

# Cấu hình biến môi trường để Puppeteer sử dụng chính xác trình duyệt của hệ thống Alpine
ENV PUPPETEER_EXECUTABLE_PATH=/usr/bin/chromium-browser

# Chỉ copy những thứ cần thiết từ giai đoạn builder
COPY --from=builder /app/package*.json ./
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/dist ./dist

EXPOSE 8001

# Chạy file main.js từ thư mục dist đã copy sang
CMD ["node", "dist/src/main.js"]