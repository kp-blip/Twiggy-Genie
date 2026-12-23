import { Loader2, Plus, Save, X } from 'lucide-react';
import React, { useState } from 'react';
import { ApiError, authApi } from '../api/client';
import {
  CITIES,
  DIET_OPTIONS,
  KNOWN_ALLERGENS,
  type DietType,
  type UserProfile,
} from '../types';

interface ProfileModalProps {
  token: string;
  user: UserProfile;
  onClose: () => void;
  onSaved: (token: string, user: UserProfile) => void;
}

export const ProfileModal: React.FC<ProfileModalProps> = ({
  token,
  user,
  onClose,
  onSaved,
}) => {
  const [city, setCity] = useState(user.city ?? 'Bengaluru');
  const [address, setAddress] = useState(user.address ?? '');
  const [diet, setDiet] = useState<DietType>(
    user.diet === 'egg' ? 'eggetarian' : user.diet
  );
  const [allergens, setAllergens] = useState<string[]>(user.allergens ?? []);
  const [customAllergen, setCustomAllergen] = useState('');
  const [budget, setBudget] = useState(user.budget !== null ? String(user.budget) : '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const toggleAllergen = (item: string) => {
    setAllergens((prev) =>
      prev.includes(item) ? prev.filter((a) => a !== item) : [...prev, item]
    );
  };

  const addCustomAllergen = () => {
    const clean = customAllergen.trim().toLowerCase();
    if (!clean) return;
    if (!allergens.includes(clean)) {
      setAllergens((prev) => [...prev, clean]);
    }
    setCustomAllergen('');
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      const parsedBudget = budget.trim() === '' ? null : Number(budget.trim());
      if (parsedBudget !== null && (!Number.isInteger(parsedBudget) || parsedBudget < 0)) {
        setError('Budget must be a non-negative whole number in ₹');
        setSaving(false);
        return;
      }

      const res = await authApi.updateProfile(token, {
        city: city.trim() || null,
        address: address.trim() || null,
        diet,
        allergens,
        budget: parsedBudget,
      });
      onSaved(res.token, res.user);
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to update profile');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-stone-900/40 backdrop-blur-[2px]">
      <div className="flex h-full w-full max-w-md flex-col bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-stone-200 px-6 py-4">
          <div>
            <h2 className="font-display text-lg font-bold text-stone-900">
              Profile & Safety Preferences
            </h2>
            <p className="text-xs text-stone-500">{user.email}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-stone-500 hover:bg-stone-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSave} className="flex-1 space-y-5 overflow-y-auto p-6">
          <div>
            <label className="mb-1 block text-xs font-semibold text-stone-700">
              City
            </label>
            <select
              value={city}
              onChange={(e) => setCity(e.target.value)}
              className="w-full rounded-xl border border-stone-200 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-orange-500"
            >
              {CITIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-stone-700">
              Delivery Address
            </label>
            <input
              type="text"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="e.g. 42 Koramangala 4th Block, Bengaluru"
              className="w-full rounded-xl border border-stone-200 px-3.5 py-2.5 text-sm outline-none focus:border-orange-500"
            />
            <p className="mt-1 text-[11px] text-stone-400">
              Used for deterministic Haversine ETA calculation.
            </p>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-stone-700">
              Dietary Guardrail
            </label>
            <div className="grid grid-cols-2 gap-2">
              {DIET_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setDiet(opt.value)}
                  className={`rounded-xl border px-3 py-2.5 text-left transition ${
                    diet === opt.value
                      ? 'border-orange-500 bg-orange-50 text-orange-950'
                      : 'border-stone-200 hover:bg-stone-50'
                  }`}
                >
                  <div className="text-xs font-semibold">{opt.label}</div>
                  <div className="text-[10px] text-stone-500">{opt.desc}</div>
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-stone-700">
              Allergens to Strictly Block
            </label>
            <div className="flex flex-wrap gap-1.5">
              {KNOWN_ALLERGENS.map((item) => {
                const active = allergens.includes(item);
                return (
                  <button
                    key={item}
                    type="button"
                    onClick={() => toggleAllergen(item)}
                    className={`rounded-full border px-3 py-1 text-xs font-medium capitalize transition ${
                      active
                        ? 'border-red-400 bg-red-50 text-red-700'
                        : 'border-stone-200 bg-white text-stone-600 hover:bg-stone-50'
                    }`}
                  >
                    {item.replace('_', ' ')}
                  </button>
                );
              })}
              {allergens
                .filter((a) => !(KNOWN_ALLERGENS as readonly string[]).includes(a))
                .map((custom) => (
                  <button
                    key={custom}
                    type="button"
                    onClick={() => toggleAllergen(custom)}
                    className="inline-flex items-center gap-1 rounded-full border border-red-400 bg-red-50 px-3 py-1 text-xs font-medium text-red-700"
                  >
                    {custom} ×
                  </button>
                ))}
            </div>
            <div className="mt-2.5 flex gap-2">
              <input
                type="text"
                value={customAllergen}
                onChange={(e) => setCustomAllergen(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    addCustomAllergen();
                  }
                }}
                placeholder="Add custom allergen (e.g. sesame)"
                className="flex-1 rounded-xl border border-stone-200 px-3 py-1.5 text-xs outline-none focus:border-orange-500"
              />
              <button
                type="button"
                onClick={addCustomAllergen}
                className="inline-flex items-center gap-1 rounded-xl border border-stone-200 px-3 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-50"
              >
                <Plus className="h-3.5 w-3.5" />
                Add
              </button>
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-stone-700">
              Default Budget (₹)
            </label>
            <input
              type="number"
              min={0}
              value={budget}
              onChange={(e) => setBudget(e.target.value)}
              placeholder="Leave blank for no personal cap"
              className="w-full rounded-xl border border-stone-200 px-3.5 py-2.5 text-sm outline-none focus:border-orange-500"
            />
            <p className="mt-1 text-[11px] text-stone-400">
              Orders over ₹2,000 always require explicit high-budget confirmation.
            </p>
          </div>

          {error && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700">
              {error}
            </div>
          )}

          <div className="flex gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 rounded-xl border border-stone-200 py-2.5 text-sm font-semibold text-stone-700 hover:bg-stone-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-orange-600 py-2.5 text-sm font-semibold text-white hover:bg-orange-700 disabled:opacity-60"
            >
              {saving ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Save className="h-4 w-4" />
              )}
              Save Changes
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
