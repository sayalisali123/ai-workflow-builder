import { NextRequest, NextResponse } from "next/server"

const graphqlUrl = process.env.NEXT_PUBLIC_NHOST_GRAPHQL_URL
const groqApiKey = process.env.GROQ_API_KEY

type WorkflowStep = {
  id: string
  workflow_id: string
  position: number
  type: string
  config: {
    name?: string
    description?: string
    model?: string
    systemPrompt?: string
    input?: string
    temperature?: number
    outputFormat?: string
  } | null
}

type Workflow = {
  id: string
  name: string
  description: string | null
  steps: WorkflowStep[]
}

const GET_WORKFLOW = `
  query GetWorkflow($id: uuid!) {
    workflows_by_pk(id: $id) {
      id
      name
      description

      steps: workflow_steps(
        order_by: { position: asc }
      ) {
        id
        workflow_id
        position
        type
        config
      }
    }
  }
`

const INSERT_WORKFLOW_RUN = `
  mutation CreateWorkflowRun(
    $workflowId: uuid!
    $status: String!
    $triggerType: String!
    $startedAt: timestamptz!
    $completedAt: timestamptz
    $error: String
  ) {
    insert_workflow_runs_one(
      object: {
        workflow_id: $workflowId
        status: $status
        trigger_type: $triggerType
        started_at: $startedAt
        completed_at: $completedAt
        error: $error
      }
    ) {
      id
      workflow_id
      status
      trigger_type
      started_at
      completed_at
      error
    }
  }
`

const INSERT_STEP_RUN = `
  mutation CreateStepRun(
    $workflowRunId: uuid!
    $workflowStepId: uuid!
    $status: String!
    $input: jsonb
    $output: jsonb
    $error: String
    $attemptCount: Int!
    $startedAt: timestamptz!
    $completedAt: timestamptz
  ) {
    insert_step_runs_one(
      object: {
        workflow_run_id: $workflowRunId
        workflow_step_id: $workflowStepId
        status: $status
        input: $input
        output: $output
        error: $error
        attempt_count: $attemptCount
        started_at: $startedAt
        completed_at: $completedAt
      }
    ) {
      id
      workflow_run_id
      workflow_step_id
      status
      input
      output
      error
      attempt_count
      started_at
      completed_at
    }
  }
`

async function graphqlRequest<T>(
  query: string,
  variables: Record<string, unknown>,
  accessToken: string
): Promise<T> {
  if (!graphqlUrl) {
    throw new Error("NEXT_PUBLIC_NHOST_GRAPHQL_URL is missing.")
  }

  const response = await fetch(graphqlUrl, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({
      query,
      variables,
    }),
  })

  const data = await response.json()

  if (!response.ok || data.errors) {
    console.error("GraphQL error:", data.errors)

    throw new Error(
      data.errors?.[0]?.message || "GraphQL request failed."
    )
  }

  return data.data
}

async function callGroq(
  systemPrompt: string,
  userInput: string,
  model: string,
  temperature: number,
  outputFormat: string
) {
  if (!groqApiKey) {
    throw new Error("GROQ_API_KEY is missing.")
  }

  const selectedModel =
    model === "llama-3.1-8b"
      ? "llama-3.1-8b-instant"
      : "llama-3.3-70b-versatile"

  const messages = [
    {
      role: "system",
      content:
        systemPrompt ||
        "You are a helpful AI agent. Analyze the user's input and provide a useful response.",
    },
    {
      role: "user",
      content: userInput || "Analyze the available workflow input.",
    },
  ]

  const body: Record<string, unknown> = {
    model: selectedModel,
    messages,
    temperature,
  }

  if (outputFormat === "JSON") {
    body.response_format = {
      type: "json_object",
    }
  }

  const response = await fetch(
    "https://api.groq.com/openai/v1/chat/completions",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${groqApiKey}`,
      },
      body: JSON.stringify(body),
    }
  )

  const data = await response.json()

  if (!response.ok) {
    console.error("Groq error:", data)

    throw new Error(
      data?.error?.message || "Groq API request failed."
    )
  }

  const content =
    data?.choices?.[0]?.message?.content ?? ""

  return {
    content,
    model: selectedModel,
    usage: data?.usage ?? null,
  }
}

export async function POST(
  request: NextRequest,
  context: {
    params: Promise<{ id: string }>
  }
) {
  try {
    const { id } = await context.params

    if (!id) {
      return NextResponse.json(
        { error: "Workflow ID is required." },
        { status: 400 }
      )
    }

    const authorization = request.headers.get("authorization")

    if (!authorization?.startsWith("Bearer ")) {
      return NextResponse.json(
        { error: "Authentication required." },
        { status: 401 }
      )
    }

    const accessToken = authorization.replace("Bearer ", "")

    /*
     * 1. Get workflow and all configured steps
     */
    const workflowData = await graphqlRequest<{
      workflows_by_pk: Workflow | null
    }>(
      GET_WORKFLOW,
      { id },
      accessToken
    )

    const workflow = workflowData.workflows_by_pk

    if (!workflow) {
      return NextResponse.json(
        { error: "Workflow not found." },
        { status: 404 }
      )
    }

    if (!workflow.steps || workflow.steps.length === 0) {
      return NextResponse.json(
        {
          error:
            "This workflow has no configured steps.",
        },
        { status: 400 }
      )
    }

    /*
     * 2. Execute steps
     *
     * For this MVP, we execute the configured
     * steps sequentially.
     */
    const stepResults = []

    let workflowInput =
      "Analyze the incoming customer email and determine the appropriate response."

    for (const step of workflow.steps) {
      const startedAt = new Date().toISOString()
      const config = step.config || {}

      try {
        /*
         * Currently our real executor supports
         * the llm_call step.
         */
        if (step.type !== "llm_call") {
          throw new Error(
            `Step type "${step.type}" is not supported by the current executor.`
          )
        }

        const systemPrompt =
          config.systemPrompt ||
          config.description ||
          "You are a helpful AI assistant."

        const input =
          config.input ||
          workflowInput

        const temperature =
          typeof config.temperature === "number"
            ? config.temperature
            : 0.3

        const outputFormat =
          config.outputFormat || "Text"

        const result = await callGroq(
          systemPrompt,
          input,
          config.model || "llama-3.3-70b",
          temperature,
          outputFormat
        )

        const output = {
          text: result.content,
          model: result.model,
          usage: result.usage,
        }

        workflowInput = result.content

        stepResults.push({
          stepId: step.id,
          stepName:
            config.name ||
            `Step ${step.position}`,
          position: step.position,
          status: "completed",
          input,
          output,
          startedAt,
          completedAt:
            new Date().toISOString(),
        })
      } catch (stepError) {
        const errorMessage =
          stepError instanceof Error
            ? stepError.message
            : "Step execution failed."

        stepResults.push({
          stepId: step.id,
          stepName:
            config.name ||
            `Step ${step.position}`,
          position: step.position,
          status: "failed",
          input: workflowInput,
          output: null,
          error: errorMessage,
          startedAt,
          completedAt:
            new Date().toISOString(),
        })

        /*
         * Stop execution if a step fails.
         */
        break
      }
    }

    /*
     * 3. Determine overall workflow status
     */
    const failed = stepResults.some(
      (step) => step.status === "failed"
    )

    const workflowStatus = failed
      ? "failed"
      : "completed"

    const workflowStartedAt =
      stepResults[0]?.startedAt ||
      new Date().toISOString()

    const workflowCompletedAt =
      new Date().toISOString()

    /*
     * 4. Create workflow run
     *
     * We insert the completed result directly for
     * the current MVP. This avoids requiring UPDATE
     * permissions while we are building the engine.
     */
    const runData =
      await graphqlRequest<{
        insert_workflow_runs_one: {
          id: string
          workflow_id: string
          status: string
          trigger_type: string
          started_at: string
          completed_at: string | null
          error: string | null
        }
      }>(
        INSERT_WORKFLOW_RUN,
        {
          workflowId: workflow.id,
          status: workflowStatus,
          triggerType: "manual",
          startedAt: workflowStartedAt,
          completedAt: workflowCompletedAt,
          error: failed
            ? stepResults.find(
                (step) =>
                  step.status === "failed"
              )?.error || null
            : null,
        },
        accessToken
      )

    const workflowRun =
      runData.insert_workflow_runs_one

    /*
     * 5. Save every step run
     */
    for (const stepResult of stepResults) {
      await graphqlRequest(
        INSERT_STEP_RUN,
        {
          workflowRunId: workflowRun.id,
          workflowStepId:
            stepResult.stepId,
          status: stepResult.status,
          input: stepResult.input
            ? { text: stepResult.input }
            : null,
          output: stepResult.output,
          error:
            stepResult.error || null,
          attemptCount: 1,
          startedAt:
            stepResult.startedAt,
          completedAt:
            stepResult.completedAt,
        },
        accessToken
      )
    }

    /*
     * 6. Return everything to the UI
     */
    return NextResponse.json({
      success: !failed,
      workflow: {
        id: workflow.id,
        name: workflow.name,
      },
      run: workflowRun,
      steps: stepResults,
      output:
        stepResults
          .filter(
            (step) =>
              step.status === "completed"
          )
          .at(-1)?.output || null,
    })
  } catch (error) {
    console.error(
      "Workflow execution error:",
      error
    )

    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Workflow execution failed.",
      },
      { status: 500 }
    )
  }
}