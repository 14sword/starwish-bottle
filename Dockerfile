FROM node:20-alpine

WORKDIR /app

# Copy package files first for better layer caching
COPY package.json ./

# Install production dependencies only
RUN npm install --omit=dev

# Copy application files
COPY . .

# Remove .env (secrets should be injected at runtime)
RUN rm -f .env

EXPOSE 3000

CMD ["node", "server.js"]
