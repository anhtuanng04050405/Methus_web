import Link from "next/link";

interface MethusLogoProps {
  href?: string;
  size?: "sm" | "md";
}

export function MethusLogo({ href = "/", size = "md" }: MethusLogoProps) {
  const boxSize = size === "sm" ? "h-8 w-8 text-lg rounded-lg" : "h-9 w-9 text-[22px] rounded-[10px]";
  const textSize = size === "sm" ? "text-lg" : "text-[21px]";

  const inner = (
    <span className="inline-flex items-center gap-2.5 select-none">
      <span
        className={`inline-grid place-items-center bg-[#1B3B2E] font-serif font-extrabold leading-none text-white ${boxSize}`}
      >
        m
      </span>
      <span
        className={`font-extrabold tracking-tight text-[#111827] ${textSize}`}
      >
        Methus
      </span>
    </span>
  );

  if (!href) return inner;
  return (
    <Link href={href} className="inline-flex items-center hover:opacity-90">
      {inner}
    </Link>
  );
}
