"use client"

import { useEffect, useRef, useState } from "react"
import { useParams, useRouter } from "next/navigation"
import { gql } from "graphql-request"
import { getGraphQLClient } from "@/lib/graphql"
import { nhost } from "@/lib/nhost"

type Workflow = {
  id: string
  name: string
  description: string | null
  org_id: string
}

type StepConfig = {
  name?: string
  description?: string

  // AI Agent
  model?: string
  system_prompt?: string
  input?: string
  temperature?: number
  output_format?: string

  // HTTP Request
  url?: string
  method?: string
  retries?: number
  headers?: Record<string, string>
  body?: string

  // Notification
  notification_url?: string
  notification_title?: string
  notification_message?: string
  notification_retries?: number

  // Conditional Branch
  field?: string
  operator?: string
  value?: string

  [key: string]: unknown
}

type WorkflowStep = {
  id: string
  workflow_id: string
  position: number
  type: string
  config: StepConfig | null
  created_at: string
}

type WorkflowResponse = {
  workflows_by_pk: Workflow | null
}

type WorkflowStepsResponse = {
  workflow_steps: WorkflowStep[]
}

type CreateStepResponse = {
  insert_workflow_steps_one: WorkflowStep
}

type UpdateStepResponse = {
  update_workflow_steps_by_pk: WorkflowStep | null
}

type DeleteStepResponse = {
  delete_workflow_steps_by_pk: {
    id: string
  } | null
}

type RunWorkflowResponse = {
  success: boolean
  workflowRunId: string | null
  workflow?: {
    id: string
    name: string
  }
  results?: any[]
  output?: any
  error?: string
}

const GET_WORKFLOW = gql`
  query GetWorkflow($id: uuid!) {
    workflows_by_pk(id: $id) {
      id
      name
      description
      org_id
    }
  }
`

const GET_WORKFLOW_STEPS = gql`
  query GetWorkflowSteps($workflowId: uuid!) {
    workflow_steps(
      where: { workflow_id: { _eq: $workflowId } }
      order_by: { position: asc }
    ) {
      id
      workflow_id
      position
      type
      config
      created_at
    }
  }
`

const CREATE_WORKFLOW_STEP = gql`
  mutation CreateWorkflowStep(
    $workflowId: uuid!
    $position: Int!
    $type: String!
    $config: jsonb
  ) {
    insert_workflow_steps_one(
      object: {
        workflow_id: $workflowId
        position: $position
        type: $type
        config: $config
      }
    ) {
      id
      workflow_id
      position
      type
      config
      created_at
    }
  }
`

const UPDATE_WORKFLOW_STEP = gql`
  mutation UpdateWorkflowStep(
    $id: uuid!
    $config: jsonb!
  ) {
    update_workflow_steps_by_pk(
      pk_columns: {
        id: $id
      }
      _set: {
        config: $config
      }
    ) {
      id
      workflow_id
      position
      type
      config
      created_at
    }
  }
`

const DELETE_WORKFLOW_STEP = gql`
  mutation DeleteWorkflowStep($id: uuid!) {
    delete_workflow_steps_by_pk(id: $id) {
      id
    }
  }
`

const STEP_TYPES = [
  {
    value: "llm_call",
    label: "AI Agent",
    icon: "🤖",
    description: "Use an AI model to process information.",
  },
  {
    value: "http_request",
    label: "HTTP Request",
    icon: "🌐",
    description: "Call an external API.",
  },
  {
    value: "db_write",
    label: "Database Write",
    icon: "🗄️",
    description: "Write information to a database.",
  },
  {
    value: "notify",
    label: "Notification",
    icon: "🔔",
    description: "Send a notification.",
  },
  {
    value: "conditional_branch",
    label: "Conditional Branch",
    icon: "🔀",
    description: "Choose a path based on a condition.",
  },
  {
    value: "approval_gate",
    label: "Approval Gate",
    icon: "👤",
    description: "Wait for an approval before continuing.",
  },
]

export default function WorkflowPage() {
  const router = useRouter()
  const params = useParams()

  const workflowId = params.id as string

  const [workflow, setWorkflow] =
    useState<Workflow | null>(null)

  const [steps, setSteps] =
    useState<WorkflowStep[]>([])

  const [loading, setLoading] =
    useState(true)

  const [addingStep, setAddingStep] =
    useState(false)

  const [savingConfig, setSavingConfig] =
    useState(false)

  const [deletingStepId, setDeletingStepId] =
    useState<string | null>(null)

  const [runningWorkflow, setRunningWorkflow] =
    useState(false)

  const [showAddStep, setShowAddStep] =
    useState(false)

  const addStepSectionRef =
    useRef<HTMLElement | null>(null)

  const [selectedStep, setSelectedStep] =
    useState<WorkflowStep | null>(null)

  const [stepName, setStepName] =
    useState("")

  const [stepType, setStepType] =
    useState("llm_call")

  const [stepDescription, setStepDescription] =
    useState("")

  // AI Agent
  const [model, setModel] =
    useState("llama-3.3-70b-versatile")

  const [systemPrompt, setSystemPrompt] =
    useState(
      "You are a helpful customer support AI. Analyze customer messages carefully and provide accurate, professional responses."
    )

  const [input, setInput] =
    useState("{{customer_email}}")

  const [temperature, setTemperature] =
    useState("0.7")

  const [outputFormat, setOutputFormat] =
    useState("text")

  // HTTP Request
  const [httpUrl, setHttpUrl] =
    useState("")

  const [httpMethod, setHttpMethod] =
    useState("GET")

  const [httpRetries, setHttpRetries] =
    useState("3")

  // Conditional Branch
  const [conditionField, setConditionField] =
    useState("output")

  const [conditionOperator, setConditionOperator] =
    useState("contains")

  const [conditionValue, setConditionValue] =
    useState("order")

  // Notification
  const [notificationUrl, setNotificationUrl] = useState("")
  const [notificationTitle, setNotificationTitle] = useState("Workflow Notification")
  const [notificationMessage, setNotificationMessage] = useState("{{steps.2.output}}")
  const [notificationRetries, setNotificationRetries] = useState("2")

  const [customerEmail, setCustomerEmail] =
    useState(
      "Hello, I am having an issue with my order. Can you please help me?"
    )

  const [runResult, setRunResult] =
    useState<RunWorkflowResponse | null>(null)

  const [error, setError] =
    useState("")

  useEffect(() => {
    if (!showAddStep) {
      return
    }

    const timer = window.setTimeout(() => {
      addStepSectionRef.current?.scrollIntoView({
        behavior: "smooth",
        block: "start",
      })
    }, 0)

    return () => {
      window.clearTimeout(timer)
    }
  }, [showAddStep])

  useEffect(() => {
    async function loadWorkflow() {
      try {
        setLoading(true)
        setError("")

        const user = nhost.auth.getUser()

        if (!user) {
          router.replace("/")
          return
        }

        const client =
          await getGraphQLClient()

        const workflowData =
          await client.request<WorkflowResponse>(
            GET_WORKFLOW,
            {
              id: workflowId,
            }
          )

        if (!workflowData.workflows_by_pk) {
          setError("Workflow not found.")
          return
        }

        setWorkflow(
          workflowData.workflows_by_pk
        )

        const stepsData =
          await client.request<WorkflowStepsResponse>(
            GET_WORKFLOW_STEPS,
            {
              workflowId,
            }
          )

        setSteps(
          stepsData.workflow_steps || []
        )
      } catch (err) {
        console.error(
          "Load workflow error:",
          err
        )

        if (err instanceof Error) {
          setError(err.message)
        } else {
          setError(
            "Failed to load workflow."
          )
        }
      } finally {
        setLoading(false)
      }
    }

    if (workflowId) {
      loadWorkflow()
    }
  }, [workflowId, router])

  function handleOpenAddStep() {
    setError("")
    setSelectedStep(null)
    resetStepForm()
    setShowAddStep(true)
  }

  /*
   * ======================================================
   * RESET CONFIGURATION FORM
   * ======================================================
   */

  function resetStepForm() {
    setStepName("")
    setStepType("llm_call")
    setStepDescription("")

    setModel(
      "llama-3.3-70b-versatile"
    )

    setSystemPrompt(
      "You are a helpful customer support AI. Analyze customer messages carefully and provide accurate, professional responses."
    )

    setInput("{{customer_email}}")
    setTemperature("0.7")
    setOutputFormat("text")

    setHttpUrl("")
    setHttpMethod("GET")
    setHttpRetries("3")

    setConditionField("output")
    setConditionOperator("contains")
    setConditionValue("order")

    setNotificationUrl("")
    setNotificationTitle("Workflow Notification")
    setNotificationMessage("{{steps.2.output}}")
    setNotificationRetries("2")
  }

  /*
   * ======================================================
   * RUN WORKFLOW
   * ======================================================
   */

  async function handleRunWorkflow() {
    setError("")
    setRunResult(null)

    if (steps.length === 0) {
      setError(
        "Add at least one workflow step before running."
      )
      return
    }

    try {
      setRunningWorkflow(true)

      const user = nhost.auth.getUser()

      if (!user) {
        router.replace("/")
        return
      }

      const session =
        nhost.getUserSession()

      const accessToken =
        session?.accessToken

      if (!accessToken) {
        throw new Error(
          "Your session has expired. Please sign in again."
        )
      }

      const response = await fetch(
        "/api/workflows/run",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${accessToken}`,
          },
          body: JSON.stringify({
            workflowId,
            variables: {
              customer_email:
                customerEmail,
            },
          }),
        }
      )

      const data =
        (await response.json()) as RunWorkflowResponse

      if (!response.ok || !data.success) {
        throw new Error(
          data.error ||
            "Workflow execution failed."
        )
      }

      setRunResult(data)
    } catch (err) {
      console.error(
        "Run workflow error:",
        err
      )

      if (err instanceof Error) {
        setError(err.message)
      } else {
        setError(
          "Failed to run workflow."
        )
      }
    } finally {
      setRunningWorkflow(false)
    }
  }

  /*
   * ======================================================
   * CREATE STEP CONFIG
   * ======================================================
   */

  function buildStepConfig(): StepConfig {
    const config: StepConfig = {
      name: stepName.trim(),
      description:
        stepDescription.trim() ||
        undefined,
    }

    if (stepType === "llm_call") {
      config.model = model
      config.system_prompt =
        systemPrompt
      config.input = input
      config.temperature =
        Number(temperature)
      config.output_format =
        outputFormat
    }

    if (stepType === "http_request") {
      config.url = httpUrl.trim()
      config.method = httpMethod
      config.retries = Number(httpRetries)
    }

    if (
      stepType ===
      "conditional_branch"
    ) {
      config.field =
        conditionField.trim()
      config.operator =
        conditionOperator
      config.value =
        conditionValue
    }

    if (stepType === "notify") {
      config.notification_url = notificationUrl.trim()
      config.notification_title = notificationTitle.trim()
      config.notification_message = notificationMessage
      config.notification_retries = Number(notificationRetries)
    }

    return config
  }

  /*
   * ======================================================
   * ADD STEP
   * ======================================================
   */

  async function handleAddStep() {
    setError("")

    if (!stepName.trim()) {
      setError(
        "Please enter a step name."
      )
      return
    }

    if (
      stepType ===
        "http_request" &&
      !httpUrl.trim()
    ) {
      setError(
        "Please enter an HTTP request URL."
      )
      return
    }

    if (
      stepType ===
        "conditional_branch" &&
      !conditionField.trim()
    ) {
      setError(
        "Please enter the condition field."
      )
      return
    }

    if (stepType === "notify" && !notificationUrl.trim()) {
      setError("Please enter a notification webhook URL.")
      return
    }

    if (stepType === "notify" && !notificationMessage.trim()) {
      setError("Please enter a notification message.")
      return
    }

    try {
      setAddingStep(true)

      const user = nhost.auth.getUser()

      if (!user) {
        router.replace("/")
        return
      }

      const client =
        await getGraphQLClient()

      const nextPosition =
        steps.length > 0
          ? Math.max(
              ...steps.map(
                (step) => step.position
              )
            ) + 1
          : 1

      const config =
        buildStepConfig()

      const result =
        await client.request<CreateStepResponse>(
          CREATE_WORKFLOW_STEP,
          {
            workflowId,
            position: nextPosition,
            type: stepType,
            config,
          }
        )

      setSteps((currentSteps) => [
        ...currentSteps,
        result.insert_workflow_steps_one,
      ])

      resetStepForm()
      setShowAddStep(false)
    } catch (err) {
      console.error(
        "Create workflow step error:",
        err
      )

      if (err instanceof Error) {
        setError(err.message)
      } else {
        setError(
          "Failed to create workflow step."
        )
      }
    } finally {
      setAddingStep(false)
    }
  }

  /*
   * ======================================================
   * OPEN CONFIGURATION
   * ======================================================
   */

  function openStepConfiguration(
    step: WorkflowStep
  ) {
    setError("")
    setSelectedStep(step)

    const config =
      step.config || {}

    setStepName(
      config.name ||
        `Step ${step.position}`
    )

    setStepDescription(
      config.description || ""
    )

    setStepType(step.type)

    // AI Agent
    setModel(
      config.model ||
        "llama-3.3-70b-versatile"
    )

    setSystemPrompt(
      config.system_prompt ||
        "You are a helpful customer support AI. Analyze customer messages carefully and provide accurate, professional responses."
    )

    setInput(
      config.input ||
        "{{customer_email}}"
    )

    setTemperature(
      String(
        config.temperature ??
          0.7
      )
    )

    setOutputFormat(
      config.output_format ||
        "text"
    )

    // HTTP Request
    setHttpUrl(
      config.url || ""
    )

    setHttpMethod(
      config.method || "GET"
    )

    setHttpRetries(
      String(
        config.retries ?? 3
      )
    )

    // Conditional Branch
    setConditionField(
      config.field || "output"
    )

    setConditionOperator(
      config.operator ||
        "contains"
    )

    setConditionValue(
      config.value || "order"
    )

    setNotificationUrl(config.notification_url || "")
    setNotificationTitle(config.notification_title || "Workflow Notification")
    setNotificationMessage(config.notification_message || "{{steps.2.output}}")
    setNotificationRetries(String(config.notification_retries ?? 2))
  }

  /*
   * ======================================================
   * SAVE CONFIGURATION
   * ======================================================
   */

  async function handleSaveConfiguration() {
    if (!selectedStep) {
      return
    }

    setError("")

    if (!stepName.trim()) {
      setError(
        "Step name cannot be empty."
      )
      return
    }

    if (
      selectedStep?.type ===
        "http_request" &&
      !httpUrl.trim()
    ) {
      setError(
        "HTTP Request URL cannot be empty."
      )
      return
    }

    if (selectedStep?.type === "notify" && !notificationUrl.trim()) {
      setError("Notification webhook URL cannot be empty.")
      return
    }

    if (selectedStep?.type === "notify" && !notificationMessage.trim()) {
      setError("Notification message cannot be empty.")
      return
    }

    try {
      setSavingConfig(true)

      const user = nhost.auth.getUser()

      if (!user) {
        router.replace("/")
        return
      }

      const client =
        await getGraphQLClient()

      const config =
        buildStepConfig()

      const result =
        await client.request<UpdateStepResponse>(
          UPDATE_WORKFLOW_STEP,
          {
            id: selectedStep.id,
            config,
          }
        )

      if (
        !result.update_workflow_steps_by_pk
      ) {
        throw new Error(
          "Unable to update workflow step."
        )
      }

      const updatedStep =
        result.update_workflow_steps_by_pk

      setSteps((currentSteps) =>
        currentSteps.map((step) =>
          step.id === updatedStep.id
            ? updatedStep
            : step
        )
      )

      setSelectedStep(null)
    } catch (err) {
      console.error(
        "Save configuration error:",
        err
      )

      if (err instanceof Error) {
        setError(err.message)
      } else {
        setError(
          "Failed to save configuration."
        )
      }
    } finally {
      setSavingConfig(false)
    }
  }

  /*
   * ======================================================
   * DELETE STEP
   * ======================================================
   */

  async function handleDeleteStep(
    stepId: string
  ) {
    const confirmed =
      window.confirm(
        "Are you sure you want to delete this step?"
      )

    if (!confirmed) {
      return
    }

    try {
      setError("")
      setDeletingStepId(stepId)

      const user = nhost.auth.getUser()

      if (!user) {
        router.replace("/")
        return
      }

      const client =
        await getGraphQLClient()

      await client.request<DeleteStepResponse>(
        DELETE_WORKFLOW_STEP,
        {
          id: stepId,
        }
      )

      setSteps((currentSteps) =>
        currentSteps.filter(
          (step) =>
            step.id !== stepId
        )
      )

      if (
        selectedStep?.id === stepId
      ) {
        setSelectedStep(null)
      }
    } catch (err) {
      console.error(
        "Delete workflow step error:",
        err
      )

      if (err instanceof Error) {
        setError(err.message)
      } else {
        setError(
          "Failed to delete workflow step."
        )
      }
    } finally {
      setDeletingStepId(null)
    }
  }

  /*
   * ======================================================
   * LOADING
   * ======================================================
   */

  if (loading) {
    return (
      <main className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="text-center">
          <div className="text-lg font-semibold text-gray-900">
            Loading workflow...
          </div>

          <p className="mt-2 text-sm text-gray-600">
            Please wait.
          </p>
        </div>
      </main>
    )
  }

  /*
   * ======================================================
   * WORKFLOW NOT FOUND
   * ======================================================
   */

  if (!workflow) {
    return (
      <main className="min-h-screen bg-gray-50">
        <header className="border-b border-gray-200 bg-white">
          <div className="max-w-6xl mx-auto px-6 py-4">
            <button
              onClick={() =>
                router.push(
                  "/dashboard"
                )
              }
              className="text-sm font-semibold text-gray-700 hover:text-gray-950"
            >
              ← Back to Dashboard
            </button>
          </div>
        </header>

        <section className="max-w-3xl mx-auto px-6 py-12">
          <div className="bg-white border border-gray-200 rounded-xl p-8">
            <h1 className="text-2xl font-bold text-gray-950">
              Workflow not found
            </h1>

            <p className="mt-2 text-gray-600">
              {error ||
                "This workflow could not be found."}
            </p>
          </div>
        </section>
      </main>
    )
  }

  /*
   * ======================================================
   * MAIN UI
   * ======================================================
   */

  return (
    <main className="min-h-screen bg-gray-50">

      {/* HEADER */}

      <header className="border-b border-gray-200 bg-white">
        <div className="max-w-6xl mx-auto px-6 py-4 flex items-center justify-between">

          <button
            onClick={() =>
              router.push(
                "/dashboard"
              )
            }
            className="text-sm font-semibold text-gray-700 hover:text-gray-950"
          >
            ← Back to Dashboard
          </button>

          <button
            onClick={handleRunWorkflow}
            disabled={
              runningWorkflow ||
              steps.length === 0
            }
            className="px-5 py-3 rounded-lg bg-green-600 text-white font-semibold hover:bg-green-700 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {runningWorkflow
              ? "Running..."
              : "▶ Run Workflow"}
          </button>

        </div>
      </header>

      {/* MAIN */}

      <section className="max-w-6xl mx-auto px-6 py-10">

        {/* WORKFLOW TITLE */}

        <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-6 mb-8">

          <div>
            <h1 className="text-3xl font-bold text-gray-950">
              {workflow.name}
            </h1>

            <p className="mt-2 text-gray-600 max-w-2xl">
              {workflow.description ||
                "No description provided."}
            </p>
          </div>

          <button
            onClick={handleOpenAddStep}
            className="shrink-0 px-5 py-3 rounded-lg bg-gray-950 text-white font-semibold hover:bg-gray-800 transition"
          >
            + Add Step
          </button>

        </div>

        {/* TEST WORKFLOW */}

        <section className="mb-8 bg-white border border-gray-200 rounded-xl shadow-sm p-6">

          <h2 className="text-xl font-bold text-gray-950">
            Test Workflow
          </h2>

          <p className="mt-1 text-sm text-gray-600">
            Provide the customer message that will be passed to the AI Agent.
          </p>

          <textarea
            value={customerEmail}
            onChange={(e) =>
              setCustomerEmail(
                e.target.value
              )
            }
            rows={4}
            className="mt-4 w-full rounded-lg border border-gray-300 px-4 py-3 text-gray-950 outline-none focus:border-gray-900 focus:ring-1 focus:ring-gray-900"
            placeholder="Enter customer email/message..."
          />

          <div className="mt-4">
            <button
              onClick={handleRunWorkflow}
              disabled={
                runningWorkflow ||
                steps.length === 0
              }
              className="px-5 py-3 rounded-lg bg-green-600 text-white font-semibold hover:bg-green-700 disabled:opacity-50"
            >
              {runningWorkflow
                ? "Running workflow..."
                : "▶ Run Test"}
            </button>
          </div>

        </section>

        {/* ERROR */}

        {error && (
          <div className="mb-6 rounded-lg border border-red-200 bg-red-50 p-4">
            <p className="text-sm font-medium text-red-700">
              {error}
            </p>
          </div>
        )}

        {/* RUN RESULT */}

        {runResult && (
          <section className="mb-8 bg-white border border-green-200 rounded-xl shadow-sm p-6">

            <div className="flex items-center justify-between">

              <div>
                <h2 className="text-xl font-bold text-gray-950">
                  Workflow Result
                </h2>

                <p className="mt-1 text-sm text-green-600 font-medium">
                  ✓ Workflow completed successfully
                </p>
              </div>

              <span className="text-xs text-gray-500">
                Run ID:{" "}
                {runResult.workflowRunId}
              </span>

            </div>

            <div className="mt-5">

              <h3 className="text-sm font-semibold text-gray-900">
                AI Output
              </h3>

              <pre className="mt-2 whitespace-pre-wrap rounded-lg bg-gray-50 border border-gray-200 p-4 text-sm text-gray-800 overflow-x-auto">
                {typeof runResult.output ===
                "string"
                  ? runResult.output
                  : JSON.stringify(
                      runResult.output,
                      null,
                      2
                    )}
              </pre>

            </div>

          </section>
        )}

        {/* ADD STEP */}

        {showAddStep && (
          <section
            ref={addStepSectionRef}
            className="mb-8 scroll-mt-6 bg-white border border-gray-200 rounded-xl shadow-sm p-6"
          >

            <h2 className="text-xl font-bold text-gray-950">
              Add Workflow Step
            </h2>

            <p className="mt-1 text-sm text-gray-600">
              Add a step that will become part of this AI workflow.
            </p>

            <div className="mt-6 space-y-6">

              {/* STEP NAME */}

              <div>
                <label className="block text-sm font-semibold text-gray-900 mb-2">
                  Step Name
                </label>

                <input
                  type="text"
                  value={stepName}
                  onChange={(e) =>
                    setStepName(
                      e.target.value
                    )
                  }
                  placeholder="e.g. Analyze Customer Email"
                  disabled={addingStep}
                  className="w-full rounded-lg border border-gray-300 bg-white px-4 py-3 text-gray-950 placeholder-gray-500 outline-none focus:border-gray-900 focus:ring-1 focus:ring-gray-900 disabled:bg-gray-100"
                />
              </div>

              {/* STEP TYPE */}

              <div>
                <label className="block text-sm font-semibold text-gray-900 mb-2">
                  Step Type
                </label>

                <select
                  value={stepType}
                  onChange={(e) =>
                    setStepType(
                      e.target.value
                    )
                  }
                  disabled={addingStep}
                  className="w-full rounded-lg border border-gray-300 bg-white px-4 py-3 text-gray-950 outline-none focus:border-gray-900 focus:ring-1 focus:ring-gray-900"
                >
                  {STEP_TYPES.map(
                    (type) => (
                      <option
                        key={type.value}
                        value={
                          type.value
                        }
                      >
                        {type.icon}{" "}
                        {type.label}
                      </option>
                    )
                  )}
                </select>
              </div>

              {/* DESCRIPTION */}

              <div>
                <label className="block text-sm font-semibold text-gray-900 mb-2">
                  Description
                </label>

                <textarea
                  value={
                    stepDescription
                  }
                  onChange={(e) =>
                    setStepDescription(
                      e.target.value
                    )
                  }
                  placeholder="Describe what this step should do..."
                  rows={4}
                  disabled={addingStep}
                  className="w-full rounded-lg border border-gray-300 bg-white px-4 py-3 text-gray-950 placeholder-gray-500 outline-none focus:border-gray-900 focus:ring-1 focus:ring-gray-900"
                />
              </div>

              {/* AI CONFIG */}

              {stepType ===
                "llm_call" && (
                <div className="border-t border-gray-200 pt-6 space-y-6">

                  <h3 className="text-lg font-bold text-gray-950">
                    AI Agent Configuration
                  </h3>

                  <div>
                    <label className="block text-sm font-semibold text-gray-900 mb-2">
                      Model
                    </label>

                    <select
                      value={model}
                      onChange={(e) =>
                        setModel(
                          e.target.value
                        )
                      }
                      className="w-full rounded-lg border border-gray-300 bg-white px-4 py-3 text-gray-950"
                    >
                      <option value="llama-3.3-70b-versatile">
                        Llama 3.3 70B
                      </option>

                      <option value="llama-3.1-8b-instant">
                        Llama 3.1 8B
                      </option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-sm font-semibold text-gray-900 mb-2">
                      System Prompt
                    </label>

                    <textarea
                      value={
                        systemPrompt
                      }
                      onChange={(e) =>
                        setSystemPrompt(
                          e.target.value
                        )
                      }
                      rows={6}
                      className="w-full rounded-lg border border-gray-300 px-4 py-3 text-gray-950"
                    />
                  </div>

                  <div>
                    <label className="block text-sm font-semibold text-gray-900 mb-2">
                      Input
                    </label>

                    <textarea
                      value={input}
                      onChange={(e) =>
                        setInput(
                          e.target.value
                        )
                      }
                      rows={3}
                      className="w-full rounded-lg border border-gray-300 px-4 py-3 text-gray-950"
                    />

                    <p className="mt-2 text-xs text-gray-500">
                      Example:{" "}
                      <code>
                        {"{{customer_email}}"}
                      </code>
                    </p>
                  </div>

                  <div>
                    <div className="flex justify-between">

                      <label className="text-sm font-semibold text-gray-900">
                        Temperature
                      </label>

                      <span className="text-sm font-semibold">
                        {temperature}
                      </span>

                    </div>

                    <input
                      type="range"
                      min="0"
                      max="1"
                      step="0.1"
                      value={
                        temperature
                      }
                      onChange={(e) =>
                        setTemperature(
                          e.target.value
                        )
                      }
                      className="w-full mt-3"
                    />

                    <div className="flex justify-between text-xs text-gray-500">
                      <span>
                        Precise
                      </span>
                      <span>
                        Creative
                      </span>
                    </div>
                  </div>

                  <div>
                    <label className="block text-sm font-semibold text-gray-900 mb-2">
                      Output Format
                    </label>

                    <select
                      value={
                        outputFormat
                      }
                      onChange={(e) =>
                        setOutputFormat(
                          e.target.value
                        )
                      }
                      className="w-full rounded-lg border border-gray-300 bg-white px-4 py-3 text-gray-950"
                    >
                      <option value="text">
                        Text
                      </option>

                      <option value="json">
                        JSON
                      </option>
                    </select>
                  </div>

                </div>
              )}

              {/* HTTP CONFIG */}

              {stepType ===
                "http_request" && (
                <div className="border-t border-gray-200 pt-6 space-y-6">

                  <h3 className="text-lg font-bold text-gray-950">
                    HTTP Request Configuration
                  </h3>

                  <div>
                    <label className="block text-sm font-semibold text-gray-900 mb-2">
                      URL
                    </label>

                    <input
                      type="url"
                      value={httpUrl}
                      onChange={(e) =>
                        setHttpUrl(
                          e.target.value
                        )
                      }
                      placeholder="https://jsonplaceholder.typicode.com/posts/1"
                      className="w-full rounded-lg border border-gray-300 px-4 py-3 text-gray-950"
                    />
                  </div>

                  <div>
                    <label className="block text-sm font-semibold text-gray-900 mb-2">
                      Method
                    </label>

                    <select
                      value={
                        httpMethod
                      }
                      onChange={(e) =>
                        setHttpMethod(
                          e.target.value
                        )
                      }
                      className="w-full rounded-lg border border-gray-300 bg-white px-4 py-3 text-gray-950"
                    >
                      <option value="GET">
                        GET
                      </option>

                      <option value="POST">
                        POST
                      </option>

                      <option value="PUT">
                        PUT
                      </option>

                      <option value="PATCH">
                        PATCH
                      </option>

                      <option value="DELETE">
                        DELETE
                      </option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-sm font-semibold text-gray-900 mb-2">
                      Retries
                    </label>

                    <input
                      type="number"
                      min="0"
                      max="10"
                      value={
                        httpRetries
                      }
                      onChange={(e) =>
                        setHttpRetries(
                          e.target.value
                        )
                      }
                      className="w-full rounded-lg border border-gray-300 px-4 py-3 text-gray-950"
                    />

                    <p className="mt-2 text-xs text-gray-500">
                      Number of times to retry if the request fails.
                    </p>
                  </div>

                </div>
              )}

              {/* NOTIFICATION CONFIG */}

              {stepType === "notify" && (
                <div className="border-t border-gray-200 pt-6 space-y-6">
                  <h3 className="text-lg font-bold text-gray-950">Notification Configuration</h3>

                  <div className="rounded-lg border border-blue-200 bg-blue-50 p-4">
                    <p className="text-sm text-blue-800">
                      Send a webhook notification when this step executes.
                    </p>
                  </div>

                  <div>
                    <label className="block text-sm font-semibold text-gray-900 mb-2">Webhook URL</label>
                    <input type="url" value={notificationUrl} onChange={(e) => setNotificationUrl(e.target.value)} placeholder="https://webhook.site/your-unique-url" className="w-full rounded-lg border border-gray-300 px-4 py-3 text-gray-950" />
                  </div>

                  <div>
                    <label className="block text-sm font-semibold text-gray-900 mb-2">Notification Title</label>
                    <input type="text" value={notificationTitle} onChange={(e) => setNotificationTitle(e.target.value)} placeholder="Workflow Notification" className="w-full rounded-lg border border-gray-300 px-4 py-3 text-gray-950" />
                  </div>

                  <div>
                    <label className="block text-sm font-semibold text-gray-900 mb-2">Message</label>
                    <textarea value={notificationMessage} onChange={(e) => setNotificationMessage(e.target.value)} rows={5} placeholder="{{steps.2.output}}" className="w-full rounded-lg border border-gray-300 px-4 py-3 text-gray-950" />
                    <p className="mt-2 text-xs text-gray-500">Supports workflow variables such as {"{{input}}"}, {"{{steps.2.output}}"}, and {"{{http_response.status}}"}.</p>
                  </div>

                  <div>
                    <label className="block text-sm font-semibold text-gray-900 mb-2">Retries</label>
                    <input type="number" min="0" max="10" value={notificationRetries} onChange={(e) => setNotificationRetries(e.target.value)} className="w-full rounded-lg border border-gray-300 px-4 py-3 text-gray-950" />
                    <p className="mt-2 text-xs text-gray-500">Number of times to retry if the webhook fails.</p>
                  </div>
                </div>
              )}

              {/* CONDITIONAL CONFIG */}

              {stepType ===
                "conditional_branch" && (
                <div className="border-t border-gray-200 pt-6 space-y-6">

                  <h3 className="text-lg font-bold text-gray-950">
                    Conditional Branch Configuration
                  </h3>

                  <div>
                    <label className="block text-sm font-semibold text-gray-900 mb-2">
                      Field
                    </label>

                    <input
                      type="text"
                      value={
                        conditionField
                      }
                      onChange={(e) =>
                        setConditionField(
                          e.target.value
                        )
                      }
                      placeholder="output"
                      className="w-full rounded-lg border border-gray-300 px-4 py-3 text-gray-950"
                    />

                    <p className="mt-2 text-xs text-gray-500">
                      Example: output
                    </p>
                  </div>

                  <div>
                    <label className="block text-sm font-semibold text-gray-900 mb-2">
                      Operator
                    </label>

                    <select
                      value={
                        conditionOperator
                      }
                      onChange={(e) =>
                        setConditionOperator(
                          e.target.value
                        )
                      }
                      className="w-full rounded-lg border border-gray-300 bg-white px-4 py-3 text-gray-950"
                    >
                      <option value="contains">
                        contains
                      </option>

                      <option value="equals">
                        equals
                      </option>

                      <option value="not_equals">
                        not equals
                      </option>

                      <option value="starts_with">
                        starts with
                      </option>

                      <option value="ends_with">
                        ends with
                      </option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-sm font-semibold text-gray-900 mb-2">
                      Value
                    </label>

                    <input
                      type="text"
                      value={
                        conditionValue
                      }
                      onChange={(e) =>
                        setConditionValue(
                          e.target.value
                        )
                      }
                      placeholder="order"
                      className="w-full rounded-lg border border-gray-300 px-4 py-3 text-gray-950"
                    />
                  </div>

                  <div className="rounded-lg border border-blue-200 bg-blue-50 p-4">
                    <p className="text-sm text-blue-800">
                      This condition will check whether{" "}
                      <strong>
                        {conditionField}
                      </strong>{" "}
                      <strong>
                        {conditionOperator}
                      </strong>{" "}
                      <strong>
                        {conditionValue}
                      </strong>.
                    </p>
                  </div>

                </div>
              )}

              {/* ADD/CANCEL */}

              <div className="flex justify-end gap-3">

                <button
                  onClick={() => {
                    setShowAddStep(false)
                    setError("")
                    resetStepForm()
                  }}
                  className="px-5 py-3 rounded-lg border border-gray-300 bg-white text-gray-900 font-semibold hover:bg-gray-100"
                >
                  Cancel
                </button>

                <button
                  onClick={
                    handleAddStep
                  }
                  disabled={
                    addingStep
                  }
                  className="px-5 py-3 rounded-lg bg-gray-950 text-white font-semibold hover:bg-gray-800 disabled:opacity-50"
                >
                  {addingStep
                    ? "Adding..."
                    : "Add Step"}
                </button>

              </div>

            </div>
          </section>
        )}

        {/* WORKFLOW STEPS */}

        <section>

          <div className="flex items-center justify-between mb-5">

            <div>
              <h2 className="text-xl font-bold text-gray-950">
                Workflow Steps
              </h2>

              <p className="mt-1 text-sm text-gray-600">
                {steps.length}{" "}
                {steps.length === 1
                  ? "step"
                  : "steps"}{" "}
                configured
              </p>
            </div>

          </div>

          {steps.length === 0 ? (

            <div className="bg-white border border-dashed border-gray-300 rounded-xl p-12 text-center">

              <div className="text-4xl mb-4">
                ⚡
              </div>

              <h3 className="text-lg font-bold text-gray-950">
                No steps yet
              </h3>

              <p className="mt-2 text-gray-600 max-w-md mx-auto">
                Add your first agent step to start building this workflow.
              </p>

              <button
                onClick={() =>
                  setShowAddStep(true)
                }
                className="mt-6 px-5 py-3 rounded-lg bg-gray-950 text-white font-semibold hover:bg-gray-800"
              >
                Add First Step
              </button>

            </div>

          ) : (

            <div className="space-y-4">

              {steps.map(
                (step, index) => {

                  const stepTypeInfo =
                    STEP_TYPES.find(
                      (type) =>
                        type.value ===
                        step.type
                    )

                  return (
                    <div
                      key={step.id}
                      className="bg-white border border-gray-200 rounded-xl shadow-sm p-6"
                    >

                      <div className="flex items-start gap-4">

                        <div className="shrink-0 w-10 h-10 rounded-full bg-gray-950 text-white flex items-center justify-center font-bold">
                          {index + 1}
                        </div>

                        <div className="flex-1 min-w-0">

                          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">

                            <button
                              onClick={() =>
                                openStepConfiguration(
                                  step
                                )
                              }
                              className="text-left group"
                            >

                              <h3 className="text-lg font-bold text-gray-950 group-hover:underline">
                                {step.config
                                  ?.name ||
                                  `Step ${
                                    index +
                                    1
                                  }`}
                              </h3>

                              <p className="mt-1 text-sm font-medium text-gray-500">
                                {stepTypeInfo
                                  ?.icon ||
                                  "⚙️"}{" "}
                                {stepTypeInfo
                                  ?.label ||
                                  step.type}
                              </p>

                            </button>

                            <div className="flex gap-2">

                              <button
                                onClick={() =>
                                  openStepConfiguration(
                                    step
                                  )
                                }
                                className="px-3 py-2 rounded-lg border border-gray-300 bg-white text-gray-900 text-sm font-semibold hover:bg-gray-100"
                              >
                                Configure
                              </button>

                              <button
                                onClick={() =>
                                  handleDeleteStep(
                                    step.id
                                  )
                                }
                                disabled={
                                  deletingStepId ===
                                  step.id
                                }
                                className="px-3 py-2 rounded-lg border border-red-200 bg-white text-red-600 text-sm font-semibold hover:bg-red-50 disabled:opacity-50"
                              >
                                {deletingStepId ===
                                step.id
                                  ? "Deleting..."
                                  : "Delete"}
                              </button>

                            </div>

                          </div>

                          {step.config
                            ?.description && (
                            <p className="mt-4 text-sm text-gray-600">
                              {
                                step.config
                                  .description
                              }
                            </p>
                          )}

                          <div className="mt-4 flex flex-wrap gap-2">

                            <span className="inline-flex items-center rounded-full bg-gray-100 px-3 py-1 text-xs font-semibold text-gray-700">
                              Position{" "}
                              {step.position}
                            </span>

                            <span className="inline-flex items-center rounded-full bg-gray-100 px-3 py-1 text-xs font-semibold text-gray-700">
                              {step.type}
                            </span>

                            {step.type ===
                              "llm_call" &&
                              step.config
                                ?.model && (
                                <span className="inline-flex items-center rounded-full bg-gray-100 px-3 py-1 text-xs font-semibold text-gray-700">
                                  {
                                    step
                                      .config
                                      .model
                                  }
                                </span>
                              )}

                            {step.type ===
                              "http_request" &&
                              step.config
                                ?.method && (
                                <span className="inline-flex items-center rounded-full bg-gray-100 px-3 py-1 text-xs font-semibold text-gray-700">
                                  {
                                    step
                                      .config
                                      .method
                                  }
                                </span>
                              )}

                            {step.type ===
                              "conditional_branch" &&
                              step.config
                                ?.operator && (
                                <span className="inline-flex items-center rounded-full bg-gray-100 px-3 py-1 text-xs font-semibold text-gray-700">
                                  {
                                    step
                                      .config
                                      .operator
                                  }
                                </span>
                              )}

                          </div>

                        </div>

                      </div>

                    </div>
                  )
                }
              )}

            </div>
          )}

        </section>

      </section>

      {/* CONFIGURATION MODAL */}

      {selectedStep && (

        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 px-4">

          <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto bg-white rounded-2xl shadow-xl">

            <div className="border-b border-gray-200 px-6 py-5 flex items-start justify-between">

              <div>
                <h2 className="text-2xl font-bold text-gray-950">
                  Configure Step
                </h2>

                <p className="mt-1 text-sm text-gray-600">
                  {selectedStep?.type ===
                  "llm_call"
                    ? "Configure your AI Agent."
                    : selectedStep?.type ===
                      "http_request"
                    ? "Configure your HTTP Request."
                    : selectedStep?.type ===
                      "conditional_branch"
                    ? "Configure your Conditional Branch."
                    : selectedStep?.type ===
                      "notify"
                    ? "Configure your webhook notification."
                    : "Configure this workflow step."}
                </p>
              </div>

              <button
                onClick={() =>
                  setSelectedStep(null)
                }
                className="text-2xl text-gray-400 hover:text-gray-950"
              >
                ×
              </button>

            </div>

            <div className="p-6 space-y-6">

              {/* NAME */}

              <div>
                <label className="block text-sm font-semibold text-gray-900 mb-2">
                  Step Name
                </label>

                <input
                  type="text"
                  value={stepName}
                  onChange={(e) =>
                    setStepName(
                      e.target.value
                    )
                  }
                  className="w-full rounded-lg border border-gray-300 px-4 py-3 text-gray-950 outline-none focus:border-gray-900 focus:ring-1 focus:ring-gray-900"
                />
              </div>

              {/* DESCRIPTION */}

              <div>
                <label className="block text-sm font-semibold text-gray-900 mb-2">
                  Description
                </label>

                <textarea
                  value={
                    stepDescription
                  }
                  onChange={(e) =>
                    setStepDescription(
                      e.target.value
                    )
                  }
                  rows={3}
                  className="w-full rounded-lg border border-gray-300 px-4 py-3 text-gray-950 outline-none focus:border-gray-900 focus:ring-1 focus:ring-gray-900"
                />
              </div>

              {/* AI AGENT */}

              {selectedStep?.type ===
                "llm_call" && (

                <div className="border-t border-gray-200 pt-6 space-y-6">

                  <h3 className="text-lg font-bold text-gray-950">
                    AI Agent Configuration
                  </h3>

                  <div>
                    <label className="block text-sm font-semibold text-gray-900 mb-2">
                      Model
                    </label>

                    <select
                      value={model}
                      onChange={(e) =>
                        setModel(
                          e.target.value
                        )
                      }
                      className="w-full rounded-lg border border-gray-300 bg-white px-4 py-3 text-gray-950"
                    >
                      <option value="llama-3.3-70b-versatile">
                        Llama 3.3 70B
                      </option>

                      <option value="llama-3.1-8b-instant">
                        Llama 3.1 8B
                      </option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-sm font-semibold text-gray-900 mb-2">
                      System Prompt
                    </label>

                    <textarea
                      value={
                        systemPrompt
                      }
                      onChange={(e) =>
                        setSystemPrompt(
                          e.target.value
                        )
                      }
                      rows={6}
                      className="w-full rounded-lg border border-gray-300 px-4 py-3 text-gray-950"
                    />
                  </div>

                  <div>
                    <label className="block text-sm font-semibold text-gray-900 mb-2">
                      Input
                    </label>

                    <textarea
                      value={input}
                      onChange={(e) =>
                        setInput(
                          e.target.value
                        )
                      }
                      rows={3}
                      className="w-full rounded-lg border border-gray-300 px-4 py-3 text-gray-950"
                    />
                  </div>

                  <div>

                    <div className="flex items-center justify-between">

                      <label className="text-sm font-semibold text-gray-900">
                        Temperature
                      </label>

                      <span className="text-sm font-semibold text-gray-700">
                        {temperature}
                      </span>

                    </div>

                    <input
                      type="range"
                      min="0"
                      max="1"
                      step="0.1"
                      value={
                        temperature
                      }
                      onChange={(e) =>
                        setTemperature(
                          e.target.value
                        )
                      }
                      className="w-full mt-3"
                    />

                  </div>

                  <div>
                    <label className="block text-sm font-semibold text-gray-900 mb-2">
                      Output Format
                    </label>

                    <select
                      value={
                        outputFormat
                      }
                      onChange={(e) =>
                        setOutputFormat(
                          e.target.value
                        )
                      }
                      className="w-full rounded-lg border border-gray-300 bg-white px-4 py-3 text-gray-950"
                    >
                      <option value="text">
                        Text
                      </option>

                      <option value="json">
                        JSON
                      </option>
                    </select>
                  </div>

                </div>
              )}

              {/* HTTP REQUEST */}

              {selectedStep?.type ===
                "http_request" && (

                <div className="border-t border-gray-200 pt-6 space-y-6">

                  <h3 className="text-lg font-bold text-gray-950">
                    HTTP Request Configuration
                  </h3>

                  <div>
                    <label className="block text-sm font-semibold text-gray-900 mb-2">
                      URL
                    </label>

                    <input
                      type="url"
                      value={httpUrl}
                      onChange={(e) =>
                        setHttpUrl(
                          e.target.value
                        )
                      }
                      className="w-full rounded-lg border border-gray-300 px-4 py-3 text-gray-950"
                    />
                  </div>

                  <div>
                    <label className="block text-sm font-semibold text-gray-900 mb-2">
                      Method
                    </label>

                    <select
                      value={
                        httpMethod
                      }
                      onChange={(e) =>
                        setHttpMethod(
                          e.target.value
                        )
                      }
                      className="w-full rounded-lg border border-gray-300 bg-white px-4 py-3 text-gray-950"
                    >
                      <option value="GET">
                        GET
                      </option>

                      <option value="POST">
                        POST
                      </option>

                      <option value="PUT">
                        PUT
                      </option>

                      <option value="PATCH">
                        PATCH
                      </option>

                      <option value="DELETE">
                        DELETE
                      </option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-sm font-semibold text-gray-900 mb-2">
                      Retries
                    </label>

                    <input
                      type="number"
                      min="0"
                      max="10"
                      value={
                        httpRetries
                      }
                      onChange={(e) =>
                        setHttpRetries(
                          e.target.value
                        )
                      }
                      className="w-full rounded-lg border border-gray-300 px-4 py-3 text-gray-950"
                    />
                  </div>

                </div>
              )}

              {/* NOTIFICATION */}

              {selectedStep?.type === "notify" && (
                <div className="border-t border-gray-200 pt-6 space-y-6">
                  <h3 className="text-lg font-bold text-gray-950">Notification Configuration</h3>

                  <div className="rounded-lg border border-blue-200 bg-blue-50 p-4">
                    <p className="text-sm text-blue-800">Sends a JSON webhook notification when this step executes.</p>
                  </div>

                  <div>
                    <label className="block text-sm font-semibold text-gray-900 mb-2">Webhook URL</label>
                    <input type="url" value={notificationUrl} onChange={(e) => setNotificationUrl(e.target.value)} placeholder="https://webhook.site/your-unique-url" className="w-full rounded-lg border border-gray-300 px-4 py-3 text-gray-950" />
                  </div>

                  <div>
                    <label className="block text-sm font-semibold text-gray-900 mb-2">Notification Title</label>
                    <input type="text" value={notificationTitle} onChange={(e) => setNotificationTitle(e.target.value)} placeholder="Workflow Notification" className="w-full rounded-lg border border-gray-300 px-4 py-3 text-gray-950" />
                  </div>

                  <div>
                    <label className="block text-sm font-semibold text-gray-900 mb-2">Message</label>
                    <textarea value={notificationMessage} onChange={(e) => setNotificationMessage(e.target.value)} rows={5} placeholder="{{steps.2.output}}" className="w-full rounded-lg border border-gray-300 px-4 py-3 text-gray-950" />
                    <p className="mt-2 text-xs text-gray-500">Supports workflow variables such as {"{{input}}"}, {"{{steps.2.output}}"}, and {"{{http_response.status}}"}.</p>
                  </div>

                  <div>
                    <label className="block text-sm font-semibold text-gray-900 mb-2">Retries</label>
                    <input type="number" min="0" max="10" value={notificationRetries} onChange={(e) => setNotificationRetries(e.target.value)} className="w-full rounded-lg border border-gray-300 px-4 py-3 text-gray-950" />
                  </div>
                </div>
              )}

              {/* CONDITIONAL BRANCH */}

              {selectedStep?.type ===
                "conditional_branch" && (

                <div className="border-t border-gray-200 pt-6 space-y-6">

                  <h3 className="text-lg font-bold text-gray-950">
                    Conditional Branch Configuration
                  </h3>

                  <div>
                    <label className="block text-sm font-semibold text-gray-900 mb-2">
                      Field
                    </label>

                    <input
                      type="text"
                      value={
                        conditionField
                      }
                      onChange={(e) =>
                        setConditionField(
                          e.target.value
                        )
                      }
                      className="w-full rounded-lg border border-gray-300 px-4 py-3 text-gray-950"
                    />
                  </div>

                  <div>
                    <label className="block text-sm font-semibold text-gray-900 mb-2">
                      Operator
                    </label>

                    <select
                      value={
                        conditionOperator
                      }
                      onChange={(e) =>
                        setConditionOperator(
                          e.target.value
                        )
                      }
                      className="w-full rounded-lg border border-gray-300 bg-white px-4 py-3 text-gray-950"
                    >
                      <option value="contains">
                        contains
                      </option>

                      <option value="equals">
                        equals
                      </option>

                      <option value="not_equals">
                        not equals
                      </option>

                      <option value="starts_with">
                        starts with
                      </option>

                      <option value="ends_with">
                        ends with
                      </option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-sm font-semibold text-gray-900 mb-2">
                      Value
                    </label>

                    <input
                      type="text"
                      value={
                        conditionValue
                      }
                      onChange={(e) =>
                        setConditionValue(
                          e.target.value
                        )
                      }
                      className="w-full rounded-lg border border-gray-300 px-4 py-3 text-gray-950"
                    />
                  </div>

                  <div className="rounded-lg border border-blue-200 bg-blue-50 p-4">
                    <p className="text-sm text-blue-800">
                      Condition:{" "}
                      <strong>
                        {conditionField}
                      </strong>{" "}
                      <strong>
                        {conditionOperator}
                      </strong>{" "}
                      <strong>
                        {conditionValue}
                      </strong>
                    </p>
                  </div>

                </div>
              )}

              {/* OTHER STEP TYPES */}

              {selectedStep?.type !==
                "llm_call" &&
                selectedStep?.type !==
                  "http_request" &&
                selectedStep?.type !==
                  "conditional_branch" &&
                selectedStep?.type !==
                  "notify" && (

                <div className="rounded-lg border border-blue-200 bg-blue-50 p-4">

                  <p className="text-sm text-blue-800">
                    Configuration options for{" "}
                    <strong>
                      {
                        STEP_TYPES.find(
                          (type) =>
                            type.value ===
                            selectedStep?.type
                        )?.label
                      }
                    </strong>{" "}
                    will be added next.
                  </p>

                </div>
              )}

            </div>

            {/* MODAL FOOTER */}

            <div className="border-t border-gray-200 px-6 py-4 flex justify-end gap-3">

              <button
                onClick={() =>
                  setSelectedStep(null)
                }
                disabled={
                  savingConfig
                }
                className="px-5 py-3 rounded-lg border border-gray-300 bg-white text-gray-900 font-semibold hover:bg-gray-100 disabled:opacity-50"
              >
                Cancel
              </button>

              <button
                onClick={
                  handleSaveConfiguration
                }
                disabled={
                  savingConfig
                }
                className="px-5 py-3 rounded-lg bg-gray-950 text-white font-semibold hover:bg-gray-800 disabled:opacity-50"
              >
                {savingConfig
                  ? "Saving..."
                  : "Save Configuration"}
              </button>

            </div>

          </div>

        </div>
      )}

    </main>
  )
}