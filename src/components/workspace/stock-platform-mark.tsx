import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { Tv } from "lucide-react";
import { findPlatform } from "@/lib/catalog/platforms";
import { mainPublicPlatformImages } from "@/lib/catalog/public-platform-images.functions";
import { platformFamily, stockPlatform } from "@/lib/stock/master-products";

type PublicImage = Awaited<ReturnType<typeof mainPublicPlatformImages>>[number];
const PublishedImages = createContext<PublicImage[]>([]);

export function MainStockPlatformImages({ children, enabled = true }: { children: ReactNode; enabled?: boolean }) {
  const [images, setImages] = useState<PublicImage[]>([]);
  useEffect(() => {
    if (!enabled) return;
    let current = true;
    void mainPublicPlatformImages().then(next => {
      if (current) setImages(next);
    }).catch(() => {});
    return () => { current = false; };
  }, [enabled]);
  return <PublishedImages.Provider value={enabled ? images : []}>{children}</PublishedImages.Provider>;
}

export function StockPlatformMark({ name, kind, months }: { name: string; kind?: string; months?: number }) {
  const images = useContext(PublishedImages);
  const [failed, setFailed] = useState<string[]>([]);
  const key = stockPlatform(name).key;
  const exact = images.filter(item => stockPlatform(item.name).key === key);
  const matchingPlan = kind ? exact.find(item => item.kind === kind && item.months === months) ||
    exact.find(item => item.kind === kind) : undefined;
  const published = matchingPlan ?? exact[0] ?? images.find(item => platformFamily(item.name) === platformFamily(name));
  const fallback = name.includes(" + ") ? "" : findPlatform(name)?.image;
  const image = published && !failed.includes(published.image) ? published.image : fallback;
  return (
    <span aria-hidden="true" className="grid size-8 shrink-0 place-items-center overflow-hidden rounded-lg bg-muted text-primary">
      {image && !failed.includes(image) ? <img onError={() => setFailed(previous => [...previous, image])} src={image} alt="" loading="lazy" className="size-full object-cover" /> : <Tv className="size-4" />}
    </span>
  );
}
