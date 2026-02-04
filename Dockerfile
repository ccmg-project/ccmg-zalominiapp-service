# Production stage
FROM node:18-alpine

# Set working directory
WORKDIR /app

# Copy package.json file
COPY package*.json ./

# Install dependencies
RUN npm install

# Copy the rest of the project
COPY . .


# BUILD NESTJS
RUN npm run build

# Expose port
EXPOSE 8001

# Start application
CMD ["node", "dist/main.js"]
