import { PrismaService } from '../prisma.service'
import type { RatingStats } from './mappers'

/** Average rating + count of visible reviews, per enterprise. */
export async function ratingStatsByEnterprise(
  prisma: PrismaService,
  enterpriseIds?: string[],
): Promise<Map<string, RatingStats>> {
  const rows = await prisma.review.groupBy({
    by: ['EnterpriseID'],
    where: {
      IsHidden: false,
      Rating: { not: null },
      ...(enterpriseIds ? { EnterpriseID: { in: enterpriseIds } } : {}),
    },
    _avg: { Rating: true },
    _count: { Rating: true },
  })
  return new Map(rows.map((r) => [r.EnterpriseID, { avg: r._avg.Rating ?? 0, count: r._count.Rating }]))
}
