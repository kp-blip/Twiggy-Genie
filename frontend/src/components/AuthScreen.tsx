import { Flame, Loader2, ShieldCheck, Sparkles, Utensils } from 'lucide-react';
import React, { useState } from 'react';
import { ApiError, authApi } from '../api/client';
import {
  CITIES,
  DIET_OPTIONS,
  KNOWN_ALLERGENS,
  type DietType,
  type UserProfile,
} from '../types';

interface AuthScreenProps {
  onAuthenticated: (token: string, user: UserProfile) => void;
}

export const AuthScreen: React.FC<AuthScreenProps> = ({ onAuthenticated }) => {
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [city, setCity] = useState<string>('Bengaluru');
  const [address, setAddress] = useState('');
  const [diet, setDiet] = useState<DietType>('veg');
  const [allergens, setAllergens] = useState<string[]>([]);
  const [budget, setBudget] = useState('500');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const toggleAllergen = (item: string) => {
    setAllergens((prev) =>
      prev.includes(item) ? prev.filter((a) => a !== item) : [...prev, item]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      if (mode === 'login') {
        const res = await authApi.login({ email: email.trim(), password });
        onAuthenticated(res.token, res.user);
      } else {
        const parsedBudget =
          budget.trim() === '' ? null : Number(budget.trim());
        const res = await authApi.signup({
          email: email.trim(),
          password,
          city,
          address: address.trim() || null,
          diet,
          allergens,
          budget:
            parsedBudget !== null && Number.isFinite(parsedBudget)
              ? Math.round(parsedBudget)
              : null,
        });
        onAuthenticated(res.token, res.user);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Something went wrong');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-gradient-to-br from-orange-50 via-stone-50 to-amber-50 lg:flex-row">
      {/* Left Hero Panel */}
      <div className="flex flex-col justify-between bg-gradient-to-br from-orange-600 via-orange-500 to-amber-500 p-8 text-white lg:w-[44%] lg:p-12">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-white/20 backdrop-blur">
            <Utensils className="h-6 w-6" />
          </div>
          <div>
            <h1 className="font-display text-2xl font-extrabold tracking-tight">
              Twiggy Genie
            </h1>
            <p className="text-xs text-orange-100">AI Food Ordering Concierge</p>
          </div>
        </div>

        <div className="my-10 space-y-6">
          <h2 className="font-display text-3xl leading-tight font-extrabold lg:text-4xl">
            Order smarter with safety guardrails built into every bite.
          </h2>
          <p className="max-w-md text-sm leading-relaxed text-orange-50/95">
            Tell Genie what you&apos;re craving in plain English. It searches 120
            restaurants &amp; 3,000 dishes over MCP while enforcing your diet,
            allergies, budget limits, and explicit confirmation before ordering.
          </p>

          <div className="grid gap-3 pt-2 sm:grid-cols-3 lg:grid-cols-1 xl:grid-cols-3">
            <div className="rounded-2xl bg-white/15 p-3.5 backdrop-blur">
              <ShieldCheck className="mb-1.5 h-5 w-5" />
              <p className="text-xs font-bold">Hard Guardrails</p>
              <p className="text-[11px] text-orange-100">
                Allergen &amp; diet checks enforced in code
              </p>
            </div>
            <div className="rounded-2xl bg-white/15 p-3.5 backdrop-blur">
              <Sparkles className="mb-1.5 h-5 w-5" />
              <p className="text-xs font-bold">Live MCP Traces</p>
              <p className="text-[11px] text-orange-100">
                Inspect every tool call in real time
              </p>
            </div>
            <div className="rounded-2xl bg-white/15 p-3.5 backdrop-blur">
              <Flame className="mb-1.5 h-5 w-5" />
              <p className="text-xs font-bold">Live Tracking</p>
              <p className="text-[11px] text-orange-100">
                15-second order lifecycle simulator
              </p>
            </div>
          </div>
        </div>

        <p className="text-xs text-orange-100/80">
          6 Cities • 120 Restaurants • 3,000 Dishes
        </p>
      </div>

      {/* Right Form Panel */}
      <div className="flex flex-1 items-center justify-center p-6 lg:p-12">
        <div className="w-full max-w-md rounded-3xl border border-stone-200 bg-white p-6 shadow-xl shadow-stone-200/50 sm:p-8">
          <div className="mb-6 flex rounded-xl bg-stone-100 p-1">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError(null);
              }}
              className={`flex-1 rounded-lg py-2 text-sm font-semibold transition ${
                mode === 'login'
                  ? 'bg-white text-stone-900 shadow-sm'
                  : 'text-stone-500 hover:text-stone-700'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('signup');
                setError(null);
              }}
              className={`flex-1 rounded-lg py-2 text-sm font-semibold transition ${
                mode === 'signup'
                  ? 'bg-white text-stone-900 shadow-sm'
                  : 'text-stone-500 hover:text-stone-700'
              }`}
            >
              Create Account
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="mb-1 block text-xs font-semibold text-stone-700">
                Email
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full rounded-xl border border-stone-200 px-3.5 py-2.5 text-sm outline-none focus:border-orange-500 focus:ring-2 focus:ring-orange-500/20"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-stone-700">
                Password
              </label>
              <input
                type="password"
                required
                minLength={mode === 'signup' ? 6 : 1}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={mode === 'signup' ? 'At least 6 characters' : 'Your password'}
                className="w-full rounded-xl border border-stone-200 px-3.5 py-2.5 text-sm outline-none focus:border-orange-500 focus:ring-2 focus:ring-orange-500/20"
              />
            </div>

            {mode === 'signup' && (
              <>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-stone-700">
                      City
                    </label>
                    <select
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      className="w-full rounded-xl border border-stone-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-orange-500"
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
                      Default Budget (₹)
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={budget}
                      onChange={(e) => setBudget(e.target.value)}
                      placeholder="e.g. 500"
                      className="w-full rounded-xl border border-stone-200 px-3 py-2.5 text-sm outline-none focus:border-orange-500"
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-stone-700">
                    Delivery Address (optional)
                  </label>
                  <input
                    type="text"
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    placeholder="e.g. 12 MG Road, Indiranagar"
                    className="w-full rounded-xl border border-stone-200 px-3.5 py-2.5 text-sm outline-none focus:border-orange-500"
                  />
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-stone-700">
                    Dietary Preference
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    {DIET_OPTIONS.map((opt) => (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => setDiet(opt.value)}
                        className={`rounded-xl border px-3 py-2 text-left transition ${
                          diet === opt.value
                            ? 'border-orange-500 bg-orange-50 text-orange-900'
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
                    Allergens to Block
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {KNOWN_ALLERGENS.map((item) => {
                      const active = allergens.includes(item);
                      return (
                        <button
                          key={item}
                          type="button"
                          onClick={() => toggleAllergen(item)}
                          className={`rounded-full border px-2.5 py-1 text-[11px] font-medium capitalize transition ${
                            active
                              ? 'border-red-400 bg-red-50 text-red-700'
                              : 'border-stone-200 bg-white text-stone-600 hover:bg-stone-50'
                          }`}
                        >
                          {item.replace('_', ' ')}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </>
            )}

            {error && (
              <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-orange-600 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-orange-700 disabled:opacity-60"
            >
              {loading && <Loader2 className="h-4 w-4 animate-spin" />}
              {mode === 'login' ? 'Sign In to Genie' : 'Create Account & Start'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
