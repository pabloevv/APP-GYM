FROM node:22-alpine

ENV NODE_ENV=production
WORKDIR /app/APP-GYM-BE

COPY APP-GYM-BE/package.json APP-GYM-BE/package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts && npm cache clean --force

COPY --chown=node:node APP-GYM-BE/src ./src
COPY --chown=node:node APP-GYM-BE/db ./db
COPY --chown=node:node APP-GYM-BE/data/default-plan.json ./data/default-plan.json
COPY --chown=node:node APP-GYM-BE/data/nutrition ./data/nutrition
COPY --chown=node:node shared /app/shared

USER node
EXPOSE 3001

CMD ["node", "src/server.js"]
