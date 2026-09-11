FROM node:22-alpine

ENV NODE_ENV=production
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts && npm cache clean --force

COPY --chown=node:node src ./src
COPY --chown=node:node db ./db
COPY --chown=node:node data ./data

USER node
EXPOSE 3001

CMD ["node", "src/server.js"]
