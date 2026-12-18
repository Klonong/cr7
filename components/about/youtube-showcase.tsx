import { ExternalLink } from "lucide-react";
import { YouTubeIcon } from "@/components/icons/marketplace-icons";
import { buttonVariants } from "@/components/ui/button";
import { STORE_CONFIG } from "@/config/store";
import { cn } from "@/lib/utils";

export function YoutubeShowcase() {
  return (
    <section className="flex flex-col gap-4 rounded-xl border border-border bg-card p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
      <h2 className="text-xl font-extrabold tracking-tight sm:text-2xl">
        YouTube Resmi CR7 Racing
      </h2>
      <a
        href={STORE_CONFIG.youtubeChannelUrl}
        target="_blank"
        rel="noopener noreferrer"
        className={cn(buttonVariants(), "h-11 gap-2 self-start px-5 sm:self-auto")}
      >
        <YouTubeIcon className="size-4" aria-hidden="true" />
        Kunjungi Channel
        <ExternalLink className="size-3.5" aria-hidden="true" />
      </a>
    </section>
  );
}
