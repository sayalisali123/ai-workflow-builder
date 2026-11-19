"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { getGraphQLClient } from "@/lib/graphql"
import { nhost } from "@/lib/nhost"
import { GET_MY_ORGANIZATIONS } from "@/lib/queries"

const CREATE_WORKFLOW = `
  mutation CreateWorkflow(
    $orgId: uuid!
    $name: String!
    $description: String
  ) {
    insert_workflows_one(
      object: {
        org_id: $orgId
        name: $name
        description: $description
      }
    ) {
      id
      name
      description
      org_id
    }
  }
`

type Organization = {
  id: string
  name: string
  quota_allowed: number
  quota_used: number
}

type OrganizationsResponse = {
  organizations: Organization[]
}

type CreateWorkflowResponse = {
  insert_workflows_one: {
    id: string
    name: string
    description: string | null
    org_id: string
  }
}

export default function NewWorkflowPage() {
  const router = useRouter()

  const [name, setName] = useState("")
  const [description, setDescription] = useState("")
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState("")

  async function handleCreate() {
    setError("")

    if (!name.trim()) {
      setError("Please enter a workflow name.")
      return
    }

    try {
      setLoading(true)

      // Make sure the user is logged in
      const user = nhost.auth.getUser()

      if (!user) {
        router.replace("/")
        return
      }

      // Get the organizations belonging to the logged-in user
      const client = await getGraphQLClient()

      const orgData =
        await client.request<OrganizationsResponse>(
          GET_MY_ORGANIZATIONS
        )

      const organizations = orgData.organizations || []

      if (organizations.length === 0) {
        throw new Error(
          "No organization found for this user."
        )
      }

      // Use the user's first organization
      const organization = organizations[0]

      // Create the workflow in Hasura
      const result =
        await client.request<CreateWorkflowResponse>(
          CREATE_WORKFLOW,
          {
            orgId: organization.id,
            name: name.trim(),
            description: description.trim() || null,
          }
        )

      console.log("Workflow created:", result.insert_workflows_one)

      // Go back to dashboard
      router.replace("/dashboard")
      router.refresh()

    } catch (err) {
      console.error("Create workflow error:", err)

      if (err instanceof Error) {
        setError(err.message)
      } else {
        setError("Failed to create workflow.")
      }

    } finally {
      setLoading(false)
    }
  }

  return (
    <main className="min-h-screen bg-gray-50">

      {/* HEADER */}
      <header className="border-b border-gray-200 bg-white">
        <div className="max-w-5xl mx-auto px-6 py-4">

          <button
            onClick={() => router.push("/dashboard")}
            className="text-sm font-medium text-gray-600 hover:text-gray-950"
          >
            ← Back to Dashboard
          </button>

        </div>
      </header>

      {/* FORM */}
      <section className="max-w-3xl mx-auto px-6 py-10">

        <div className="bg-white border border-gray-200 rounded-xl shadow-sm p-8">

          <h1 className="text-3xl font-bold text-gray-950">
            Create New Workflow
          </h1>

          <p className="mt-2 text-gray-600">
            Create an AI workflow and connect different agent steps.
          </p>

          {/* ERROR */}
          {error && (
            <div className="mt-6 rounded-lg border border-red-200 bg-red-50 p-4">
              <p className="text-sm font-medium text-red-700">
                {error}
              </p>
            </div>
          )}

          <div className="mt-8 space-y-6">

            {/* NAME */}
            <div>
              <label className="block text-sm font-semibold text-gray-900 mb-2">
                Workflow Name
              </label>

              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Customer Support Agent"
                disabled={loading}
                className="w-full rounded-lg border border-gray-300 bg-white px-4 py-3 text-gray-950 placeholder-gray-500 outline-none focus:border-gray-900 focus:ring-1 focus:ring-gray-900 disabled:bg-gray-100"
              />
            </div>

            {/* DESCRIPTION */}
            <div>
              <label className="block text-sm font-semibold text-gray-900 mb-2">
                Description
              </label>

              <textarea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Describe what this workflow should do..."
                rows={5}
                disabled={loading}
                className="w-full rounded-lg border border-gray-300 bg-white px-4 py-3 text-gray-950 placeholder-gray-500 outline-none focus:border-gray-900 focus:ring-1 focus:ring-gray-900 disabled:bg-gray-100"
              />
            </div>

            {/* BUTTONS */}
            <div className="flex justify-end gap-3">

              <button
                onClick={() => router.push("/dashboard")}
                disabled={loading}
                className="px-5 py-3 rounded-lg border border-gray-300 bg-white text-gray-900 font-semibold hover:bg-gray-100 disabled:opacity-50"
              >
                Cancel
              </button>

              <button
                onClick={handleCreate}
                disabled={loading}
                className="px-5 py-3 rounded-lg bg-gray-950 text-white font-semibold hover:bg-gray-800 disabled:opacity-50"
              >
                {loading ? "Creating..." : "Create Workflow"}
              </button>

            </div>

          </div>

        </div>

      </section>

    </main>
  )
}