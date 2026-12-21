# Focus

High-level structure: two apps share `@focus/core`, and the self-hosted Docker stack runs three containers behind one origin.

```mermaid
flowchart LR
    subgraph Workspace["pnpm workspace"]
        web["apps/web<br/>@focus/web (SPA)"]
        api["apps/api<br/>@focus/api (Hono)"]
        core["packages/core<br/>@focus/core (DB, schema, actions)"]
        web -. uses .-> core
        api -. uses .-> core
    end

    subgraph Stack["docker-compose.yml"]
        user(["Browser"])
        caddy["web container<br/>Caddy: serves SPA, proxies /api"]
        apic["api container<br/>Hono API"]
        db[("db container<br/>PostgreSQL 17")]
        user -->|":3077 on loopback"| caddy
        caddy -->|"/api"| apic
        apic -->|"DATABASE_URL :5432"| db
    end

    web -. built into .-> caddy
    api -. built into .-> apic
```

Focus is a streamlined task management application designed to bridge the gap between human productivity and AI assistance. It provides a clean, minimalistic interface for organizing your daily work, projects, and goals.

The whole idea of this project is to help a user stay focused on only what's important for them at the moment, to avoid having any distractions, or being overloaded by the amount of projects and tasks they have to work on. This should be incredibly helpful especially for people with ADHD.

## Purpose

The main goal of Focus is to offer a reliable and fast task manager that doesn't just work for you, but works *with* your AI tools. It aims to simplify how you track your to-dos while serving as a fully accessible workspace for autonomous agents.

## Key Features

- **Core Entities:** A simple hierarchy to organize your life:
  - **Goals** (high-level objectives)
  - **Projects** (structured efforts)
  - **Tasks** (actionable items)

- **Projects** support different views:
  - **List view**
  - **Roadmap view**
  - **Kanban view**

- **Planning & Mind Map Modes:** Visualize your goals and projects in a flexible, node-based **Mind Map**, and use **Planning Mode** to intelligently orchestrate and schedule your work.

- **Agentic Capabilities (MCP):** Focus is built from the ground up to be fully controllable by AI. Using the Model Context Protocol (MCP), AI agents can seamlessly connect to the project to read, create, update, and manage tasks on your behalf.

- **Human-Agent Collaboration:** Focus keeps everything synchronized. You can check off items manually, or have an AI assistant orchestrate your workflow in the background—all within the same environment.

Seamless integrations with OpenClaw (or any other similar agent) by using MCP and skills allows you to quickly establish your own planning flows. For example, you can create a flow that will automatically plan your week based on your goals and projects.

## Self-hosting

Focus runs as three containers (PostgreSQL + Hono API + Caddy/SPA) built from
this repo. See [docs/deployment.md](docs/deployment.md).

```bash
cp .env.docker.example .env && chmod 600 .env   # fill in the secrets
docker compose up --build -d
```
