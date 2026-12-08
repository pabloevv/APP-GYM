FROM node:22-alpine AS build

WORKDIR /app/APP-GYM-FE

COPY APP-GYM-FE/package.json APP-GYM-FE/package-lock.json ./
RUN npm ci --ignore-scripts

COPY APP-GYM-FE .
COPY shared /app/shared

ARG VITE_API_URL=/api/v1
ENV VITE_API_URL=${VITE_API_URL}
RUN npm run build

FROM nginx:1.27-alpine

COPY APP-GYM-FE/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/APP-GYM-FE/dist /usr/share/nginx/html

EXPOSE 80

CMD ["nginx", "-g", "daemon off;"]
