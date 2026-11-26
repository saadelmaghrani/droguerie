# syntax=docker/dockerfile:1
# Image de PRODUCTION du site (voir docs/deployment.md).
#
# Étapes :
#   deps    → dépendances npm (dont Prisma, généré au postinstall)
#   builder → `next build` (sortie « standalone ») + modèle de détourage ISNet (≈ 170 Mo, MD5 vérifié)
#   tools   → image COMPLÈTE pour les commandes ponctuelles : migrations, seed, réinitialisation du mot de passe
#   runner  → image finale minimale : serveur Next.js seul, utilisateur non-root
#
# Debian (glibc) et non Alpine : onnxruntime-node (détourage) ne fournit pas de binaire pour musl.

FROM node:24-bookworm-slim AS base
ENV NEXT_TELEMETRY_DISABLED=1
WORKDIR /app

# ── Dépendances ─────────────────────────────────────────────────────────────
FROM base AS deps
COPY package.json package-lock.json prisma.config.ts ./
COPY prisma ./prisma
# `prisma generate` (postinstall) lit DATABASE_URL dans prisma.config.ts : valeur factice, aucune connexion.
RUN DATABASE_URL="postgresql://build:build@localhost:5432/build" npm ci --no-audit --no-fund

# ── Build ───────────────────────────────────────────────────────────────────
FROM deps AS builder
COPY . .
# Hash Git de la version (docker compose build --build-arg DEPLOYMENT_VERSION=$(git rev-parse --short HEAD)).
ARG DEPLOYMENT_VERSION=""
ENV DEPLOYMENT_VERSION=${DEPLOYMENT_VERSION}
# Le build n'a pas besoin de la base (pages dynamiques : connection()).
RUN DATABASE_URL="postgresql://build:build@localhost:5432/build" npm run build
RUN MODELS_DIR=/app/models node scripts/download-ai-model.mjs

# ── Outils (migrations, seed, mot de passe admin) ───────────────────────────
FROM builder AS tools
ENV NODE_ENV=production
CMD ["npx", "prisma", "migrate", "deploy"]

# ── Image finale ────────────────────────────────────────────────────────────
FROM base AS runner
ENV NODE_ENV=production \
    PORT=3000 \
    HOSTNAME=0.0.0.0 \
    UPLOAD_DIR=/data/uploads \
    MODELS_DIR=/app/models \
    # sharp sous glibc : limite la fragmentation mémoire (recommandation sharp / Next.js).
    MALLOC_ARENA_MAX=2

RUN groupadd --system --gid 1001 nodejs \
 && useradd --system --uid 1001 --gid nodejs nextjs \
 && mkdir -p /data/uploads \
 && chown -R nextjs:nodejs /data

COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static
COPY --from=builder --chown=nextjs:nodejs /app/models ./models

USER nextjs
EXPOSE 3000
# Santé : application ET base de données (GET /api/health).
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:3000/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]
CMD ["node", "server.js"]
