# Build stage
FROM node:22-alpine AS builder

WORKDIR /app

# Copy package files
COPY package*.json ./

# Install all dependencies (including devDependencies needed for build)
RUN npm ci

# Copy source
COPY . .

# Build Next.js
RUN npm run build

# Production stage
FROM node:22-alpine

# Install Python and yt-dlp
RUN apk add --no-cache python3 py3-pip py3-virtualenv && \
    python3 -m venv /opt/venv && \
    . /opt/venv/bin/activate && \
    pip install yt-dlp --no-cache-dir && \
    ln -s /opt/venv/bin/python /usr/local/bin/python && \
    ln -s /opt/venv/bin/yt-dlp /usr/local/bin/yt-dlp

# Create music directory
RUN mkdir -p /app/data/audio

WORKDIR /app

# Copy built artifacts
COPY --from=builder /app/.next ./.next
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/public ./public
COPY --from=builder /app/package*.json ./

# Expose port
EXPOSE 3000

# Start Next.js
CMD ["npm", "start"]