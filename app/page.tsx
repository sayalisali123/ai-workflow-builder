"use client"

import { FormEvent, useState } from "react"
import { nhost } from "@/lib/nhost"

export default function Home() {
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState("")
  const [loading, setLoading] = useState(false)

  async function handleLogin(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()

    setError("")
    setLoading(true)

    try {
      const result = await nhost.auth.signInEmailPassword({
        email: email.trim(),
        password,
      })

      // Newer Nhost SDK returns a FetchResponse.
      // Errors are represented by unsuccessful HTTP status codes.
      if (result.status < 200 || result.status >= 300) {
        const responseBody = result.body as
          | { message?: string; error?: string }
          | null

        setError(
          responseBody?.message ||
            responseBody?.error ||
            "Sign in failed. Please check your credentials."
        )
        return
      }

      // Successful login
      window.location.href = "/dashboard"
    } catch (err) {
      console.error("Login error:", err)

      setError(
        err instanceof Error
          ? err.message
          : "Something went wrong while signing in."
      )
    } finally {
      setLoading(false)
    }
  }

  return (
    <main className="min-h-screen flex items-center justify-center bg-gray-100 px-4">
      <div className="w-full max-w-md rounded-2xl bg-white p-8 shadow-lg">

        {/* Header */}
        <div className="mb-8">
          <h1 className="text-3xl font-bold text-gray-900">
            AI Workflow Builder
          </h1>

          <p className="mt-2 text-gray-700">
            Sign in to your organization
          </p>
        </div>

        {/* Login Form */}
        <form onSubmit={handleLogin} className="space-y-5">

          {/* Email */}
          <div>
            <label
              htmlFor="email"
              className="mb-2 block text-sm font-medium text-gray-900"
            >
              Email
            </label>

            <input
              id="email"
              type="email"
              placeholder="ownerA@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full rounded-lg border border-gray-300 bg-white p-3 text-gray-900 placeholder-gray-500 outline-none transition focus:border-black focus:ring-1 focus:ring-black"
              autoComplete="email"
              required
            />
          </div>

          {/* Password */}
          <div>
            <label
              htmlFor="password"
              className="mb-2 block text-sm font-medium text-gray-900"
            >
              Password
            </label>

            <div className="relative">
              <input
                id="password"
                type={showPassword ? "text" : "password"}
                placeholder="Enter your password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full rounded-lg border border-gray-300 bg-white p-3 pr-12 text-gray-900 placeholder-gray-500 outline-none transition focus:border-black focus:ring-1 focus:ring-black"
                autoComplete="current-password"
                required
              />

              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-xl text-gray-500 transition hover:text-gray-900"
                aria-label={
                  showPassword
                    ? "Hide password"
                    : "Show password"
                }
              >
                {showPassword ? "🙈" : "👁️"}
              </button>
            </div>
          </div>

          {/* Error */}
          {error && (
            <div
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700"
            >
              {error}
            </div>
          )}

          {/* Submit */}
          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-lg bg-black p-3 font-semibold text-white transition hover:bg-gray-800 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {loading ? "Signing in..." : "Sign In"}
          </button>
        </form>

        {/* Development information */}
        <div className="mt-6 rounded-lg bg-gray-50 p-3 text-xs text-gray-600">
          <p>
            Use the credentials of a verified Nhost user.
          </p>
        </div>
      </div>
    </main>
  )
}
