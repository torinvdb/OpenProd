# Builds the studio and serves it with the OpenProd CLI (no runtime dependencies).
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts
COPY . .
RUN npm run build

FROM node:22-alpine
WORKDIR /app
COPY --from=build /app/package.json ./
COPY --from=build /app/bin ./bin
COPY --from=build /app/dist ./dist
ENV HOST=0.0.0.0 OPENPROD_NO_OPEN=1
EXPOSE 5170
USER node
CMD ["node", "bin/openprod.mjs", "start"]
