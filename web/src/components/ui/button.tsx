import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "@/lib/utils"
import { Slot } from "radix-ui"

const buttonVariants = cva(
  "inline-flex shrink-0 cursor-pointer items-center justify-center gap-2 rounded-full text-base font-semibold whitespace-nowrap transition-[background-color,color,transform,opacity] duration-200 outline-none active:scale-[.97] focus-visible:ring-[3px] focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:pointer-events-none disabled:opacity-45 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-5",
  {
    variants: {
      variant: {
        default: "bg-foreground text-background hover:bg-white",
        song: "bg-song text-song-ink hover:brightness-110",
        ink: "bg-song-ink text-song-text hover:bg-black",
        inkline: "border-2 border-song-ink/70 text-song-ink hover:bg-song-ink/10",
        destructive: "bg-danger/15 text-danger hover:bg-danger/25",
        outline: "border border-border bg-transparent hover:bg-raised",
        secondary: "bg-raised text-foreground hover:bg-raised-2",
        ghost: "hover:bg-raised",
        link: "text-foreground underline underline-offset-4",
      },
      size: {
        default: "h-11 px-5",
        sm: "h-10 px-4 text-[15px]",
        lg: "h-14 px-7 text-lg",
        icon: "size-11",
        "icon-sm": "size-10",
        "icon-lg": "size-14",
      },
    },
    defaultVariants: { variant: "default", size: "default" },
  }
)

function Button({
  className,
  variant = "default",
  size = "default",
  asChild = false,
  ...props
}: React.ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean
  }) {
  const Comp = asChild ? Slot.Root : "button"

  return (
    <Comp
      data-slot="button"
      data-variant={variant}
      data-size={size}
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  )
}

export { Button, buttonVariants }
