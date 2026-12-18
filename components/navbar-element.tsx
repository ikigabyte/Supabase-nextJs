"use client";

import Link from "next/link";
import React, { useState, useEffect } from "react";
import { getBrowserClient } from "@/utils/supabase/client";
import { subscribeToOrders } from "@/utils/supabase/orders-realtime";
import { createCoalescedRefresh } from "@/utils/coalesced-refresh";
import { DialogSearch } from "./search-dialog";
// import SearchResults from "@/components/searchresults";
import type { Session } from "@supabase/supabase-js";
import { Menu, Search, X } from "lucide-react";
import { usePathname } from "next/navigation";
import * as Dialog from "@radix-ui/react-dialog";
import { Button } from "./ui/button";

const DELAY_BETWEEN_UPDATES = 2000;
const ALLOWED_POSITIONS = new Set(["prepress", "printing"]);

export function NavBarElement() {
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    if (!menuOpen) return;
    const desktop = window.matchMedia("(min-width: 1280px)");
    const closeMenu = () => setMenuOpen(false);
    desktop.addEventListener("change", closeMenu);
    return () => desktop.removeEventListener("change", closeMenu);
  }, [menuOpen]);

  const [counts, setCounts] = useState<{
    print: number | string;
    cut: number | string;
    pack: number | string;
    prepack: number | string;
    ship: number | string;
  }>({
    print: "...",
    cut: "...",
    prepack: "...",
    pack: "...",
    ship: "...",
  });
  const [isAdmin, setIsAdmin] = useState(false);
  const [isAdminRole, setIsAdminRole] = useState(false);
  const [userPosition, setUserPosition] = useState<string | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);

  const supabase = getBrowserClient();

  // function onSearch(searchTerm: string) {
  //   router.push(`/search?query=${encodeURIComponent(searchTerm)}`);
  // }

  // Populate session before the counts/channel effect triggers
  useEffect(() => {
    let cancelled = false;

    (async () => {
      const { data } = await supabase.auth.getSession();
      if (!cancelled) setSession(data.session ?? null);
    })();

    // Keep session in sync with auth state changes
    const { data: auth } = supabase.auth.onAuthStateChange((_event, newSession) => {
      setSession(newSession);
    });

    return () => {
      cancelled = true;
      auth?.subscription.unsubscribe();
    };
  }, [supabase]);

  // Resolve admin role
  useEffect(() => {
    let cancelled = false;

    (async () => {
      const { data: userRes, error: userErr } = await supabase.auth.getUser();
      if (userErr || !userRes?.user) {
        if (!cancelled) {
          setIsAdmin(false);
          setIsAdminRole(false);
          setUserPosition(null);
        }
        return;
      }
      const { data: profile } = await supabase
        .from("profiles")
        .select("role, position")
        .eq("id", userRes.user.id)
        .single();
      if (!cancelled) {
        setUserPosition(profile?.position ?? null);
        setIsAdmin(profile?.role === "admin" || profile?.role === "manager");
        setIsAdminRole(profile?.role === "admin");
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [supabase]);

  const normalizedPosition = (userPosition ?? "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z]/g, "");
  
  const canViewHistory = isAdmin || ALLOWED_POSITIONS.has(normalizedPosition);
  useEffect(() => {
    if (!session?.user.id) return;
    const statuses = ["print", "cut", "pack", "prepack", "ship"] as const;
    let statusByNameId = new Map<string, string>();
    let loaded = false;

    const refresh = createCoalescedRefresh(async () => {
      const nextStatuses = new Map<string, string>();
      const newCounts = { print: 0, cut: 0, pack: 0, prepack: 0, ship: 0 };
      // Page the small projection so counts do not stop at the API row limit.
      for (let from = 0; ; from += 1000) {
        const { data, error } = await supabase.from("orders")
          .select("name_id, production_status")
          .in("production_status", statuses)
          .order("name_id")
          .range(from, from + 999);
        if (error) throw error;
        for (const row of data ?? []) {
          const status = row.production_status as (typeof statuses)[number];
          nextStatuses.set(row.name_id, status);
          newCounts[status] += 1;
        }
        if (!data || data.length < 1000) break;
      }
      return () => {
        statusByNameId = nextStatuses;
        loaded = true;
        setCounts(newCounts);
      };
    }, DELAY_BETWEEN_UPDATES);

    refresh.request(true);
    const unsubscribe = subscribeToOrders((payload) => {
      const row = payload.eventType === "DELETE" ? payload.old : payload.new;
      const oldNameId = ("name_id" in payload.old ? payload.old.name_id : undefined) ?? row.name_id;
      if (!loaded || !row.name_id || !oldNameId) {
        refresh.request();
        return;
      }
      const previousStatus = statusByNameId.get(oldNameId);
      const nextStatus = payload.eventType !== "DELETE" &&
        statuses.includes(row.production_status as (typeof statuses)[number])
        ? row.production_status : undefined;
      statusByNameId.delete(oldNameId);
      if (nextStatus) statusByNameId.set(row.name_id, nextStatus);
      if (previousStatus !== nextStatus || oldNameId !== row.name_id) refresh.request();
    }, (status) => {
      refresh.setPolling(status !== "SUBSCRIBED");
      if (status === "SUBSCRIBED") refresh.request(true);
    });

    return () => {
      refresh.cancel();
      unsubscribe();
    };
  }, [supabase, session?.user.id]);

  // Keep Shift+F available while the mobile navigation is closed.
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.shiftKey && e.key.toLowerCase() === "f") {
        e.preventDefault();
        setMenuOpen(false);
        setDialogOpen(true);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  const links = [
    { id: "to-print", href: "/database/toprint?rush", label: `To Print (${counts.print})` },
    { id: "to-cut", href: "/database/tocut?regular", label: `To Cut (${counts.cut})` },
    { id: "to-prepack", href: "/database/toprepack?regular", label: `To Prepack (${counts.prepack})` },
    { id: "to-pack", href: "/database/topack?regular", label: `To Pack (${counts.pack})` },
    { id: "to-ship", href: "/database/toship?regular", label: `To Ship (${counts.ship})` },
    ...(canViewHistory && !isAdmin ? [{ id: "history", href: "/database/admin#history", label: "History" }] : []),
    { id: "completed", href: "/database/completed", label: "Completed" },
    { id: "timeline", href: "/database/timeline", label: "Timeline" },
    ...(isAdmin ? [{ id: "admin", href: "/database/admin", label: "Admin" }] : []),
  ];

  const navigation = (
    <>
      {links.map(({ id, href, label }) => (
        <Link
          key={id}
          id={id}
          href={href}
          aria-current={pathname === href.split(/[?#]/)[0] ? "page" : undefined}
          onClick={() => setMenuOpen(false)}
          className={`flex items-center gap-1 whitespace-nowrap rounded-md px-3 py-3 hover:bg-gray-100 aria-[current=page]:bg-gray-100 aria-[current=page]:font-semibold xl:px-1 xl:py-2 ${id === "admin" ? "text-red-900" : ""}`}
        >
          {label}
          {id === "history" && <span className="text-red-600">NEW</span>}
        </Link>
      ))}
      <button
        type="button"
        onClick={() => {
          setMenuOpen(false);
          setDialogOpen(true);
        }}
        className="flex items-center gap-2 whitespace-nowrap rounded-md border px-3 py-3 hover:bg-gray-100 xl:py-2"
      >
        <Search size={14} />
        Search Log
      </button>
    </>
  );

  return (
    <>
      <Dialog.Root open={menuOpen} onOpenChange={setMenuOpen}>
        <Dialog.Trigger asChild>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="order-first h-10 w-10 shrink-0 xl:hidden"
            aria-label="Open navigation menu"
          >
            <Menu />
          </Button>
        </Dialog.Trigger>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-black/40" />
          <Dialog.Content
            aria-describedby={undefined}
            className="fixed inset-y-0 left-0 z-50 w-80 max-w-[88vw] scroll-pt-16 overflow-y-auto overscroll-contain border-r bg-white px-3 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-xl"
          >
            <div className="sticky top-0 mb-2 flex items-center justify-between border-b bg-white py-2 pl-3">
              <Dialog.Title className="font-bold">SB Database</Dialog.Title>
              <Dialog.Close asChild>
                <Button type="button" variant="ghost" size="icon" className="h-10 w-10" aria-label="Close navigation menu">
                  <X />
                </Button>
              </Dialog.Close>
            </div>
            <nav aria-label="Database pages" className="flex flex-col gap-1 text-sm font-medium">
              {navigation}
            </nav>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
      {!menuOpen && (
        <div className="hidden min-w-0 flex-wrap items-center gap-x-2 gap-y-1 font-medium xl:flex 2xl:gap-x-3">
          {navigation}
        </div>
      )}
      <DialogSearch open={dialogOpen} onOpenChange={setDialogOpen} />
    </>
  );
}
