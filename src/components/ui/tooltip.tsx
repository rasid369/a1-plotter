"use client";

import { Tooltip } from "@base-ui/react/tooltip";
import { Info } from "lucide-react";
import type { ReactElement, ReactNode } from "react";
import { cn } from "@/lib/utils";

type Side = "top" | "bottom" | "left" | "right";
type Align = "start" | "center" | "end";

export function TooltipProvider({
  children,
  delay = 220,
  closeDelay = 80,
}: {
  children: ReactNode;
  delay?: number;
  closeDelay?: number;
}) {
  return (
    <Tooltip.Provider delay={delay} closeDelay={closeDelay} timeout={300}>
      {children}
    </Tooltip.Provider>
  );
}

function TooltipPopupBox({
  children,
  side = "top",
  align = "center",
  sideOffset = 7,
  className,
}: {
  children: ReactNode;
  side?: Side;
  align?: Align;
  sideOffset?: number;
  className?: string;
}) {
  return (
    <Tooltip.Portal>
      <Tooltip.Positioner
        side={side}
        align={align}
        sideOffset={sideOffset}
        collisionPadding={10}
        className="z-50"
      >
        <Tooltip.Popup
          className={cn(
            "max-w-[244px] rounded-lg border border-white/[0.12] bg-[#141d22] px-2.5 py-2 text-[11.5px] leading-[1.45] text-[var(--editor-text)]/95 shadow-[0_14px_34px_-8px_rgba(0,0,0,0.78),0_2px_8px_rgba(0,0,0,0.45),inset_0_1px_0_rgba(255,255,255,0.07)] origin-[var(--transform-origin)] transition-[opacity,transform] duration-150 ease-out data-[ending-style]:duration-100 data-[starting-style]:scale-[0.97] data-[starting-style]:opacity-0 data-[ending-style]:scale-[0.97] data-[ending-style]:opacity-0 motion-reduce:transition-none",
            className,
          )}
        >
          {children}
          <Tooltip.Arrow className="flex data-[side=bottom]:top-[-5px] data-[side=bottom]:rotate-180 data-[side=left]:right-[-7px] data-[side=left]:-rotate-90 data-[side=right]:left-[-7px] data-[side=right]:rotate-90 data-[side=top]:bottom-[-5px]">
            <svg width="10" height="5" viewBox="0 0 10 5" aria-hidden="true">
              <path d="M0 0L5 5L10 0H0Z" className="fill-[#141d22]" />
              <path
                d="M0 0L5 5L10 0"
                className="fill-none stroke-white/[0.14]"
                strokeWidth="1"
              />
            </svg>
          </Tooltip.Arrow>
        </Tooltip.Popup>
      </Tooltip.Positioner>
    </Tooltip.Portal>
  );
}

/** Compact info trigger that keeps explanatory copy in an accessible portal tooltip. */
export function InfoTooltip({
  content,
  label,
  side = "top",
  align = "center",
  className,
}: {
  content: ReactNode;
  label: string;
  side?: Side;
  align?: Align;
  className?: string;
}) {
  return (
    <Tooltip.Root>
      <Tooltip.Trigger
        type="button"
        aria-label={label}
        className={cn(
          "inline-flex size-4.5 shrink-0 items-center justify-center rounded-md text-[var(--editor-muted)]/75 transition-colors duration-150 hover:bg-white/[0.07] hover:text-[var(--editor-text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--editor-accent)]/70 data-[popup-open]:bg-white/[0.08] data-[popup-open]:text-[var(--editor-accent)]",
          className,
        )}
      >
        <Info className="size-3.5" aria-hidden="true" />
      </Tooltip.Trigger>
      <TooltipPopupBox side={side} align={align}>
        {content}
      </TooltipPopupBox>
    </Tooltip.Root>
  );
}

/** Attaches a portal tooltip to an interactive element (button, badge, etc.). */
export function ActionTooltip({
  content,
  children,
  side = "top",
  align = "center",
}: {
  content: ReactNode;
  children: ReactElement;
  side?: Side;
  align?: Align;
}) {
  return (
    <Tooltip.Root>
      <Tooltip.Trigger render={children} />
      <TooltipPopupBox side={side} align={align} className="py-1.5">
        {content}
      </TooltipPopupBox>
    </Tooltip.Root>
  );
}
