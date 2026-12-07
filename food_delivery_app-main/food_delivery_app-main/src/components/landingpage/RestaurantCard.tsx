import Image from "next/image";
import Link from "next/link";
import React from "react";
import { Star, MapPin, Clock, Bike, ChevronRight } from 'lucide-react';
import { RestaurantCardData } from '@/types/models';
import { getFallbackFoodImage } from '@/lib/fallback-images';

interface Props {
  restaurant: RestaurantCardData;
  showRating?: boolean;
  showDescription?: boolean;
  /** Highlight this card with an orange border and a "Best Choice" ribbon. */
  featured?: boolean;
}

const CUISINE_ICONS: Array<{ match: RegExp; icon: string; tone: string }> = [
  { match: /pizza|ital/i, icon: '🍕', tone: 'bg-orange-50' },
  { match: /bak|cake|dessert|sweet|pastr/i, icon: '🧁', tone: 'bg-pink-50' },
  { match: /caf|coffee|tea|breakfast/i, icon: '☕', tone: 'bg-amber-50' },
  { match: /sandwich|banh mi|bánh mì/i, icon: '🥪', tone: 'bg-green-50' },
  { match: /burger|grill|bbq/i, icon: '🍔', tone: 'bg-yellow-50' },
  { match: /sushi|japan/i, icon: '🍣', tone: 'bg-rose-50' },
  { match: /pho|phở|noodle|bún|ramen/i, icon: '🍜', tone: 'bg-orange-50' },
  { match: /chicken|gà|fried/i, icon: '🍗', tone: 'bg-amber-50' },
  { match: /salad|vegan|healthy/i, icon: '🥗', tone: 'bg-green-50' },
  { match: /drink|juice|smoothie|milk/i, icon: '🧋', tone: 'bg-violet-50' },
];

function getCuisine(r: RestaurantCardData) {
  // Prefer the restaurant name; fall back to the description
  return (
    CUISINE_ICONS.find((c) => c.match.test(r.enterpriseName)) ??
    CUISINE_ICONS.find((c) => c.match.test(r.description ?? '')) ??
    { icon: '🍽️', tone: 'bg-orange-50' }
  );
}

const RestaurantCard: React.FC<Props> = ({
  restaurant,
  showRating = true,
  showDescription = true,
  featured = false,
}) => {
  const rating = restaurant.rating ?? 0;
  const totalReviews = restaurant.totalReviews ?? 0;
  const descriptionText = (restaurant.description ?? '').trim();
  const isOpen = restaurant.status === "open";
  const cuisine = getCuisine(restaurant);
  const [imageFailed, setImageFailed] = React.useState(false);
  const imageSrc = !imageFailed && restaurant.avatarUrl
    ? restaurant.avatarUrl
    : getFallbackFoodImage(restaurant.enterpriseName, restaurant.description);

  return (
    <Link
      href={`/restaurants/${restaurant.enterpriseId}`}
      className="block h-full rounded-[1.4rem] focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-400 focus-visible:ring-offset-2"
    >
      <article
        className={[
          "group/card relative flex h-full flex-col overflow-hidden rounded-[1.4rem] bg-white transition-all duration-300 hover:-translate-y-1.5",
          featured
            ? "border-2 border-orange-400 shadow-[0_18px_40px_-18px_rgba(249,115,22,0.55)]"
            : "border border-gray-100 shadow-[0_10px_30px_-15px_rgba(15,23,42,0.25)] hover:border-orange-300 hover:shadow-[0_18px_40px_-18px_rgba(249,115,22,0.45)]",
        ].join(" ")}
      >
        {/* Image */}
        <div className="relative h-52 w-full shrink-0 overflow-hidden bg-orange-50">
          <Image
            src={imageSrc}
            alt={restaurant.enterpriseName}
            fill
            sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 25vw"
            onError={() => setImageFailed(true)}
            className="object-cover transition-transform duration-500 group-hover/card:scale-105"
          />

          {featured ? (
            <span className="absolute left-0 top-0 inline-flex items-center gap-1.5 rounded-br-2xl bg-orange-500 px-3.5 py-1.5 text-sm font-semibold text-white shadow-md">
              <Star className="h-4 w-4" />
              Best Choice
            </span>
          ) : null}

          <span
            className={[
              "absolute right-3 top-3 inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-semibold text-white shadow-md",
              isOpen ? "bg-green-500" : "bg-red-500",
            ].join(" ")}
          >
            <span className="h-2 w-2 rounded-full bg-white" />
            {isOpen ? "Open" : "Closed"}
          </span>
        </div>

        {/* Body (overlaps the image slightly, like a sheet) */}
        <div className="relative -mt-5 flex min-h-0 flex-1 flex-col rounded-t-[1.4rem] bg-white px-5 pb-5 pt-4">
          <div className="flex items-center gap-3">
            <div
              className={`-mt-9 flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl ${cuisine.tone} text-3xl shadow-[0_8px_20px_-10px_rgba(15,23,42,0.35)] ring-4 ring-white`}
              aria-hidden
            >
              {cuisine.icon}
            </div>
            <h3 className="line-clamp-2 text-lg font-bold leading-snug text-gray-900 transition-colors group-hover/card:text-orange-600">
              {restaurant.enterpriseName}
            </h3>
          </div>

          <p className="mt-3 flex min-h-[2.5rem] items-start gap-1.5 text-sm leading-5 text-gray-700">
            <MapPin className="mt-0.5 h-4 w-4 shrink-0 fill-red-500 text-white" />
            <span className="line-clamp-2 min-w-0">{restaurant.address}</span>
          </p>

          {showDescription ? (
            <p className="mt-2 line-clamp-2 min-h-[2.5rem] text-sm leading-5 text-gray-500">
              {descriptionText.length > 0 ? descriptionText : ' '}
            </p>
          ) : null}

          {showRating ? (
            <div className="mt-3 flex items-center gap-1.5">
              <Star className="h-5 w-5 fill-amber-400 text-amber-400" />
              {rating > 0 ? (
                <>
                  <span className="text-lg font-bold text-gray-900">{rating.toFixed(1)}</span>
                  <span className="text-sm text-gray-400">
                    ({totalReviews} {totalReviews === 1 ? 'review' : 'reviews'})
                  </span>
                </>
              ) : (
                <span className="text-sm text-gray-400">No reviews yet</span>
              )}
            </div>
          ) : null}

          {/* Footer */}
          <div className="mt-auto flex items-center justify-between pt-4">
            <div className="flex items-center gap-3 text-sm text-gray-700">
              <span className="inline-flex items-center gap-1.5">
                <Clock className="h-4 w-4 text-gray-500" />
                {restaurant.deliveryTime || '30-45 min'}
              </span>
              <span className="h-4 w-px bg-gray-300" aria-hidden />
              <span className="inline-flex items-center gap-1.5">
                <Bike className="h-4 w-4 text-orange-500" />
                Free
              </span>
            </div>
            <span
              className={[
                "flex h-10 w-10 items-center justify-center rounded-full transition-colors",
                featured
                  ? "bg-orange-500 text-white shadow-md"
                  : "bg-orange-50 text-orange-500 group-hover/card:bg-orange-500 group-hover/card:text-white",
              ].join(" ")}
              aria-hidden
            >
              <ChevronRight className="h-5 w-5" />
            </span>
          </div>
        </div>
      </article>
    </Link>
  );
};

export default RestaurantCard;
