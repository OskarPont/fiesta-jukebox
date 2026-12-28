import * as React from "react"

/** Resalte de una lista desplegable: viaja a la opción con el foco, que Radix mueve con el ratón y con las flechas. */
export function useHighlight() {
  const ref = React.useRef<HTMLSpanElement>(null)
  const top = React.useRef<number | null>(null)

  const onFocus = (e: React.FocusEvent) => {
    const spot = ref.current
    if (!spot) return
    const item = (e.target as HTMLElement).closest<HTMLElement>("[role=option], [role=menuitem]")
    if (!item) {
      delete spot.dataset.on
      return
    }
    const from = spot.dataset.on === undefined ? null : top.current
    spot.dataset.y = from === null || from === item.offsetTop ? "" : item.offsetTop > from ? "down" : "up"
    spot.style.setProperty("--tp", `${item.offsetTop}px`)
    spot.style.setProperty("--bt", `${item.offsetTop + item.offsetHeight}px`)
    spot.dataset.on = ""
    top.current = item.offsetTop
  }

  return { list: { onFocus }, spot: { ref, className: "spot", "aria-hidden": true } }
}
