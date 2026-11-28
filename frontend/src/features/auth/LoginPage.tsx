import { useEffect, useRef, useState, type Dispatch, type FormEvent, type SetStateAction } from "react"
import { getAuthEndpoint } from "./authApi"
import type { AuthResponse } from "./authTypes"
import type { CollaboratorGroup, Division } from "../../shared/types/organization"
import Logo from "../../assets/Logo.png"
import loginBackground from "../../assets/Background.jpg"
import signupBackground from "../../assets/Background2.jpg"

const divisions: Division[] = ["Division 1", "Division 2", "Division 3", "Division 4", "Admin"]
const collaboratorGroups: CollaboratorGroup[] = ["Group 1", "Group 2", "Group 3", "Group 4"]
const registrationEmailDomain = "@scalian.com"
export function LoginPage({
  authError,
  onLogin,
  setAuthError,
}: {
  authError: string
  onLogin: (authResponse: AuthResponse) => void
  setAuthError: Dispatch<SetStateAction<string>>
}) {
  const requestRef = useRef<AbortController | null>(null)
  useEffect(() => () => { requestRef.current?.abort(); requestRef.current = null }, [])
  const [mode, setMode] = useState<"login" | "signup">("login")
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [confirmPassword, setConfirmPassword] = useState("")
  const [name, setName] = useState("")
  const [division, setDivision] = useState<Division>("Division 1")
  const [group, setGroup] = useState<CollaboratorGroup>("Group 1")
  const [showPassword, setShowPassword] = useState(false)
  const [showConfirmPassword, setShowConfirmPassword] = useState(false)
  const [forgotMessage, setForgotMessage] = useState("")
  const [isForgotModalOpen, setIsForgotModalOpen] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (requestRef.current) return
    const controller = new AbortController()
    requestRef.current = controller

    try {
      setIsSubmitting(true)
      setAuthError("")
      setForgotMessage("")

      if (mode === "signup") {
        if (!email.toLowerCase().endsWith(registrationEmailDomain)) {
          throw new Error("signup-email")
        }

        if (password !== confirmPassword) {
          throw new Error("signup-password")
        }
      }

      const response = await fetch(
        getAuthEndpoint(mode === "login" ? "login" : "register"),
        {
          method: "POST",
          signal: controller.signal,
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify(
            mode === "login"
              ? { email, password }
              : { name, email, password, division, group }
          ),
        }
      )

      if (!response.ok) {
        throw new Error(mode === "login" ? "Login failed" : "Signup failed")
      }

      const authResponse = (await response.json()) as AuthResponse
      if (controller.signal.aborted || requestRef.current !== controller) return
      if (!authResponse.accessToken) {
        setAuthError(
          authResponse.message ||
          "Your account was created. Please wait for administrator verification."
        )
        setMode("login")
        return
      }

      onLogin(authResponse)
    } catch (error) {
      if (controller.signal.aborted || requestRef.current !== controller) return
      if ((error as Error).message === "signup-email") {
        setAuthError("Please use your corporate email address")
      } else if ((error as Error).message === "signup-password") {
        setAuthError("Passwords do not match")
      } else {
        setAuthError(
          mode === "login"
            ? "Invalid email or password. Please try again."
            : "Could not create account. Please check your details."
        )
      }
    } finally {
      if (requestRef.current === controller) {
        requestRef.current = null
        setIsSubmitting(false)
      }
    }
  }

  return (
    <div
      className="relative flex min-h-screen items-center justify-center bg-cover bg-center bg-no-repeat p-6"
      style={{
        backgroundImage: `url(${mode === "login" ? loginBackground : signupBackground})`,
      }}
    >
      <div className="absolute inset-0 bg-[rgb(36_32_56_/_0.55)]" />
      <div className="relative z-10 w-full max-w-md rounded-2xl border border-white/50 bg-white p-8 shadow-[0_24px_70px_rgb(36_32_56_/_0.28)]">
        <div className="w-full">
          <div className="flex items-center justify-between mb-8">
            <div>
              <h1 className="text-2xl font-bold text-[var(--primary)]">
                Scalian Inventory System
              </h1>
              <p className="text-sm text-gray-500">
                {mode === "login" ? "Local access" : "Create collaborator account"}
              </p>
            </div>

            <img
              src={Logo}
              alt="Scalian"
              className="h-auto w-32 shrink-0 object-contain"
            />
          </div>

          {authError && (
            <div className="mb-5 rounded border border-red-200 bg-red-50 px-4 py-3 text-red-700">
              {authError}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === "signup" && (
              <div>
                <label className="block text-sm font-semibold mb-2">Name</label>
                <input
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  className="w-full rounded border border-gray-300 px-4 py-2"
                  required
                />
              </div>
            )}

            <div>
              <label className="block text-sm font-semibold mb-2">Email</label>
              <input
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                className="w-full rounded border border-gray-300 px-4 py-2"
                required
              />
            </div>

            <div>
              <label className="block text-sm font-semibold mb-2">Password</label>
              <PasswordInput
                value={password}
                onChange={setPassword}
                isVisible={showPassword}
                onToggleVisibility={() => setShowPassword(!showPassword)}
              />
            </div>

            {mode === "signup" && (
              <>
                <div>
                  <label className="block text-sm font-semibold mb-2">
                    Confirm Password
                  </label>
                  <PasswordInput
                    value={confirmPassword}
                    onChange={setConfirmPassword}
                    isVisible={showConfirmPassword}
                    onToggleVisibility={() =>
                      setShowConfirmPassword(!showConfirmPassword)
                    }
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <select
                    value={division}
                    onChange={(event) =>
                      setDivision(event.target.value as Division)
                    }
                    className="w-full rounded border border-gray-300 px-4 py-2"
                  >
                    {divisions
                      .filter((divisionName) => divisionName !== "Admin")
                      .map((divisionName) => (
                        <option key={divisionName}>{divisionName}</option>
                      ))}
                  </select>

                  <select
                    value={group}
                    onChange={(event) =>
                      setGroup(event.target.value as CollaboratorGroup)
                    }
                    className="w-full rounded border border-gray-300 px-4 py-2"
                  >
                    {collaboratorGroups.map((groupName) => (
                      <option key={groupName}>{groupName}</option>
                    ))}
                  </select>
                </div>
              </>
            )}

            {mode === "login" && (
              <label className="inline-flex items-center gap-2 text-sm text-gray-600">
                <input type="checkbox" className="rounded border-gray-300" />
                Remember me
              </label>
            )}

            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full rounded bg-[var(--primary)] px-4 py-2 font-semibold text-white transition hover:bg-[var(--primary-dark)] disabled:opacity-60"
            >
              {isSubmitting
                ? mode === "login"
                  ? "Signing in..."
                  : "Creating account..."
                : mode === "login"
                  ? "Login"
                  : "Sign Up"}
            </button>
          </form>

          <div className="mt-5 flex flex-col gap-2 text-center text-sm">
            <button
              onClick={() => {
                setMode(mode === "login" ? "signup" : "login")
                setAuthError("")
                setForgotMessage("")
              }}
              className="font-semibold text-[var(--primary)]"
            >
              {mode === "login"
                ? "Create a collaborator account"
                : "Back to login"}
            </button>

            {mode === "login" && (
              <button
                onClick={() => setIsForgotModalOpen(true)}
                className="text-gray-600 underline"
              >
                Forgot password?
              </button>
            )}

            {forgotMessage && (
              <p className="rounded border border-gray-200 bg-gray-50 px-3 py-2 text-gray-600">
                {forgotMessage}
              </p>
            )}
          </div>
        </div>
      </div>
      {isForgotModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-lg bg-white p-6 shadow-xl">
            <h3 className="text-xl font-bold">Password reset</h3>
            <p className="mt-3 text-gray-600">
              Please contact your StockDashboard administrator to reset your
              password.
            </p>
            {forgotMessage && (
              <p className="mt-4 rounded border border-green-200 bg-green-50 px-4 py-3 text-green-700">
                {forgotMessage}
              </p>
            )}
            <div className="mt-6 flex justify-end gap-3">
              <button
                onClick={() => {
                  setForgotMessage("")
                  setIsForgotModalOpen(false)
                }}
                className="rounded border px-4 py-2"
              >
                Close
              </button>
              <button
                onClick={() =>
                  setForgotMessage(
                    "Reset request noted. Please contact your StockDashboard administrator."
                  )
                }
                className="rounded bg-[var(--primary)] px-4 py-2 font-semibold text-white transition hover:bg-[var(--primary-dark)]"
              >
                Send reset request
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

function PasswordInput({
  value,
  onChange,
  isVisible,
  onToggleVisibility,
}: {
  value: string
  onChange: (value: string) => void
  isVisible: boolean
  onToggleVisibility: () => void
}) {
  return (
    <div className="relative">
      <input
        type={isVisible ? "text" : "password"}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="w-full rounded border border-gray-300 px-4 py-2 pr-12"
        required
      />
      <button
        type="button"
        onClick={onToggleVisibility}
        className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-500"
        title={isVisible ? "Hide password" : "Show password"}
      >
        {isVisible ? "Hide" : "Show"}
      </button>
    </div>
  )
}

