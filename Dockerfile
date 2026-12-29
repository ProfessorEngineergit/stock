FROM node:24-alpine
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY src src
COPY public public
ENV HOST=0.0.0.0 STOCK_DATA=/data
RUN mkdir /data && chown node:node /data
USER node
EXPOSE 8753
CMD ["node", "src/server.ts"]
