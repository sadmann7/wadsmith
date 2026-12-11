"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

interface SiteStripProps {
  path: string;
  title: string;
  description: string;
  links: { href: string; label: string }[];
}

export function SiteStrip({ path, title, description, links }: SiteStripProps) {
  const pathname = usePathname();
  if (pathname !== path) return null;
  return (
    <footer className="flex h-8 shrink-0 items-center gap-3 border-t border-border bg-card px-4 text-xs text-muted-foreground">
      <h1 className="m-0 shrink-0 text-xs font-medium text-foreground">
        {title}
      </h1>
      <p className="m-0 min-w-0 flex-1 truncate">{description}</p>
      <nav aria-label="Site" className="flex shrink-0 items-center gap-3">
        {links.map((link) => {
          const className =
            "text-muted-foreground underline underline-offset-4 hover:text-foreground";
          // The home page has its own stylesheets and scripts, so it's opened
          // as a new document.
          return link.href === "/" ? (
            <a key={link.href} href={link.href} className={className}>
              {link.label}
            </a>
          ) : (
            <Link key={link.href} href={link.href} className={className}>
              {link.label}
            </Link>
          );
        })}
      </nav>
    </footer>
  );
}
