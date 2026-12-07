import React from "react";
import RestaurantCard from "./RestaurantCard";
import SectionHeading, { Leaf } from "./SectionHeading";
import { UtensilsCrossed, Store, ArrowRight, ArrowUp, ConciergeBell } from 'lucide-react';
import { useRestaurantList, CATALOG_REFETCH_INTERVAL_MS } from '@/hooks/catalog-hooks';
import { Loading } from '@/components/ui/loading';
import { ErrorDisplay } from '@/components/ui/error-display';
import { Restaurant as ApiRestaurant, RestaurantCardData } from '@/types/models';
import { SAMPLE_RESTAURANTS } from '@/data/sample-restaurants';

// Transform API data to match RestaurantCard interface
const transformRestaurantForCard = (restaurant: ApiRestaurant): RestaurantCardData => ({
  enterpriseId: restaurant.id,
  accountId: '', // Not needed for display
  enterpriseName: restaurant.name,
  address: restaurant.address,
  description: restaurant.description,
  avatarUrl: restaurant.avatarUrl,
  status: restaurant.isOpen ? "open" : "closed" as "open" | "closed",
  rating: restaurant.rating,
  totalReviews: restaurant.totalReviews,
  deliveryTime: restaurant.deliveryTime,
});

interface Props {
  className?: string;
  limit?: number;
  showViewAll?: boolean;
}

const RestaurantMenu: React.FC<Props> = ({
  className = "",
  limit = 8,
  showViewAll = true
}) => {
  const [displayLimit, setDisplayLimit] = React.useState<number>(limit);
  const [expanded, setExpanded] = React.useState<boolean>(false);

  // Use the restaurants hook with filters
  const {
    restaurants,
    loading,
    error,
    refetch
  } = useRestaurantList(
    {
      limit: Math.min(displayLimit, 100),
      isOpen: true,
    },
    {
      refetchIntervalMs: CATALOG_REFETCH_INTERVAL_MS,
      refetchOnVisibility: true,
    },
  );

  const displayRestaurants = React.useMemo(
    () => restaurants.length > 0 || process.env.NODE_ENV !== 'development'
      ? restaurants
      : SAMPLE_RESTAURANTS,
    [restaurants],
  );

  // Highest-rated restaurant gets the "Best Choice" highlight
  const featuredId = React.useMemo(() => {
    if (displayRestaurants.length < 2) return null;
    return displayRestaurants.reduce((best, r) => ((r.rating ?? 0) > (best.rating ?? 0) ? r : best)).id;
  }, [displayRestaurants]);

  const handleViewAll = () => {
    // Expand inline instead of navigating
    if (!expanded) {
      setDisplayLimit(100); // API limit cap
      setExpanded(true);
      refetch();
    } else {
      setDisplayLimit(limit);
      setExpanded(false);
      refetch();
    }
  };

  const handleRetry = () => {
    refetch();
  };

  const heading = (actions?: React.ReactNode) => (
    <SectionHeading
      className="mb-8"
      icon={<UtensilsCrossed className="h-7 w-7" />}
      title="Popular"
      highlight="Restaurants"
      subtitle="Discover the best restaurants near you"
      actions={actions}
    />
  );

  const decorations = (
    <div className="pointer-events-none absolute inset-0 -z-10" aria-hidden>
      <ConciergeBell className="absolute left-[55%] -top-2 hidden h-20 w-20 text-orange-200 lg:block" strokeWidth={1.2} />
      <Leaf className="absolute -left-3 top-24 h-5 w-8 rotate-12 text-green-500/80" />
      <Leaf className="absolute left-[46%] top-16 hidden h-4 w-7 -rotate-12 text-green-500/80 md:block" />
      <Leaf className="absolute right-[26%] top-0 hidden h-8 w-12 -rotate-45 text-green-500/90 lg:block" />
    </div>
  );

  const wrap = (children: React.ReactNode) => (
    <div className={`relative isolate ${className}`}>
      {decorations}
      {children}
    </div>
  );

  // Show loading state
  if (loading && displayRestaurants.length === 0) {
    return wrap(
      <>
        {heading()}
        <div className="flex justify-center items-center py-8">
          <Loading />
        </div>
      </>
    );
  }

  // Show error state
  if (error && displayRestaurants.length === 0) {
    return wrap(
      <>
        {heading()}
        <div className="flex justify-center items-center py-8">
          <ErrorDisplay error={error} onClose={handleRetry} />
        </div>
      </>
    );
  }

  // Show empty state
  if (!displayRestaurants || displayRestaurants.length === 0) {
    return wrap(
      <>
        {heading()}
        <div className="text-center py-8">
          <p className="text-gray-500 mb-4">No restaurants available at the moment.</p>
          <button
            onClick={handleRetry}
            className="rounded-full bg-orange-500 px-5 py-2 font-semibold text-white shadow-md transition hover:bg-orange-600"
          >
            Try Again
          </button>
        </div>
      </>
    );
  }

  return wrap(
    <>
      {heading(
        <>
          <span className="inline-flex items-center gap-2 rounded-full border border-orange-100 bg-white/90 px-4 py-2 text-xs font-semibold text-gray-700 shadow-sm">
            <Store className="h-4 w-4 text-orange-500" />
            {displayRestaurants.length} restaurants available
          </span>
          {showViewAll ? (
            <button
              type="button"
              onClick={handleViewAll}
              className="group inline-flex items-center gap-2 rounded-full bg-orange-500 px-6 py-2.5 text-sm font-semibold text-white shadow-[0_10px_20px_-8px_rgba(249,115,22,0.7)] transition hover:bg-orange-600"
            >
              {expanded ? 'Show less' : 'View all'}
              {expanded ? (
                <ArrowUp className="h-4 w-4" />
              ) : (
                <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
              )}
            </button>
          ) : null}
        </>
      )}

      <div className="grid grid-cols-1 items-stretch gap-6 sm:grid-cols-2 lg:grid-cols-4">
        {displayRestaurants.map((restaurant) => (
          <RestaurantCard
            key={restaurant.id}
            restaurant={transformRestaurantForCard(restaurant)}
            showRating={true}
            showDescription={true}
            featured={restaurant.id === featuredId}
          />
        ))}
      </div>
    </>
  );
};

export default RestaurantMenu;
