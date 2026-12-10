# Small production image: no build step, so only runtime files are copied in.
FROM node:20-alpine

ENV NODE_ENV=production
WORKDIR /app

# dependencies first, so a code change does not reinstall them
COPY package*.json ./
RUN npm ci --omit=dev && npm cache clean --force

COPY . .

# the container runs as the unprivileged user that node:alpine already provides
RUN mkdir -p public/uploads && chown -R node:node /app
USER node

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/api/v1/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "server.js"]
