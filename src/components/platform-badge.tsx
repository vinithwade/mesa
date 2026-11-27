import Image from "next/image";
import { PLATFORM_INFO, type PlatformKey } from "@/lib/platforms";
import { cn } from "@/lib/cn";

const SIZES = { sm: 24, md: 36, lg: 44 } as const;

export function PlatformBadge({
  platform,
  size = "md",
  className,
}: {
  platform: PlatformKey;
  size?: "sm" | "md" | "lg";
  className?: string;
}) {
  const info = PLATFORM_INFO[platform];
  const pixels = SIZES[size];

  return (
    <span
      className={cn(
        "relative inline-flex shrink-0 overflow-hidden rounded-xl",
        size === "sm" && "h-6 w-6 rounded-lg",
        size === "md" && "h-9 w-9",
        size === "lg" && "h-11 w-11",
        className,
      )}
      role="img"
      aria-label={info.name}
      title={info.name}
    >
      <Image
        src={`/platforms/${platform}.svg`}
        alt=""
        width={pixels}
        height={pixels}
        unoptimized
        className="h-full w-full object-contain"
        priority={size === "lg"}
      />
    </span>
  );
}
