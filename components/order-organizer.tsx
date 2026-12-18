"use client";

import React, { Fragment, useEffect, useState, useMemo, useCallback, useRef } from "react";
// import { getbrow, type Session } from "@supabase/supabase-js";
import { useRouter, usePathname, redirect, useSearchParams } from "next/navigation";
import { type SupabaseClient } from "@supabase/supabase-js";
import { Table } from "@/components/ui/table";
import { Order } from "@/types/custom";
import { OrderTableHeader } from "./order-table-header";
import { OrderTableBody } from "./order-table-body";
import { OrderInputter } from "./order-inputter";
import { groupOrdersByOrderType } from "@/utils/grouper";
import { ButtonOrganizer } from "./button-organizer";
import { getBrowserClient } from "@/utils/supabase/client";
import { reconnectOrders, subscribeToOrders } from "@/utils/supabase/orders-realtime";
import { createRealtimeStatusMonitor, type RealtimeStatus } from "@/utils/supabase/realtime-status";
import { recordRealtimeDiagnostic } from "@/utils/supabase/realtime-diagnostics";
import { createCoalescedRefresh } from "@/utils/coalesced-refresh";
import type { Session } from "@supabase/supabase-js";

// lib/supabase.ts

import { getButtonCategories } from "@/types/buttons";
import {
  updateOrderStatus,
  updateOrderNotes,
  removeOrderLine,
  removeOrderAll,
  createCustomOrder,
  updateOrderViewer,
  assignAssigneeToRows,
  assignColorToQuantityRow,
  createReprint,
  changeOrderProductionStatus,
  type ProductionStatus,
  pauseOrder,
} from "@/utils/actions";
import { Separator } from "./ui/separator";
import { getMaterialHeaders } from "@/types/headers";
import { HoverInformation } from "./hover-area";
import { assignKeyType, orderKeys } from "@/utils/orderKeyAssigner";
import { OrderTypes } from "@/utils/orderTypes";
import { OptionsMenu } from "./context-menu";
import { OrderViewer } from "./order-viewer";
import { ViewersDropdown } from "./viewers";
import { Toaster } from "@/components/ui/sonner";
import { toast } from "sonner";
import { Button } from "./ui/button";
import { Info } from "lucide-react";
import { getMaterialTextColor } from "@/utils/colorMap";
import { getQuantityColorForShortcut, quantityColorFamilies } from "@/utils/quantity-colors";
// import { actionAsyncStorage } from "next/dist/server/app-render/action-async-storage.external";
// import { Description } from "@radix-ui/react-toast";
// import { ScrollArea } from "@radix-ui/react-scroll-area";
// import { ScrollBar } from "./ui/scroll-area";
import { convertToSpaces } from "@/lib/utils";
// import { UserSearchIcon } from "lucide-react";
// import { setDefaultAutoSelectFamilyAttemptTimeout } from "net";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
// import { set } from "date-fns";
// import { NEXT_HMR_REFRESH_HASH_COOKIE } from "next/dist/client/components/app-router-headers";

type Counts = Record<OrderTypes, number>;
// type UserProfileRow = { id: string; role: string; color: string | null };

const STATUSES: readonly OrderTypes[] = ["print", "cut", "prepack", "pack", "ship"] as const;
const draggingThreshold = 1; // px

const ACTIVE_MS = 30 * 60 * 1000; // 30 minutes
const IDLE_MS = 3 * 60 * 60 * 1000; // 2 hours

// const MAX_RETRIES_FOR_SCROLL = 10;
// const TIME_BETWEEN_FORCED_REFRESHES = 5 * 60 * 1000; // 5 minutes
const VISIBILITY_REFRESH_MIN_MS = 15 * 60 * 1000; // 15 minutes minimum between visibility and channel triggers

// const TIME_BETWEEN_FORCED_REFRESHES = 15 * 1000; // 5 minutes
const handleNewProductionStatus = (status: string | null, reverse: boolean) => {
  if (reverse) {
    switch (status) {
      case "completed":
        return "ship";
      case "ship":
        return "pack";
      case "pack":
        return "prepack";
      case "prepack":
        return "cut";
      case "cut":
        return "print";
      default:
        return status;
    }
  } else {
    switch (status) {
      case "print":
        return "cut";
      case "cut":
        return "prepack";
      case "prepack":
        return "pack";
      case "pack":
        return "ship";
      case "ship":
        return "completed";
      default:
        return status;
    }
  }
};

type DragSel = {
  startRow: number;
  endRow: number;
  extras?: Set<number>; // non-contiguous added rows
};

type ViewerActivity = { user_id: string; last: Date };
type OrderViewerChange = {
  eventType: string;
  new: Partial<OrderViewerRow>;
  old: Partial<OrderViewerRow>;
};

const laminationHeaderColors = {
  matte: "text-purple-500",
  gloss: "text-blue-500",
};
const metallicInkHeaderColor = "text-purple-400";

const REALTIME_IDLE_MS = 2 * 60 * 1000; // this is 2 minutes
const orderZeroCheckTime = 30 * 60 * 1000; // 30 minutes
const REALTIME_DISCONNECTED_WARNING = "Realtime disconnected. Checking for changes every 15 seconds while online and retrying the live connection.";
const REALTIME_DISCONNECTED_TOAST_ID = "realtime-disconnected-checkbox-warning";
const MOVE_ORDER_DELAY_MS = 3000;

// const orderZeroCheckTime = 10 * 1000; // 30 seconds

// function extractDashNumber(name: string): number {
//   const match = name.match(/-(\d+)-/);
//   return match ? parseInt(match[1], 10) : Infinity;
// }

// function sortOrders(a: Order, b: Order) {
//   // 1. Group by order number
//   if (a.order_id !== b.order_id) return a.order_id - b.order_id;

//   // 2. Within group, sort by due date ascending
//   const dateDiff = new Date(a.due_date).getTime() - new Date(b.due_date).getTime();
//   if (dateDiff !== 0) return dateDiff;

//   // 3. Within group and date, sort by dash number (if any)
//   const aNum = extractDashNumber(a.name_id);
//   const bNum = extractDashNumber(b.name_id);
//   return aNum - bNum;
// }

export const getTextColor = getMaterialTextColor;

function collectSelectedNameIds(
  dragSelections: React.MutableRefObject<Map<HTMLTableElement, DragSel>>,
  orders: Order[]
) {
  const ids: string[] = [];
  dragSelections.current.forEach((selection, table) => {
    const tbody = table.querySelector("tbody");
    if (!tbody) return;

    const dataRows = Array.from(tbody.children).filter(
      (el) => el.nodeName === "TR" && el.getAttribute("datatype") === "data"
    );

    const rowStart = Math.min(selection.startRow, selection.endRow);
    const rowEnd = Math.max(selection.startRow, selection.endRow);
    // console.log("Collecting rows from", rowStart, "to", rowEnd);
    // Collect all indices: range plus extras
    const picked = new Set<number>();
    for (let i = rowStart; i <= rowEnd; i++) picked.add(i);
    (selection.extras ?? new Set()).forEach((i) => picked.add(i));

    picked.forEach((i) => {
      const rowEl = dataRows[i];
      if (!rowEl) return;

      const nameId = rowEl.getAttribute("name-id");
      if (!nameId) return;
      // console.log("Found selected row with nameId:", nameId);
      const orderObj = orders.find((o) => o.name_id === nameId); // why is orders empty
      if (!orderObj) return;
      ids.push(nameId);
      // Only include if unassigned, unless admin
      // if (!orderObj.assignee) ids.push(nameId);
    });
  });
  // console.log(orders);

  return ids;
}
// Map keyCode ("b1", "g1", "r1", "o1", "m1" and variants 2-3) to a color hex
const switchKeyCodeForColor = (keyCode: string | null): string => {
  return getQuantityColorForShortcut(keyCode) ?? "";
};

function getCategoryCounts(orders: Order[], categories: string[], orderType: OrderTypes): Record<string, number> {
  const assignedCategoryCounts = orders.reduce<Record<string, number>>((counts, order) => {
    if (order.production_status !== orderType) return counts;

    const key = assignKeyType(order, orderType);
    if (!key) return counts;

    const category = key.split("-")[0].toLowerCase();
    counts[category] = (counts[category] ?? 0) + 1;
    return counts;
  }, {});

  return categories.reduce((acc, category) => {
    const lowerCat = category.toLowerCase();
    acc[category] = assignedCategoryCounts[lowerCat] ?? 0;
    return acc;
  }, {} as Record<string, number>);
}

function parsePgTs(ts: string | undefined): Date {
  if (!ts) return new Date(NaN);
  // "2025-08-14 15:07:44.897299+00" -> ISO-like
  const [d, t] = ts.split(" ");
  if (!t) return new Date(ts);
  // match time + offset like +00 or +03 or +0330
  const m = t.match(/^(\d{2}:\d{2}:\d{2}(?:\.\d+)?)([+-]\d{2})(\d{2})?$/);
  if (m) {
    const [, time, hh, mm] = m;
    return new Date(`${d}T${time}${hh}:${mm ?? "00"}`);
  }
  return new Date(`${d}T${t}`);
}

async function fetchOrdersByStatus(
  supabase: SupabaseClient,
  status: OrderTypes,
  chunkSize = 1000
): Promise<Array<Pick<Order, "order_id" | "name_id">>> {
  const collected: Array<Pick<Order, "order_id" | "name_id">> = [];
  let from = 0;
  let more = true;

  while (more) {
    const { data, error } = await supabase
      .from("orders")
      .select("order_id, name_id")
      .eq("production_status", status)
      .range(from, from + chunkSize - 1);

    if (error) {
      throw error;
    }

    const page = (data as Array<Pick<Order, "order_id" | "name_id">>) ?? [];
    collected.push(...page);

    if (page.length < chunkSize) {
      more = false;
    } else {
      from += chunkSize;
    }
  }

  return collected;
}

async function ensureOrdersInLog(params: {
  supabase: SupabaseClient;
  orderType: OrderTypes;
  localOrders: Order[];
}): Promise<{
  missingInClient: Array<Pick<Order, "order_id" | "name_id">>;
  missingInSupabase: Array<Pick<Order, "order_id" | "name_id">>;
}> {
  const { supabase, orderType, localOrders } = params;
  const remoteOrders = await fetchOrdersByStatus(supabase, orderType);
  const localOrdersForStatus = localOrders.filter((o) => o.production_status === orderType);

  const localNameIds = new Set(localOrdersForStatus.map((o) => o.name_id));
  const remoteNameIds = new Set(remoteOrders.map((o) => o.name_id));

  const missingInClient = remoteOrders.filter((row) => !localNameIds.has(row.name_id));
  const missingInSupabase = localOrdersForStatus
    .filter((order) => !remoteNameIds.has(order.name_id))
    .map((order) => ({ order_id: order.order_id, name_id: order.name_id }));

  if (missingInClient.length > 0) {
    console.warn(
      `[ensureOrdersInLog] ${missingInClient.length} orders exist in Supabase but are missing from the client state for ${orderType}:`,
      missingInClient.map((row) => ({ order_id: row.order_id, name_id: row.name_id }))
    );
  } else {
    console.warn(`[ensureOrdersInLog] No Supabase orders missing from client state for ${orderType}.`);
  }

  if (missingInSupabase.length > 0) {
    console.warn(
      `[ensureOrdersInLog] ${missingInSupabase.length} orders exist in client state but not in Supabase for ${orderType}:`,
      missingInSupabase
    );
  } else {
    console.warn(`[ensureOrdersInLog] No client orders missing from Supabase for ${orderType}.`);
  }

  return { missingInClient, missingInSupabase };
}

// function convertDateStringtoTime(dateString : string) : Date{
// }

// at top-level inside OrderOrganizer (before the useEffect)
function clearAllSelection() {
  // Clear normal text selection
  const sel = window.getSelection();
  if (sel && sel.rangeCount > 0) {
    sel.removeAllRanges();
  }

  // Clear selection inside focused input/textarea
  const active = document.activeElement as HTMLElement | null;
  if (active && (active.tagName === "INPUT" || active.tagName === "TEXTAREA")) {
    const el = active as HTMLInputElement | HTMLTextAreaElement;
    // collapse to end (no visible selection)
    const len = el.value?.length ?? 0;
    try {
      el.setSelectionRange(len, len);
    } catch {
      // ignore if not supported
    }
  }
}

export async function checkTotalCountsForStatus(
  source?: { orders?: Order[]; supabase?: SupabaseClient },
  productionStatus?: OrderTypes
): Promise<number> {
  if (!productionStatus || !STATUSES.includes(productionStatus)) {
    console.error("Invalid or missing productionStatus");
    return 0;
  }

  // 1) Local path (fastest)
  if (source?.orders && Array.isArray(source.orders)) {
    return source.orders.filter((o) => o.production_status === productionStatus).length;
  }

  // 2) Remote path (head counts)
  const sb = source?.supabase ?? getBrowserClient();
  const { count, error } = await sb
    .from("orders")
    .select("id", { count: "exact", head: true })
    .eq("production_status", productionStatus);

  if (error) {
    console.error(`Count failed for ${productionStatus}`, error);
    return 0;
  }

  return count ?? 0;
}

export async function filterOutOrderCounts(source?: { orders?: Order[]; supabase?: SupabaseClient }): Promise<Counts> {
  // 1) Local path (fastest)
  if (source?.orders && Array.isArray(source.orders)) {
    const counts: Counts = { print: 0, cut: 0, prepack: 0, pack: 0, ship: 0 };
    for (const o of source.orders) {
      const s = o.production_status as OrderTypes;
      if (STATUSES.includes(s)) counts[s] += 1;
    }
    return counts;
  }

  // 2) Remote path (head counts)
  const sb = source?.supabase ?? getBrowserClient();
  const results = await Promise.all(
    STATUSES.map((status) =>
      sb.from("orders").select("id", { count: "exact", head: true }).eq("production_status", status)
    )
  );

  const counts: Counts = { print: 0, cut: 0, prepack: 0, pack: 0, ship: 0 };
  results.forEach(({ count, error }, i) => {
    if (error) console.error(`Count failed for ${STATUSES[i]}`, error);
    counts[STATUSES[i]] = count ?? 0;
  });
  return counts;
}

export function updateOrderCountersDom(counts: Counts, attempt = 0) {
  if (typeof document === "undefined") return;

  const labels: Record<OrderTypes, string> = {
    print: `To Print (${counts.print})`,
    cut: `To Cut (${counts.cut})`,
    prepack: `To Prepack (${counts.prepack})`,
    pack: `To Pack (${counts.pack})`,
    ship: `To Ship (${counts.ship})`,
  };

  const idMap: Record<OrderTypes, string[]> = {
    print: ["to-print-counter", "to-print"],
    cut: ["to-cut-counter", "to-cut"],
    prepack: ["to-prepack-counter", "to-prepack"],
    pack: ["to-pack-counter", "to-pack"],
    ship: ["to-ship-counter", "to-ship"],
  };

  let updatedAny = false;
  (Object.keys(labels) as OrderTypes[]).forEach((k) => {
    for (const id of idMap[k]) {
      const el = document.getElementById(id);
      if (el) {
        el.textContent = labels[k];
        updatedAny = true;
        break;
      }
    }
  });

  // If navbar not mounted yet, retry a few times.
  if (!updatedAny && attempt < 20) {
    setTimeout(() => updateOrderCountersDom(counts, attempt + 1), 100);
  }
}
// function updateOrderCounts(orderCounts: Record<string, number>) {
//   console.log("this is the order counts", orderCounts);
//   Object.entries(orderCounts).forEach(([orderType, count]) => {
//     const id = `to-${orderType}`;
//     const update = () => {
//       const navElement = document.getElementById(id);
//       if (navElement) {
//         const title = `To ${orderType.charAt(0).toUpperCase()}${orderType.slice(1)}`;
//         navElement.textContent = `${title} (${count})`;
//       } else {
//         requestAnimationFrame(update);
//       }
//     };
//     requestAnimationFrame(update);
//   });
// }
// const cookieHeader = req.headers.cookie || "";

// supabase.auth.getSession().then(({ data, error }) => {
//   console.log('Session data:', data);
// });
// console.log("here is the supabase client" , supabase);

type OrderViewerRow = { name_id: string; user_id: string; last_updated: string; user_email: string };

function getOrderZeroBannerMessage(orderZero: Pick<Order, "name_id" | "notes"> | null | undefined) {
  const version = orderZero?.name_id?.trim().toLowerCase();
  if (version === "0") {
    return "⚠️  SB Database is under maintenance, some features may be unavailable.";
  }
  if (version === "v401") {
    return orderZero?.notes?.trim() ?? "";
  }
  return null;
}

export function OrderOrganizer({ orderType, defaultPage }: { orderType: OrderTypes; defaultPage: string }) {
  const supabase = useMemo(() => getBrowserClient(), []);
  const fetchCount = useRef(0);
  const fetchAllOrders = useCallback(async () => {
    fetchCount.current += 1;
    const allOrders: Order[] = [];
    let from = 0;
    const chunkSize = 1000;
    let more = true;

    while (more) {
      const { data, error } = await supabase
        .from("orders")
        .select("*")
        .eq("production_status", orderType)
        .range(from, from + chunkSize - 1);

      if (error) throw error;

      allOrders.push(...(data ?? []));
      if (!data || data.length < chunkSize) more = false;
      else from += chunkSize;
    }

    return allOrders.filter((o) => o.order_id !== 0);
  }, [supabase, orderType]);

  async function fetchOrderZero() {
    const { data, error } = await supabase.from("orders").select("*").eq("order_id", 0).maybeSingle();

    if (error) {
      console.error("Error fetching order with order_id 0:", error);
      return null;
    }
    const orderZeroMessage = getOrderZeroBannerMessage(data);
    setOrderZeroBannerMessage(orderZeroMessage ?? "");
    // console.log(data);
    return data;
  }

  useEffect(() => {
    let cancelled = false;
    const check = async () => {
      try {
        const orderZero = await fetchOrderZero();
        if (cancelled) return;
        const current = orderZero?.notes ?? null;
        const savedTime = lastUpdatedOrderTime;
        // console.log("Order 0 periodic check:", { savedTime, current });
        // Do nothing until we have a baseline saved value
        // Compare current notes to lastUpdatedOrderTime
        if (current !== savedTime) {
          // console.warn("Order 0 lastUpdatedOrderTime mismatch:", { savedTime, current });
          setDisplayWarning("⚠️ The page might be out of sync with the latest updates - please refresh.");
          // Keep state updated so UI reflects the new value too
          // setLastUpdatedOrderTime(current);
        }
      } catch (e) {
        console.error("Order 0 periodic check failed:", e);
      }
    };
    // Run once after mount, but only if you want. If not, remove this line.
    // check();

    const id = setInterval(check, orderZeroCheckTime); // automatic 30 minute checker always

    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, [fetchOrderZero]);

  if (supabase === null) {
    console.error("Supabase client is null");
    redirect("/login");
    return null; // or handle the error as needed
  }
  const [session, setSession] = useState<Session | null>(null);
  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => setSession(session));
  }, [supabase]);

  // const me = session?.user?.email || "";
  const ignoreUpdateIds = useRef<Set<string>>(new Set());
  const ignoreRushIds = useRef<Set<string>>(new Set());
  const router = useRouter();
  const pathname = usePathname();
  const [loading, setLoading] = useState(false);
  const [refreshed, setRefreshed] = useState(false);
  const [orders, setOrders] = useState<Order[]>([]);
  const [dragging, setDragging] = useState(false);
  const [me, setMe] = useState<string>("");
  const [lastUpdatedOrderTime, setLastUpdatedOrderTime] = useState<string | null>(null);
  const [scrollPosition, setScrollPosition] = useState<number>(0); // Temporary
  const [selectedCategory, setSelectedCategory] = useState<string>(defaultPage);
  const [isRowHovered, setIsRowHovered] = useState<boolean>(false);
  const [displayDropdown, setDisplayDropdown] = useState<boolean>(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const [isRowClicked, setIsRowClicked] = useState<boolean>(false);
  const [userSelected, setUserSelected] = useState<string>("");
  const [orderZeroBannerMessage, setOrderZeroBannerMessage] = useState<string>("");
  const [displayWarning, setDisplayWarning] = useState<string>("");
  const [isAdmin, setIsAdmin] = useState<boolean>(false);
  const [userRole, setUserRole] = useState<string>("");
  const rowRefs = useRef<{ [name_id: string]: HTMLTableRowElement | null }>({});
  const [currentRowClicked, setCurrentRowClicked] = useState<Order | null>(null);
  const [multiSelectedRows, setMultiSelectedRows] = useState<Map<string, string | null>>(new Map());
  const [hashValue, setHashValue] = useState<string | null>(null);
  const pendingRemovalIds = useRef<Set<string>>(new Set());
  const [userRows, setUserRows] = useState<Map<string, { color: string; position: string | null }>>(new Map());
  const NOTE_COOLDOWN_MS = 10 * 1000; // 10 seconds
  const noteCooldownUntilRef = useRef<Record<string, number>>({});
  const noteInFlightRef = useRef<Record<string, boolean>>({});
  const [noteSavingById, setNoteSavingById] = useState<Record<string, boolean>>({});

  // const [updateCounter, forceUpdate] = useState(0);
  const pressedRef = useRef<Set<string>>(new Set());
  const ordersRef = useRef(orders);
  const [socketState, setSocketState] = useState<RealtimeStatus>("UNKNOWN");
  const [open, setOpen] = useState(false);
  const searchParams = useSearchParams();
  const shiftDown = useRef(false);
  const hasLoadedOnce = useRef(false);
  const [selectionVersion, bumpSelectionVersion] = useState(0);
  const [isShiftDown, setIsShiftDown] = useState(false);
  const lastVisibilityRefreshAtRef = useRef<number>(0);
  // const [lastUpdatedOrderTimeRef, setLastUpdatedOrderTimeRef] = useState<{ current: string | null }>({ current: null });

  const [menuAnchorEl, setMenuAnchorEl] = useState<HTMLElement | null>(null);
  // const shiftDown = useRef(false); // you can delete this if you don't use it elsewhere
  const lastUrlSelectedNameId = useRef<string | null>(null);
  const pendingUrlNameId = useRef<string | null>(null);
  const [urlSelectionVersion, bumpUrlSelectionVersion] = useState(0);
  const hasShownOrderNotFoundToast = useRef(false);

  async function copyPrintData(rowEl?: HTMLTableRowElement) {
    let values = [] as string[];
    console.log("Copying print data from selections");
    if (!rowEl && dragSelections.current.size === 0) {
      toast("No print data", {});
      // console.warn("No selections to copy");
      return;
    }

    const addRowPrintData = (row: Element) => {
      const cells = Array.from(row.children).slice(1, 4) as HTMLTableCellElement[];
      const valuesRow = cells.map((cell) => cell.innerText.toUpperCase() + "   ");
      values.push(valuesRow.join(""));
    };

    if (rowEl) {
      addRowPrintData(rowEl);
    } else {
      dragSelections.current.forEach((selection, table) => {
        const tbody = table.querySelector("tbody");
        if (!tbody) return;
        // Only data rows (exclude separators)
        const dataRows = Array.from(tbody.children).filter(
          (el) => el.nodeName === "TR" && el.getAttribute("datatype") === "data"
        );
        const rowStart = Math.min(selection.startRow, selection.endRow);
        const rowEnd = Math.max(selection.startRow, selection.endRow);

        const picked = new Set<number>();
        for (let i = rowStart; i <= rowEnd; i++) picked.add(i);
        (selection.extras ?? new Set()).forEach((i) => picked.add(i));

        [...picked]
          .sort((a, b) => a - b)
          .forEach((i) => {
            const row = dataRows[i];
            if (!row) return;
            addRowPrintData(row);
          });
      });
    }
    // console.log(values);
    toast("Copied Print Data", {
      description: `For orders selected (${values.length} rows).`,
    });
    // Write text here to the clipboard
    try {
      await navigator.clipboard.writeText(values.join("\n") || "");
    } catch (err) {
      console.error("Failed to write to clipboard:", err);
    }
  }

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Shift") {
        setIsShiftDown(true);
        shiftDown.current = true;
        // console.log("Shift key down, now disabling the text selection");
        clearAllSelection();
        document.body.style.userSelect = "none"; // Disable text selection seems to be working good
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === "Shift") {
        setIsShiftDown(false);
        shiftDown.current = false;
        document.body.style.userSelect = ""; // Re-enable text selection
      }
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      // document.body.style.userSelect = ""; // Ensure text selection is re-enabled on cleanup
    };
  }, []);

  // const [updateCounter, forceUpdate] = useState(0);
  const dragSelections = useRef<Map<HTMLTableElement, DragSel>>(new Map());

  // 2) ----- inside OrderOrganizer component state block -----
  const [profilesById, setProfilesById] = useState<
    Map<string, { name: string; color?: string | null; identifier?: string | null; forcedInitials?: string | null }>
  >(new Map());

  const hadViewerSelectionRef = useRef(false);
  const [viewersByUser, setViewersByUser] = useState<Map<string, Date>>(new Map());
  const [viewerOrdersByUser, setViewerOrdersByUser] = useState<Map<string, Map<string, Date>>>(new Map());
  const viewerDisplayOrderRef = useRef(new Map<string, number>());
  const nextViewerDisplayOrderRef = useRef(0);
  const [nowTick, setNowTick] = useState(() => Date.now());
  // useEffect(() => {
  //   // console.log("Now tick updated:", nowTick);
  //   const id = setInterval(() => setNowTick(Date.now()), 5 * 60_000); // every 1 min
  //   return () => clearInterval(id);
  // }, []);

  // useEffect(() => {
  //   if (!hasLoadedOnce.current) return;
  //   if (orders.length === 0) {
  //     setDisplayWarning(
  //       "⚠️ Orders are unable to be loaded - Please check your internet connection or contact support."
  //     );
  //   } else {
  //     setDisplayWarning("");
  //   }
  // }, [orders]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { data, error } = await supabase.from("profiles").select("id, identifier, color, role, position, initials");
      if (error) {
        console.error("Failed to load profiles:", error);
        return;
      }
      if (!cancelled) {
        const idMap = new Map<
          string,
          {
            name: string;
            color?: string | null;
            identifier?: string | null;
            role?: string | null;
            position?: string | null;
            initials?: string | null;
          }
        >();
        const userColorMap = new Map<string, { color: string; position: string | null; initials?: string | null }>();

        (data ?? []).forEach((row: any) => {
          idMap.set(row.id, {
            name: row.identifier ?? row.id,
            color: row.color ?? null,
            identifier: row.identifier ?? null,
            role: row.role ?? null,
            position: row.position ?? null,
            initials: row.initials ?? null, // trying this here
          });
          userColorMap.set(row.identifier ?? "", {
            color: row.color ?? "",
            position: row.position ?? null,
            initials: row.initials ?? null,
          });
        });

        setProfilesById(idMap);
        setUserRows(userColorMap);
        setMe(session?.user?.email ?? "");
        setUserSelected(session?.user?.email ?? "");

        // derive isAdmin from session email and idMap
        const myEmail = session?.user?.email ?? null;
        if (myEmail) {
          let meProfile = undefined as
            | {
                name: string;
                color?: string | null;
                identifier?: string | null;
                role?: string | null;
                initials?: string | null;
              }
            | undefined;

          for (const profile of idMap.values()) {
            if (profile.identifier === myEmail) {
              meProfile = profile;
              break;
            }
          }
          setUserRole(meProfile?.role || "");
          setIsAdmin(meProfile?.role === "admin");
        } else {
          setUserRole("user");
          setIsAdmin(false);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [supabase, session]); // <- depend on session, not me/userSelected

  // useEffect(() => {
  //   async function checkMatchingCounts() {
  //     if (!orders || orders.length === 0) {
  //       // console.log("Orders are not loaded yet, waiting...");
  //       return;
  //     }
  //     const counts = { ...categoryCounts };
  //     delete counts["sheets"];
  //     const totalCount = Object.values(counts).reduce((sum, count) => sum + count, 0); // for the order tracker
  //     // console.log("Total count of all categories (excluding 'sheets'):", totalCount);
  //     const totalProductionCount = await checkTotalCountsForStatus({ orders, supabase }, orderType);
  //     if (totalCount !== totalProductionCount) {
  //       // console.log("There is a mismatch in counts, refreshing orders...");
  //       const all = await fetchAllOrders();
  //       setOrders(all);
  //     }
  //     // console.log(
  //     //   `Category total (excluding 'sheets'): ${totalCount}, Production status total: ${totalProductionCount}`
  //     // );
  //   }
  //   // Run immediately, then every 5 minutes
  //   checkMatchingCounts(); // without the interval
  //   // const interval = setInterval(checkMatchingCounts, TIME_BETWEEN_FORCED_REFRESHES);

  //   return () => {
  //     // clearInterval(interval);
  //   };
  // }, [orders, supabase, orderType]);

  // 4) ----- subscribe to order_viewers + initial load -----
  // ---- 3) subscribe to INSERT + UPDATE (replace your current order_viewers channel) ----
  const computeLatestViewersByUser = useCallback((ordersByUser: Map<string, Map<string, Date>>) => {
    const next = new Map<string, Date>();

    ordersByUser.forEach((orders, userId) => {
      let latest: Date | null = null;
      orders.forEach((lastViewedAt) => {
        if (!latest || lastViewedAt > latest) {
          latest = lastViewedAt;
        }
      });
      if (latest) next.set(userId, latest);
    });

    return next;
  }, []);

  const ensureViewerDisplayOrder = useCallback((userId: string) => {
    const existing = viewerDisplayOrderRef.current.get(userId);
    if (existing !== undefined) return existing;

    const order = nextViewerDisplayOrderRef.current;
    nextViewerDisplayOrderRef.current += 1;
    viewerDisplayOrderRef.current.set(userId, order);
    return order;
  }, []);

  useEffect(() => {
    let cancelled = false;
    let changeTimer: ReturnType<typeof setTimeout> | null = null;
    const pendingChanges: OrderViewerChange[] = [];

    const applyPendingChanges = () => {
      changeTimer = null;
      const changes = pendingChanges.splice(0);
      if (changes.length === 0 || cancelled) return;

      setViewerOrdersByUser((prev) => {
        const next = new Map(prev);

        changes.forEach((change) => {
          const row = change.eventType === "DELETE" ? change.old : change.new;
          const userId = row.user_id;
          const nameId = row.name_id;
          if (!userId || !nameId) return;

          const nextOrders = new Map(next.get(userId) ?? []);
          if (change.eventType === "DELETE") {
            nextOrders.delete(nameId);
          } else {
            const lastUpdated = parsePgTs(row.last_updated);
            const currentOrderTs = nextOrders.get(nameId);
            if (!currentOrderTs || lastUpdated > currentOrderTs) {
              nextOrders.set(nameId, lastUpdated);
            }
            ensureViewerDisplayOrder(userId);
          }

          if (nextOrders.size === 0) next.delete(userId);
          else next.set(userId, nextOrders);
        });

        setViewersByUser(computeLatestViewersByUser(next));
        return next;
      });
      setNowTick(Date.now());
    };

    const queueChange = (change: OrderViewerChange) => {
      refresh.invalidate();
      if (change.eventType === "DELETE" && (!change.old.user_id || !change.old.name_id)) {
        refresh.request();
        return;
      }
      pendingChanges.push(change);
      if (changeTimer) clearTimeout(changeTimer);
      // A selection replacement deletes the old rows before inserting the new set.
      // Wait briefly so that sequence is rendered once, rather than flashing empty.
      changeTimer = setTimeout(applyPendingChanges, 200);
    };

    const refresh = createCoalescedRefresh(async () => {
      const { data, error } = await supabase.from("order_viewers").select("user_id, last_updated, name_id");
      if (error) throw error;
      return () => {
        // The snapshot includes changes queued before the read began.
        if (changeTimer) clearTimeout(changeTimer);
        pendingChanges.length = 0;
        const ordersByUserMap = new Map<string, Map<string, Date>>();
        (data as OrderViewerRow[]).forEach((r) => {
          const d = parsePgTs(r.last_updated);
          const userId = r.user_id;

          const existingOrders = ordersByUserMap.get(userId) ?? new Map<string, Date>();
          const currentOrderTs = existingOrders.get(r.name_id);
          if (!currentOrderTs || d > currentOrderTs) {
            existingOrders.set(r.name_id, d);
          }
          ordersByUserMap.set(userId, existingOrders);
        });
        [...computeLatestViewersByUser(ordersByUserMap).entries()]
          .sort(([, a], [, b]) => b.getTime() - a.getTime())
          .forEach(([userId]) => ensureViewerDisplayOrder(userId));
        setViewerOrdersByUser(ordersByUserMap);
        setViewersByUser(computeLatestViewersByUser(ordersByUserMap));
        setNowTick(Date.now());
      };
    }, 200);

    let channel: ReturnType<typeof supabase.channel> | undefined;
    let retry: ReturnType<typeof setTimeout> | undefined;
    let retryDelay = 1000;
    const connect = () => {
      if (cancelled || channel) return;
      const next = supabase.channel("order_viewers_rt");
      channel = next;
      next
        .on("postgres_changes", { event: "*", schema: "public", table: "order_viewers" }, (payload) => {
          if (cancelled || channel !== next) return;
          queueChange({
            eventType: payload.eventType,
            new: payload.new as Partial<OrderViewerRow>,
            old: payload.old as Partial<OrderViewerRow>,
          });
        })
        .subscribe((status, error) => {
          if (cancelled || channel !== next) return;
          recordRealtimeDiagnostic("order_viewers_rt", status, { message: error?.message });
          refresh.setPolling(status !== "SUBSCRIBED");
          if (status === "SUBSCRIBED") {
            retryDelay = 1000;
            refresh.request(true);
          } else if (status === "CLOSED") {
            channel = undefined;
            retry = setTimeout(connect, retryDelay);
            retryDelay = Math.min(retryDelay * 2, 30_000);
          }
        });
    };

    const recover = () => {
      if (document.visibilityState !== "visible" || !navigator.onLine) return;
      refresh.request(true);
      if (!channel) return;
      if (supabase.getChannels().includes(channel)) {
        if (channel.state === "joining") return;
        // The SDK rejoins errored channels when the socket opens.
        if (channel.state === "errored") {
          supabase.realtime.connect();
          return;
        }
        if (channel.state === "joined" && supabase.realtime.isConnected()) return;
      }
      // A suspended tab can retain a joined channel for a socket that no longer exists.
      const previous = channel;
      channel = undefined;
      recordRealtimeDiagnostic("order_viewers_rt", "RECONNECT_REQUESTED");
      refresh.setPolling(true);
      void supabase.removeChannel(previous)
        .catch((error) => console.error("Failed to remove viewer channel:", error))
        .finally(connect);
    };

    refresh.request(true);
    connect();
    window.addEventListener("online", recover);
    document.addEventListener("visibilitychange", recover);

    return () => {
      cancelled = true;
      window.removeEventListener("online", recover);
      document.removeEventListener("visibilitychange", recover);
      clearTimeout(retry);
      if (changeTimer) clearTimeout(changeTimer);
      refresh.cancel();
      if (channel) void supabase.removeChannel(channel);
    };
  }, [computeLatestViewersByUser, ensureViewerDisplayOrder, supabase]);

  // console.log(userRows)
  // 5) ----- derive active/idle lists -----
  // Viewer activity thresholds (in ms)

  const { activeViewers, idleViewers } = useMemo(() => {
    const now = nowTick; // this should compute when nowTick changes, i think
    const active: { user_id: string; last: Date }[] = [];
    const idle: { user_id: string; last: Date }[] = [];

    viewersByUser.forEach((last, user_id) => {
      const delta = now - last.getTime();
      if (delta <= ACTIVE_MS) active.push({ user_id, last });
      else if (delta <= IDLE_MS) idle.push({ user_id, last });
      // else offline -> hidden
    });

    const stableViewerOrder = (a: ViewerActivity, b: ViewerActivity) =>
      ensureViewerDisplayOrder(a.user_id) - ensureViewerDisplayOrder(b.user_id);
    active.sort(stableViewerOrder);
    idle.sort(stableViewerOrder);
    return { activeViewers: active, idleViewers: idle };
  }, [viewersByUser, nowTick, ensureViewerDisplayOrder]);

  const syncLocalViewerSelection = useCallback((userId: string, selectedNameIds: string[]) => {
    const now = new Date();
    const nextOrders = new Map<string, Date>();
    selectedNameIds.forEach((nameId) => {
      nextOrders.set(nameId, now);
    });

    setViewerOrdersByUser((prev) => {
      const next = new Map(prev);
      if (nextOrders.size === 0) next.delete(userId);
      else next.set(userId, nextOrders);
      setViewersByUser(computeLatestViewersByUser(next));
      return next;
    });

    setNowTick(now.getTime());
  }, [computeLatestViewersByUser]);

  // useEffect(() => {
  //   console.log("[order_viewers] viewer activity changed", {
  //     activeCount: activeViewers.length,
  //     idleCount: idleViewers.length,
  //     activeViewers: activeViewers.map((viewer) => ({
  //       user_id: viewer.user_id,
  //       last: viewer.last.toISOString(),
  //     })),
  //     idleViewers: idleViewers.map((viewer) => ({
  //       user_id: viewer.user_id,
  //       last: viewer.last.toISOString(),
  //     })),
  //   });
  // }, [activeViewers, idleViewers]);

  const totalRecentViewers = activeViewers.length + idleViewers.length;
  const orderViewerNamesByNameId = useMemo(() => {
    const next = new Map<string, string[]>();
    const recentViewerIds = new Set([...activeViewers, ...idleViewers].map((viewer) => viewer.user_id));

    recentViewerIds.forEach((userId) => {
      const profile = profilesById.get(userId);
      const profileName = profile?.name ?? profile?.identifier ?? null;
      const ordersForUser = viewerOrdersByUser.get(userId);

      if (!ordersForUser || !profileName) return;

      ordersForUser.forEach((lastViewedAt, nameId) => {
        if (nowTick - lastViewedAt.getTime() > IDLE_MS) return;

        const current = next.get(nameId) ?? [];
        if (!current.includes(profileName)) {
          current.push(profileName);
          next.set(nameId, current);
        }
      });
    });

    return next;
  }, [activeViewers, idleViewers, viewerOrdersByUser, profilesById, nowTick]);


  // console.log(activeViewers);
  // 6) ----- small renderer for an item -----

  const dragStartPos = useRef<{ x: number; y: number } | null>(null);
  const dragStartTime = useRef<number>(0);
  const pendingDragSelections = useRef<Map<HTMLTableElement, DragSel>>(new Map());
  const [circlePos, setCirclePos] = useState<{ top: number; right: number; height: number } | null>(null);
  // const [counts, setCounts] = useState<Counts>({ print: 0, cut: 0, pack: 0, ship: 0 });

  const selectRowByNameId = useCallback(
    (nameId: string) => {
      const id = pendingUrlNameId.current;
      if (!id) return;

      // If the DOM row doesn’t exist yet, just wait for the next render
      const rowEl = rowRefs.current[id];
      if (!rowEl) {
        return;
      }

      const table = rowEl.closest("table") as HTMLTableElement | null;
      if (!table) {
        console.log("No table found for row", nameId);
        return;
      }

      const tbody = rowEl.parentElement;
      if (!tbody || tbody.nodeName !== "TBODY") {
        console.log("Row is not inside a TBODY", nameId);
        return;
      }

      const allRows = Array.from(tbody.children).filter((el) => el.nodeName === "TR");
      const dataRows = allRows.filter((el) => el.getAttribute("datatype") === "data");

      const rowIndex = dataRows.indexOf(rowEl);
      if (rowIndex === -1) {
        console.log("Row not found in dataRows for", nameId);
        return;
      }

      // Clear previous selection if you want
      dragSelections.current.clear();
      pendingDragSelections.current.clear();

      dragSelections.current.set(table, {
        startRow: rowIndex,
        endRow: rowIndex,
      });
      console.log("Selected row", nameId, "at index", rowIndex);
      bumpSelectionVersion((n) => n + 1);
      // forceUpdate((n) => n + 1); // trigger re-render so highlight applies
    },
    [bumpSelectionVersion]
  );

  // any deps that change once tables/rows are in place

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { data, error } = await supabase.from("profiles").select("identifier, color, position"); // email, color, position

      if (error) {
        console.error("Failed to load profiles:", error);
        return;
      }
      if (!cancelled) {
        // Store as a Map<string, { color: string; position: string | null }>
        const userColorMap = new Map<string, { color: string; position: string | null }>();
        (data ?? []).forEach((row: any) => {
          userColorMap.set(row.identifier ?? "", {
            color: row.color ?? "",
            position: row.position ?? null,
          });
        });
        setUserRows(userColorMap);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [supabase]);

  // const refreshOrders = useCallback(async () => {
  //   // setLoading(true);
  //   try {
  //     toast("Orders refreshed", {
  //       description: "The orders have been successfully refreshed.",
  //     });
  //     // console.log("Manual refresh triggered");
  //     const all = await fetchAllOrders();
  //     setOrders(all);
  //     // optional: keep navbar counters in sync
  //     // const counts = await filterOutOrderCounts({ supabase });
  //     // updateOrderCountersDom(counts);
  //   } finally {
  //   }
  // }, [supabase]);

  useEffect(() => {
    if (socketState === "ERROR") {
      setDisplayWarning(REALTIME_DISCONNECTED_WARNING);
    } else {
      setDisplayWarning((current) => current === REALTIME_DISCONNECTED_WARNING ? "" : current);
    }
    if (socketState === "OPEN") toast.dismiss(REALTIME_DISCONNECTED_TOAST_ID);
  }, [socketState]);

  useEffect(() => {
    // Initial load
    let cancelled = false;
    setLoading(true);
    const refresh = createCoalescedRefresh(async () => {
      const allOrders = await fetchAllOrders();
      return () => {
        hasLoadedOnce.current = true;
        setOrders(allOrders);
      };
    }, 250);
    const refreshOrderZero = () => fetchOrderZero().then((orderZero) => {
      if (cancelled) return;
      const lastUpdatedTime = orderZero?.notes ?? null;
      console.log(lastUpdatedTime);
      setLastUpdatedOrderTime(lastUpdatedTime);
      // If orderZero exists, set the version id with orderZero.name_id
      if (orderZero) {
        const versionEl = document.getElementById("version-p");
        if (versionEl) {
          versionEl.textContent = `SB Database ${orderZero.name_id}`;
        }
      }
      // if (orderZero) {
      //   setOrders((prev) => [orderZero, ...prev]);
      // }
      // setLoading(false);
    }).catch(console.error);

    refresh.request(true);
    void refreshOrderZero();
    let subscribed = false;
    const connection = createRealtimeStatusMonitor(setSocketState);
    const unsubscribe = subscribeToOrders((payload) => {
      if (cancelled) return;
      refresh.invalidate();
      if (payload.eventType === "INSERT") {
        const newOrder = payload.new as Order;
        const ns = newOrder.production_status as OrderTypes;
        // Remove from multiSelectedRows if present
        if (multiSelectedRows.has(newOrder.name_id)) {
          setMultiSelectedRows((prev) => {
            const next = new Map(prev);
            next.delete(newOrder.name_id);
            return next;
          });
        }

        if (ignoreUpdateIds.current.has(newOrder.name_id)) {
          ignoreUpdateIds.current.delete(newOrder.name_id);
          return;
        }
        if (pendingRemovalIds.current.has(newOrder.name_id)) {
          if (newOrder.production_status !== orderType) {
            return;
          } else {
            pendingRemovalIds.current.delete(newOrder.name_id);
          }
        }

        if (newOrder.production_status === orderType) {
          setOrders((prev) => {
            const next = [newOrder, ...prev];
            // If the inserted order is our clicked/hovered row, clear selection
            if (currentRowClicked?.name_id === newOrder.name_id) {
              setIsRowClicked(false);
              setCurrentRowClicked(null);
            }
            if (isRowHovered) {
              setIsRowHovered(false);
            }
            const currentUrl = window.location.href; // full URL
            const hasRoll = currentUrl.includes("roll");
            if (newOrder.rush == true && !ignoreRushIds.current.has(newOrder.name_id) && !hasRoll) {
              const correctedName = convertToSpaces(newOrder.name_id);
              toast.error("New Order has entered Rush!", {
                description: `${correctedName} has been added to ${orderType} and is marked as RUSH.`,
                duration: 10000,
              });
              ignoreRushIds.current.add(newOrder.name_id);
            }
            // ignoreUpdateIds.current.delete(newOrder.name_id);
            // Always sort by due_date (ascending)
            return next.slice();
          });
        } else {
          // console.log("New order does not match orderType:", newOrder.production_status, orderType);
        }
      } else if (payload.eventType === "UPDATE") {
        // const oldStatus = (payload.old as Order).production_status as OrderTypes | null;
        // if (!payload.new.order_id)
        const oldRow = payload.old as Order;
        const updated = payload.new as Order;
        if (updated.order_id === 0) {
          const orderZeroMessage = getOrderZeroBannerMessage(updated);
          setOrderZeroBannerMessage(orderZeroMessage ?? "");
          // console.log("Received update for order_id 0:", updated);
          // Only update if notes has actually changed
          // if (oldRow.notes === updated.notes) {
          //   return;
          // }
          if (oldRow.notes !== updated.notes) {
            // console.warn("Order 0 notes changed:", { old: oldRow.notes, new: updated.notes });
            setLastUpdatedOrderTime(updated.notes ?? null);
            return;
          }
          if (orderZeroMessage !== null) {
            console.log("Order 0 banner message updated.");
            return;
          }

          if (oldRow.name_id !== updated.name_id) {
            return
          }
          return;
        }

        const norm = (v: string | null | undefined) => {
          const s = (v ?? "").trim();
          if (!s) return null;
          if (s.toLowerCase() === "n/a") return null;
          return s;
        };

        const same = (a: any, b: any) => JSON.stringify(a) === JSON.stringify(b);
        // Assignee-only update: update row, but do not clear hover/click selection UI
        const assigneeChanged = norm(oldRow.asignee) !== norm(updated.asignee);
        // console.log(assigneeChanged);
        // Define "assignee-only" as: only asignee changed, everything else same
        // If JSON stringify is too heavy, compare a short whitelist of fields you care about.
        if (
          assigneeChanged &&
          oldRow.name_id === updated.name_id &&
          oldRow.production_status === updated.production_status &&
          oldRow.notes === updated.notes &&
          same(oldRow.history, updated.history) &&
          oldRow.order_id === updated.order_id
        ) {
          setOrders((prev) =>
            prev.map((o) => (o.name_id === updated.name_id ? { ...o, asignee: updated.asignee } : o)).slice()
          );
          return;
        }

        // const oldStatus = oldRow.production_status as OrderTypes | null;
        // const newStatus = updated.production_status as OrderTypes | null;
        if (multiSelectedRows.has(updated.name_id)) {
          setMultiSelectedRows((prev) => {
            const next = new Map(prev);
            next.delete(updated.name_id);
            return next;
          });
        }
        if (ignoreUpdateIds.current.has(updated.name_id)) {
          ignoreUpdateIds.current.delete(updated.name_id);
          return;
        }

        if (pendingRemovalIds.current.has(updated.name_id)) {
          if (updated.production_status !== orderType) {
            return;
          } else {
            pendingRemovalIds.current.delete(updated.name_id);
          }
        }

        // If only notes changed, update that field
        if (oldRow.name_id === updated.name_id && oldRow.notes !== updated.notes && oldRow.production_status === updated.production_status) {
          setOrders((prev) =>
            prev.map((o) => (o.name_id === updated.name_id ? { ...o, notes: updated.notes } : o)).slice()
          );
          // Clear selection/hover on notes update
          if (currentRowClicked?.name_id === updated.name_id) {
            setIsRowClicked(false);
            setCurrentRowClicked(null);
          }
          if (isRowHovered) setIsRowHovered(false);
          return;
        }
        if (updated.production_status === orderType) {
          setOrders((prev) => {
            const next = prev.some((o) => o.name_id === updated.name_id)
              ? prev.map((o) => (o.name_id === updated.name_id ? updated : o))
              : [updated, ...prev];
            // Clear selection/hover on status change
            if (currentRowClicked?.name_id === updated.name_id) {
              setIsRowClicked(false);
              setCurrentRowClicked(null);
            }
            if (isRowHovered) setIsRowHovered(false);
            // Always sort by due_date (ascending)
            return next.slice();
          });
        } else {
          setOrders((prev) => {
            const next = prev.filter((o) => o.name_id !== updated.name_id);
            // Clear selection/hover on removal
            if (currentRowClicked?.name_id === updated.name_id) {
              setIsRowClicked(false);
              setCurrentRowClicked(null);
            }
            if (isRowHovered) setIsRowHovered(false);
            // Always sort by due_date (ascending)
            return next.slice();
          });
        }
      } else if (payload.eventType === "DELETE") {
        const removed = payload.old as Order;
        const os = removed.production_status as OrderTypes;
        // Remove from multiSelectedRows if present
        if (multiSelectedRows.has(removed.name_id)) {
          setMultiSelectedRows((prev) => {
            const next = new Map(prev);
            next.delete(removed.name_id);
            return next;
          });
        }
        if (ignoreUpdateIds.current.has(removed.name_id)) {
          ignoreUpdateIds.current.delete(removed.name_id);
          return;
        }

        if (pendingRemovalIds.current.has(removed.name_id)) {
          if (removed.production_status !== orderType) {
            return;
          } else {
            pendingRemovalIds.current.delete(removed.name_id);
          }
        }

        setOrders((prev) => {
          const next = prev.filter((o) => o.name_id !== removed.name_id);
          // Clear selection/hover if the removed order was selected/hovered
          if (currentRowClicked?.name_id === removed.name_id) {
            setIsRowClicked(false);
            setCurrentRowClicked(null);
          }
          if (isRowHovered) setIsRowHovered(false);
          // Always sort by due_date (ascending)
          return next.slice();
        });
      }
    }, (status) => {
        if (cancelled) return;
        subscribed = status === "SUBSCRIBED";
        connection.update(status);
        refresh.setPolling(!subscribed);
        if (subscribed) refresh.request(true);
      });

    const recover = () => {
      void reconnectOrders();
      refresh.request(true);
      void refreshOrderZero();
    };
    const onVisibility = () => {
      if (document.visibilityState !== "visible") return;
      const now = Date.now();
      if (subscribed && hasLoadedOnce.current && supabase.realtime.isConnected() &&
          now - lastVisibilityRefreshAtRef.current < VISIBILITY_REFRESH_MIN_MS) return;
      lastVisibilityRefreshAtRef.current = now;
      recover();
    };
    window.addEventListener("online", recover);
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      cancelled = true;
      window.removeEventListener("online", recover);
      document.removeEventListener("visibilitychange", onVisibility);
      connection.cancel();
      refresh.cancel();
      unsubscribe();
    };
  }, [supabase, orderType]);

  // useEffect(() => {
  //   const handleKeyDown = async (e: KeyboardEvent) => {
  //     if (orderType == "print") {
  //       if (e.metaKey && e.key === "c") {
  //         // console.log("Ctrl+C detected, copying print data...");
  //         copyPrintData();
  //       }
  //       // Modular color assignment for keys 1-6
  //     }

  //   };
  //   document.addEventListener("keydown", handleKeyDown);
  //   return () => {
  //     document.removeEventListener("keydown", handleKeyDown);
  //   };
  // }, [orders, dragSelections, orderType]);

  useEffect(() => {
    if (orderType !== "print") return; // skip for non print orders

    const pressed = new Set<string>();

    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "c") {
        copyPrintData();
        return;
      }
      pressed.add(e.code);
      // console.log("Pressed keys:", Array.from(pressed).join(", "));
      if (!e.shiftKey) return;

      // Shift + 0 clears color.
      if (
        pressed.has("Digit0") &&
        pressed.size === 2 &&
        (pressed.has("ShiftLeft") || pressed.has("ShiftRight"))
      ) {
        const collection = collectSelectedNameIds(dragSelections, orders);
        if (collection.length === 0) {
          toast.error("No orders selected for color removal.", {
            duration: 3000,
          });
          return;
        }
        assignColorToQuantityRow(collection, null);
        toast.success(`Removed color from ${collection.length} selected orders.`, {
          duration: 3000,
        });
        return;
      }

      const family = quantityColorFamilies.find((item) => pressed.has(`Key${item.key}`));
      const number = pressed.has("Digit1") ? "1" : pressed.has("Digit2") ? "2" : pressed.has("Digit3") ? "3" : null;

      if (number && family) {
        const combinedKeyAndNumber = family.key + number;
        const color = switchKeyCodeForColor(combinedKeyAndNumber);
        const collection = collectSelectedNameIds(dragSelections, orders);
        if (collection.length === 0) {
          toast.error("No orders selected for color assignment.", {
            duration: 3000,
          });
          return;
        }
        assignColorToQuantityRow(collection, color);
        toast.success(`Assigned color ${color} to ${collection.length} selected orders.`, {
          duration: 3000,
        });
      }

      // e.preventDefault();
    };

    const onKeyUp = (e: KeyboardEvent) => {
      pressed.delete(e.code);
    };

    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("keyup", onKeyUp);

    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("keyup", onKeyUp);
    };
  }, [orders, dragSelections, orderType]);

  const handleSelectedQuantityColor = useCallback(
    async (color: string | null) => {
      const collection = collectSelectedNameIds(dragSelections, orders);
      if (collection.length === 0) {
        toast.error("No orders selected for color assignment.", {
          duration: 3000,
        });
        return;
      }

      await assignColorToQuantityRow(collection, color);
      toast.success(color ? `Assigned color ${color} to ${collection.length} selected orders.` : `Removed color from ${collection.length} selected orders.`, {
        duration: 3000,
      });
    },
    [orders],
  );

  useEffect(() => {
    const onMouseDown = (e: MouseEvent) => {
      if (e.button !== 0) return; // left button only

      const target = e.target as HTMLElement;
      if (target.closest("[data-ignore-selection='true']")) {
        // console.log("Click on ignore-selection element, not starting drag");
        dragStartPos.current = null;
        dragStartTime.current = 0;
        return;
      }

      if (e.buttons === 1) {
        if (!e.shiftKey) {
          dragSelections.current.clear();
          pendingDragSelections.current.clear();
        }
        dragStartPos.current = { x: e.clientX, y: e.clientY };
        dragStartTime.current = Date.now();
        // clearOrderValueFromUrl();

        // --- existing initialization of pendingDragSelections here ---
        const cell = (e.target as HTMLElement).closest("td");
        if (cell) {
          const row = cell.parentElement as HTMLTableRowElement | null;
          if (row) {
            const table = row.closest("table") as HTMLTableElement | null;
            if (table) {
              let rowIndex = -1;
              const tbody = row.parentElement;
              if (tbody && tbody.nodeName === "TBODY") {
                const allRows = Array.from(tbody.children).filter((el) => el.nodeName === "TR");
                const dataRows = allRows.filter((el) => el.getAttribute("datatype") === "data");
                const rowType = row.getAttribute("datatype");

                if (rowType === "data") {
                  rowIndex = dataRows.indexOf(row);
                } else {
                  const sepIdx = allRows.indexOf(row);
                  let found = false;
                  for (let i = sepIdx + 1; i < allRows.length; i++) {
                    if (allRows[i].getAttribute("datatype") === "data") {
                      rowIndex = dataRows.indexOf(allRows[i]);
                      found = true;
                      break;
                    }
                  }
                  if (!found) {
                    rowIndex = dataRows.length - 1;
                  }
                }
              }
              if (rowIndex === -1) return;
              pendingDragSelections.current.set(table, {
                startRow: rowIndex,
                endRow: rowIndex,
                extras: dragSelections.current.get(table)?.extras ?? new Set(),
              });

              // If shift is down and there is an existing selection in this table, extend it
              // const existing = dragSelections.current.get(table);
              // if (e.shiftKey && existing) {
              //   const start = Math.min(existing.startRow, existing.endRow, rowIndex);
              //   const end = Math.max(existing.startRow, existing.endRow, rowIndex);
              //   pendingDragSelections.current.set(table, { startRow: start, endRow: end });
              // } else {
              //   pendingDragSelections.current.set(table, { startRow: rowIndex, endRow: rowIndex });
              // }
            }
          }
        }
      }
    };

    const onMouseMove = (e: MouseEvent) => {
      if (dragStartPos.current) {
        const dx = Math.abs(e.clientX - dragStartPos.current.x);
        const dy = Math.abs(e.clientY - dragStartPos.current.y);
        if ((dx > draggingThreshold || dy > draggingThreshold) && !dragging) {
          if (!e.shiftKey) return;
          // clearOrderValueFromUrl(); // ⬅ strip `=name_id` from URL
          // console.log("Starting drag operation");
          document.body.style.cursor = "grabbing";
          // document.body.style.setProperty("user-select", "none", "important");
          setDragging(true);
          // handleDragging(e, true);
        }
      }
    };

    const onMouseUp = (e: MouseEvent) => {
      // console.log(e.button);
      if (e.button !== 0) {
        return;
      }
      const target = e.target as HTMLElement;
      if (target.closest("[data-ignore-selection='true']")) {
        // Just finalize any active drag, but do NOT clear or overwrite selection
        document.body.style.cursor = "";
        if (dragging) {
          bumpSelectionVersion((v) => v + 1);
          dragSelections.current = new Map(pendingDragSelections.current);
          pendingDragSelections.current.clear();
          setDragging(false);
          bumpSelectionVersion((v) => v + 1);
        }

        dragStartPos.current = null;
        dragStartTime.current = 0;
        return;
      }

      if (target.getAttribute("datatype") === "menu-option") {
        // console.log("Clicked on a menu option, not resetting selections");
        return;
      }
      if (!target.closest("table")) {
        // console.log("Clicked outside of table, resetting selections");
        setIsRowClicked(false);
        setCurrentRowClicked(null);
      }
      document.body.style.cursor = "";
      bumpSelectionVersion((v) => v + 1);
      if (dragging) {
        bumpSelectionVersion((v) => v + 1);
        dragSelections.current = new Map(pendingDragSelections.current);
        pendingDragSelections.current.clear();
        setDragging(false);
        bumpSelectionVersion((v) => v + 1);
        // handleDragging(null, false);
      } else {
        if (!e.shiftKey) {
          pendingDragSelections.current.clear();
          dragSelections.current.clear();
        } else {
          // keep current selection, we are adding/extending
        }
        const cell = (e.target as HTMLElement).closest("td");
        if (!cell) {
          bumpSelectionVersion((n) => n + 1);
          // console.log("No cell found on click");
          return;
        }
        const row = cell.parentElement as HTMLTableRowElement | null;
        if (!row) {
          bumpSelectionVersion((n) => n + 1);
          return;
        }
        const table = row.closest("table") as HTMLTableElement | null;
        if (!table) {
          bumpSelectionVersion((n) => n + 1);
          return;
        }

        // This is a click (not a drag)
        // You can handle click here if needed
        // console.log("This was a click, not a drag");
        let rowIndex = -1;
        const tbody = row.parentElement;
        if (tbody && tbody.nodeName === "TBODY") {
          const allRows = Array.from(tbody.children).filter((el) => el.nodeName === "TR");
          const dataRows = allRows.filter((el) => el.getAttribute("datatype") === "data");
          const rowType = row.getAttribute("datatype");

          if (rowType === "data") {
            rowIndex = dataRows.indexOf(row);
          } else {
            // If separator, get the next data row after this separator
            const sepIdx = allRows.indexOf(row);
            let found = false;
            for (let i = sepIdx + 1; i < allRows.length; i++) {
              if (allRows[i].getAttribute("datatype") === "data") {
                rowIndex = dataRows.indexOf(allRows[i]);
                found = true;
                break;
              }
            }
            if (!found) {
              rowIndex = dataRows.length - 1;
            }
          }
        }

        // If valid, set selection for that single row in that table
        if (rowIndex !== -1) {
          const prev = dragSelections.current.get(table);

          if (e.shiftKey) {
            const next: DragSel = prev
              ? { ...prev, extras: new Set(prev.extras ?? []) }
              : { startRow: rowIndex, endRow: rowIndex, extras: new Set<number>() };

            // toggle this index
            if (next.extras!.has(rowIndex)) next.extras!.delete(rowIndex);
            else next.extras!.add(rowIndex);

            // do not destroy the range; keep it as-is
            dragSelections.current.set(table, next);
          } else {
            // normal click selects only this row (reset)
            dragSelections.current.set(table, { startRow: rowIndex, endRow: rowIndex, extras: new Set() });
          }
        }
        bumpSelectionVersion((n) => n + 1);
      }

      // document.body.style.removeProperty("user-select");
      dragStartPos.current = null;
      dragStartTime.current = 0;
    };

    document.addEventListener("mousedown", onMouseDown);
    document.addEventListener("mousemove", onMouseMove);
    document.addEventListener("mouseup", onMouseUp);

    return () => {
      document.removeEventListener("mousedown", onMouseDown);
      document.removeEventListener("mousemove", onMouseMove);
      document.removeEventListener("mouseup", onMouseUp);
    };
  }, [dragging]);

  useEffect(() => {
    function handleMouseMove(e: MouseEvent) {
      if (!dragging) return;
      const cell = (e.target as HTMLElement).closest("td");
      if (!cell) return;
      const row = cell.parentElement as HTMLTableRowElement | null;
      if (!row) return;
      const table = row.closest("table") as HTMLTableElement | null;
      if (!table) return;
      let rowIndex = -1;
      // Get row and column indices
      const tbody = row.parentElement;
      if (tbody && tbody.nodeName === "TBODY") {
        const allRows = Array.from(tbody.children).filter((el) => el.nodeName === "TR");
        const dataRows = allRows.filter((el) => el.getAttribute("datatype") === "data");
        const rowType = row.getAttribute("datatype");
        // console.log("Row type:", rowType, "Data rows:", dataRows.length);
        if (rowType === "data") {
          rowIndex = dataRows.indexOf(row);
        } else {
          // If separator, get the next data row after this separator
          const sepIdx = allRows.indexOf(row);
          let found = false;
          for (let i = sepIdx + 1; i < allRows.length; i++) {
            if (allRows[i].getAttribute("datatype") === "data") {
              rowIndex = dataRows.indexOf(allRows[i]);
              found = true;
              break;
            }
          }
          if (!found) {
            // If no data row after, set to last row
            rowIndex = dataRows.length - 1;
          }
        }
      }
      // console.log(rowIndex);
      if (!pendingDragSelections.current.has(table)) {
        pendingDragSelections.current.set(table, {
          startRow: rowIndex,
          endRow: rowIndex,
        });
      } else {
        const prev = pendingDragSelections.current.get(table);
        pendingDragSelections.current.set(table, {
          startRow: prev ? prev.startRow : rowIndex,
          endRow: rowIndex,
          extras: prev?.extras ?? new Set(),
        });
      }
    }

    if (dragging) {
      document.addEventListener("mousemove", handleMouseMove);
    }
    return () => {
      document.removeEventListener("mousemove", handleMouseMove);
    };
  }, [dragging]);

  useEffect(() => {
    const selectedNameIds = new Set<string>();
    dragSelections.current.forEach((selection, table) => {
      const tbody = table.querySelector("tbody");
      if (!tbody) return;
      const dataRows = Array.from(tbody.children).filter(
        (el) => el.nodeName === "TR" && el.getAttribute("datatype") === "data"
      );
      const rowStart = Math.min(selection.startRow, selection.endRow);
      const rowEnd = Math.max(selection.startRow, selection.endRow);

      for (let i = rowStart; i <= rowEnd; i++) {
        const row = dataRows[i];
        // console.log("Selected row:", row.key);
        if (!row) continue;
        const nameId = row.getAttribute("name-id");
        // console.log("Selected row name_id:", nameId);
        if (nameId) {
          selectedNameIds.add(nameId);
        }
      }
    });

    const nextSelectedNameIds = Array.from(selectedNameIds);
    const currentUserId = session?.user?.id;

    if (nextSelectedNameIds.length > 0) {
      hadViewerSelectionRef.current = true;
      if (currentUserId) {
        syncLocalViewerSelection(currentUserId, nextSelectedNameIds);
      }
      void updateOrderViewer(nextSelectedNameIds).catch((error) => {
        console.error("Error syncing selected order viewers", error);
      });
      return;
    }

    if (!hadViewerSelectionRef.current) {
      return;
    }

    hadViewerSelectionRef.current = false;
    if (currentUserId) {
      syncLocalViewerSelection(currentUserId, []);
    }
    void updateOrderViewer([]).catch((error) => {
      console.error("Error clearing selected order viewers", error);
    });
  }, [selectionVersion, session, syncLocalViewerSelection]);

  // Hash values
  useEffect(() => {
    if (typeof window !== "undefined") {
      const search = window.location.search;
      let value = null;
      // console.log("Current search:", search);
      const eqIndex = search.indexOf("=");
      if (eqIndex !== -1) {
        // console
        value = decodeURIComponent(search.substring(eqIndex + 1));
      }
      setHashValue(value);
      // console.log("Hash value set to:", value);
    }
  }, []);

  const grouped = useMemo(() => groupOrdersByOrderType(orderType, orders), [orderType, orders]);
  const designatedCategories = useMemo(() => getButtonCategories(orderType)!, [orderType]);
  const hasUnassignedOrders = (grouped.unassigned?.length ?? 0) > 0;
  const displayCategories = useMemo(
    () => (hasUnassignedOrders ? [...designatedCategories, "unassigned"] : designatedCategories),
    [designatedCategories, hasUnassignedOrders]
  );
  // const designatedColors = useMemo(() => getButtonColors(orderType)!, [orderType]);
  const categoryCounts = useMemo(
    () => ({
      ...getCategoryCounts(orders, displayCategories, orderType),
      ...(hasUnassignedOrders ? { unassigned: grouped.unassigned?.length ?? 0 } : {}),
    }),
    [orders, displayCategories, orderType, hasUnassignedOrders, grouped]
  );
  // Change "roll" to "roll-label" in designatedCategories

  if (!designatedCategories) {
    console.error("designatedCategories is undefined");
    return null; // or handle the error as needed
  }

  // todo add it here so the first visible groups is the default category
  const [visibleGroups, setVisibleGroups] = useState<Record<string, boolean>>({});

  const [headers, setHeaders] = useState<string[]>(() => getMaterialHeaders(orderType, defaultPage));
  // const [scrollAreaName, setScrollAreaName] = useState<string>(orderType);
  const [rowHistory, setRowHistory] = useState<string[] | null>(null);

  // const [clickedTables, setClickedTables] = useState<Set<string>>(new Set());
  // const [users, setUsers] = useState<Set<string>>(new Set());
  const [scrollAreaName, setScrollAreaName] = useState<string>("History");
  const [mousePos, setMousePos] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [menuPos, setMenuPos] = useState<{ x: number; y: number }>({ x: 0, y: 0 });

  useEffect(() => {
    if (!searchParams.has("orderNotFound") || hasShownOrderNotFoundToast.current) return;

    hasShownOrderNotFoundToast.current = true;
    toast.error("Order no longer in log");
  }, [searchParams]);

  useEffect(() => {
    const id = pendingUrlNameId.current;
    if (!id) return;

    const rowEl = rowRefs.current[id];
    if (!rowEl) {
      return;
    }

    // Now we know the table + row exist → safe to select
    selectRowByNameId(id);
    rowEl.scrollIntoView({ behavior: "smooth", block: "center" });
    lastUrlSelectedNameId.current = id;
    pendingUrlNameId.current = null; // consume it
  }, [grouped, selectedCategory, orders.length, urlSelectionVersion]);

  useEffect(() => {
    const groupKeys = Object.keys(grouped);
    if (groupKeys.length > 0 && Object.keys(visibleGroups).length === 0) {
      const initial = groupKeys.reduce((acc, key) => {
        acc[key] = true;
        return acc;
      }, {} as Record<string, boolean>);
      setVisibleGroups(initial);
    }
  }, [grouped, visibleGroups]);

  // console.log("this is the visible groups", visibleGroups);

  const convertKeyToTitle = (key: string) => {
    const parts = key.split("-");
    const titleParts =
      parts[0] === "special"
        ? parts.slice(1)
        : parts[0] === "roll" && parts.length >= 4
        ? [parts[1], parts[0], ...parts.slice(2)]
        : parts;

    return titleParts
      .map((word) => word === "uvink" ? "UV Ink" : word.charAt(0).toUpperCase() + word.slice(1)) // Capitalize each word
      .join(" "); // Join the words with a space
  };

  // const onColorSelect = (color: string) => {
  //   console.log("Color selected:", color);
  //   setColorSelected(color);
  // };

  const handleCategoryClick = useCallback(
    (category: string, ignoreRefresh?: boolean) => {
      // console.log("Category clicked:", category);
      const lowerCategory = category.toLowerCase();
      if (!ignoreRefresh) {
        // Ensure we strip any existing query from the path
        const basePath = pathname.split("?")[0];

        // This yields: /toprint?special, /toprint?white, etc.
        router.push(`${basePath}?${lowerCategory}`);
      }
    },
    [pathname, router]
  );

  // *  Finding a different way to search
  // * URL → state: category, headers, visible groups
  useEffect(() => {
    // Get first key from ?category style URL, e.g. /toprint?special
    const first = Array.from(searchParams.entries())[0] ?? [];
    const [key, value] = first as [string | undefined, string | undefined];

    if (value && value.length > 0) {
      const decoded = decodeURIComponent(value);

      // Only queue if different from last used
      if (decoded !== lastUrlSelectedNameId.current) {
        pendingUrlNameId.current = decoded; // <-- defer selection
        bumpUrlSelectionVersion((version) => version + 1);
      }
    } else {
      // No value (e.g. /toprint?clear) → reset
      lastUrlSelectedNameId.current = null;
      pendingUrlNameId.current = null;
    }

    // If no key in URL, fall back to defaultPage
    const urlCategoryRaw = key ?? defaultPage;
    if (!urlCategoryRaw) return;

    // Make sure the URL category is one of the designatedCategories
    const urlCategoryMatch = displayCategories.find((c) => c.toLowerCase() === urlCategoryRaw.toLowerCase());
    // console.log("URL category match:", urlCategoryMatch);
    if (!urlCategoryMatch) {
      // If it's invalid, you could optionally reset URL here, but for now just bail
      return;
    }

    const normalized = urlCategoryMatch.toLowerCase();

    // Only update if different from current to avoid useless re-renders
    if (normalized !== selectedCategory.toLowerCase()) {
      setSelectedCategory(urlCategoryMatch);
      setHeaders(getMaterialHeaders(orderType, normalized));

      // Rebuild visibleGroups so only groups with matching prefix are visible
      setVisibleGroups(() => {
        const newVisibility: Record<string, boolean> = {};
        Object.keys(grouped).forEach((groupKey) => {
          const prefix = groupKey.split("-")[0];
          newVisibility[groupKey] = prefix === normalized;
        });
        return newVisibility;
      });
    }
  }, [searchParams, displayCategories, defaultPage, grouped, orderType, selectedCategory]);

  const handleNewOrderSubmit = useCallback(
    async (form: Record<string, any>) => {
      // Accepts either flat fields or an 'entries' array
      let payload: any = form;
      if (Array.isArray(form.entries)) {
        // Check at least one entry
        if (form.entries.length === 0) {
          toast("Order failed to insert", {
            description: "One entry at least needed",
          });
          return;
        }
        // Check that all entries have non-blank name_id
        const hasBlankNameId = form.entries.some((entry: any) => !entry.name_id || entry.name_id.trim() === "");
        if (hasBlankNameId) {
          toast("Order failed to insert", {
            description: "Each entry must have a non-blank name_id",
          });
          return;
        }
        payload = form.entries;
      }
      // Logging for debug
      if (form.due_date == "" || form.order_id == "") {
        toast("Order failed to insert", {
          description: "Order Id or Due Date was missing",
        });
        return;
      }
      const result = await createCustomOrder(payload, form.order_id, form.due_date, form.ihd_date);
      if (result.result === false) {
        toast("Error creating order", {
          description: `${result.message}`,
        });
        return;
      } else {
        toast("Creation Succesfull! ", {
          description: `Order has been created with ID: ${form.order_id}`,
        });
        setScrollAreaName("History");
      }
    },
    [orderType, session]
  );

  const normalizeAssignee = (v: string | null) => {
    const s = (v ?? "").trim();
    if (!s) return null;
    if (s.toLowerCase() === "n/a") return null;
    return s;
  };

  const handleDoubleClick = useCallback(
    async (fileName: string) => {
      if (orderType === "print") {
        return;
      }
      toast("Copied to clipboard", {
        description: `${fileName} has been copied to the clipboard.`,
      });
      // Write text here to the clipboard
      try {
        await navigator.clipboard.writeText(String(fileName));
      } catch (err) {
        console.error("Failed to write to clipboard:", err);
      }
      // e.preventDefault();
      // Clipboard
    },
    [orderType]
  );
  // console.log(selectedCategory);
  const revertStatus = useCallback(
    async (order: Order, currentStatus?: string | null) => {
      console.log("Reverting status for order", order.name_id);
      const statusToUndoFrom = currentStatus ?? handleNewProductionStatus(order.production_status, false);

      if (!statusToUndoFrom) {
        toast.error("Could not undo order move.", {
          description: `No current status found for ${convertToSpaces(order.name_id)}.`,
        });
        return;
      }

      if (ignoreUpdateIds.current.has(order.name_id)) {
        console.log("Deleting the order here from the ignoreUpdateIds section", order.name_id);
        ignoreUpdateIds.current.delete(order.name_id);
      }
      if (pendingRemovalIds.current.has(order.name_id)) {
        console.log("Deleting the order here from the pendingRemovalIds section", order.name_id);
        pendingRemovalIds.current.delete(order.name_id);
      }

      const orderAtCurrentStatus = { ...order, production_status: statusToUndoFrom };
      try {
        await updateOrderStatus(orderAtCurrentStatus, false, orderType);
      } catch (error) {
        console.error("Failed to undo order move", error);
        toast.error("Order failed to update", {
          description: "Try refreshing the page before moving it again.",
        });
        return;
      }

      const restoredOrder = { ...order, production_status: orderType, asignee: null };
      setOrders((prev) => {
        const next = prev.some((existing) => existing.name_id === restoredOrder.name_id)
          ? prev.map((existing) => (existing.name_id === restoredOrder.name_id ? restoredOrder : existing))
          : [restoredOrder, ...prev];
        return next.slice();
      });
    },
    [orderType]
  );

  const handleCheckboxClick = useCallback(
	    async (order: Order) => {
	      const movedStatus = handleNewProductionStatus(order.production_status, false);

	      setCurrentRowClicked(null);
	      setIsRowClicked(false);
	      dragSelections.current.clear();
	      pendingDragSelections.current.clear(); // this clears out as well
	      await new Promise((resolve) => setTimeout(resolve, MOVE_ORDER_DELAY_MS));
	      ignoreUpdateIds.current.add(order.name_id);
	      pendingRemovalIds.current.add(order.name_id);
	      setOrders((prev) => prev.filter((o) => o.name_id !== order.name_id));
      try {
        await updateOrderStatus(order, false);
      } catch (error) {
        console.error("Failed to move order", error);
        ignoreUpdateIds.current.delete(order.name_id);
        pendingRemovalIds.current.delete(order.name_id);
        setOrders((prev) => {
          if (prev.some((existing) => existing.name_id === order.name_id)) return prev;
          return [order, ...prev].slice();
        });
        toast.error("Order failed to move", {
          description: `Order ${convertToSpaces(order.name_id)} could not be updated. Try refreshing the page.`,
        });
        return;
      }
      toast.success("Order updated", {
        description: `Order ${convertToSpaces(order.name_id)} has been moved to ${movedStatus}`,
        action: {
          label: "Undo",
          onClick: () => {
            revertStatus(order, movedStatus);
          },
        },
      });
    },
    [revertStatus]
  );
  const debounceTimerRef = useRef<NodeJS.Timeout | null>(null);

const handleNoteChange = useCallback(
  async (order: Order, newNotes: string) => {
    const id = order.name_id;
    const now = Date.now();
    const previousNotes = order.notes;

    const cooldownUntil = noteCooldownUntilRef.current[id] ?? 0;
    const inFlight = noteInFlightRef.current[id] ?? false;

    // Block if still cooling down or already sending one
    if (inFlight || now < cooldownUntil) {
      toast.error("Please wait before updating notes again.", {
        description: "You can only update notes every 10 seconds, please try again shortly",
        duration: 3000,
      });
      // setOpen(true); // your Dialog: "Orders can only be requested every 10 minutes" (adjust text)
      return;
    }

    // Instant UI update
    setOrders((prev) => prev.map((o) => (o.name_id === id ? { ...o, notes: newNotes } : o)));

    // Start cooldown immediately
    noteCooldownUntilRef.current[id] = now + NOTE_COOLDOWN_MS;
    noteInFlightRef.current[id] = true;
    setNoteSavingById((prev) => ({ ...prev, [id]: true }));

    try {
      await updateOrderNotes(order, newNotes);
      toast.success("Notes updated", {
        description: `Notes for ${(order.order_id ?? "")} have been updated.`,
      });
    } catch {
      delete noteCooldownUntilRef.current[id];
      setOrders((prev) => prev.map((o) => (o.name_id === id ? { ...o, notes: previousNotes } : o)));
      toast.error("Note failed");
    } finally {
      noteInFlightRef.current[id] = false;
      setNoteSavingById((prev) => ({ ...prev, [id]: false }));
    }
  },
  [setOrders],
);

  const closeOrderMenu = useCallback(() => {
    setIsRowClicked(false);
    setCurrentRowClicked(null);
    setMenuAnchorEl(null);
  }, []);

const handleReprintCreate = useCallback(async (nameId: string, quantity: number) => {
  await createReprint(nameId, quantity);
  // console.log("Creating reprint for", nameId, "quantity", quantity);
  toast("Reprint created", {
    description: `Created reprint for ${nameId} (Quantity: ${quantity})`,
  });
  closeOrderMenu();
}, [closeOrderMenu]);

  const handleProductionStatusChange = useCallback(
    async (newStatus: ProductionStatus) => {
      if (!currentRowClicked) return;

      const orderToMove = currentRowClicked;
      const currentStatus = orderToMove.production_status ?? orderType;
      if (currentStatus === newStatus) return;

      try {
        await changeOrderProductionStatus(orderToMove, newStatus);
        setOrders((prev) => prev.filter((order) => order.name_id !== orderToMove.name_id));
        closeOrderMenu();
        toast.success(newStatus === "completed" ? "Order completed" : "Production status changed", {
          description: `${convertToSpaces(orderToMove.name_id)} moved from ${currentStatus} to ${newStatus}.`,
        });
      } catch (error) {
        console.error("Failed to change production status", error);
        toast.error("Order failed to update", {
          description: "Try refreshing the page before changing the production status again.",
        });
      }
    },
    [closeOrderMenu, currentRowClicked, orderType],
  );

  const handlePauseOrder = useCallback(async () => {
    if (!currentRowClicked) return;

    const orderToPause = currentRowClicked;
    const isPaused = orderToPause.asignee?.trim().toUpperCase() === "HOLD";
    const nextAssignee = isPaused ? null : "HOLD";
    try {
      if (isPaused) {
        await assignAssigneeToRows([orderToPause.name_id], null);
      } else {
        await pauseOrder(orderToPause.name_id);
      }
      setOrders((prev) =>
        prev.map((order) =>
          order.name_id === orderToPause.name_id ? { ...order, asignee: nextAssignee } : order,
        ),
      );
      setCurrentRowClicked((current) =>
        current?.name_id === orderToPause.name_id ? { ...current, asignee: nextAssignee } : current,
      );
      toast.success(isPaused ? "Order unpaused" : "Order paused", {
        description: `${convertToSpaces(orderToPause.name_id)} is ${isPaused ? "no longer on hold" : "now on hold"}.`,
      });
      closeOrderMenu();
    } catch (error) {
      console.error("Failed to change order hold state", error);
      toast.error(isPaused ? "Order failed to unpause" : "Order failed to pause", {
        description: "Try refreshing the page before changing the order hold state again.",
      });
    }
  }, [closeOrderMenu, currentRowClicked]);

  const handleQuantityColorChange = useCallback(
    async (color: string | null) => {
      if (!currentRowClicked) return;

      const orderToUpdate = currentRowClicked;
      try {
        await assignColorToQuantityRow([orderToUpdate.name_id], color);
        setOrders((prev) =>
          prev.map((order) =>
            order.name_id === orderToUpdate.name_id ? { ...order, quantityColor: color } : order,
          ),
        );
        setCurrentRowClicked((current) =>
          current?.name_id === orderToUpdate.name_id ? { ...current, quantityColor: color } : current,
        );
        toast.success(color ? "Quantity color changed" : "Quantity color removed", {
          description: `${convertToSpaces(orderToUpdate.name_id)} quantity color ${color ? "updated" : "removed"}.`,
        });
        closeOrderMenu();
      } catch (error) {
        console.error("Failed to change quantity color", error);
        toast.error("Quantity color failed to update", {
          description: "Try refreshing the page before changing the quantity color again.",
        });
      }
    },
    [closeOrderMenu, currentRowClicked],
  );

  const handleMenuOptionClick = useCallback(
    async (option: string, quantity?: number) => {
      if (currentRowClicked == null) {
        console.warn("No row clicked, skipping menu option handling.");
        return;
      }
      // if (option == "reprint") {
      //   createReprint(currentRowClicked!.name_id, quantity ?? 1);
      //   // await markOrderAsReprint(currentRowClicked!);
      //   toast("Order marked as reprint", {
      //     description: `Order ${currentRowClicked!.name_id} has been marked as a reprint.`,
      //   });
      //   return;
      // }
      if (option == "revert") {
        const orderToRevert = currentRowClicked!;
        const revertedStatus = handleNewProductionStatus(orderToRevert.production_status, true);
        try {
          await updateOrderStatus(orderToRevert, true);
        } catch (error) {
          console.error("Failed to revert order", error);
          toast.error("Order failed to update", {
            description: "Try refreshing the page before moving it again.",
          });
          return;
        }
        toast(
          "Order reverted",
          {
            description: `Order ${orderToRevert.name_id} has been moved back to ${revertedStatus}`,
            action: {
              label: "Undo",
              onClick: (e) => {
                // e.stopPropagation();
                revertStatus(orderToRevert, revertedStatus);
              },
            },
          }
          // toast({
        );
        closeOrderMenu();
        return;
      }
      if (option == "delete") {
        console.log("Deleting line:", currentRowClicked);
        await removeOrderLine(currentRowClicked!);
        toast("Order line deleted", {
          description: `Deleted line ${currentRowClicked!.name_id}.`,
          action: {
            label: "Undo",
            onClick: () => {},
          },
        });
        closeOrderMenu();
        return;
      }
      if (option == "deleteAll") {
        console.log("Deleting line:", currentRowClicked);
        await removeOrderAll(currentRowClicked?.order_id!);
        toast.warning("Order Deleted", {
          description: `Deleted all items for order ${currentRowClicked!.order_id}.`,
          action: {
            label: "Undo",
            onClick: () => {},
          },
          duration: 3000,
        });
        closeOrderMenu();
        return;
      }
      await new Promise((resolve) => setTimeout(resolve, 1000));
      window.open(`https://stickerbeat.zendesk.com/agent/tickets/${currentRowClicked?.order_id}`, "_blank");
      closeOrderMenu();
    },
    [closeOrderMenu, currentRowClicked, orderType]
  );

  if (headers.length === 0) {
    console.error("Headers are not defined, please add some headers for these buttons here");
    return null;
  }

  // const assignQuantityColor = useCallback(
  // async (hexCode : string) => {
  //   // const current = normalizeAssignee(row.asignee);
  //   // const chosen = normalizeAssignee(userSelected);
  //   // const isAdmin = !current || isAdmin;
  //   if (!isAdmin) {
  //     toast("Cannot assign color", {
  //       description: "You can't assign a color unless you're admin",
  //     });
  //     return;
  //   }
  //   try {
  //     // console.log("Assigning", row.name_id, "from", current, "to", chosen);
  //     const selectedIds = collectSelectedNameIds(dragSelections, orders, isAdmin);
  //     // console.log(selectedIds); // ignore the whole admin for thing
  //     // If there is a selection but it DOES NOT include this row, treat as single assign
  //     // if (selectedIds.length > 0 && !selectedIds.includes(row.name_id)) {
  //     //   pendingDragSelections.current.clear();
  //     //   dragSelections.current.clear();
  //     //   setOrders((prev) =>
  //     //     prev.map((o) => (o.name_id === row.name_id ? { ...o, asignee: chosen } : o))
  //     //   );
  //     //   // setOrders((prev) => prev.map((o) => (o.name_id === row.name_id ? { ...o, asignee: chosen } : o)));
  //     //   // console.log("returning here")
  //     //   // console.log(row.name_id, chosen);
  //     //   bumpSelectionVersion((v) => v + 1);
  //     //   await assignAssigneeToRows([row.name_id], chosen); // <-- chosen is null or a real name
  //     //   toast(`Assigning order to ${chosen ?? "N/A"}`, {
  //     //     description: `1 order changed`,
  //     //     action: {
  //     //       label: "Undo",
  //     //       onClick: () => assignAssigneeToRows([row.name_id], current), // revert to previous normalized value
  //     //     },
  //     //   });
  //     //   return;
  //     // }
  //     // Multi assign
  //     if (selectedIds.length > 0) {
  //       console.log(selectedIds);
  //       await assignColorToQuantityRow(selectedIds, hexCode); // <-- chosen is null or real
  //       // setOrders((prev) => prev.map((o) => (selectedIds.includes(o.name_id) ? { ...o, asignee: chosen } : o)));
  //       // await assignAssigneeToRows(selectedIds, chosen); // <-- chosen is null or real

  //       toast(`Assigning orders `, {
  //         description: `${selectedIds.length} orders changed`,
  //         action: {
  //           label: "Undo",
  //           onClick: () => assignAssigneeToRows(selectedIds, null),
  //         },
  //       });
  //       return;
  //     }
  //     // No selection: single assign
  //     // setOrders((prev) =>
  //     //   prev.map((o) => (o.name_id === row.name_id ? { ...o, asignee: chosen } : o))
  //     // );
  //     // setOrders((prev) => prev.map((o) => (o.name_id === row.name_id ? { ...o, asignee: chosen } : o)));
  //     // // console.log(row.name_id, chosen);
  //     // bumpSelectionVersion((v) => v + 1);
  //     // await assignAssigneeToRows([row.name_id], chosen);
  //     // toast(`Assigning order to ${chosen ?? "N/A"}`, {
  //     //   description: `1 order changed`,
  //     //   action: {
  //     //     label: "Undo",
  //     //     onClick: () => assignAssigneeToRows([row.name_id], null),
  //     //   },
  //     // });
  //   } catch (err) {
  //     console.error("assign failed", err);
  //   }
  // },
  // [userSelected, isAdmin, orders, setOrders]
  // );

  const handleAsigneeClick = useCallback(
    async (row: Order, selectedUser: string = userSelected) => {
      const current = normalizeAssignee(row.asignee);
      const chosen = normalizeAssignee(selectedUser);
      const canOverride = !current || isAdmin;
      if (!canOverride) {
        toast("Cannot assign", {
          description: "This order is already assigned. Only admins can reassign.",
        });
        return;
      }
      try {
        // console.log("Assigning", row.name_id, "from", current, "to", chosen);
        const selectedIds = collectSelectedNameIds(dragSelections, orders); // ignore the whole admin thing for now

        if (!isAdmin) {
          selectedIds.filter((id) => {
            const o = orders.find((ord) => ord.name_id === id);
            return o?.asignee == null || o?.asignee == "";
          });
        }

        // todo filter out the ones that already have an assignee
        // console.log(selectedIds); // ignore the whole admin for thing
        // If there is a selection but it DOES NOT include this row, treat as single assign
        if (selectedIds.length > 0 && !selectedIds.includes(row.name_id)) {
          pendingDragSelections.current.clear();
          dragSelections.current.clear();
          setOrders((prev) => prev.map((o) => (o.name_id === row.name_id ? { ...o, asignee: chosen } : o)));
          // setOrders((prev) => prev.map((o) => (o.name_id === row.name_id ? { ...o, asignee: chosen } : o)));
          // console.log("returning here")
          // console.log(row.name_id, chosen);
          bumpSelectionVersion((v) => v + 1);
          await assignAssigneeToRows([row.name_id], chosen); // <-- chosen is null or a real name
          toast(`Assigning order to ${chosen ?? "N/A"}`, {
            description: `1 order changed`,
            action: {
              label: "Undo",
              onClick: () => assignAssigneeToRows([row.name_id], current), // revert to previous normalized value
            },
          });
          return;
        }
        // Multi assign
        if (selectedIds.length > 0) {
          setOrders((prev) => prev.map((o) => (selectedIds.includes(o.name_id) ? { ...o, asignee: chosen } : o)));
          await assignAssigneeToRows(selectedIds, chosen); // <-- chosen is null or real
          toast(`Assigning orders to ${chosen ?? "N/A"}`, {
            description: `${selectedIds.length} orders changed`,
            action: {
              label: "Undo",
              onClick: () => assignAssigneeToRows(selectedIds, null),
            },
          });
          return;
        }
        // No selection: single assign
        // setOrders((prev) =>
        //   prev.map((o) => (o.name_id === row.name_id ? { ...o, asignee: chosen } : o))
        // );
        setOrders((prev) => prev.map((o) => (o.name_id === row.name_id ? { ...o, asignee: chosen } : o)));
        // console.log(row.name_id, chosen);
        bumpSelectionVersion((v) => v + 1);
        await assignAssigneeToRows([row.name_id], chosen);
        toast(`Assigning order to ${chosen ?? "N/A"}`, {
          description: `1 order changed`,
          action: {
            label: "Undo",
            onClick: () => assignAssigneeToRows([row.name_id], null),
          },
        });
      } catch (err) {
        console.error("assign failed", err);
      }
    },
    [userSelected, isAdmin, orders, setOrders]
  );

  const handleRowClick = useCallback(
    (rowEl: HTMLTableRowElement, row: Order | null, copiedText: boolean) => {
      if (!row) {
        console.warn("Row is null, skipping click handling.");
        return;
      }
      setMenuAnchorEl(rowEl);
      setIsRowHovered(false);
      if (rowEl) {
        const rect = rowEl.getBoundingClientRect();
        setMenuPos({ x: rect.right, y: rect.bottom });
        // console.log("setting the menu pos", rect.right, rect.bottom);
      }
      const safeName = convertToSpaces(row.name_id);
      if (copiedText) {
        toast("Copied to clipboard", {
          description: `Copied ${safeName} to clipboard.`,
        });
      }

      if (!isRowClicked) {
        setIsRowClicked(true);
      }
      setCurrentRowClicked(row);
    },
    [isRowClicked, toast, setMenuPos, setIsRowClicked, setCurrentRowClicked, setIsRowHovered]
  );

  const allKeys = hasUnassignedOrders ? [...(orderKeys[orderType] || []), "unassigned"] : orderKeys[orderType] || [];
  const textColor = getTextColor(selectedCategory);
  const activeDisplayWarning = orderZeroBannerMessage || displayWarning;
  const isRealtimeDisconnected = socketState === "ERROR";
  const realtimeIndicatorColor = isRealtimeDisconnected ? "#dc2626" : socketState === "OPEN" ? "#76C043" : "#d97706";
  const realtimeStatusText = isRealtimeDisconnected ? "DISCONNECTED" : socketState === "OPEN" ? "ACTIVE" : socketState === "RECONNECTING" ? "RECONNECTING" : "CONNECTING";
  const warnIfRealtimeDisconnected = useCallback(() => {
    if (!isRealtimeDisconnected && socketState !== "RECONNECTING") return;

    toast.warning(isRealtimeDisconnected ? REALTIME_DISCONNECTED_WARNING : "Realtime is reconnecting. Live updates may be delayed.", {
      id: REALTIME_DISCONNECTED_TOAST_ID,
    });
  }, [isRealtimeDisconnected, socketState]);
  // console.log(dragSelections);
  return (
    <>
      {activeDisplayWarning !== "" && (
        <div className="fixed top-2 left-2 right-2 z-50">
          <div className="bg-red-900 text-white font-bold p-2 rounded">{activeDisplayWarning}</div>
        </div>
      )}
      <div className="relative" ref={containerRef}>
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <h1 className={`min-w-0 scroll-m-20 break-words text-2xl font-extrabold tracking-tight sm:text-4xl lg:text-5xl ${textColor}`}>
            {"To " + orderType.charAt(0).toUpperCase() + orderType.slice(1)} -{" "}
            {selectedCategory.toLowerCase() === "uvink" ? "UV Ink" : selectedCategory.charAt(0).toUpperCase() + selectedCategory.slice(1)}
          </h1>
          <div className="ml-auto flex items-center gap-2">
            <Dialog open={open} onOpenChange={setOpen}>
              <DialogContent className="max-h-[90dvh] overflow-y-auto">
                <DialogHeader>
                  <DialogTitle>Shortcuts</DialogTitle>
                  <DialogDescription className="text-base leading-7">
                    <ul className="list-disc list-inside space-y-1 text-base">
                      <li>[SHIFT] + [F] = Search for Orders</li>
                      <li>Hold [SHIFT] while clicking or dragging = Multi select Rows</li>
                      <li>[⌘ / Ctrl] + [C] = Copy File Name + Quantity for Print</li>
                      <li>Double Click = Quickly copy file name</li>
                    </ul>
                  </DialogDescription>
                  <DialogDescription className="text-sm">
                    <ul className="list-disc list-inside">
                      <li>
                        <span className="inline-block w-2 h-2 rounded-full mr-2 bg-gray-302"></span>
                        Monday
                      </li>
                      <li>
                        <span className="inline-block w-2 h-2 rounded-full mr-2 bg-gray-305"></span>
                        Tuesday
                      </li>
                      <li>
                        <span className="inline-block w-2 h-2 rounded-full mr-2 bg-gray-303"></span>
                        Wednesday
                      </li>
                      <li>
                        <span className="inline-block w-2 h-2 rounded-full mr-2 bg-gray-302"></span>
                        Thursday
                      </li>
                      <li>
                        <span className="inline-block w-2 h-2 rounded-full mr-2 bg-gray-301"></span>
                        Friday
                      </li>
                    </ul>
                  </DialogDescription>
                </DialogHeader>
              </DialogContent>
            </Dialog>
            <div className="max-w-xs">
              <ViewersDropdown
                activeViewers={activeViewers}
                idleViewers={idleViewers}
                totalRecentViewers={totalRecentViewers}
                profilesById={profilesById}
              />
            </div>
            {/* <Button
              onClick={async () => {
                if (refreshed) return;
                setRefreshed(true);
                await refreshOrders();
                await new Promise((resolve) => setTimeout(resolve, 3000)); // 3-second cooldown
                setRefreshed(false);
              }}
              disabled={refreshed}
              className="flex items-center gap-2"
            >
              {refreshed ? (
                <div className="animate-spin rounded-full h-5 w-5 border-t-2 border-b-2 border-gray-200" />
              ) : (
                <RefreshCcw className="w-5 h-5" />
              )}
              Force Refresh
            </Button> */}
            <Button size="icon" aria-label="Queue shortcuts" onClick={() => setOpen(true)}>
              <Info />
            </Button>
          </div>
        </div>
        <Separator className="w-full mb-3" />
        {/* <div style={{ height: 30, display: "flex", alignItems: "center", marginBottom: 24 }}>
          <Button disabled={!isShiftDown} className="rounded-sm px-2 py-2 bg-gray-200 text-gray-700 cursor-default">
            HOLD SHIFT TO MULTI SELECT ROWS
          </Button>
        </div> */}
        <div className="mb-3 flex items-center gap-2 sm:mb-5">
          <span className="relative h-4 w-4 shrink-0">
            <span className="absolute inset-0 rounded-full" style={{ backgroundColor: realtimeIndicatorColor }} />
            <span
              className="active-pulse-ring absolute inset-0 rounded-full border-2"
              style={{ borderColor: realtimeIndicatorColor }}
            />
          </span>
          <span className="text-sm font-medium text-zinc-700">REALTIME STATUS: {realtimeStatusText}</span>
        </div>
        <div style={{ display: "flex", justifyContent: "flex-end" }}>
          {selectedCategory.toLowerCase() === "special" && (
            <OrderInputter onSubmit={handleNewOrderSubmit}></OrderInputter>
            // <OrderInputter tableHeaders={headers} onSubmit={createNewOrder}></OrderInputter>
          )}
        </div>

        <Fragment>
          {allKeys.map((key) => {
            // console.log("this is the key", key);
            const group = grouped[key] || [];
            // console.log(group);
            const keySplit = key.split("-");
            var headerColor = "";
            if (keySplit.includes("metallic") && keySplit.includes("ink")) {
              headerColor = metallicInkHeaderColor;
            }
            if (keySplit.length > 1 && (keySplit.includes("gloss") || keySplit.includes("matte"))) {
              // console.log("this has the matte or gloss thing here");
              const laminationType = keySplit[keySplit.length - 2];
              headerColor = laminationHeaderColors[laminationType as keyof typeof laminationHeaderColors];
            }
            // console.log("this is the header color", headerColor);
            return (
              <Fragment key={key}>
                {selectedCategory.toLowerCase() === key.split("-")[0] && (
                  <>
                    <h2 className={`font-bold text-lg ${headerColor}`}>{convertKeyToTitle(key)}</h2>
                    <Table className="order-table mb-5 lg:min-w-[68rem]">
                      <OrderTableHeader tableHeaders={headers} ignoreIndex={false} ignoreAssignee={false} />
                      <OrderTableBody
                        data={group}
                        productionStatus={orderType}
                        onOrderClick={handleCheckboxClick}
                        onNotesChange={handleNoteChange}
                        noteSavingById={noteSavingById}
                        setIsRowHovered={setIsRowHovered}
                        setMousePos={setMousePos}
                        setRowHistory={setRowHistory}
                        setScrollAreaName={setScrollAreaName}
                        onRowClick={handleRowClick}
                        selectedNameId={currentRowClicked?.name_id || null}
                        multiSelectedRows={multiSelectedRows}
                        setMultiSelectedRows={setMultiSelectedRows} // Inactive for now
                        hashValue={hashValue}
                        handleDoubleClick={handleDoubleClick}
                        dragSelections={dragSelections}
                        getRowRef={(name_id: string) => (el: HTMLTableRowElement | null) => {
                          rowRefs.current[name_id] = el;
                        }}
                        onAsigneeClick={handleAsigneeClick}
                        userColors={userRows}
                        orderViewerNamesByNameId={orderViewerNamesByNameId}
                        isShiftDown={isShiftDown}
                        onRealtimeDisconnectedCheckboxClick={warnIfRealtimeDisconnected}
                        showMaterialBackground={["sheets", "special", "roll", "rush", "clear"].includes(
                          selectedCategory.toLowerCase(),
                        )}
                        showSplitColumn={selectedCategory.toLowerCase() === "roll"}
                      />
                    </Table>
                  </>
                )}
              </Fragment>
            );
          })}
        </Fragment>
        {/* Pass both categories and onCategoryClick to ButtonOrganizer */}

        {/* Render circle if position is found comming soon not yet integrated*/}
        {circlePos && (
          <div
            style={{
              position: "absolute",
              top: circlePos.top + circlePos.height / 2,
              right: circlePos.right - 40, // 40px gap from the table's right edge
              transform: "translateY(-50%)",
              width: `${circlePos.height}px`,
              height: `${circlePos.height}px`,
              background: "red",
              borderRadius: "50%",
              zIndex: 100,
            }}
          />
        )}

        <ButtonOrganizer
          categories={displayCategories}
          counts={categoryCounts}
          onCategoryClick={handleCategoryClick}
          categoryViewing={selectedCategory}
          dragSelections={dragSelections} // maybe change this to something else
          isAdmin={isAdmin}
          userRows={userRows}
          currentUserSelected={userSelected}
          setCurrentUser={setUserSelected}
          copyPrintData={copyPrintData}
          selectionVersion={selectionVersion}
          showQuantityColorShortcuts={orderType === "print"}
          onQuantityColorSelect={handleSelectedQuantityColor}
        />

        {isRowHovered && !isRowClicked && (
          <div
            style={{
              position: "fixed",
              top: mousePos.y + 10,
              left: `min(${mousePos.x + 10}px, calc(100vw - 15.5rem))`,
              pointerEvents: "none",
            }}
          >
            <HoverInformation historySteps={rowHistory ?? undefined} scrollName={scrollAreaName} />
          </div>
        )}
      </div>
      {/* <DropdownAsignee/> */}
      {isRowClicked && (
        <OrderViewer
          key={`${currentRowClicked?.name_id}-${menuPos.x}-${menuPos.y}`}
          currentRow={currentRowClicked}
          anchorEl={menuAnchorEl}
          status={orderType}
          role={userRole}
          onRevertStatus={() => handleMenuOptionClick("revert")}
          onViewZendesk={() => handleMenuOptionClick("view")}
          onDeleteLine={() => handleMenuOptionClick("delete")}
          onDeleteAll={() => handleMenuOptionClick("deleteAll")}
          onCreateReprint={(nameId, quantity) => handleReprintCreate(nameId, quantity)}
          onCopyPrintData={async () => {
            if (menuAnchorEl) await copyPrintData(menuAnchorEl as HTMLTableRowElement);
            closeOrderMenu();
          }}
          onAssigneeChange={async (user) => {
            setUserSelected(user);
            if (currentRowClicked) await handleAsigneeClick(currentRowClicked, user);
            closeOrderMenu();
          }}
          currentUserSelected={userSelected}
          userRows={userRows}
          onProductionStatusChange={(newStatus) => void handleProductionStatusChange(newStatus)}
          onPauseOrder={() => void handlePauseOrder()}
          onQuantityColorChange={(color) => void handleQuantityColorChange(color)}
        />
      )}
      <Toaster theme={"dark"} richColors={true} />
      <style jsx>{`
        .active-pulse-ring {
          animation: activePulse 3s ease-out infinite;
        }

        @keyframes activePulse {
          0% {
            transform: scale(1);
            opacity: 0.8;
          }
          30% {
            transform: scale(2);
            opacity: 0;
          }
          100% {
            transform: scale(2);
            opacity: 0;
          }
        }
      `}</style>
    </>
  );
}
