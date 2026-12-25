# Local SES (v2 API) with an inbox at http://localhost:8005. LOCAL ONLY: it has no sign-in.
# The version is exact in package.json, and package-lock.json pins everything under it.
FROM node:22-bookworm-slim@sha256:bb1bfa8eeb0ecbb463fc52f1b689d147b73f53cc57ab6cf0d22eb27504e27070
WORKDIR /ses
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund
USER node
EXPOSE 8005
CMD ["node", "node_modules/aws-ses-v2-local/dist/cli.js", "--host", "0.0.0.0", "--port", "8005"]
