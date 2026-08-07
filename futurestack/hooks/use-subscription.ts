"use client";

import { useState, useEffect, useCallback } from "react";
import { useAuth } from "@/components/providers/auth-provider";

export type Plan = "free" | "pro" | "team";

const FEATURE_GATES: Record<string, Plan[]> = {
  unlimited_stacks: ["pro", "team"],
  ask_ai_unlimited: ["pro", "team"],
  full_radar_archive: ["pro", "team"],
  comparison_history: ["pro", "team"],
  team_sharing: ["team"],
  api_access: ["team"],
  ad_free: ["pro", "team"],
  pro_newsletter: ["pro", "team"],
};

function asPlan(value: unknown): Plan {
  if (value === "pro" || value === "team" || value === "free") return value;
  return "free";
}

export function useSubscription() {
  const { user, isLoading: authLoading } = useAuth();
  const [plan, setPlan] = useState<Plan>("free");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (authLoading) return;

    if (!user?.id) {
      setPlan("free");
      setLoading(false);
      return;
    }

    // Read plan via authenticated API — profiles.plan is no longer publicly selectable.
    void (async () => {
      try {
        const res = await fetch("/api/user/plan");
        if (!res.ok) {
          setPlan("free");
          return;
        }
        const data = (await res.json()) as { plan?: unknown };
        setPlan(asPlan(data.plan));
      } catch {
        setPlan("free");
      } finally {
        setLoading(false);
      }
    })();
  }, [authLoading, user?.id]);

  const isPro = plan === "pro" || plan === "team";
  const isTeam = plan === "team";
  const isFree = plan === "free";

  const canUseFeature = useCallback(
    (featureName: string): boolean => {
      const allowedPlans = FEATURE_GATES[featureName];
      if (!allowedPlans) return true;
      return allowedPlans.includes(plan);
    },
    [plan],
  );

  const startUpgrade = useCallback(
    async (priceId: string, trigger: string) => {
      const { track } = await import("@/lib/analytics");
      track.upgradeStarted(plan, trigger);

      const res = await fetch("/api/stripe/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ priceId }),
      });
      const { url, error } = await res.json();
      if (error) throw new Error(error);
      window.location.href = url;
    },
    [plan],
  );

  const startPaystackUpgrade = useCallback(
    async (planId: string, trigger: string, currency: "USD" | "NGN" = "USD") => {
      const { track } = await import("@/lib/analytics");
      track.upgradeStarted(plan, trigger);

      const res = await fetch("/api/paystack/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ planId, currency }),
      });
      const { url, error } = await res.json();
      if (error) throw new Error(error);
      window.location.href = url;
    },
    [plan],
  );

  const openBillingPortal = useCallback(async () => {
    const res = await fetch("/api/stripe/portal");
    const { url, error } = await res.json();
    if (error) throw new Error(error);
    window.location.href = url;
  }, []);

  return {
    plan,
    isPro,
    isTeam,
    isFree,
    loading,
    canUseFeature,
    startUpgrade,
    startPaystackUpgrade,
    openBillingPortal,
  };
}
