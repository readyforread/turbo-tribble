import { unstable_cache } from "next/cache";
import { db } from "@/db";
import { brands, ecus, models, stocks, tunes } from "@/db/schema";
import { and, asc, eq, sql } from "drizzle-orm";
import { ensureSeededOnce } from "@/db/seed-data";
import { fetchTuneDTOs } from "@/lib/queries-server";
import { MarketplaceApp } from "@/components/MarketplaceApp";

export const dynamic = "force-dynamic";

/**
 * Home catalog payload (facets + first page of tunes) is identical for every
 * visitor and expensive to rebuild: four aggregate queries plus a zero-map
 * analysis that reads firmware dumps from disk. Cached for 60 s so repeated
 * page loads hit the data cache instead of PostgreSQL and the storage volume.
 */
const loadHomeCatalog = unstable_cache(
  async () => {
    const [initialTunes, initialBrands, initialEcus, [{ totalTunes, totalStocks }]] =
      await Promise.all([
        fetchTuneDTOs({ limit: 60, matchType: "catalog" }),
        db
          .select({
            id: brands.id,
            name: brands.name,
            slug: brands.slug,
            tunesCount: sql<number>`count(${tunes.id})::int`,
          })
          .from(brands)
          .innerJoin(models, eq(models.brandId, brands.id))
          .innerJoin(stocks, eq(stocks.modelId, models.id))
          .innerJoin(
            tunes,
            and(eq(tunes.stockId, stocks.id), eq(tunes.isActive, true))
          )
          .groupBy(brands.id)
          .orderBy(asc(brands.name)),
        db
          .select({
            id: ecus.id,
            vendor: ecus.vendor,
            name: ecus.name,
            family: ecus.family,
            tunesCount: sql<number>`count(${tunes.id})::int`,
          })
          .from(ecus)
          .innerJoin(stocks, eq(stocks.ecuId, ecus.id))
          .innerJoin(
            tunes,
            and(eq(tunes.stockId, stocks.id), eq(tunes.isActive, true))
          )
          .groupBy(ecus.id)
          .orderBy(asc(ecus.name)),
        db
          .select({
            totalTunes: sql<number>`count(${tunes.id})::int`,
            totalStocks: sql<number>`count(DISTINCT ${stocks.id})::int`,
          })
          .from(tunes)
          .innerJoin(stocks, eq(tunes.stockId, stocks.id))
          .where(eq(tunes.isActive, true)),
      ]);

    return { initialTunes, initialBrands, initialEcus, totalTunes, totalStocks };
  },
  ["home-catalog-v1"],
  { revalidate: 60, tags: ["catalog"] }
);

export default async function HomePage() {
  // Runs outside the data cache: cheap after the first request, guarantees the
  // schema/seed exist even when a warm cache meets a freshly created database.
  await ensureSeededOnce();

  const { initialTunes, initialBrands, initialEcus, totalTunes, totalStocks } =
    await loadHomeCatalog();

  return (
    <MarketplaceApp
      initialTunes={initialTunes}
      initialBrands={initialBrands}
      initialEcus={initialEcus}
      initialTotals={{
        brands: initialBrands.length,
        stocks: totalStocks,
        tunes: totalTunes,
      }}
    />
  );
}
