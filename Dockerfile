FROM node:24-bookworm-slim
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build
ENV NODE_ENV=production PORT=3001 DATA_PATH=/app/data/twiggy_genie_v1 DATABASE_PATH=/app/var/twiggy.db
EXPOSE 3001
CMD ["npm", "start"]
