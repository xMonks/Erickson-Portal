import { type ComponentPropsWithoutRef, type ReactNode } from "react"
import { ArrowRightIcon } from "@radix-ui/react-icons"

import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"

interface BentoGridProps extends ComponentPropsWithoutRef<"div"> {
  children: ReactNode
  className?: string
}

interface BentoCardProps extends ComponentPropsWithoutRef<"div"> {
  name: string
  className: string
  background: ReactNode
  Icon: React.ElementType
  description: string
  href: string
  cta: string
  onCtaClick?: () => void
  variant?: "light" | "dark"
  badge?: string
  iconWrapperClassName?: string
  iconClassName?: string
  titleClassName?: string
  descriptionClassName?: string
  ctaClassName?: string
}

const BentoGrid = ({ children, className, ...props }: BentoGridProps) => {
  return (
    <div
      className={cn(
        "grid w-full auto-rows-[22rem] grid-cols-3 gap-6",
        className
      )}
      {...props}
    >
      {children}
    </div>
  )
}

const BentoCard = ({
  name,
  className,
  background,
  Icon,
  description,
  href,
  cta,
  onCtaClick,
  variant = "light",
  badge,
  iconWrapperClassName,
  iconClassName,
  titleClassName,
  descriptionClassName,
  ctaClassName,
  ...props
}: BentoCardProps) => {
  const isDark = variant === "dark"
  return (
    <div
      key={name}
      className={cn(
        "group relative col-span-3 flex flex-col justify-between overflow-hidden rounded-3xl transition-all duration-300",
        isDark
          ? "bg-gradient-to-br from-slate-900 via-slate-800 to-slate-950 border border-slate-800/80 text-white shadow-xl hover:shadow-2xl"
          : "bg-white border border-slate-100 shadow-sm hover:shadow-md",
        className
      )}
      {...props}
    >
      <div>{background}</div>
      <div className="relative z-10 p-6 pointer-events-none">
        <div className="flex transform-gpu flex-col gap-2 transition-all duration-300 lg:group-hover:-translate-y-8">
          <div className="flex items-center justify-between gap-2">
            <div
              className={cn(
                "inline-flex items-center justify-center w-9 h-9 rounded-xl transition-transform duration-300 group-hover:scale-95",
                isDark
                  ? "bg-blue-500/15 text-blue-300 border border-blue-400/20"
                  : "bg-blue-50 text-blue-600 border border-blue-100",
                iconWrapperClassName
              )}
            >
              <Icon className={cn("h-4.5 w-4.5", iconClassName)} />
            </div>
            {badge && (
              <span
                className={cn(
                  "text-[10px] font-bold uppercase tracking-wider px-2.5 py-1 rounded-xl border",
                  isDark
                    ? "bg-white/10 text-blue-200 border-white/15"
                    : "bg-slate-50 text-slate-500 border-slate-200/80"
                )}
              >
                {badge}
              </span>
            )}
          </div>
          <h3
            className={cn(
              "text-base font-extrabold tracking-tight mt-0.5",
              isDark ? "text-white" : "text-slate-950",
              titleClassName
            )}
          >
            {name}
          </h3>
          <p
            className={cn(
              "max-w-lg text-xs font-medium leading-relaxed",
              isDark ? "text-slate-300" : "text-slate-500",
              descriptionClassName
            )}
          >
            {description}
          </p>
        </div>

        <div className="mt-2 flex w-full flex-row items-center lg:hidden">
          <Button
            variant="link"
            asChild={!onCtaClick}
            size="sm"
            className={cn(
              "pointer-events-auto p-0 h-auto text-xs font-bold",
              isDark ? "text-blue-300 hover:text-blue-200" : "text-blue-600 hover:text-blue-700",
              ctaClassName
            )}
            onClick={onCtaClick}
          >
            {onCtaClick ? (
              <>
                {cta}
                <ArrowRightIcon className="ms-1.5 h-3.5 w-3.5 rtl:rotate-180" />
              </>
            ) : (
              <a href={href}>
                {cta}
                <ArrowRightIcon className="ms-1.5 h-3.5 w-3.5 rtl:rotate-180" />
              </a>
            )}
          </Button>
        </div>
      </div>

      <div
        className={cn(
          "pointer-events-none absolute bottom-0 hidden w-full translate-y-8 transform-gpu flex-row items-center px-6 pb-5 opacity-0 transition-all duration-300 group-hover:translate-y-0 group-hover:opacity-100 lg:flex z-20"
        )}
      >
        <Button
          variant="link"
          asChild={!onCtaClick}
          size="sm"
          className={cn(
            "pointer-events-auto p-0 h-auto text-xs font-bold",
            isDark ? "text-blue-300 hover:text-blue-200" : "text-blue-600 hover:text-blue-700",
            ctaClassName
          )}
          onClick={onCtaClick}
        >
          {onCtaClick ? (
            <>
              {cta}
              <ArrowRightIcon className="ms-1.5 h-3.5 w-3.5 rtl:rotate-180" />
            </>
          ) : (
            <a href={href}>
              {cta}
              <ArrowRightIcon className="ms-1.5 h-3.5 w-3.5 rtl:rotate-180" />
            </a>
          )}
        </Button>
      </div>

      <div
        className={cn(
          "pointer-events-none absolute inset-0 transform-gpu transition-all duration-300",
          isDark ? "group-hover:bg-white/[0.02]" : "group-hover:bg-slate-900/[0.015]"
        )}
      />
    </div>
  )
}

export { BentoCard, BentoGrid }
