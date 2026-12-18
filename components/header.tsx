"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import Form from "next/form";
import { usePathname } from "next/navigation";
import type { Session } from "@supabase/supabase-js";
import { toast } from "sonner";

import { signOut } from "@/app/database/login/actions";
import { Button } from "@/components/ui/button";
import { NavBarElement } from "./navbar-element";
import { getBrowserClient } from "@/utils/supabase/client";
import { convertUsableColor } from "@/lib/utils";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";

type ProfileSummary = {
  color: string | null;
  role: string | null;
  position: string | null;
  latest_version_review: string | null;
};

export async function fetchUserProfileById(supabase: any, userId: string): Promise<ProfileSummary | null> {
  const { data, error } = await supabase
    .from("profiles")
    .select("color, role, position, latest_version_review")
    .eq("id", userId)
    .maybeSingle();

  if (error) {
    console.error("Failed to fetch user profile:", error);
    return null;
  }

  return (data as ProfileSummary | null) ?? null;
}

const getInitials = (email: string) =>
  email
    .slice(0, 2).toUpperCase();

const UPDATE_REFRESH_VERSION_KEY = "database-update-refresh-version";

export default function Header() {
  const supabase = getBrowserClient();
  const pathname = usePathname();

  const [session, setSession] = useState<Session | null>(null);
  const [email, setEmail] = useState<string | null>(null);
  const [myColor, setMyColor] = useState<string | null>(null);
  const [profileLabel, setProfileLabel] = useState<string>("");
  const [databaseVersion, setDatabaseVersion] = useState<string | null>(null);
  const [updateNotes, setUpdateNotes] = useState<string | null>(null);
  const [latestVersionReview, setLatestVersionReview] = useState<string | null>(null);
  const [profileReviewLoaded, setProfileReviewLoaded] = useState(false);
  const [profileCheckedPathname, setProfileCheckedPathname] = useState<string | null>(null);
  const [versionCheckedPathname, setVersionCheckedPathname] = useState<string | null>(null);
  const [updatesOpen, setUpdatesOpen] = useState(false);

  // const { data, error } = await supabase.from("profiles").select("id, identifier, color, role, position");supabase
  // const { data: ordersData, error: ordersError } = await supabase
  //   .from("orders")
  //   .select("*")
  //   .eq("order_id", 0)
  //   .maybeSingle();

  // console.log("Orders data in Header:", ordersData, ordersError);
  // useEffect(() => {
  //   if (ordersData && ordersData.name_id) {
  //     setDatabaseVersion(ordersData.name_id);
  //   }
  // }, [ordersData]);

  // Keep session/email in sync
  useEffect(() => {
    let mounted = true;

    (async () => {
      const { data } = await supabase.auth.getSession();
      if (!mounted) return;

      setSession(data.session ?? null);
      setEmail(data.session?.user?.email ?? null);
    })();

    const { data: sub } = supabase.auth.onAuthStateChange((_event, newSession) => {
      setSession(newSession);
      setEmail(newSession?.user?.email ?? null);
    });

    return () => {
      mounted = false;
      sub.subscription.unsubscribe();
    };
  }, [supabase]);

  // Fetch profile details when session is known
  useEffect(() => {
    let cancelled = false;

    (async () => {
      const userId = session?.user?.id;
      if (!userId) {
        if (!cancelled) {
          setMyColor(null);
          setProfileLabel("");
          setLatestVersionReview(null);
          setProfileReviewLoaded(false);
          setProfileCheckedPathname(null);
        }
        return;
      }

      setProfileReviewLoaded(false);
      const profile = await fetchUserProfileById(supabase, userId);
      const color = profile?.color ? convertUsableColor(profile.color) : "#000000ff";
      const labelValue = (profile?.position ?? profile?.role ?? "").trim();

      if (!cancelled) {
        setMyColor(color);
        setProfileLabel(labelValue);
        setLatestVersionReview(profile?.latest_version_review ?? null);
        setProfileReviewLoaded(true);
        setProfileCheckedPathname(pathname);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [pathname, supabase, session]);

  useEffect(() => {
    let cancelled = false;

    (async () => {
      const { data, error } = await supabase
        .from("orders")
        .select("name_id, notes")
        .eq("order_id", 0)
        .maybeSingle();

      if (error) {
        console.error("Failed to fetch the latest database update:", error);
        return;
      }

      if (!cancelled) {
        setDatabaseVersion(data?.name_id ?? null);
        setUpdateNotes(data?.notes ?? null);
        setVersionCheckedPathname(pathname);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [pathname, supabase]);

  useEffect(() => {
    const userId = session?.user?.id;
    if (!profileReviewLoaded || !userId || !databaseVersion) return;
    if (window.sessionStorage.getItem(UPDATE_REFRESH_VERSION_KEY) !== databaseVersion) return;

    let cancelled = false;

    (async () => {
      const { error } = await supabase
        .from("profiles")
        .update({ latest_version_review: databaseVersion })
        .eq("id", userId);

      if (error) {
        console.error("Failed to mark the latest database update as reviewed:", error);
        window.sessionStorage.removeItem(UPDATE_REFRESH_VERSION_KEY);
        return;
      }

      if (!cancelled) {
        window.sessionStorage.removeItem(UPDATE_REFRESH_VERSION_KEY);
        setLatestVersionReview(databaseVersion);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [databaseVersion, profileReviewLoaded, session?.user?.id, supabase]);

  const openLatestUpdates = async () => {
    setUpdatesOpen(true);

    const { data: orderZero, error: orderZeroError } = await supabase
      .from("orders")
      .select("name_id, notes")
      .eq("order_id", 0)
      .maybeSingle();

    if (orderZeroError) {
      console.error("Failed to fetch the latest database update:", orderZeroError);
      return;
    }

    const currentVersion = orderZero?.name_id ?? null;
    setDatabaseVersion(currentVersion);
    setUpdateNotes(orderZero?.notes ?? null);
  };

  const userInitials = email ? getInitials(email) : "";
  const emailUsername = email?.split("@")[0] ?? "";
  const userBackgroundColor = myColor ?? "#ffffff";
  const hasNewUpdate = Boolean(
    profileReviewLoaded &&
      profileCheckedPathname === pathname &&
      versionCheckedPathname === pathname &&
      databaseVersion &&
      latestVersionReview !== databaseVersion
  );

  useEffect(() => {
    if (!hasNewUpdate || !databaseVersion) {
      toast.dismiss("database-update-available");
      return;
    }
    if (window.sessionStorage.getItem(UPDATE_REFRESH_VERSION_KEY) === databaseVersion) return;

    toast("New update available", {
      id: "database-update-available",
      duration: Infinity,
      description: `Version ${databaseVersion} is ready to refresh.`,
      className: "!border-yellow-300 !bg-yellow-100 !text-yellow-950",
      action: {
        label: "Click here to refresh",
        onClick: () => {
          window.sessionStorage.setItem(UPDATE_REFRESH_VERSION_KEY, databaseVersion);
          window.location.reload();
        },
      },
    });
  }, [databaseVersion, hasNewUpdate]);

  return (
    <header className="z-50 w-full border-b border-border bg-white supports-[backdrop-filter]:bg-background/60">
      <div className="flex min-h-14 w-full items-center gap-2 px-2 py-1 text-xs sm:px-4 md:gap-4 2xl:px-7">
        <nav className="flex min-w-0 flex-1 items-center gap-1 sm:gap-3" aria-label="Database">
          <button
            type="button"
            className="flex min-w-0 items-center gap-1 rounded-sm sm:gap-2 xl:shrink-0"
            aria-label="View latest SB Database updates"
            onClick={openLatestUpdates}
          >
            <img src="/images/stickerbeat-logo.png" alt="Stickerbeat Logo" className="h-7 w-7 md:h-8 md:w-8" />
            <span className="truncate font-bold">
              SB Database{databaseVersion && <span className="hidden min-[360px]:inline"> {databaseVersion}</span>}
            </span>
          </button>
          {session && <NavBarElement />}
        </nav>

        <div className="ml-auto flex shrink-0 items-center gap-2 sm:gap-3">
          {session ? (
            <>
              <div className="flex items-center gap-2">
                {(emailUsername || profileLabel) && (
                  <div className="hidden max-w-32 truncate text-right leading-tight sm:block">
                    {emailUsername && (
                      <p className="truncate text-[10px] font-semibold normal-case sm:text-[11px]">
                        {emailUsername}
                      </p>
                    )}
                    {profileLabel && (
                      <p className="truncate text-[9px] font-medium capitalize sm:text-[10px]">
                        role: {profileLabel}
                      </p>
                    )}
                  </div>
                )}
                <Button asChild className="h-9 w-9 rounded-full px-0 sm:h-8 sm:w-8" style={{ backgroundColor: userBackgroundColor }}>
                  <Link href="/database/user" aria-label={`Profile for ${emailUsername}`}>{userInitials}</Link>
                </Button>
              </div>

              <Form action={signOut} formMethod="POST" className="flex items-center gap-2">
                <Button type="submit" size="sm" className="h-9 px-2 sm:h-8 sm:px-3">
                  Sign Out
                </Button>
              </Form>
            </>
          ) : (
            <Button asChild>
              <Link href="/database/login">Sign In</Link>
            </Button>
          )}
        </div>
      </div>
      <Dialog open={updatesOpen} onOpenChange={setUpdatesOpen}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto [overflow-wrap:anywhere] sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="pr-5">Latest SB Database Updates{databaseVersion ? ` — ${databaseVersion}` : ""}</DialogTitle>
            <DialogDescription className="whitespace-pre-wrap text-sm text-foreground">
              {updateNotes?.trim() || "No update notes have been added yet."}
            </DialogDescription>
          </DialogHeader>
        </DialogContent>
      </Dialog>
    </header>
  );
}
