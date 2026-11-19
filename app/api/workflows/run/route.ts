import { NextRequest, NextResponse } from "next/server"

// ============================================================
// ENVIRONMENT CONFIGURATION
// ============================================================

const HASURA_URL = process.env.NEXT_PUBLIC_NHOST_GRAPHQL_URL
const GROQ_API_KEY = process.env.GROQ_API_KEY

const DEFAULT_GROQ_MODEL = "llama-3.3-70b-versatile"

const GROQ_FALLBACK_MODELS = [
  "llama-3.3-70b-versatile",
  "llama-3.1-8b-instant",
  "openai/gpt-oss-120b",
  "openai/gpt-oss-20b",
]

type JsonObject = Record<string, any>

type WorkflowStep = {
  id: string
  workflow_id: string
  position: number
  type: string
  config: JsonObject | null
}

type Workflow = {
  id: string
  name: string
  description: string | null
}

// ============================================================
// HASURA REQUEST
// ============================================================

async function hasuraRequest(
  query: string,
  variables: JsonObject,
  accessToken: string
): Promise<any> {
  if (!HASURA_URL) {
    throw new Error(
      "NEXT_PUBLIC_NHOST_GRAPHQL_URL is not configured."
    )
  }

  const response = await fetch(HASURA_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({ query, variables }),
    cache: "no-store",
  })

  const result = await response.json()

  if (!response.ok || result.errors) {
    console.error("Hasura error:", result.errors || result)

    throw new Error(
      result.errors?.[0]?.message ||
        "Hasura request failed."
    )
  }

  return result.data
}

// ============================================================
// GRAPHQL QUERIES
// ============================================================

const GET_WORKFLOW = `
  query GetWorkflow($id: uuid!) {
    workflows_by_pk(id: $id) {
      id
      name
      description
    }
  }
`

const GET_WORKFLOW_STEPS = `
  query GetWorkflowSteps($workflowId: uuid!) {
    workflow_steps(
      where: {
        workflow_id: { _eq: $workflowId }
      }
      order_by: { position: asc }
    ) {
      id
      workflow_id
      position
      type
      config
    }
  }
`

const CREATE_WORKFLOW_RUN = `
  mutation CreateWorkflowRun(
    $workflowId: uuid!
    $triggerType: String!
    $status: String!
  ) {
    insert_workflow_runs_one(
      object: {
        workflow_id: $workflowId
        trigger_type: $triggerType
        status: $status
      }
    ) {
      id
      status
    }
  }
`

const UPDATE_WORKFLOW_RUN = `
  mutation UpdateWorkflowRun(
    $id: uuid!
    $status: String!
    $error: String
  ) {
    update_workflow_runs_by_pk(
      pk_columns: { id: $id }
      _set: {
        status: $status
        error: $error
      }
    ) {
      id
      status
      error
    }
  }
`

const CREATE_STEP_RUN = `
  mutation CreateStepRun(
    $workflowRunId: uuid!
    $workflowStepId: uuid!
    $status: String!
    $input: jsonb
    $output: jsonb
    $error: String
  ) {
    insert_step_runs_one(
      object: {
        workflow_run_id: $workflowRunId
        workflow_step_id: $workflowStepId
        status: $status
        input: $input
        output: $output
        error: $error
      }
    ) {
      id
    }
  }
`

const UPDATE_STEP_RUN = `
  mutation UpdateStepRun(
    $id: uuid!
    $status: String!
    $output: jsonb
    $error: String
  ) {
    update_step_runs_by_pk(
      pk_columns: { id: $id }
      _set: {
        status: $status
        output: $output
        error: $error
      }
    ) {
      id
      status
      error
    }
  }
`

const CREATE_WORKFLOW_RECORD = `
  mutation CreateWorkflowRecord(
    $workflowId: uuid!
    $workflowRunId: uuid!
    $data: jsonb!
  ) {
    insert_workflow_records_one(
      object: {
        workflow_id: $workflowId
        workflow_run_id: $workflowRunId
        data: $data
      }
    ) {
      id
      data
      created_at
    }
  }
`

// ============================================================
// WORKFLOW VARIABLE HELPERS
// ============================================================

function getNestedValue(
  source: JsonObject,
  path: string
): any {
  const keys = path.trim().split(".").filter(Boolean)

  let current: any = source

  for (const key of keys) {
    if (current === null || current === undefined) {
      return undefined
    }

    current = current[key]
  }

  return current
}

function replaceVariables(
  text: string,
  context: JsonObject
): string {
  return String(text).replace(
    /{{\s*([^}]+?)\s*}}/g,
    (_match, rawKey) => {
      const value = getNestedValue(
        context,
        String(rawKey).trim()
      )

      if (value === null || value === undefined) {
        return ""
      }

      if (typeof value === "object") {
        return JSON.stringify(value)
      }

      return String(value)
    }
  )
}

function resolveJsonTemplate(
  template: string,
  context: JsonObject
): any {
  try {
    const parsed = JSON.parse(template)

    const walk = (value: any): any => {
      if (typeof value === "string") {
        return replaceVariables(value, context)
      }

      if (Array.isArray(value)) {
        return value.map(walk)
      }

      if (value && typeof value === "object") {
        return Object.fromEntries(
          Object.entries(value).map(([key, item]) => [
            key,
            walk(item),
          ])
        )
      }

      return value
    }

    return walk(parsed)
  } catch {
    return JSON.parse(
      replaceVariables(template, context)
    )
  }
}

function saveStepOutput(
  context: JsonObject,
  step: WorkflowStep,
  output: any
): void {
  context.steps ??= {}
  context.steps[step.position] ??= {}

  context.steps[step.position].output = output
  context[`step_${step.position}_output`] = output
  context.output = output
}

// ============================================================
// GROQ AI
// ============================================================

async function callGroq(
  config: JsonObject,
  input: string
): Promise<{ content: string; model: string }> {
  if (!GROQ_API_KEY) {
    throw new Error(
      "GROQ_API_KEY is missing from .env.local."
    )
  }

  const requestedModel = String(
    config.model || DEFAULT_GROQ_MODEL
  )

  const models = [
    ...new Set([
      requestedModel,
      ...GROQ_FALLBACK_MODELS,
    ]),
  ]

  const systemPrompt = String(
    config.system_prompt ||
      "You are a helpful AI assistant."
  )

  const temperature = Number(
    config.temperature ?? 0.7
  )

  let lastError = ""

  for (const model of models) {
    const body: JsonObject = {
      model,
      temperature,
      messages: [
        {
          role: "system",
          content: systemPrompt,
        },
        {
          role: "user",
          content: input,
        },
      ],
    }

    if (config.output_format === "json") {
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
          Authorization: `Bearer ${GROQ_API_KEY}`,
        },
        body: JSON.stringify(body),
      }
    )

    const data = await response.json()

    if (response.ok) {
      return {
        content:
          data.choices?.[0]?.message?.content || "",
        model,
      }
    }

    lastError =
      data.error?.message || "Groq API request failed."

    const errorCode = String(
      data.error?.code || ""
    ).toLowerCase()

    const lower = lastError.toLowerCase()

    const modelUnavailable =
      errorCode.includes("model_not_found") ||
      lower.includes("model_not_found") ||
      lower.includes("does not exist") ||
      lower.includes("do not have access") ||
      lower.includes("model not found")

    if (!modelUnavailable) {
      throw new Error(lastError)
    }
  }

  throw new Error(
    `No accessible Groq model found: ${lastError}`
  )
}

// ============================================================
// HTTP REQUEST
// ============================================================

async function executeHttpRequest(
  config: JsonObject,
  context: JsonObject
): Promise<JsonObject> {
  const url = replaceVariables(
    String(
      config.url ||
        "https://jsonplaceholder.typicode.com/posts/1"
    ),
    context
  )

  const method = String(
    config.method || "GET"
  ).toUpperCase()

  const retries = Math.min(
    3,
    Math.max(0, Number(config.retries ?? 0) || 0)
  )

  let headers: Record<string, string> = {
    Accept: "application/json",
  }

  if (config.headers) {
    let additionalHeaders: any

    try {
      additionalHeaders =
        typeof config.headers === "string"
          ? resolveJsonTemplate(config.headers, context)
          : config.headers
    } catch {
      throw new Error(
        "HTTP Request headers must be valid JSON."
      )
    }

    if (
      !additionalHeaders ||
      typeof additionalHeaders !== "object" ||
      Array.isArray(additionalHeaders)
    ) {
      throw new Error(
        "HTTP Request headers must be a JSON object."
      )
    }

    headers = {
      ...headers,
      ...additionalHeaders,
    }
  }

  let requestBody: string | undefined

  if (
    method !== "GET" &&
    method !== "HEAD" &&
    config.body
  ) {
    requestBody = replaceVariables(
      String(config.body),
      context
    )

    headers["Content-Type"] ??= "application/json"
  }

  let lastError = ""

  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const response = await fetch(url, {
        method,
        headers,
        body: requestBody,
        signal: AbortSignal.timeout(15000),
      })

      const raw = await response.text()

      let data: any = raw

      try {
        data = raw ? JSON.parse(raw) : null
      } catch {
        // Preserve plain text response.
      }

      if (!response.ok) {
        throw new Error(
          `HTTP request failed with status ${response.status}.`
        )
      }

      return {
        status: response.status,
        statusText: response.statusText,
        headers: Object.fromEntries(
          response.headers.entries()
        ),
        data,
      }
    } catch (error) {
      lastError =
        error instanceof Error
          ? error.message
          : String(error)
    }
  }

  throw new Error(
    lastError || "HTTP request failed."
  )
}

// ============================================================
// CONDITIONAL BRANCH
// ============================================================

function evaluateCondition(
  actualValue: any,
  operator: string,
  expectedValue: any
): boolean {
  const actual = String(
    actualValue ?? ""
  ).toLowerCase()

  const expected = String(
    expectedValue ?? ""
  ).toLowerCase()

  switch (operator) {
    case "contains":
      return actual.includes(expected)

    case "not_contains":
      return !actual.includes(expected)

    case "equals":
      return actual === expected

    case "not_equals":
      return actual !== expected

    case "starts_with":
      return actual.startsWith(expected)

    case "ends_with":
      return actual.endsWith(expected)

    default:
      throw new Error(
        `Unsupported conditional operator: ${operator}`
      )
  }
}

// ============================================================
// NOTIFICATION
// ============================================================

async function executeNotification(
  config: JsonObject,
  context: JsonObject,
  workflowId: string,
  workflowRunId: string,
  step: WorkflowStep
): Promise<JsonObject> {
  // Read the webhook URL saved in this workflow step.
  // notification_url is the current frontend field; the other names
  // are retained for compatibility with older saved workflows.
  const savedUrl = replaceVariables(
    String(
      config.notification_url ||
        config.notificationUrl ||
        config.webhook_url ||
        config.webhookUrl ||
        config.webhookURL ||
        config.url ||
        config.endpoint ||
        config.webhook ||
        ""
    ),
    context
  ).trim()

  if (!savedUrl) {
    throw new Error(
      "Notification URL is missing. Open the Notification step, enter its Webhook URL, and save the workflow."
    )
  }

  let target: URL

  try {
    target = new URL(savedUrl)
  } catch {
    throw new Error(
      "Notification URL is invalid. Enter a valid HTTPS webhook.site URL."
    )
  }

  // This project currently uses Webhook.site for its notification demo.
  // Restrict the destination to HTTPS Webhook.site URLs.
  if (
    target.protocol !== "https:" ||
    target.hostname !== "webhook.site" ||
    target.username ||
    target.password
  ) {
    throw new Error(
      "For this demo, use an HTTPS webhook.site URL."
    )
  }

  const webhookUrl = target.toString()

  const title = replaceVariables(
    String(
      config.notification_title ||
        config.notificationTitle ||
        config.title ||
        config.subject ||
        "Customer Support Workflow Completed"
    ),
    context
  )

  const message = replaceVariables(
    String(
      config.notification_message ||
        config.notificationMessage ||
        config.message ||
        config.body ||
        "{{steps.2.output}}"
    ),
    context
  )

  const retries = Math.min(
    3,
    Math.max(
      0,
      Number(
        config.notification_retries ??
          config.notificationRetries ??
          config.retries ??
          2
      ) || 0
    )
  )

  const payload = {
    event: "workflow.notification",
    workflow_id: workflowId,
    workflow_run_id: workflowRunId,
    workflow_step_id: step.id,
    title,
    message,
    timestamp: new Date().toISOString(),
  }

  console.log("Sending notification to saved workflow URL.")

  let lastError = ""

  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const response = await fetch(webhookUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(15000),
        redirect: "error",
      })

      if (!response.ok) {
        throw new Error(
          `Webhook returned HTTP ${response.status}`
        )
      }

      return {
        success: true,
        channel: "webhook",
        status: response.status,
        webhookUrl,
        title,
        message,
        attempts: attempt + 1,
      }
    } catch (error) {
      lastError =
        error instanceof Error
          ? error.message
          : String(error)
    }
  }

  throw new Error(
    `Notification failed: ${lastError}`
  )
}

// ============================================================
// MAIN WORKFLOW API
// ============================================================

export async function POST(request: NextRequest) {
  let workflowRunId: string | null = null
  let accessToken: string | null = null

  try {
    // --------------------------------------------------------
    // AUTHENTICATION
    // --------------------------------------------------------

    const authorization =
      request.headers.get("authorization")

    if (!authorization?.startsWith("Bearer ")) {
      return NextResponse.json(
        {
          success: false,
          error: "Unauthorized. Please sign in.",
        },
        { status: 401 }
      )
    }

    accessToken = authorization.replace(
      /^Bearer\s+/i,
      ""
    ).trim()

    if (!accessToken) {
      return NextResponse.json(
        {
          success: false,
          error: "Unauthorized. Please sign in.",
        },
        { status: 401 }
      )
    }

    // --------------------------------------------------------
    // REQUEST BODY
    // --------------------------------------------------------

    const body = await request.json()

    const workflowId = body.workflowId as string
    const inputVariables = body.variables || {}

    if (!workflowId) {
      return NextResponse.json(
        {
          success: false,
          error: "workflowId is required.",
        },
        { status: 400 }
      )
    }

    // --------------------------------------------------------
    // LOAD WORKFLOW
    // --------------------------------------------------------

    const workflowData = await hasuraRequest(
      GET_WORKFLOW,
      { id: workflowId },
      accessToken
    )

    const workflow =
      workflowData.workflows_by_pk as Workflow | null

    if (!workflow) {
      return NextResponse.json(
        {
          success: false,
          error: "Workflow not found.",
        },
        { status: 404 }
      )
    }

    // --------------------------------------------------------
    // LOAD STEPS
    // --------------------------------------------------------

    const stepsData = await hasuraRequest(
      GET_WORKFLOW_STEPS,
      { workflowId },
      accessToken
    )

    const steps = (
      stepsData.workflow_steps || []
    ) as WorkflowStep[]

    if (!steps.length) {
      return NextResponse.json(
        {
          success: false,
          error: "This workflow has no steps.",
        },
        { status: 400 }
      )
    }

    // --------------------------------------------------------
    // CREATE WORKFLOW RUN
    // --------------------------------------------------------

    const runData = await hasuraRequest(
      CREATE_WORKFLOW_RUN,
      {
        workflowId,
        triggerType: "manual",
        status: "running",
      },
      accessToken
    )

    workflowRunId = runData.insert_workflow_runs_one.id

    // workflowRunId is now guaranteed to exist.
    const currentRunId: string = workflowRunId!

    // --------------------------------------------------------
    // WORKFLOW CONTEXT
    // --------------------------------------------------------

    const context: JsonObject = {
      ...inputVariables,
      input:
        inputVariables.input ??
        inputVariables.customer_email ??
        "",
      steps: {},
    }

    const results: JsonObject[] = []

    // --------------------------------------------------------
    // EXECUTE STEPS
    // --------------------------------------------------------

    for (const step of steps) {
      const config = step.config || {}

      let stepInput: any = null
      let stepOutput: any = null

      const stepRunData = await hasuraRequest(
        CREATE_STEP_RUN,
        {
          workflowRunId: currentRunId,
          workflowStepId: step.id,
          status: "running",
          input: context,
          output: null,
          error: null,
        },
        accessToken
      )

      const stepRunId =
        stepRunData.insert_step_runs_one.id

      try {
        // ====================================================
        // STEP TYPE: AI AGENT
        // ====================================================

        if (step.type === "llm_call") {
          const inputTemplate = String(
            config.input || "{{customer_email}}"
          )

          stepInput = replaceVariables(
            inputTemplate,
            context
          )

          const result = await callGroq(
            config,
            stepInput
          )

          stepOutput = result.content

          context[`step_${step.position}_model`] =
            result.model

          saveStepOutput(context, step, stepOutput)
        }

        // ====================================================
        // STEP TYPE: HTTP REQUEST
        // ====================================================

        else if (step.type === "http_request") {
          stepInput = {
            url: replaceVariables(
              String(
                config.url ||
                  "https://jsonplaceholder.typicode.com/posts/1"
              ),
              context
            ),
            method: String(
              config.method || "GET"
            ).toUpperCase(),
            retries: Number(config.retries ?? 0),
          }

          stepOutput = await executeHttpRequest(
            config,
            context
          )

          context.http_response = stepOutput

          saveStepOutput(context, step, stepOutput)
        }

        // ====================================================
        // STEP TYPE: CONDITIONAL BRANCH
        // ====================================================

        else if (
          step.type === "conditional_branch"
        ) {
          const field = String(
            config.field || "output"
          )

          const operator = String(
            config.operator || "contains"
          )

          const expectedValue = config.value ?? ""

          const fieldValue = getNestedValue(
            context,
            field
          )

          const comparableValue =
            typeof fieldValue === "object"
              ? JSON.stringify(fieldValue)
              : fieldValue

          const matched = evaluateCondition(
            comparableValue,
            operator,
            expectedValue
          )

          stepInput = {
            field,
            fieldValue: comparableValue,
            operator,
            value: expectedValue,
          }

          stepOutput = {
            matched,
            field,
            operator,
            value: expectedValue,
          }

          context.condition_result = matched

          saveStepOutput(context, step, stepOutput)
        }

        // ====================================================
        // STEP TYPE: DATABASE WRITE
        // ====================================================

        else if (step.type === "db_write") {
          const table = String(
            config.table || "workflow_records"
          ).trim()

          if (table !== "workflow_records") {
            throw new Error(
              "Database Write currently supports the workflow_records table only."
            )
          }

          let recordData: any

          try {
            recordData = resolveJsonTemplate(
              String(config.data || "{}"),
              context
            )
          } catch {
            throw new Error(
              "Database Write data must be valid JSON after variable replacement."
            )
          }

          const writeResult = await hasuraRequest(
            CREATE_WORKFLOW_RECORD,
            {
              workflowId,
              workflowRunId: currentRunId,
              data: recordData,
            },
            accessToken
          )

          const record =
            writeResult.insert_workflow_records_one

          stepInput = {
            table,
            data: recordData,
          }

          stepOutput = {
            success: true,
            table,
            recordId: record?.id || null,
            data: recordData,
          }

          context.db_write = stepOutput

          saveStepOutput(context, step, stepOutput)
        }

        // ====================================================
        // STEP TYPE: NOTIFICATION
        // ====================================================

        else if (step.type === "notify") {
          stepOutput = await executeNotification(
            config,
            context,
            workflowId,
            currentRunId,
            step
          )

          stepInput = {
            url: stepOutput.webhookUrl,
            title: stepOutput.title,
            message: stepOutput.message,
          }

          context.notification = stepOutput

          saveStepOutput(context, step, stepOutput)
        }

        // ====================================================
        // STEP TYPE: APPROVAL GATE
        // ====================================================

        else if (step.type === "approval_gate") {
          throw new Error(
            "Approval Gate execution is not implemented yet."
          )
        }

        // ====================================================
        // UNKNOWN STEP
        // ====================================================

        else {
          throw new Error(
            `Unsupported workflow step type: ${step.type}`
          )
        }

        // ----------------------------------------------------
        // MARK STEP COMPLETED
        // ----------------------------------------------------

        await hasuraRequest(
          UPDATE_STEP_RUN,
          {
            id: stepRunId,
            status: "completed",
            output: {
              result: stepOutput,
            },
            error: null,
          },
          accessToken
        )

        results.push({
          stepId: step.id,
          position: step.position,
          type: step.type,
          status: "completed",
          input: stepInput,
          output: stepOutput,
        })
      } catch (stepError) {
        const message =
          stepError instanceof Error
            ? stepError.message
            : "Step execution failed."

        console.error(
          `Step ${step.position} failed:`,
          stepError
        )

        // ----------------------------------------------------
        // MARK STEP FAILED
        // ----------------------------------------------------

        await hasuraRequest(
          UPDATE_STEP_RUN,
          {
            id: stepRunId,
            status: "failed",
            output: null,
            error: message,
          },
          accessToken
        )

        // ----------------------------------------------------
        // MARK WORKFLOW FAILED
        // ----------------------------------------------------

        await hasuraRequest(
          UPDATE_WORKFLOW_RUN,
          {
            id: currentRunId,
            status: "failed",
            error: message,
          },
          accessToken
        )

        return NextResponse.json(
          {
            success: false,
            workflowRunId: currentRunId,
            workflow: {
              id: workflow.id,
              name: workflow.name,
            },
            error: message,
            results,
            context,
          },
          { status: 500 }
        )
      }
    }

    // --------------------------------------------------------
    // ALL STEPS COMPLETED
    // --------------------------------------------------------

    await hasuraRequest(
      UPDATE_WORKFLOW_RUN,
      {
        id: currentRunId,
        status: "completed",
        error: null,
      },
      accessToken
    )

    return NextResponse.json({
      success: true,
      workflowRunId: currentRunId,
      workflow: {
        id: workflow.id,
        name: workflow.name,
      },
      results,
      output: context.output ?? null,
      context,
    })
  } catch (error) {
    console.error(
      "Workflow execution error:",
      error
    )

    const message =
      error instanceof Error
        ? error.message
        : "Workflow execution failed."

    if (workflowRunId && accessToken) {
      try {
        await hasuraRequest(
          UPDATE_WORKFLOW_RUN,
          {
            id: workflowRunId,
            status: "failed",
            error: message,
          },
          accessToken
        )
      } catch (updateError) {
        console.error(
          "Failed to update workflow run:",
          updateError
        )
      }
    }

    return NextResponse.json(
      {
        success: false,
        workflowRunId,
        error: message,
      },
      { status: 500 }
    )
  }
}
