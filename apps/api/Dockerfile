# Build stage
FROM registry.cn-hangzhou.aliyuncs.com/xy-zy/node:20.19.1-alpine3.20 AS builder
WORKDIR /app

# Install pnpm globally and configure registry
RUN npm install -g pnpm

# Configure npm and pnpm registry for faster downloads
RUN npm config set registry https://registry.npmmirror.com/ && \
    pnpm config set registry https://registry.npmmirror.com/ && \
    pnpm config set fetch-timeout 300000 && \
    pnpm config set fetch-retries 5 && \
    pnpm config set fetch-retry-mintimeout 20000 && \
    pnpm config set fetch-retry-maxtimeout 120000

# Set environment variables to skip gyp-related installations
ENV npm_config_gyp_ignore=true
ENV CYPRESS_INSTALL_BINARY=0

# Copy all necessary files in one layer
COPY pnpm-workspace.yaml pnpm-lock.yaml package.json turbo.json ./
COPY apps/api/package.json ./apps/api/
COPY apps/api/prisma ./apps/api/prisma
COPY packages/ ./packages/

# Install dependencies with workspace support and enhanced network settings
RUN pnpm install --ignore-scripts --fetch-timeout=300000 --fetch-retries=5 --fetch-retry-mintimeout=20000 --fetch-retry-maxtimeout=120000

# Copy remaining source code
COPY . .

# Build packages in correct order
RUN pnpm build:api

# # Clean up development dependencies
# RUN rm -rf node_modules
# RUN pnpm install --prod --frozen-lockfile --ignore-scripts

# wkhtmltopdf stage
FROM registry.cn-hangzhou.aliyuncs.com/xy-zy/alpine-wkhtmltopdf:3.20.3-0.12.6-small AS wkhtmltopdf

# Production stage
FROM registry.cn-hangzhou.aliyuncs.com/xy-zy/node:20.19.1-alpine3.20 AS production
WORKDIR /app

# Install system dependencies in a single layer
# Use Alibaba Cloud mirror for faster downloads in China
RUN sed -i 's/dl-cdn.alpinelinux.org/mirrors.aliyun.com/g' /etc/apk/repositories && \
    apk add --no-cache \
    curl \
    gcompat \
    libstdc++ \
    libx11 \
    libxrender \
    libxext \
    libssl3 \
    ca-certificates \
    fontconfig \
    freetype \
    font-terminus \
    font-inconsolata \
    font-dejavu \
    font-noto \
    font-noto-cjk \
    font-awesome \
    font-noto-extra \
    && fc-cache -f

# Copy wkhtmltopdf
COPY --from=wkhtmltopdf /bin/wkhtmltopdf /bin/wkhtmltopdf

# Copy pandoc installation package
COPY pandoc-3.6.3-linux-amd64.tar.gz /tmp/

# Install pandoc from local package
RUN tar xvzf /tmp/pandoc-3.6.3-linux-amd64.tar.gz --strip-components 1 -C /usr/local/ \
    && rm /tmp/pandoc-3.6.3-linux-amd64.tar.gz \
    # Verify pandoc installation
    && pandoc --version

# Copy only necessary files from builder
COPY --from=builder /app/apps/api/dist ./apps/api/dist
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/apps/api/prisma ./apps/api/prisma
COPY --from=builder /app/apps/api/node_modules ./apps/api/node_modules
COPY --from=builder /app/packages/ ./packages/

# Set environment variables
ENV NODE_ENV=production

EXPOSE 3000
CMD ["node", "apps/api/dist/main.js"]