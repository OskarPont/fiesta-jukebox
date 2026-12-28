"use client"

import * as React from "react"
import { cn } from "@/lib/utils"
import { Checkbox as CheckboxPrimitive } from "radix-ui"
import { Tick } from "@/components/motion"

function Checkbox({
  className,
  ...props
}: React.ComponentProps<typeof CheckboxPrimitive.Root>) {
  return (
    <CheckboxPrimitive.Root
      data-slot="checkbox"
      className={cn(
        "moves peer grid size-6.5 shrink-0 cursor-pointer place-items-center rounded-[9px] focus-visible:outline-3 focus-visible:outline-offset-3 disabled:cursor-not-allowed disabled:opacity-50",
        className
      )}
      {...props}
    >
      <Tick className="relative size-4.5" />
    </CheckboxPrimitive.Root>
  )
}

export { Checkbox }
