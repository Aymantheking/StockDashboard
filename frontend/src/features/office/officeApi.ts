import { useEffect, useRef, useState } from "react"
import type { ApiFetch } from "../../shared/api/apiClient"
import { endpoints } from "../../shared/api/endpoints"

export async function officeCall(api: ApiFetch, path: string, body?: unknown, method = "POST") {
  const response = await api(`${endpoints.office}/${path}`, body === undefined ? undefined : {
    method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  })
  const result = await response.json()
  if (!response.ok) throw new Error(typeof result.message === "string" ? result.message : "Workspace operation failed")
  return result
}
export function announceOfficeChange() { window.dispatchEvent(new Event("office:changed")) }
export function useOfficeRevision() {
  const [revision, setRevision] = useState(0)
  useEffect(() => {
    const changed = () => setRevision(v => v + 1)
    window.addEventListener("office:changed", changed)
    return () => window.removeEventListener("office:changed", changed)
  }, [])
  return revision
}
export function useOfficeFetch(api: ApiFetch) {
  const ref = useRef(api)
  useEffect(() => { ref.current = api }, [api])
  return ref
}
