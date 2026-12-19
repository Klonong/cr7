import { ExternalLink } from "lucide-react";
import { YouTubeIcon } from "@/components/icons/marketplace-icons";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const youtubeShorts = [
  {
    id: "BxCuwS7fICg",
    title: "Penerangan kendaraan makin optimal dengan LED H4 CR02 ini",
    href: "https://youtube.com/shorts/BxCuwS7fICg?is=YPW_x-eukPLw4I7K",
  },
  {
    id: "H1RqS129iq0",
    title: "Ikuti terus perjalanan CR7 Racing Indonesia",
    href: "https://youtube.com/shorts/H1RqS129iq0?is=uSnBS1Axgn4tJNYM",
  },
  {
    id: "9YsLDEFHCKw",
    title: "Tampil kece dengan stoplamp NMAX WD229 ini",
    href: "https://youtube.com/shorts/9YsLDEFHCKw?is=SHsYOO2D0gi3hYFP",
  },
] as const;

export function YoutubeShowcase() {
  return (
    <section className="space-y-4 rounded-xl border border-border bg-card p-5 sm:p-6">
      <h2 className="text-xl font-extrabold tracking-tight sm:text-2xl">
        YouTube Shorts CR7 Racing
      </h2>
      <ul className="mx-auto grid max-w-4xl gap-5 md:grid-cols-3">
        {youtubeShorts.map(({ id, title, href }) => (
          <li key={id} className="mx-auto w-full max-w-72 space-y-2">
            <iframe
              src={`https://www.youtube-nocookie.com/embed/${id}?playsinline=1`}
              title={title}
              className="aspect-[9/16] w-full rounded-lg bg-black"
              loading="lazy"
              referrerPolicy="strict-origin-when-cross-origin"
              allow="encrypted-media; picture-in-picture"
              allowFullScreen
            />
            <a
              href={href}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`Buka ${title} di YouTube (buka di tab baru)`}
              className={cn(buttonVariants({ variant: "outline" }), "h-11 w-full gap-2")}
            >
              <YouTubeIcon className="size-4" aria-hidden="true" />
              Buka di YouTube
              <ExternalLink className="size-3.5" aria-hidden="true" />
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}
