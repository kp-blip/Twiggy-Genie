import {
  ArrowLeft,
  Clock,
  Flame,
  Loader2,
  Plus,
  Search,
  Star,
  Store,
} from 'lucide-react';
import React, { useCallback, useEffect, useState } from 'react';
import { ApiError, commerceApi } from '../api/client';
import {
  CITIES,
  CUISINES,
  KNOWN_ALLERGENS,
  type DietType,
  type Dish,
  type Restaurant,
  type UserProfile,
} from '../types';

interface BrowsePanelProps {
  token: string;
  user: UserProfile;
  onAddToCart: (dishId: string) => Promise<void>;
}

export const BrowsePanel: React.FC<BrowsePanelProps> = ({
  token,
  user,
  onAddToCart,
}) => {
  const [city, setCity] = useState(user.city ?? 'Bengaluru');
  const [cuisine, setCuisine] = useState('');
  const [diet, setDiet] = useState<DietType | ''>('');
  const [minRating, setMinRating] = useState('');
  const [maxEta, setMaxEta] = useState('');
  const [openOnly, setOpenOnly] = useState(false);
  const [queryText, setQueryText] = useState('');

  const [restaurants, setRestaurants] = useState<Restaurant[]>([]);
  const [loadingRestaurants, setLoadingRestaurants] = useState(false);
  const [selectedRestaurant, setSelectedRestaurant] = useState<Restaurant | null>(null);

  // Dish filters
  const [dishDiet, setDishDiet] = useState<DietType | ''>('');
  const [jainOnly, setJainOnly] = useState(false);
  const [maxSpice, setMaxSpice] = useState('');
  const [maxPrice, setMaxPrice] = useState('');
  const [maxPrep, setMaxPrep] = useState('');
  const [excludeAllergens, setExcludeAllergens] = useState<string[]>(
    user.allergens ?? []
  );
  const [dishQuery, setDishQuery] = useState('');
  const [dishes, setDishes] = useState<Dish[]>([]);
  const [loadingDishes, setLoadingDishes] = useState(false);
  const [addingDishId, setAddingDishId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadRestaurants = useCallback(async () => {
    setLoadingRestaurants(true);
    setError(null);
    try {
      const res = await commerceApi.searchRestaurants(token, {
        city,
        cuisine,
        diet,
        min_rating: minRating,
        max_eta: maxEta,
        is_open: openOnly,
        q: queryText,
      });
      setRestaurants(res.restaurants);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load restaurants');
    } finally {
      setLoadingRestaurants(false);
    }
  }, [token, city, cuisine, diet, minRating, maxEta, openOnly, queryText]);

  const loadMenu = useCallback(
    async (restaurantId: string) => {
      setLoadingDishes(true);
      setError(null);
      try {
        const res = await commerceApi.getMenu(token, restaurantId, {
          diet: dishDiet,
          jain_friendly: jainOnly,
          max_spice_level: maxSpice,
          max_price: maxPrice,
          max_prep_time: maxPrep,
          allergens: excludeAllergens,
          q: dishQuery,
        });
        setSelectedRestaurant(res.restaurant);
        setDishes(res.dishes);
      } catch (err) {
        setError(err instanceof ApiError ? err.message : 'Failed to load menu');
      } finally {
        setLoadingDishes(false);
      }
    },
    [token, dishDiet, jainOnly, maxSpice, maxPrice, maxPrep, excludeAllergens, dishQuery]
  );

  useEffect(() => {
    loadRestaurants();
  }, [loadRestaurants]);

  useEffect(() => {
    if (selectedRestaurant) {
      loadMenu(selectedRestaurant.id);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dishDiet, jainOnly, maxSpice, maxPrice, maxPrep, excludeAllergens, dishQuery]);

  const toggleAllergen = (item: string) => {
    setExcludeAllergens((prev) =>
      prev.includes(item) ? prev.filter((a) => a !== item) : [...prev, item]
    );
  };

  const handleAdd = async (dishId: string) => {
    setAddingDishId(dishId);
    try {
      await onAddToCart(dishId);
    } finally {
      setAddingDishId(null);
    }
  };

  if (selectedRestaurant) {
    return (
      <div className="flex h-full min-h-0 flex-col bg-white">
        <div className="border-b border-stone-200 px-5 py-4">
          <button
            type="button"
            onClick={() => setSelectedRestaurant(null)}
            className="mb-2 inline-flex items-center gap-1.5 text-xs font-semibold text-orange-600 hover:text-orange-700"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Restaurants
          </button>

          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <h2 className="font-display text-lg font-bold text-stone-900">
                  {selectedRestaurant.name}
                </h2>
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                    selectedRestaurant.is_open
                      ? 'bg-emerald-50 text-emerald-700'
                      : 'bg-red-50 text-red-700'
                  }`}
                >
                  {selectedRestaurant.is_open ? 'OPEN' : 'CLOSED'}
                </span>
              </div>
              <p className="text-xs text-stone-500">
                {selectedRestaurant.cuisine} • {selectedRestaurant.city} •{' '}
                {selectedRestaurant.open_hours} •{' '}
                {'₹'.repeat(selectedRestaurant.price_band)}
              </p>
              <p className="mt-1 text-xs text-stone-600">
                {selectedRestaurant.description}
              </p>
            </div>
            <div className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-2.5 py-1 text-xs font-bold text-white">
              <Star className="h-3.5 w-3.5 fill-white" />
              {selectedRestaurant.rating.toFixed(1)}
            </div>
          </div>

          {/* Menu Filters */}
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <div className="relative min-w-[160px] flex-1">
              <Search className="absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-stone-400" />
              <input
                value={dishQuery}
                onChange={(e) => setDishQuery(e.target.value)}
                placeholder="Search dishes..."
                className="w-full rounded-xl border border-stone-200 py-1.5 pr-3 pl-8 text-xs outline-none focus:border-orange-500"
              />
            </div>
            <select
              value={dishDiet}
              onChange={(e) => setDishDiet(e.target.value as DietType | '')}
              className="rounded-xl border border-stone-200 bg-white px-2.5 py-1.5 text-xs outline-none"
            >
              <option value="">All Diets</option>
              <option value="veg">Veg</option>
              <option value="jain">Jain</option>
              <option value="eggetarian">Eggetarian</option>
              <option value="nonveg">Non-Veg</option>
            </select>
            <input
              type="number"
              min={0}
              value={maxPrice}
              onChange={(e) => setMaxPrice(e.target.value)}
              placeholder="Max ₹"
              className="w-20 rounded-xl border border-stone-200 px-2.5 py-1.5 text-xs outline-none"
            />
            <select
              value={maxSpice}
              onChange={(e) => setMaxSpice(e.target.value)}
              className="rounded-xl border border-stone-200 bg-white px-2.5 py-1.5 text-xs outline-none"
            >
              <option value="">Any Spice</option>
              {[0, 1, 2, 3, 4, 5].map((lvl) => (
                <option key={lvl} value={String(lvl)}>
                  Spice ≤ {lvl}
                </option>
              ))}
            </select>
            <input
              type="number"
              min={0}
              value={maxPrep}
              onChange={(e) => setMaxPrep(e.target.value)}
              placeholder="Prep ≤ m"
              className="w-24 rounded-xl border border-stone-200 px-2.5 py-1.5 text-xs outline-none"
            />
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-stone-200 px-2.5 py-1.5 text-xs text-stone-700">
              <input
                type="checkbox"
                checked={jainOnly}
                onChange={(e) => setJainOnly(e.target.checked)}
                className="accent-orange-600"
              />
              Jain
            </label>
          </div>

          <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
            <span className="text-[10px] font-semibold tracking-wider text-stone-400 uppercase">
              Exclude:
            </span>
            {KNOWN_ALLERGENS.map((a) => {
              const active = excludeAllergens.includes(a);
              return (
                <button
                  key={a}
                  type="button"
                  onClick={() => toggleAllergen(a)}
                  className={`rounded-full border px-2 py-0.5 text-[10px] font-medium capitalize transition ${
                    active
                      ? 'border-red-300 bg-red-50 text-red-700'
                      : 'border-stone-200 text-stone-500 hover:bg-stone-50'
                  }`}
                >
                  {a.replace('_', ' ')}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-5">
          {error && (
            <div className="mb-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              {error}
            </div>
          )}

          {loadingDishes ? (
            <div className="flex items-center justify-center py-12 text-sm text-stone-500">
              <Loader2 className="mr-2 h-4 w-4 animate-spin text-orange-500" />
              Loading menu...
            </div>
          ) : dishes.length === 0 ? (
            <p className="py-12 text-center text-sm text-stone-500">
              No dishes match your current filters.
            </p>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              {dishes.map((dish) => (
                <div
                  key={dish.id}
                  className="flex flex-col justify-between rounded-2xl border border-stone-200 bg-stone-50/50 p-4 transition hover:border-orange-200 hover:bg-white"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span
                          className={`mr-1.5 inline-block h-2.5 w-2.5 rounded-sm border ${
                            dish.veg_type === 'veg'
                              ? 'border-emerald-600 bg-emerald-500'
                              : dish.veg_type === 'egg'
                                ? 'border-amber-600 bg-amber-500'
                                : 'border-red-600 bg-red-500'
                          }`}
                        />
                        <span className="text-sm font-bold text-stone-900">
                          {dish.name}
                        </span>
                      </div>
                      <span className="shrink-0 font-display text-sm font-bold text-stone-900">
                        ₹{dish.price}
                      </span>
                    </div>

                    <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[10px]">
                      {dish.jain_friendly && (
                        <span className="rounded-full bg-emerald-50 px-2 py-0.5 font-semibold text-emerald-700">
                          Jain
                        </span>
                      )}
                      <span className="inline-flex items-center gap-0.5 rounded-full bg-orange-50 px-2 py-0.5 font-medium text-orange-700">
                        <Flame className="h-2.5 w-2.5" />
                        Spice {dish.spice_level}/5
                      </span>
                      <span className="inline-flex items-center gap-0.5 rounded-full bg-stone-100 px-2 py-0.5 text-stone-600">
                        <Clock className="h-2.5 w-2.5" />
                        {dish.eta_minutes ?? dish.prep_minutes}m ETA
                      </span>
                      <span className="inline-flex items-center gap-0.5 rounded-full bg-stone-100 px-2 py-0.5 text-stone-600">
                        <Star className="h-2.5 w-2.5 fill-amber-400 text-amber-400" />
                        {dish.rating.toFixed(1)}
                      </span>
                    </div>

                    {dish.allergens.length > 0 && (
                      <p className="mt-2 text-[10px] text-red-600">
                        Allergens: {dish.allergens.join(', ')}
                      </p>
                    )}
                  </div>

                  <button
                    type="button"
                    disabled={addingDishId === dish.id}
                    onClick={() => handleAdd(dish.id)}
                    className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-xl bg-orange-600 py-2 text-xs font-bold text-white transition hover:bg-orange-700 disabled:bg-stone-300"
                  >
                    {addingDishId === dish.id ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Plus className="h-3.5 w-3.5" />
                    )}
                    Add to Cart
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0 flex-col bg-white">
      <div className="space-y-3 border-b border-stone-200 px-5 py-4">
        <div className="flex items-center gap-2">
          <Store className="h-4 w-4 text-orange-600" />
          <h2 className="font-display text-base font-bold text-stone-900">
            Browse Restaurants
          </h2>
          <span className="rounded-full bg-stone-100 px-2 py-0.5 text-[11px] font-semibold text-stone-600">
            {restaurants.length}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[180px] flex-1">
            <Search className="absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-stone-400" />
            <input
              value={queryText}
              onChange={(e) => setQueryText(e.target.value)}
              placeholder="Search restaurant or cuisine..."
              className="w-full rounded-xl border border-stone-200 py-1.5 pr-3 pl-8 text-xs outline-none focus:border-orange-500"
            />
          </div>
          <select
            value={city}
            onChange={(e) => setCity(e.target.value)}
            className="rounded-xl border border-stone-200 bg-white px-2.5 py-1.5 text-xs outline-none"
          >
            <option value="all">All Cities</option>
            {CITIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <select
            value={cuisine}
            onChange={(e) => setCuisine(e.target.value)}
            className="rounded-xl border border-stone-200 bg-white px-2.5 py-1.5 text-xs outline-none"
          >
            <option value="">All Cuisines</option>
            {CUISINES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <select
            value={diet}
            onChange={(e) => setDiet(e.target.value as DietType | '')}
            className="rounded-xl border border-stone-200 bg-white px-2.5 py-1.5 text-xs outline-none"
          >
            <option value="">All Diets</option>
            <option value="veg">Veg</option>
            <option value="jain">Jain</option>
            <option value="eggetarian">Eggetarian</option>
            <option value="nonveg">Non-Veg</option>
          </select>
          <input
            type="number"
            step="0.1"
            min={0}
            max={5}
            value={minRating}
            onChange={(e) => setMinRating(e.target.value)}
            placeholder="Rating ≥"
            className="w-24 rounded-xl border border-stone-200 px-2.5 py-1.5 text-xs outline-none"
          />
          <input
            type="number"
            min={0}
            value={maxEta}
            onChange={(e) => setMaxEta(e.target.value)}
            placeholder="ETA ≤ m"
            className="w-22 rounded-xl border border-stone-200 px-2.5 py-1.5 text-xs outline-none"
          />
          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-stone-200 px-2.5 py-1.5 text-xs text-stone-700">
            <input
              type="checkbox"
              checked={openOnly}
              onChange={(e) => setOpenOnly(e.target.checked)}
              className="accent-orange-600"
            />
            Open only
          </label>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-5">
        {error && (
          <div className="mb-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
            {error}
          </div>
        )}

        {loadingRestaurants ? (
          <div className="flex items-center justify-center py-12 text-sm text-stone-500">
            <Loader2 className="mr-2 h-4 w-4 animate-spin text-orange-500" />
            Loading restaurants...
          </div>
        ) : restaurants.length === 0 ? (
          <p className="py-12 text-center text-sm text-stone-500">
            No restaurants match your filters.
          </p>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            {restaurants.map((rest) => (
              <button
                key={rest.id}
                type="button"
                onClick={() => loadMenu(rest.id)}
                className="flex flex-col rounded-2xl border border-stone-200 bg-stone-50/50 p-4 text-left transition hover:border-orange-300 hover:bg-orange-50/30 hover:shadow-sm"
              >
                <div className="flex w-full items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="truncate font-display text-sm font-bold text-stone-900">
                        {rest.name}
                      </span>
                      <span
                        className={`shrink-0 rounded-full px-1.5 py-0.5 text-[9px] font-bold ${
                          rest.is_open
                            ? 'bg-emerald-50 text-emerald-700'
                            : 'bg-red-50 text-red-700'
                        }`}
                      >
                        {rest.is_open ? 'OPEN' : 'CLOSED'}
                      </span>
                    </div>
                    <p className="text-[11px] text-stone-500">
                      {rest.cuisine} • {rest.city} • {'₹'.repeat(rest.price_band)}
                    </p>
                  </div>
                  <span className="inline-flex shrink-0 items-center gap-0.5 rounded-lg bg-emerald-600 px-1.5 py-0.5 text-[11px] font-bold text-white">
                    <Star className="h-3 w-3 fill-white" />
                    {rest.rating.toFixed(1)}
                  </span>
                </div>
                <p className="mt-2 line-clamp-2 text-xs text-stone-600">
                  {rest.description}
                </p>
                <div className="mt-3 flex w-full items-center justify-between text-[11px] text-stone-500">
                  <span className="inline-flex items-center gap-1">
                    <Clock className="h-3 w-3" />
                    {rest.eta_minutes}m ETA
                  </span>
                  <span>{rest.open_hours}</span>
                </div>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
