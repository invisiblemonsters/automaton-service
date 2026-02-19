FROM node:22-slim

WORKDIR /app

COPY package*.json ./
RUN npm ci --production

COPY . .

EXPOSE 3402

ENV NODE_ENV=production
ENV PORT=3402

CMD ["node", "src/index.js"]
