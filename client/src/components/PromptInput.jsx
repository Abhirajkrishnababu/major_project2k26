import React, { useEffect, useRef, useState } from 'react'
import { ArrowRightIcon, ChevronDownIcon, Loader2Icon } from 'lucide-react'

const PromptInput = ({
  onSubmit,
  loading = false,
  placeholder = "Describe the website you want to build...",
  autoFocus = false,
  variant = "default",
  structuredBrief = false,
}) => {
  const [value, setValue] = useState("")
  const [detailsOpen, setDetailsOpen] = useState(false)
  const [details, setDetails] = useState({
    businessType: "",
    targetAudience: "",
    brand: "",
    pages: "",
    features: "",
  })
  const textareaRef = useRef(null)
  const isGlass = variant === "glass"

  useEffect(() => {
    if (autoFocus && textareaRef.current) textareaRef.current.focus()
  }, [autoFocus])

  const handleSubmit = (event) => {
    event?.preventDefault()
    const brief = value.trim()
    if (!brief || loading) return

    const detailsText = structuredBrief
      ? Object.entries({
          "Business type": details.businessType,
          "Target audience": details.targetAudience,
          "Brand preferences": details.brand,
          "Requested pages": details.pages,
          "Desired features": details.features,
        })
          .filter(([, detail]) => detail.trim())
          .map(([label, detail]) => `${label}: ${detail.trim()}`)
          .join("\n")
      : ""

    onSubmit(detailsText ? `${brief}\n\n${detailsText}` : brief)
    setValue("")
  }

  const handleKeyDown = (event) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault()
      handleSubmit()
    }
  }

  const fieldClass = isGlass
    ? "w-full rounded-lg border border-white/15 bg-black/15 px-3 py-2 text-sm text-white placeholder:text-white/45 focus:border-violet-200/70 focus:outline-none"
    : "w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-violet-400 focus:outline-none"

  return (
    <form
      onSubmit={handleSubmit}
      className={isGlass
        ? "rounded-2xl border border-white/15 bg-white/10 p-3 shadow-2xl shadow-black/40 backdrop-blur-md focus-within:border-white/30 focus-within:bg-white/15"
        : "rounded-xl border border-zinc-200 bg-white p-3 shadow-sm focus-within:border-violet-300"}
    >
      <textarea
        ref={textareaRef}
        value={value}
        onChange={(event) => setValue(event.target.value)}
        onKeyDown={handleKeyDown}
        placeholder={placeholder}
        disabled={loading}
        rows={isGlass ? 3 : 2}
        maxLength={4000}
        aria-label="Website brief or edit request"
        className={`w-full resize-none bg-transparent px-2 pt-2 text-base focus:outline-none ${isGlass ? "text-white placeholder:text-white/40" : "text-zinc-900 placeholder:text-zinc-400"}`}
      />

      {structuredBrief && (
        <div className="px-2 pb-2">
          <button
            type="button"
            onClick={() => setDetailsOpen((open) => !open)}
            aria-expanded={detailsOpen}
            className={`inline-flex items-center gap-1.5 py-1 text-xs font-medium ${isGlass ? "text-white/70 hover:text-white" : "text-violet-700 hover:text-violet-900"}`}
          >
            <ChevronDownIcon className={`size-3.5 transition-transform ${detailsOpen ? "rotate-180" : ""}`} />
            Add business, audience, brand, pages, and features
          </button>
          {detailsOpen && (
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              <input aria-label="Business type" className={fieldClass} placeholder="Business type, e.g. fitness coach" maxLength={160} value={details.businessType} onChange={(event) => setDetails((current) => ({ ...current, businessType: event.target.value }))} />
              <input aria-label="Target audience" className={fieldClass} placeholder="Target audience" maxLength={200} value={details.targetAudience} onChange={(event) => setDetails((current) => ({ ...current, targetAudience: event.target.value }))} />
              <input aria-label="Brand preferences" className={fieldClass} placeholder="Brand name, colors, or style" maxLength={240} value={details.brand} onChange={(event) => setDetails((current) => ({ ...current, brand: event.target.value }))} />
              <input aria-label="Requested pages" className={fieldClass} placeholder="Pages, e.g. Home, About, Contact" maxLength={240} value={details.pages} onChange={(event) => setDetails((current) => ({ ...current, pages: event.target.value }))} />
              <textarea aria-label="Desired features" className={`${fieldClass} sm:col-span-2`} rows={2} placeholder="Desired features or content requirements" maxLength={400} value={details.features} onChange={(event) => setDetails((current) => ({ ...current, features: event.target.value }))} />
            </div>
          )}
        </div>
      )}

      <div className={`flex items-center justify-between border-t px-1 pt-3 mt-1 ${isGlass ? "border-white/10" : "border-zinc-100"}`}>
        <span className={`text-[11px] ${isGlass ? "text-white/45" : "text-zinc-400"}`}>
          {value.length}/4000 · Enter to send, Shift+Enter for a new line
        </span>
        <button
          type="submit"
          disabled={!value.trim() || loading}
          aria-label={loading ? "Working" : "Send"}
          className={`flex size-9 items-center justify-center rounded-full transition disabled:cursor-not-allowed disabled:opacity-40 ${isGlass ? "bg-white text-zinc-900 hover:bg-violet-100" : "bg-zinc-900 text-white hover:bg-violet-700"}`}
        >
          {loading ? <Loader2Icon size={18} className="animate-spin" /> : <ArrowRightIcon size={18} />}
        </button>
      </div>
    </form>
  )
}

export default PromptInput
