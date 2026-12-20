# AI Workflow Builder

An AI-powered workflow automation platform that allows users to create, configure, and execute multi-step workflows using visual workflow components, AI integrations, HTTP requests, conditional logic, database operations, and webhook notifications.

## Overview

AI Workflow Builder is a full-stack workflow automation application designed to simplify the process of building and executing automated workflows.

Users can configure multiple workflow steps and execute them in sequence. The application integrates Large Language Models (LLMs) with backend services to process inputs, generate intelligent responses, perform API requests, evaluate conditions, store records, and send webhook notifications.

The project uses **Next.js, TypeScript, Nhost, Hasura, PostgreSQL, and Groq AI**.

## Features

- **Workflow Management:** Create and configure workflows with multiple execution steps.
- **AI Integration:** Use Groq LLMs to process inputs and generate intelligent responses.
- **HTTP Requests:** Make external API requests with configurable methods, headers, request bodies, and retries.
- **Conditional Branching:** Evaluate conditions using operators such as equals, contains, starts with, and ends with.
- **Database Operations:** Store workflow execution data in PostgreSQL through Hasura GraphQL.
- **Webhook Notifications:** Send JSON notifications to configured webhook endpoints.
- **Execution Tracking:** Maintain workflow runs and individual step execution records.
- **Variable Substitution:** Pass dynamic values between workflow steps using variables such as `{{input}}` and `{{steps.2.output}}`.
- **Authentication:** User authentication powered by Nhost.

## Technology Stack

| Category | Technologies |
|---|---|
| Frontend | Next.js, React.js, TypeScript |
| Backend | Next.js API Routes |
| Database | PostgreSQL |
| Backend Platform | Nhost |
| API Layer | Hasura GraphQL |
| AI Integration | Groq API |
| Styling | CSS |
| Development Tools | VS Code, Git, GitHub |

## Workflow Execution

The application supports configuring and executing workflows through a sequence of steps.

Example: Email Support Agent

1. **Analyze Customer Message** – Processes the incoming customer message using an AI model.
2. **Generate Customer Response** – Generates an appropriate response using AI.
3. **HTTP Request** – Communicates with an external API.
4. **Conditional Branch** – Evaluates configured conditions.
5. **Database Write** – Stores relevant workflow data in PostgreSQL.
6. **Notification** – Sends the workflow result to a configured webhook endpoint.

Each execution is recorded, allowing users to inspect workflow and step execution statuses.


## Architecture

```mermaid
flowchart TD
    A[User] --> B[Next.js Frontend]
    B --> C[Next.js API Routes]
    C --> D[Workflow Execution Engine]

    D --> E[Groq AI]
    D --> F[HTTP APIs]
    D --> G[Conditional Logic]
    D --> H[Database Operations]
    D --> I[Webhook Notifications]

    H --> J[Hasura GraphQL]
    J --> K[(PostgreSQL)]

    E --> L[Workflow Execution Context]
    F --> L
    G --> L
    H --> L
    I --> L

    L --> M[Execution Results and Tracking]
    M --> N[(Workflow Runs and Step Runs)]
    N --> K
```


## Getting Started

### Prerequisites

Make sure you have the following installed:

- Node.js
- npm
- Git
- A Nhost account and project
- A Groq API key

### 1. Clone the repository

```bash
git clone https://github.com/YOUR_USERNAME/ai-workflow-builder.git
```

### 2. Navigate to the project directory

```bash
cd ai-workflow-builder
```

### 3. Install dependencies

```bash
npm install
```

### 4. Configure environment variables

Create a `.env.local` file in the project root.

Add the required environment variables:

```env
NEXT_PUBLIC_NHOST_GRAPHQL_URL=your_nhost_graphql_endpoint
GROQ_API_KEY=your_groq_api_key
```

Configure any additional Nhost authentication variables required by your local setup.

**Important:** Never commit `.env.local` or expose API keys in your repository.

### 5. Start the development server

```bash
npm run dev
```

Open the application:

```text
http://localhost:3000
```

## Database Structure

The project uses PostgreSQL with Hasura GraphQL to manage workflow data.

The database includes tables for:

- `organizations`
- `org_members`
- `workflows`
- `workflow_steps`
- `workflow_triggers`
- `workflow_runs`
- `step_runs`
- `workflow_records`

These tables support workflow configuration, execution tracking, organization membership, and stored workflow data.

## Project Status

**Current implementation:**

- Workflow creation and configuration
- AI-powered workflow execution
- HTTP request execution
- Conditional branching
- Database write operations
- Webhook notification delivery
- Workflow and step execution tracking

**Planned improvements:**

- Human-in-the-loop Approval Gate
- Automated webhook and scheduled triggers
- Enhanced execution monitoring and error handling
- Additional workflow integrations
- Improved organization-level access control

## Future Scope

The project can be extended into a more comprehensive automation platform by introducing reusable workflow templates, additional third-party integrations, advanced execution monitoring, and human approval mechanisms.

## Author

**Sayali Sali**

B.Tech Computer Science & Engineering (AI & ML) Graduate

- GitHub: [sayalisali123](https://github.com/sayalisali123)
- LinkedIn: [Sayali Sali](https://linkedin.com/in/sayalisali2004/)

---

*Built as a full-stack AI workflow automation project.*