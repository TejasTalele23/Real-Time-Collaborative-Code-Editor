FROM node:22-bookworm-slim

WORKDIR /app

COPY package*.json ./
RUN npm ci --omit=dev

COPY . .

# Persist LevelDB CRDT state and room metadata across container restarts
VOLUME ["/app/yjs-storage"]

ENV NODE_ENV=production
ENV PORT=1234

EXPOSE 1234

CMD ["node", "server.mjs"]