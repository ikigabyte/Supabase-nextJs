import React, { useEffect, useRef } from "react";
import { useState } from "react";
import { TableBody, TableRow, TableCell } from "@/components/ui/table";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Order } from "@/types/custom";
import {
  capitalizeFirstLetter,
  formatDisplayQuantity,
  formatDisplayShape,
  parseTileQuantityAndSize,
  truncate,
} from "@/utils/stringfunctions";
import { Separator } from "./ui/separator";
import { convertToSpaces } from "@/lib/utils";
import { Textarea } from "./ui/textarea";
import { Button } from "@/components/ui/button";
import { getCorrectUserColor } from "@/lib/utils";
import { Tooltip, TooltipContent, TooltipTrigger, TooltipProvider } from "@/components/ui/tooltip";
import { Eye, TriangleAlert } from "lucide-react";
import { getInkBackgroundColor, getMaterialBackgroundColor } from "@/utils/colorMap";

// import {
//   DropdownMenu,
//   DropdownMenuContent,
//   DropdownMenuGroup,
//   DropdownMenuItem,
//   DropdownMenuLabel,
//   DropdownMenuPortal,
//   DropdownMenuSeparator,
//   DropdownMenuShortcut,
//   DropdownMenuSub,
//   DropdownMenuSubContent,
//   DropdownMenuSubTrigger,
//   DropdownMenuTrigger,
// } from "@/components/ui/dropdown-menu"
// import { DropdownAsignee } from "./dropdown";

// A controlled input that only commits on Enter

// const allowedColors = [
//   "bg-red-100",
//   "bg-teal-100",
//   "bg-green-100",
//   "bg-blue-100",
//   "bg-yellow-100",
//   "bg-black-100"
// ];

const convertColorStringToValue = (colorString: string | null): string => {
  // console.log(colorString)
  if (!colorString || colorString == null) return ""; // Default color if no color is provided
  // Convert color string to a value, e.g., "red-100" to "red"
  switch (colorString.toLowerCase()) {
    case "red":
      return "bg-red-101";
    case "teal":
      return "bg-teal-101";
    case "green":
      return "bg-green-101";
    case "blue":
      return "bg-orange-101";
    case "orange":
      return "bg-orange-101";
    case "yellow":
      return "bg-yellow-101";
    default:
      return "bg-green-101"; // Default color if no match
  }
};

// const convertToRandomColor = (colorString: string | null): string => {
//   if (!colorString) return allowedColors[0]; // Default to first color
//   const color = colorString.toLowerCase();
//   switch (color) {
//     case "red":
//       return "bg-red-100";
//     case "teal":
//       return "bg-teal-100";
//     case "green":
//       return "bg-green-100";
//     case "blue":
//       return "bg-blue-100";
//     case "yellow":
//       return "bg-yellow-100";
//     default:
//       // Pick a random allowed color if not matched
//       return allowedColors[Math.floor(Math.random() * allowedColors.length)];
//   }
// };

const convertToDayOfTheWeek = (dateString: string | null) => {
  if (!dateString) return null;
  // Parse as local date
  const [year, month, day] = dateString.split("-").map(Number);
  const date = new Date(year, month - 1, day); // monthIndex is 0-based
  const dayNumber = date.getDay();
  if (dayNumber === 0) {
    // console.log(dateString);
    // console.log("Sunday detected, returning 0");
    return 0;
  }
  return dayNumber;
};

function boldUntilDash(text: string) {
  const dashIndex = text.indexOf("-");
  // console.log("Dash index:", dashIndex);
  if (dashIndex === -1) {
    return text;
  }
  return (
    <>
      <b>{text.slice(0, dashIndex)}</b>
      {text.slice(dashIndex)}
    </>
  );
}

const splitCoresValue = (cores: string | null) => {
  const value = (cores ?? "").trim();
  const splitIndex = value.indexOf("_");

  if (splitIndex === -1) {
    return { cores: value, split: "AUTO" };
  }

  const splitValue = value.slice(splitIndex + 1).trim();
  const splitParts = splitValue.match(/^(\d+)\s*-\s*(\d+)$/);

  return {
    cores: value.slice(0, splitIndex).trim(),
    split: splitParts ? `${splitParts[1]} of ${splitParts[2]}` : splitValue || "AUTO",
  };
};

const ignoredSections: { [key: string]: string[] } = {
  white: ["print method"],
  holographic: ["print method"],
  mag20pt: ["print method"],
};
const subtractBusinessDays = (date: Date, days: number): Date => {
  let result = new Date(date);
  let count = 0;
  while (count < days) {
    result.setDate(result.getDate() - 1);
    // 0 = Sunday, 6 = Saturday
    if (result.getDay() !== 0 && result.getDay() !== 6) {
      count++;
    }
  }
  return result;
};

const convertToOrderTypeDate = (date: string | null, orderType: string | undefined): string => {
  if (!date) return "-";
  if (!orderType) return "-"; // If no order type, return original date
  const [year, month, day] = date.split("-").map(Number);
  if (!year || !month || !day) return date;

  let businessDays = 0;
  switch (orderType) {
    case "print":
      businessDays = 2;
      break;
    case "cut":
      businessDays = 1;
      break;
    case "prepack":
      businessDays = 0;
      break;
    case "pack":
      businessDays = 0;
      break;
    default:
      return date;
  }

  const originalDate = new Date(year, month - 1, day);
  // if (isRush && orderType === "print") {
  //   return date; // If it's a rush order, return the original date
  // }
  const newDate = subtractBusinessDays(originalDate, businessDays);

  // Format as YYYY-MM-DD
  const formatted = [
    newDate.getFullYear(),
    String(newDate.getMonth() + 1).padStart(2, "0"),
    String(newDate.getDate()).padStart(2, "0"),
  ].join("-");
  return formatted;
};

const normalizeAssignee = (v: string | null | undefined) => {
  const s = (v ?? "").trim();
  if (!s) return null;
  if (s.toLowerCase() === "n/a") return null;
  return s;
};

const isSectionIgnored = (material: string | null, section: string): boolean => {
  if (!material || material == null) return false;
  const lowerCaseMaterial = material.toLowerCase();
  return ignoredSections[lowerCaseMaterial]?.includes(section) || false;
};

const convertColorToUsableValue = (color: string | null): string => {
  if (!color || color == null) return "bg-red-100"; // Default color
  const lowerCaseColor = color.toLowerCase();
  switch (lowerCaseColor) {
    case "red":
      return "bg-orange-100";
    case "teal":
      return "bg-teal-100";
    case "green":
      return "bg-green-100";
  }
  return "bg-red-100"; // Default color if no match
};

const dayOfTheWeekColor: { [key: number]: string } = {
  1: "bg-gray-301", // Monday
  2: "bg-gray-302", // Tuesday // change this to friday
  3: "bg-gray-303", // Wednesday
  4: "bg-gray-304", // Thursday
  5: "bg-gray-305", // Friday
};

const convertDateToActualDay = (dateString: string | null) => {
  if (!dateString) return dateString;
  const parts = dateString.split("-");
  const [year, month, day] = parts.map(Number);
  // if (parts.length !== 3) console.log("testing here") return dateString; // Ensure the format is correct
  const date = new Date(year, month - 1, day); // month is 0-based
  if (isNaN(date.getTime())) return "-"; // Invalid date
  const days = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  return days[date.getDay()];
};

type ProductionDateStatus = "normal" | "warning" | "important";

const getProductionDateStatus = (
  convertedOrderTypeDate: string,
  orderType: string | undefined
): ProductionDateStatus => {
  if (orderType === "ship") return "normal";

  const today = new Date();
  const [year, month, day] = convertedOrderTypeDate.split("-").map(Number);
  const dueDate = new Date(year, month - 1, day);
  if (isNaN(dueDate.getTime())) return "normal";

  // Remove time part for comparison
  today.setHours(0, 0, 0, 0);
  dueDate.setHours(0, 0, 0, 0);

  if (dueDate < today) return "important";
  if (orderType === "print" && dueDate.getTime() === today.getTime()) return "warning";
  return "normal";
};

const getProductionDateClassName = (status: ProductionDateStatus): string => {
  if (status === "important") return "text-red-500";
  if (status === "warning") return "text-yellow-600";
  return "text-black";
};

// * Uncomment this one, the other one is just for testijng
const convertDateToReadableDate = (dateString: string | null): string => {
  if (!dateString) return "-";
  // Expecting format "YYYY-MM-DD"
  const parts = dateString.split("-");
  if (parts.length !== 3) return dateString;
  const [_, month, day] = parts;
  return `${month}-${day}`;
};

// * this is just for testing
// const convertDateToReadableDate = (dateString: string | null): string => {
//   if (!dateString) return "-";
//   const parts = dateString.split("-");
//   if (parts.length !== 3) return dateString;
//   const [year, month, day] = parts.map(Number);
//   const date = new Date(year, month - 1, day); // month is 0-based
//   if (isNaN(date.getTime())) return "-"; // Invalid date
//   const days = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
//   return days[date.getDay()];
// };

function NoteInput({ note, onCommit, isSaving }: { note: string; onCommit: (value: string) => void; isSaving: boolean }) {
  const [value, setValue] = useState(note);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  // Prevent duplicate commits across Enter + blur
  const lastCommittedRef = useRef<string>(note);
  const commitLockRef = useRef(false);

  useEffect(() => {
    if (isSaving || document.activeElement !== inputRef.current) {
      setValue(note);
      lastCommittedRef.current = note;
    }
  }, [isSaving, note]);

  const handleInput = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    setValue(e.target.value);
    if (inputRef.current) {
      inputRef.current.style.height = "auto";
      inputRef.current.style.height = inputRef.current.scrollHeight + "px";
    }
  };

  useEffect(() => {
    if (inputRef.current) {
      inputRef.current.style.height = "auto";
      inputRef.current.style.height = inputRef.current.scrollHeight + "px";
    }
  }, [value]);

  const commitOnce = (next: string) => {
    if (commitLockRef.current) return;

    const trimmed = next; // optionally: next.trimEnd()
    if (trimmed === lastCommittedRef.current) return;

    commitLockRef.current = true;
    lastCommittedRef.current = trimmed;

    onCommit(trimmed);

    // unlock next tick so blur+enter in same frame cannot double fire
    queueMicrotask(() => {
      commitLockRef.current = false;
    });
  };

  return (
    <Textarea
      ref={inputRef}
      aria-label="Order notes"
      className="overflow-y-auto resize-none break-normal bg-transparent border-0 focus:bg-gray-200 text-[11px] max-lg:rounded max-lg:bg-white/60 max-lg:text-base"
      value={value}
      disabled={isSaving}
      rows={1}
      onInput={handleInput}
      onChange={handleInput}
      onBlur={() => commitOnce(value)}
      onKeyDown={(e) => {
        if (e.key === "Enter" && !e.shiftKey) {
          e.preventDefault();
          commitOnce(value);
          // optional: keep focus so blur never happens
          // inputRef.current?.focus();
        }
      }}
    />
  );
}
type dragSel = {
  startRow: number;
  endRow: number;
  extras?: Set<number>; // non-contiguous added rows
};
export function OrderTableBody({
  data,
  productionStatus,
  onOrderClick,
  onNotesChange,
  noteSavingById,
  setIsRowHovered,
  setMousePos,
  setRowHistory,
  setScrollAreaName,
  onRowClick,
  selectedNameId,
  showMaterialBackground = false,
  multiSelectedRows = new Map<string, string | null>(),
  setMultiSelectedRows,
  hashValue,
  handleDoubleClick,
  dragSelections = useRef<Map<HTMLTableElement, dragSel>>(new Map()),
  getRowRef,
  onAsigneeClick,
  userColors,
  orderViewerNamesByNameId = new Map<string, string[]>(),
  isShiftDown,
  onRealtimeDisconnectedCheckboxClick,
  showSplitColumn = false,
}: {
  data: Array<Order>;
  productionStatus?: string; // Optional prop to filter by production status
  onOrderClick: (order: Order) => void;
  onNotesChange: (order: Order, newNotes: string) => void;
  noteSavingById: Record<string, boolean>;
  setIsRowHovered: (hovered: boolean) => void;
  setMousePos: (pos: { x: number; y: number }) => void;
  setRowHistory: (history: string[]) => void;
  setScrollAreaName: (name: string) => void;
  onRowClick: (rowEl: HTMLTableRowElement, row: Order | null, copiedText: boolean) => void;
  selectedNameId: string | null;
  showMaterialBackground?: boolean;
  multiSelectedRows?: Map<string, string | null>;
  setMultiSelectedRows: React.Dispatch<React.SetStateAction<Map<string, string | null>>>;
  hashValue?: string | null; // Optional prop to track hash value
  handleDoubleClick: (fileName: string) => void;
  dragSelections?: React.MutableRefObject<Map<HTMLTableElement, dragSel>>;
  getRowRef?: (name_id: string) => (el: HTMLTableRowElement | null) => void;
  onAsigneeClick: (row: Order) => void;
  userColors: Map<string, { color: string; position: string | null; initials?: string | null }>;
  orderViewerNamesByNameId?: Map<string, string[]>;
  isShiftDown: boolean;
  onRealtimeDisconnectedCheckboxClick?: () => void;
  showSplitColumn?: boolean;
}) {
  const completionLabel = productionStatus === "cut" ? "Cut" : productionStatus === "ship" ? "Shipped" : `${productionStatus}ed`;
  const showIhdDateColumn =
    productionStatus === "cut" || productionStatus === "prepack" || productionStatus === "pack";
  // Example usage for setting userRows from data:
  // const simplifiedRows = (data ?? []).map((row) => ({
  //   email: row.identifier,
  //   color: row.color,
  // }));
  // console.log("Users with colors:", simplifiedRows);
  // setUserRows(simplifiedRows);
  // Ensure multiSelectedRows is never nullish
  if (!multiSelectedRows) {
    console.warn("multiSelectedRows was null or undefined, defaulting to empty Map");
    multiSelectedRows = new Map<string, string | null>();
  }
  // track which rows are checked by name_id
  const [checkedRows, setCheckedRows] = useState<Set<string>>(new Set());
  const lastHoveredKeyRef = useRef<string | null>(null);
  const tableRef = useRef<HTMLTableSectionElement>(null);
  const clickTimeout = useRef<NodeJS.Timeout | null>(null);
  const lastClickTime = useRef<number>(0);
  const [tableCellHovered, setTableCellHovered] = useState<HTMLTableCellElement | null>(null);
  // Handling the dragging here

  // useEffect(() => {
  //   const handleClickOutside = (e: MouseEvent) => {
  //     const target = e.target as HTMLElement;
  //     console.log("Target" , target);
  //     // If click is outside the table and not on the context menu, clear selection
  //     if (
  //       tableRef.current &&
  //       !tableRef.current.contains(target) &&
  //       !target.closest('.context-menu')
  //     ) {
  //       onRowClick(e, null);
  //     }
  //   };
  //   document.addEventListener('click', handleClickOutside);
  //   return () => document.removeEventListener('click', handleClickOutside);
  // }, []);

  // console.log(hoveredCells?.current ? Array.from(hoveredCells.current) : "No hovered cells");
  const handleShiftClickRows = (selectedRows: Array<Order>) => {
    selectedRows.forEach((row) => {
      // console.log(row.quantity);
    });
  };
  // console.log("user colors" , userColors);
  const handleMouseEnter = (
    event: React.MouseEvent<HTMLElement>,
    row: Order,
    type: string,
    viewerNames?: string[]
  ) => {
    const hoverKey = `${row.name_id}:${type}`;
    if (lastHoveredKeyRef.current !== hoverKey) {
      const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
      setMousePos({ x: rect.right, y: rect.bottom });
      if (type === "history") {
        const historyArray = Array.isArray(row.history) ? (row.history as string[]) : [];
        setRowHistory(historyArray);
        setScrollAreaName("History");
        lastHoveredKeyRef.current = hoverKey;
      } else if (type === "quantity") {
        const parsedTile = parseTileQuantityAndSize(row.quantity);
        if (!parsedTile) return;

        const { quantity: quantityPart, size: sizePart } = parsedTile;
        const multiplication = quantityPart * sizePart;
        // const multiplicationFinal = Math.round(multiplication * 100) / 100;
        const multiplicationInFeet = (multiplication / 12);
        const combinedString = `${quantityPart} x ${sizePart}" H = ${multiplication.toFixed(2)}" or ${multiplicationInFeet.toFixed(2)}" ft`;
        setRowHistory([combinedString]);
        setScrollAreaName("Tile Size");
        lastHoveredKeyRef.current = hoverKey;
      } else if (type === "current_viewers") {
        if (!viewerNames || viewerNames.length === 0) {
          return;
        }
        setRowHistory([viewerNames.join(", ")]);
        setScrollAreaName("Current Viewers");
        lastHoveredKeyRef.current = hoverKey;
      } else if (type === "production_warning-important") {
        setScrollAreaName("Production Warning");
        setRowHistory(["Based on the production cycle this order is overdue."]);
        lastHoveredKeyRef.current = hoverKey;
      }
      else if (type === "production_warning-warning") {
        setScrollAreaName("Production Warning");
        setRowHistory(["Based on the production cycle this order is approaching its due date."]);
        lastHoveredKeyRef.current = hoverKey;
      }
      
      setIsRowHovered(true);
    } else {
      // If the same row is hovered again, reset the state
      setIsRowHovered(false);
      lastHoveredKeyRef.current = null;
    }
  };

  const handleMouseLeave = () => {
    setIsRowHovered(false);
    lastHoveredKeyRef.current = null;
  };
  // console.log("production status in body", productionStatus);
  // console.log("the notes have changed here")
  // const handleMouseMove = (event: React.MouseEvent<HTMLTableRowElement>) => {
  // };

  // Track previous row's order_id to detect changes
  let prevOrderId: string | number | null = null;
  let differentOrderId: boolean | null = null;

  const cellRefs = useRef<Array<Array<HTMLTableCellElement | null>>>([]);

  const tableEl = tableRef.current?.closest("table") as HTMLTableElement | null;
  const dragSelection = dragSelections?.current && tableEl ? dragSelections.current.get(tableEl) : null;
  return (
    <TableBody
      ref={tableRef}
      className="py-5"
      onMouseDownCapture={(e) => {
        if (e.shiftKey) {
          // stop native selection from starting
          e.preventDefault();
        }
      }}
    >
      {data.map((row, i) => {
        const isChecked = checkedRows.has(row.name_id);
        const currentDay = convertToDayOfTheWeek(row.due_date);
        // console.log(currentDay); // If this has n
        const safeName = convertToSpaces(row.name_id);
        const currentViewerNames = orderViewerNamesByNameId.get(row.name_id) ?? [];
        const showViewerEye = currentViewerNames.length > 0;
        const isSelected = row.name_id === selectedNameId;
        const inRange =
          !!dragSelection &&
          Math.min(dragSelection.startRow, dragSelection.endRow) <= i &&
          i <= Math.max(dragSelection.startRow, dragSelection.endRow);
        const inExtras = !!dragSelection?.extras?.has(i);
        const isHighlighted = inRange || inExtras;
        differentOrderId = prevOrderId !== row.order_id;
        if (i === 0 && data.length > 1) {
          const nextOrder = data[i + 1];
          if (row.order_id !== nextOrder.order_id) {
            differentOrderId = true;
          }
        }
        const prev = data[i - 1];
        const showSeparator = i > 0 && row.order_id !== prev.order_id && row.production_status !== "print";
        const convertedProductionDate = convertToOrderTypeDate(row.due_date, productionStatus);
        const assignee = normalizeAssignee(row.asignee);
        const isPaused = assignee?.toUpperCase() === "HOLD";
        const { cores: coresDisplay, split: splitDisplay } = splitCoresValue(row.ink);
        // Try to find initials for the assignee from userColors map
        let assigneeInitials: string | null = null;
        if (assignee && assignee.toLowerCase() !== "n/a") {
          // console.log(userColors.get(assignee)?.initials);
          // Try to use initials from userColors if available, else fallback to first 2 letters
          if (userColors.has(assignee)) {
            const user = userColors.get(assignee);
            assigneeInitials = user?.initials
              ? user.initials.toUpperCase()
              : assignee.length >= 2
              ? assignee.slice(0, 2).toUpperCase()
              : assignee[0].toUpperCase();
          } else {
            assigneeInitials = assignee.length >= 2 ? assignee.slice(0, 2).toUpperCase() : assignee[0].toUpperCase();
          }
        }
        // Example: assigneeInitials will be "kr" if found, otherwise null
        const productionDateStatus = getProductionDateStatus(convertedProductionDate, productionStatus);
        const hasProductionWarning = productionDateStatus !== "normal";
        const getDayOfDate = convertDateToActualDay(row.due_date);
        return (
          <React.Fragment key={row.name_id}>
            {showSeparator && (
              <TableRow key={`sep-${row.name_id}`} className="h-full" datatype="seperator">
                <TableCell colSpan={5} className="h-4 bg-transparent" />
              </TableRow>
            )}
            <TableRow
              ref={getRowRef ? getRowRef(row.name_id) : undefined}
              datatype="data"
              key={row.name_id}
              name-id={row.name_id}
              className={`
              order-card [&>td]:py-1 align-top max-h-[14px] text-xs whitespace-nowrap break-all border-y-2 border-white
              ${currentDay ? dayOfTheWeekColor[currentDay] : "bg-white-100"} 
                ${isPaused ? "text-gray-500" : ""}
                ${isHighlighted ? "bg-blue-100 hover:bg-blue-100" : ""}`}
              onClick={(e) => {
                // Toggle multi-selection on left click, storing name_id and quantity
                // setMultiSelectedRows((prev) => {
                //   const next = new Map(prev);
                //   if (next.has(row.name_id)) {
                //     next.delete(row.name_id);
                //   } else {
                //     next.set(row.name_id, row.quantity);
                //   }
                //   return next;
                // });
                // Preserve original click behavior
                // onRowClick(e.currentTarget, row, false);
              }}
              onContextMenu={(e) => {
                e.preventDefault();
                onRowClick(e.currentTarget, row, false);
              }}
            >
              {/* This is the file name cell / first cell */}

              <TableCell
                ref={(el) => {
                  if (!cellRefs.current[i]) cellRefs.current[i] = [];
                  cellRefs.current[i][0] = el;
                }}
                className={
                  (isPaused ? "text-gray-500 " : "text-black ") +
                  "text-center" +
                  (isHighlighted ? " bg-blue-100 " : " bg-gray-100") +
                  " w-[32px] min-w-[32px] max-w-[32px] px-0"
                }
              >
                <span className="inline-block w-[16px] text-center">
                  {isShiftDown ? (isHighlighted ? "●" : "○") : i + 1}
                </span>
              </TableCell>
              <TableCell
                ref={(el) => {
                  if (!cellRefs.current[i]) cellRefs.current[i] = [];
                  cellRefs.current[i][0] = el;
                }}
                // className={
                //   hoveredCells?.current &&
                //   cellRefs.current[i] &&
                //   cellRefs.current[i][0] &&
                //   hoveredCells.current.has(cellRefs.current[i][0]!)
                //     ? "bg-blue-100"
                //     : ""
                // }
                className={
                  "order-title whitespace-normal break-all " +
                  (isSelected ? "ring-2 ring-inset ring-blue-500 " : "") +
                  (isHighlighted
                    ? "bg-blue-100 hover:bg-blue-100"
                    : row.production_status === "print"
                    ? convertColorStringToValue(row.color)
                    : "")
                }
                onClick={(e) => {
                  // console.log("Clicked on row", row.color);
                  const now = Date.now();
                  if (now - lastClickTime.current < 350) {
                    // console.log("Double click detected on", safeName);
                    // 350ms threshold for double click
                    if (clickTimeout.current) clearTimeout(clickTimeout.current);
                    lastClickTime.current = 0;
                    handleDoubleClick(safeName); // Call your double click handler
                  } else {
                    lastClickTime.current = now;
                    if (clickTimeout.current) clearTimeout(clickTimeout.current);
                    clickTimeout.current = setTimeout(() => {
                      lastClickTime.current = 0;
                    }, 400);
                  }
                }}
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`min-w-0 flex-1 break-all ${isSelected ? "text-blue-500" : ""}`}
                    onMouseEnter={(event) => handleMouseEnter(event, row, "history")}
                    onMouseLeave={handleMouseLeave}
                  >
                    {isHighlighted ? boldUntilDash(safeName) : boldUntilDash(truncate(safeName, 30)) || "-"}
                  </span>
                  {showViewerEye ? (
                    <span
                      data-disable-history-hover="true"
                      className="inline-flex h-6 w-6 shrink-0 items-center justify-center"
                      onMouseEnter={(event) => handleMouseEnter(event, row, "current_viewers", currentViewerNames)}
                      onMouseLeave={handleMouseLeave}
                    >
                      <Eye className="h-4 w-4 text-black/60" aria-hidden="true" />
                    </span>
                  ) : null}
                </div>
              </TableCell>
              <TableCell
                data-label="Shape"
                ref={(el) => {
                  if (!cellRefs.current[i]) cellRefs.current[i] = [];
                  cellRefs.current[i][1] = el;
                }}
              >
                {formatDisplayShape(row.shape) || "-"}
              </TableCell>
                <TableCell
                data-label="Quantity"
                data-raw-quantity={row.quantity ?? ""}
                style={{
                  backgroundColor:
                  row.production_status === "print" && row.quantityColor
                    ? row.quantityColor
                    : "transparent",
                }}
                onMouseEnter={(event) => handleMouseEnter(event, row, "quantity")}
                onMouseLeave={handleMouseLeave}
                >
                {formatDisplayQuantity(row.quantity) || "-"}
                </TableCell>

              <TableCell data-label="Lamination">{capitalizeFirstLetter(row.lamination) || "-"}</TableCell>
              <TableCell
                data-label="Material"
                style={{
                  backgroundColor: showMaterialBackground
                    ? getMaterialBackgroundColor(row.material) || undefined
                    : undefined,
                }}
              >
                {capitalizeFirstLetter(row.material) || "-"}
              </TableCell>
              <TableCell
                data-label={showSplitColumn ? "Cores" : "Ink"}
                style={{
                  backgroundColor:
                    getInkBackgroundColor(showSplitColumn ? coresDisplay : row.ink) || undefined,
                }}
              >
                {capitalizeFirstLetter(showSplitColumn ? coresDisplay : row.ink)}
              </TableCell>
              {showSplitColumn && (
                <TableCell data-label="Split" className={`text-[11px] truncate`}>
                  {splitDisplay}
                </TableCell>
              )}
              <TableCell data-label="Print method" className={`text-[11px] truncate`}>
                {isSectionIgnored(row.material, "print method") ? "-" : capitalizeFirstLetter(row.print_method) || ""}
              </TableCell>
              <TableCell
                data-label={`${productionStatus} date`}
                className={getProductionDateClassName(productionDateStatus)}
                onMouseEnter={(event) => {
                  if (productionStatus === "ship") {
                    setTableCellHovered(cellRefs.current[i][1]);
                  } else if (hasProductionWarning) {
                    handleMouseEnter(event, row, `production_warning-${productionDateStatus}`);
                  }
                }}
                onMouseLeave={handleMouseLeave}
              >
                {hasProductionWarning
                  ? `${convertDateToReadableDate(convertedProductionDate)} ⚠ `
                  : convertDateToReadableDate(convertedProductionDate)}
              </TableCell>
              <TableCell
                data-label={productionStatus === "ship" ? "IHD date" : "Ship date"}
                onMouseEnter={() => {
                  if (productionStatus !== "ship") {
                    setTableCellHovered(cellRefs.current[i][1]);
                  } else {
                    setTableCellHovered(cellRefs.current[i][2]);
                  }
                }}
                onMouseLeave={() => setTableCellHovered(null)}
              >
                {tableCellHovered &&
                ((productionStatus !== "ship" && tableCellHovered === cellRefs.current[i][1]) ||
                  (productionStatus === "ship" && tableCellHovered === cellRefs.current[i][2]))
                  ? getDayOfDate
                  : productionStatus === "ship"
                  ? convertDateToReadableDate(row.ihd_date)
                  : convertDateToReadableDate(row.due_date)}
              </TableCell>
              {showIhdDateColumn && <TableCell data-label="IHD date">{convertDateToReadableDate(row.ihd_date)}</TableCell>}
              <TableCell
                data-label="Assignee"
                data-ignore-selection="true" // <-- new
                // onClick={(e) => {
                //   // console.log(dragSelections.current);
                //   e.stopPropagation();
                //   onAsigneeClick(row);
                // }}
              >
                <TooltipProvider>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <Button
                        type="button"
                        onMouseDown={(e) => e.stopPropagation()}
                        onClick={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          onAsigneeClick(row);
                        }}
                        className={`h-5 rounded-full px-0 py-0 text-xs max-lg:h-8 max-lg:min-w-12 ${
                          isPaused
                            ? "w-8 bg-yellow-300 text-black hover:bg-yellow-300 hover:text-black"
                            : "w-8"
                        } ${
                          !assignee ? "border border-dotted border-gray-400 text-gray-400 bg-transparent" : ""
                        }`}
                        style={assignee && !isPaused ? getCorrectUserColor(userColors, assignee) : undefined}
                      >
                        {isPaused ? (
                          <TriangleAlert className="h-3.5 w-3.5" aria-label="Order on hold" />
                        ) : (
                          assigneeInitials || (assignee ? truncate(assignee, 2) : "N/A")
                        )}
                      </Button>
                    </TooltipTrigger>
                    {assignee && (
                      <TooltipContent>{isPaused ? "This order is on hold for now" : assignee}</TooltipContent>
                    )}
                  </Tooltip>
                </TooltipProvider>
              </TableCell>
              <TableCell data-label="Shipping method" className={`text-[11px] truncate`}>
                {capitalizeFirstLetter((row.shipping_method || "").replace(/_/g, " "))}
              </TableCell>
              <TableCell data-label="Notes">
                <NoteInput
                  note={row.notes ?? ""}
                  isSaving={noteSavingById[row.name_id] ?? false}
                  onCommit={(value) => {
                    onNotesChange(row, value);
                    // Blur the textarea after commit
                    const active = document.activeElement as HTMLElement | null;
                    if (active && active.tagName === "TEXTAREA") {
                      active.blur();
                    }
                  }}
                />
              </TableCell>
              <TableCell className="order-action" data-label={completionLabel}>
                <TooltipProvider>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <span className="inline-flex">
                        <Checkbox
                          aria-label={`${completionLabel.toUpperCase()} – ${row.name_id}`}
                          className="max-lg:h-7 max-lg:w-7"
                          checked={isChecked}
                          disabled={isChecked || isPaused}
                          onClick={(e) => {
                            e.stopPropagation();
                          }}
	                        onCheckedChange={(checked) => {
	                          if (checked) {
	                            onRealtimeDisconnectedCheckboxClick?.();
	                            setCheckedRows((prev) => {
	                              const next = new Set(prev);
	                              next.add(row.name_id);
	                              return next;
	                            });
	                            onOrderClick(row);
	                            setTimeout(() => {
	                              setCheckedRows((prev) => {
	                                const next = new Set(prev);
	                                next.delete(row.name_id);
	                                return next;
	                              });
                            }, 3000); // 3 seconds
                          }
                        }}
                      />
                    </span>
                    </TooltipTrigger>
                    {isPaused && <TooltipContent>This order is on hold for now</TooltipContent>}
                  </Tooltip>
                </TooltipProvider>
              </TableCell>
            </TableRow>
          </React.Fragment>
        );
      })}
    </TableBody>
  );
}

{
  /* className={`h-5 w-8 rounded-full px-0 py-0 text-xs ${
                      row.asignee
                        ? getCorrectUserColor(row.asignee ?? "")
                        : "border bg-transparent border-dotted border-gray-400 text-gray-400"
                    }`} */
}
