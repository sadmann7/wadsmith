import { cn } from "@/lib/cn";

const filled = "bg-foreground text-(--landing-page) hover:bg-foreground/90";
const outlined =
  "bg-transparent text-foreground ring-[1.5px] ring-(--landing-rule) ring-inset hover:bg-foreground/5";

const variants = {
  filled,
  outlined,
  filledOnDesktop: `${outlined} md:bg-foreground md:text-(--landing-page) md:ring-0 md:hover:bg-foreground/90`,
  filledOnPhone: `${filled} md:bg-transparent md:text-foreground md:ring-[1.5px] md:ring-(--landing-rule) md:ring-inset md:hover:bg-foreground/5`,
};

const sizes = {
  default: "h-[52px] px-6 text-[18px]",
  small: "h-12 px-4 text-[16px] md:h-10",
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
    "inline-flex cursor-pointer items-center justify-center gap-[10px] border-0 font-semibold whitespace-nowrap no-underline outline-offset-2 transition-control",
    variants[variant],
    sizes[size],
    className,
  );
}
