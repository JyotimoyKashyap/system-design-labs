<div align="center">

# System Design Labs ⚡

**An open-source engineering monorepo for distributed systems labs, executable Low-Level Design (LLD) studies, backend sandboxes, and curated architecture notes — powering [jyotimoykashyap.me](https://jyotimoykashyap.me/).**

[![Deploy Pages](https://github.com/JyotimoyKashyap/system-design-labs/actions/workflows/deploy-pages.yml/badge.svg)](https://github.com/JyotimoyKashyap/system-design-labs/actions/workflows/deploy-pages.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-181817.svg?style=flat-square)](LICENSE)
[![Docker Containerized](https://img.shields.io/badge/Docker-Containerized-2496ED.svg?style=flat-square&logo=docker&logoColor=white)](docker-compose.yml)
[![Built with Astro 5](https://img.shields.io/badge/Astro-5.0-BC52EE.svg?style=flat-square&logo=astro&logoColor=white)](https://astro.build)
[![UI: Editorial Monograph](https://img.shields.io/badge/UI-Editorial_Monograph-c2593f.svg?style=flat-square)](packages/ui)
[![Tests: node:test](https://img.shields.io/badge/Tests-63_Passing-2e6f57.svg?style=flat-square)](tests)
[![Buy Me a Coffee](https://img.shields.io/badge/Buy_Me_a_Coffee-FFDD00?style=flat-square&logo=buy-me-a-coffee&logoColor=black)](https://buymeacoffee.com/jyotimoykashyap)

[Visit Website](https://jyotimoykashyap.me/) • [Labs](https://jyotimoykashyap.me/labs) • [LLD](https://jyotimoykashyap.me/lld) • [Learning Vault](https://jyotimoykashyap.me/learning) • [Contributing](CONTRIBUTING.md) • [AI Pair Programming](AGENTS.md)

---

</div>

## What's Inside

Everything published at **[jyotimoykashyap.me](https://jyotimoykashyap.me/)** is sourced and auto-discovered from this monorepo:

| Section | Count | Highlights |
| :--- | :---: | :--- |
| **Interactive Labs** (`/labs`) | 6 | In-browser simulations for **Apache Kafka**, **API Rate Limiter**, **Bloom Filter**, **Consistent Hashing**, **RabbitMQ**, and **Raft Consensus**. |
| **Low-Level Design** (`/lld`) | 10 | OOP & concurrency studies in Java/TypeScript — **5 with live in-browser mini-labs** (Rate Limiter, Bloom Filter, BookMyShow, Parking Lot, Search Autocomplete) plus Cache Striping, Logging Framework, Splitwise, Task Management, and Vending Machine. |
| **Learning Vault & Notes** (`/learning`, `/notes`) | 18 | System deep dives, algorithms, core patterns, and engineering clippings (PostgreSQL partitioning, API servers at scale, canonical lock ordering, two-phase reservation, incident post-mortems, and more). |
| **Backend & Infra Sandboxes** | — | Standalone runnable labs including `apache-kafka/`, `rabbitmq-lab/`, `redis-cache/`, `db-scaling/`, `consistent-hashing/`, `api-rate-limiter/`, and `pg-partition-lab/`. |
| **Editorial Monograph UI** (`/design`, `/evolution`) | — | Centralized [`@repo/ui`](packages/ui) design system with Warm Paper / Warm Graphite themes, strict `0px` corners, dual Shiki themes, theme-synced Mermaid diagrams, and deterministic desktop-lock checks. |

---

## 🏛️ Monorepo Structure

```text
system-design-labs/
├── apps/
│   └── web/                     # Astro 5 + React 19 site deployed to jyotimoykashyap.me
├── packages/
│   └── ui/                      # @repo/ui: Editorial Monograph tokens, CSS vars & variants
├── <concept>-web/               # Client-side interactive lab visualizers
├── <concept>-lld/               # Low-Level Design specs & Java implementations
├── <infrastructure-lab>/        # Backend sandboxes (Kafka, RabbitMQ, Redis, Postgres, DB scaling)
├── knowledge/                   # Learning vault: systems, concepts, algorithms & clippings
├── blogs/                       # Long-form architecture writeups
├── scripts/                     # Auto-discovery, OG preview generator & UI verification scripts
└── tests/                       # Anti-drift, metadata, content-isolation, desktop-lock & LLD engine tests
```

---

## ⚡ Quickstart

### Local Development

```bash
git clone https://github.com/JyotimoyKashyap/system-design-labs.git
cd system-design-labs
npm install
npm run dev
```

Open **[http://localhost:4321](http://localhost:4321)**.

### Docker Container

```bash
docker compose up --build -d
```

Open **[http://localhost:3000](http://localhost:3000)**.

### Verification Suite

Runs auto-discovery sync plus 63 checks across design tokens, anti-drift linters, content isolation, desktop layout locks, metadata validation, and LLD simulation engines:

```bash
npm test
```

---

## 🚀 Zero-Command Auto-Discovery

Adding content does not require editing routing tables or Astro pages — `predev`, `prebuild`, and `pretest` hooks sync everything automatically:

1. Drop a folder at the monorepo root (e.g., `my-concept/`).
2. Add `*visualizer*.tsx` → mounted at `/labs/<slug>`.
3. Add `lld.md` or `design.md` → published at `/lld/<slug>`.
4. Add `notes.md` or `architecture.md` → published at `/notes/<slug>`.
5. Add a `README.md` with a `<!-- hub-metadata -->` block (or YAML frontmatter) with `title` and `description`.

---

## 🤝 Contributing

1. Read **[CONTRIBUTING.md](CONTRIBUTING.md)** and **[DESIGN.md](DESIGN.md)**.
2. Ensure new root project directories include a `README.md` with valid metadata:

```markdown
<!-- hub-metadata
type: lab | visualizer | lld | note
title: Your Project Title
description: Concise one or two sentence summary of the architecture.
tag: Distributed Systems
tagColor: #c2593f
category: Distributed Systems
-->
```

3. Run `npm test` before opening a PR.

---

## 🤖 Built-in AI Agents & Skills

This repository ships specialized agent definitions and skills under [`.agents/`](.agents/) for AI pair programming:

- **Agent ([`.agents/agents/`](.agents/agents/)):** [`lld-mentor`](.agents/agents/lld-mentor.md) — Socratic LLD architect for designing, implementing, and testing concurrency-safe object-oriented systems.
- **Skills ([`.agents/skills/`](.agents/skills/)):** [`low-level-design-architect`](.agents/skills/low-level-design-architect/SKILL.md), [`system-design-visualizer`](.agents/skills/system-design-visualizer/SKILL.md), [`system-design-content-creator`](.agents/skills/system-design-content-creator/SKILL.md), [`paper-brutalist-ui`](.agents/skills/paper-brutalist-ui/SKILL.md), [`monorepo-quality-guardian`](.agents/skills/monorepo-quality-guardian/SKILL.md).

> [!TIP]
> See **[AGENTS.md](AGENTS.md)** for repository conventions and automated guardrails.

---

## ☕ Support

If these interactive labs, LLD designs, or engineering notes helped you learn something new, consider buying me a coffee to support continued open-source work:

[![Buy Me a Coffee](https://img.shields.io/badge/Buy_Me_a_Coffee-FFDD00?style=for-the-badge&logo=buy-me-a-coffee&logoColor=black)](https://buymeacoffee.com/jyotimoykashyap)

---

## 📜 License

Open-source software licensed under the **[MIT License](LICENSE)**.

---

<div align="center">
  <sub>Built by <a href="https://github.com/JyotimoyKashyap">Jyotimoy Kashyap</a> &middot; <a href="https://jyotimoykashyap.me/">jyotimoykashyap.me</a></sub>
</div>
