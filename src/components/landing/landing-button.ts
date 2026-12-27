import { cn } from "@/lib/cn";

export const textLink =
  "text-foreground underline decoration-line-strong decoration-1 underline-offset-[5px] hover:decoration-current";

const variants = {
  filled: "bg-foreground text-background hover:bg-foreground/90",
  outlined:
    "bg-transparent text-foreground ring-1 ring-line-strong ring-inset hover:bg-foreground/5",
};

const sizes = {
  default: "h-12 px-6 text-[18px]",
  small: "h-11 px-4 text-[17px] md:h-10",
};

export function landingButton({
  variant = "filled",
  size = "default",
  className,
}: {
  variant?: keyof typeof variants;
  size?: keyof typeof sizes;
  className?: string;
} = {}) {
  return cn(
    "inline-flex shrink-0 cursor-pointer items-center justify-center gap-2 rounded-[4px] border-0 font-semibold whitespace-nowrap no-underline outline-offset-2 transition-control",
    variants[variant],
    sizes[size],
    className,
  );
}
