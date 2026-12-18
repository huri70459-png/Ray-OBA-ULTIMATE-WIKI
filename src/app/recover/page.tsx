'use client'

import { useState } from 'react'
import Link from 'next/link'

export default function RecoverPage() {
  const [email, setEmail] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [recoveryCode, setRecoveryCode] = useState('')
  const [message, setMessage] = useState<string | null>(null)

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#1e1e1e] p-4 text-[#dcddde]">
      <section className="w-full max-w-md rounded-xl border border-[#3a3a3a] bg-[#252526] p-6 shadow-2xl">
        <p className="text-sm font-semibold tracking-wide text-[#a78bfa]">OBSIDIAN SANDBOX</p>
        <h1 className="mt-4 text-xl font-semibold text-[#ffffff]">Reset workspace password</h1>
        <p className="mt-2 text-sm leading-relaxed text-[#a6a6a6]">
          Enter the owner email, the local recovery code, and a new password to restore access to this workspace.
        </p>
        {message && (
          <p className="mt-4 rounded-lg border border-[#4a3a6a] bg-[#2d2440] px-3 py-2 text-sm text-[#dcddde]" role="status">
            {message}
          </p>
        )}
        <form
          className="mt-5 space-y-4"
          onSubmit={(e) => {
            e.preventDefault()
            setMessage(
              email.trim() && newPassword.trim() && recoveryCode.trim()
                ? 'Recovery is not enabled for this workspace.'
                : 'Fill in the email, new password, and recovery code to continue.'
            )
          }}
        >
          <label className="block">
            <span className="mb-1 block text-sm font-medium text-[#c8c8c8]">Owner email</span>
            <input
              name="email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoComplete="email"
              placeholder="you@example.com"
              className="w-full rounded-lg border border-[#3a3a3a] bg-[#1e1e1e] px-3 py-2 text-sm text-[#dcddde] placeholder:text-[#9a9a9a] focus:border-[#7c3aed] focus:outline-none"
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-sm font-medium text-[#c8c8c8]">New password</span>
            <input
              name="newPassword"
              type="password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              autoComplete="new-password"
              placeholder="At least 8 characters"
              className="w-full rounded-lg border border-[#3a3a3a] bg-[#1e1e1e] px-3 py-2 text-sm text-[#dcddde] placeholder:text-[#9a9a9a] focus:border-[#7c3aed] focus:outline-none"
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-sm font-medium text-[#c8c8c8]">Recovery code</span>
            <input
              name="recoveryCode"
              type="password"
              value={recoveryCode}
              onChange={(e) => setRecoveryCode(e.target.value)}
              autoComplete="off"
              placeholder="Enter recovery code"
              className="w-full rounded-lg border border-[#3a3a3a] bg-[#1e1e1e] px-3 py-2 text-sm text-[#dcddde] placeholder:text-[#9a9a9a] focus:border-[#7c3aed] focus:outline-none"
            />
          </label>
          <button
            type="submit"
            className="flex w-full items-center justify-center rounded-lg bg-[#7c3aed] px-3 py-2.5 text-sm font-semibold text-[#ffffff] transition-colors hover:bg-[#6d28d9]"
          >
            Reset password
          </button>
        </form>
        <Link href="/" className="mt-4 block text-center text-sm text-[#a6a6a6] transition-colors hover:text-[#dcddde]">
          Back to workspace
        </Link>
      </section>
    </main>
  )
}
