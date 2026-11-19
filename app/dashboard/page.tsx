
"use client"

import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { gql } from "graphql-request"
import { getGraphQLClient } from "@/lib/graphql"
import { nhost } from "@/lib/nhost"

type Organization = {
  id: string
  name: string
  quota_allowed: number
  quota_used: number
}

type Workflow = {
  id: string
  name: string
  description: string | null
}

type OrganizationsResponse = {
  organizations: Organization[]
}

type WorkflowsResponse = {
  workflows: Workflow[]
}

const GET_MY_ORGANIZATIONS = gql`
  query GetMyOrganizations {
    organizations {
      id
      name
      quota_allowed
      quota_used
    }
  }
`

const GET_MY_WORKFLOWS = gql`
  query GetMyWorkflows {
    workflows {
      id
      name
      description
    }
  }
`

export default function DashboardPage() {
  const router = useRouter()

  const [organizations, setOrganizations] = useState<
    Organization[]
  >([])

  const [workflows, setWorkflows] = useState<
    Workflow[]
  >([])

  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")
  const [loggingOut, setLoggingOut] = useState(false)

  useEffect(() => {
    let cancelled = false

    async function loadDashboard() {
      try {
        setLoading(true)
        setError("")

        const user = nhost.auth.getUser()

        if (!user) {
          router.replace("/")
          return
        }

        const client = await getGraphQLClient()

        const [orgData, workflowData] =
          await Promise.all([
            client.request<OrganizationsResponse>(
              GET_MY_ORGANIZATIONS
            ),
            client.request<WorkflowsResponse>(
              GET_MY_WORKFLOWS
            ),
          ])

        if (cancelled) return

        setOrganizations(orgData.organizations || [])
        setWorkflows(workflowData.workflows || [])
      } catch (err) {
        if (cancelled) return

        console.error("Dashboard loading error:", err)

        setError(
          err instanceof Error
            ? err.message
            : "Failed to load dashboard."
        )
      } finally {
        if (!cancelled) {
          setLoading(false)
        }
      }
    }

    loadDashboard()

    return () => {
      cancelled = true
    }
  }, [router])

  async function handleLogout() {
    if (loggingOut) return

    setLoggingOut(true)
    setError("")

    try {
      // Nhost requires a SignOutRequest body.
      const result = await nhost.auth.signOut({
        all: false,
      })

      if (result.status < 200 || result.status >= 300) {
        throw new Error(
          "Sign out failed. Please try again."
        )
      }

      router.replace("/")
      router.refresh()
    } catch (err) {
      console.error("Logout error:", err)

      setError(
        err instanceof Error
          ? err.message
          : "Failed to sign out."
      )
    } finally {
      setLoggingOut(false)
    }
  }

  function handleCreateWorkflow() {
    router.push("/workflows/new")
  }

  function openWorkflow(workflowId: string) {
    router.push(`/workflows/${workflowId}`)
  }

  if (loading) {
    return (
      <main className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="text-center">
          <div className="text-lg font-semibold text-gray-900">
            Loading dashboard...
          </div>

          <p className="mt-2 text-sm text-gray-600">
            Please wait.
          </p>
        </div>
      </main>
    )
  }

  return (
    <main className="min-h-screen bg-gray-50">

      {/* HEADER */}

      <header className="border-b border-gray-200 bg-white">
        <div className="max-w-7xl mx-auto px-6 py-4">
          <div className="flex items-center justify-between">
            <div>
              <h1 className="text-xl font-bold text-gray-950">
                AI Workflow Builder
              </h1>

              <p className="text-sm text-gray-500 mt-1">
                Build and manage AI-powered workflows
              </p>
            </div>

            <button
              onClick={handleLogout}
              disabled={loggingOut}
              className="px-4 py-2 rounded-lg border border-gray-300 bg-white text-gray-900 text-sm font-semibold hover:bg-gray-100 transition disabled:opacity-50"
            >
              {loggingOut ? "Logging out..." : "Log out"}
            </button>
          </div>
        </div>
      </header>

      {/* MAIN */}

      <section className="max-w-7xl mx-auto px-6 py-10">

        {/* ERROR */}

        {error && (
          <div
            role="alert"
            className="mb-6 rounded-lg border border-red-200 bg-red-50 p-4"
          >
            <p className="text-sm font-medium text-red-700">
              {error}
            </p>
          </div>
        )}

        {/* ORGANIZATION */}

        {organizations.length > 0 && (
          <section className="mb-10">
            <div className="bg-white border border-gray-200 rounded-xl shadow-sm p-6">
              <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-5">

                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">
                    Organization
                  </p>

                  <h2 className="mt-1 text-xl font-bold text-gray-950">
                    {organizations[0].name}
                  </h2>
                </div>

                <div className="md:text-right">
                  <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">
                    Workflow Quota
                  </p>

                  <p className="mt-1 text-lg font-bold text-gray-950">
                    {organizations[0].quota_used}
                    {" / "}
                    {organizations[0].quota_allowed}
                  </p>
                </div>

              </div>
            </div>
          </section>
        )}

        {/* WORKFLOW HEADER */}

        <section>
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-5 mb-6">

            <div>
              <h2 className="text-2xl font-bold text-gray-950">
                Your Workflows
              </h2>

              <p className="mt-1 text-sm text-gray-600">
                Create, configure, and run your AI workflows.
              </p>
            </div>

            <button
              onClick={handleCreateWorkflow}
              className="px-5 py-3 rounded-lg bg-gray-950 text-white font-semibold hover:bg-gray-800 transition"
            >
              + Create Workflow
            </button>
          </div>

          {/* WORKFLOWS */}

          {workflows.length === 0 ? (
            <div className="bg-white border border-dashed border-gray-300 rounded-xl p-12 text-center">

              <div className="text-5xl mb-4">
                ⚡
              </div>

              <h3 className="text-xl font-bold text-gray-950">
                No workflows yet
              </h3>

              <p className="mt-2 text-gray-600 max-w-md mx-auto">
                Create your first AI workflow and start
                connecting intelligent agent steps.
              </p>

              <button
                onClick={handleCreateWorkflow}
                className="mt-6 px-5 py-3 rounded-lg bg-gray-950 text-white font-semibold hover:bg-gray-800 transition"
              >
                Create Your First Workflow
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {workflows.map((workflow) => (
                <button
                  key={workflow.id}
                  onClick={() => openWorkflow(workflow.id)}
                  className="w-full text-left bg-white border border-gray-200 rounded-xl p-6 shadow-sm hover:border-gray-400 hover:shadow-md transition"
                >
                  <div className="flex items-start justify-between gap-4">
                    <div className="w-11 h-11 rounded-lg bg-gray-950 text-white flex items-center justify-center text-xl shrink-0">
                      ⚡
                    </div>

                    <span className="text-gray-400 text-lg">
                      →
                    </span>
                  </div>

                  <h3 className="mt-5 text-lg font-bold text-gray-950">
                    {workflow.name}
                  </h3>

                  <p className="mt-2 text-sm text-gray-600 line-clamp-3">
                    {workflow.description ||
                      "No description provided."}
                  </p>

                  <div className="mt-5 pt-4 border-t border-gray-100">
                    <p className="text-xs font-semibold text-gray-500">
                      Open workflow →
                    </p>
                  </div>
                </button>
              ))}
            </div>
          )}
        </section>

        {/* QUICK INFO */}

        <section className="mt-10 grid grid-cols-1 md:grid-cols-3 gap-5">

          <div className="bg-white border border-gray-200 rounded-xl p-5">
            <p className="text-sm text-gray-500">
              Total Workflows
            </p>

            <p className="mt-1 text-2xl font-bold text-gray-950">
              {workflows.length}
            </p>
          </div>

          <div className="bg-white border border-gray-200 rounded-xl p-5">
            <p className="text-sm text-gray-500">
              Organization
            </p>

            <p className="mt-1 text-2xl font-bold text-gray-950">
              {organizations.length}
            </p>
          </div>

          <div className="bg-white border border-gray-200 rounded-xl p-5">
            <p className="text-sm text-gray-500">
              Platform
            </p>

            <p className="mt-1 text-2xl font-bold text-gray-950">
              AI Workflows
            </p>
          </div>

        </section>
      </section>
    </main>
  )
}
