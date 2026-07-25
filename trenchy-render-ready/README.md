# Trenchy

A dependency-free Node.js crypto intelligence dashboard designed for Render.

## Local run

```bash
npm start
```

Open http://localhost:10000

## Render settings

- Runtime: Node
- Build command: `npm install`
- Start command: `npm start`
- Health check: `/health`
- Root directory: blank

This project intentionally has no npm dependencies, preventing the previous `rpc-websockets` / `uuid` crash.
