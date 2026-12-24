FROM node:22-slim
WORKDIR /app
COPY package.json ./
RUN npm install --omit=dev --no-audit --no-fund && npm cache clean --force
# Para testar projetos que usam pnpm.
RUN npm install -g --no-audit --no-fund pnpm@10 && npm cache clean --force
COPY src ./src
RUN mkdir /trabalho
ENV HOME=/tmp NODE_NO_WARNINGS=1
USER node
CMD ["node", "/app/src/agent.ts"]
