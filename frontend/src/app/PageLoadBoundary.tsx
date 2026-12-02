import { Component, type ReactNode } from "react"

export class PageLoadBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  render() {
    if (!this.state.failed) return this.props.children

    return (
      <div className="rounded-lg bg-white p-6 shadow" role="alert">
        <p>This page could not be loaded.</p>
        <button
          type="button"
          className="mt-3 rounded bg-yellow-400 px-4 py-2 font-semibold"
          onClick={() => window.location.reload()}
        >
          Reload application
        </button>
      </div>
    )
  }
}
