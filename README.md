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

Focus is mission control for your goals. It helps you understand your priorities and their nature, and keeps you focused on the ones that matter now. Projects, habits, milestones and tasks are how you move towards your goals, and your AI agents can help you run all of them.

The whole idea of this project is to help a user to be focused on only what's important for them at the moment, to avoid having any distractions, or be overloaded by the amount of projects and tasks they have to work on. This should be incredibly helpful especially for people with ADHD.

## Purpose

The main goal of Focus is to keep your daily work connected to what you are trying to achieve. It should be a fast and reliable place to see your goals, decide what deserves your attention, and set the rest aside on purpose. It works *with* your AI tools: agents can read and change the same workspace you do.

## Key Features

- **Goals** are the top-level objectives. Everything else helps you reach them:
  - **Projects** (structured efforts)
  - **Habits** (daily practices, tracked with check-ins and streaks)
  - **Milestones** (dated moments you work toward, linked to goals and projects)
  - **Tasks** (actionable items)

- **Projects** support different views:
  - **List view**
  - **Roadmap view**
  - **Kanban view**

- **Planning & Mind Map Modes:** Visualize your goals and projects in a flexible, node-based **Mind Map**, and use **Planning Mode** to intelligently orchestrate and schedule your work.

- **Agentic Capabilities (MCP):** Focus is built from the ground up to be fully controllable by AI. Using the Model Context Protocol (MCP), AI agents can seamlessly connect to the project to read and manage your goals, projects, habits, milestones, and tasks on your behalf.

- **Human-Agent Collaboration:** Focus keeps everything synchronized. You can check off items manually, or have an AI assistant orchestrate your workflow in the background—all within the same environment.

Seamless integrations with OpenClaw (or any other similar agent) by using MCP and skills allows you to quickly establish your own planning flows. For example, you can create a flow that will automatically plan your week based on your goals and projects.

## Self-hosting

Focus runs as three containers (PostgreSQL + Hono API + Caddy/SPA) built from
this repo. See [docs/deployment.md](docs/deployment.md).

```bash
cp .env.docker.example .env && chmod 600 .env   # fill in the secrets
docker compose up --build -d
```
