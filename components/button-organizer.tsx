"use client";

import React, { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { ChevronLeft, ChevronRight, ChevronUp, ClipboardCopy, LayoutGrid, Palette } from "lucide-react";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
  TooltipProvider,
} from "@/components/ui/tooltip";
import { DropdownAssignee } from "./dropdown";
import { getCorrectUserColor } from "@/lib/utils";
import { parseTileQuantityAndSize } from "@/utils/stringfunctions";
import { quantityColorFamilies } from "@/utils/quantity-colors";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

export const getBorderColor = (category: string) => {
  switch (category) {
    case "rush":
      return "border-red-800";
    case "white":
      return "border-gray-800";
    case "glitter":
      return "border-yellow-400";
    case "holographic":
      return "border-green-500";
    case "clear":
      return "border-pink-300";
    case "20ptmag":
      return "border-green-800";
    case "30ptmag":
      return "border-blue-800";
    case "sheets":
      return "border-blue-600";
    case "uv":
      return "border-purple-600";
          case "uvink":
      return "border-purple-600";
    case "arlon":
      return "border-teal-500";
    case "floor":
      return "border-yellow-800";
    case "roll":
      return "border-yellow-900";
    case "cling":
      return "border-red-300";
    case "reflective":
      return "border-green-300";
    case "special":
      return "border-yellow-500";
    case "unassigned":
      return "border-red-950";
    default:
      return "border-black";
  }
};

const quantityColumnIndex = 3;

function extractNumber(str: string) {
  const cleaned = str.replace(/qty/gi, "").trim();
  const match = cleaned.match(/-?\d+(?:\.\d+)?/);
  return match ? match[0] : "";
}

export function ButtonOrganizer({
  categories = [],
  counts = {},
  onCategoryClick,
  categoryViewing,
  dragSelections,
  isAdmin,
  userRows,
  currentUserSelected,
  setCurrentUser,
  copyPrintData,
  selectionVersion,
  showQuantityColorShortcuts,
  onQuantityColorSelect,
}: {
  categories?: string[];
  counts?: Record<string, number>;
  onCategoryClick: (category: string) => Promise<void> | void;
  categoryViewing: string;
  dragSelections: React.MutableRefObject<
    Map<
      HTMLTableElement,
      { startRow: number; endRow: number; extras?: Set<number> }
    >
  >;
  isAdmin: boolean;
  userRows: Map<string, { color: string; position: string | null }>;
  currentUserSelected: string;
  setCurrentUser: (user: string) => void;
  copyPrintData: () => void;
  selectionVersion: number;
  showQuantityColorShortcuts: boolean;
  onQuantityColorSelect: (color: string | null) => Promise<void> | void;
}) {
  const [colorMenuOpen, setColorMenuOpen] = useState(false);
  const current = categories.findIndex((category) => category.toLowerCase() === categoryViewing.toLowerCase());
  const categoryLabel = (category: string) => {
    const key = category.toLowerCase();
    const title = key === "roll" ? "ROLL-LABEL" : key === "uvink" ? "UV" : category.toUpperCase();
    return (
      <span>
        {title}{" "}
        <span className={categories.length === 3 ? "max-[480px]:block" : undefined}>({counts[category] || 0})</span>
      </span>
    );
  };

  const selectionSummary = useMemo(() => {
    let sumValue = 0;
    let selectedCount = 0;
    let foundTiles = false;
    let foundNonTiles = false;
    let totalTiles = 0;
    let totalInches = 0;

    dragSelections.current.forEach((selection, table) => {
      const tbody = table.querySelector("tbody");
      if (!tbody) return;
      const dataRows = Array.from(tbody.children).filter(
        (el) => el.nodeName === "TR" && el.getAttribute("datatype") === "data",
      );
      const rowStart = Math.min(selection.startRow, selection.endRow);
      const rowEnd = Math.max(selection.startRow, selection.endRow);
      const indices = new Set<number>();
      for (let i = rowStart; i <= rowEnd; i++) indices.add(i);
      if (selection.extras) {
        for (const i of selection.extras) indices.add(i);
      }

      for (const i of indices) {
        const row = dataRows[i];
        if (!row) continue;
        selectedCount += 1;
        const cell = row.children[quantityColumnIndex] as
          | HTMLElement
          | undefined;
        if (!cell) continue;

        const cellText = cell.textContent ?? "";
        const rawQuantity = cell.dataset.rawQuantity ?? cellText;

        const parsedTile = parseTileQuantityAndSize(rawQuantity);
        if (parsedTile) {
          foundTiles = true;
          totalTiles += parsedTile.quantity;
          totalInches += parsedTile.quantity * parsedTile.size;
        } else {
          foundNonTiles = true;
          const number = parseFloat(extractNumber(cellText));
          if (!isNaN(number)) sumValue += number;
        }
      }
    });

    const showDifferent = foundTiles && foundNonTiles;
    if (showDifferent) return { rowValue: "N/A", selectedCount };

    if (foundTiles) {
      return {
        rowValue: `${Math.ceil(totalInches * 100) / 100}"`,
        selectedCount,
      };
    }

    return { rowValue: String(sumValue), selectedCount };
  }, [selectionVersion, dragSelections]);

  const condensedUsers = [
    { email: "N/A", color: "white", position: "" },
    ...Array.from(userRows.entries()).map(([email, color]) => ({
      email,
      color: getCorrectUserColor(userRows, email).backgroundColor,
      position: userRows.get(email)?.position || "",
    })),
  ];

  return (
    <div className="fixed inset-x-0 bottom-0 z-30 bg-gray-500 pb-[env(safe-area-inset-bottom)] shadow-lg">
      {dragSelections.current.size > 0 && (
        <div
          className="flex items-center border-b border-gray-300 bg-gray-300 px-1 py-1 sm:px-3"
          data-ignore-selection="true"
        >
          <div className="ml-auto flex max-w-full flex-wrap items-center justify-end gap-y-1 divide-x divide-gray-400">
            {showQuantityColorShortcuts && (
              <div className="shrink-0 border-r border-gray-400 px-1 sm:px-3">
                <TooltipProvider delayDuration={150}>
                  <DropdownMenu
                    open={colorMenuOpen}
                    onOpenChange={setColorMenuOpen}
                  >
                    <DropdownMenuTrigger asChild data-ignore-selection="true">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-7 w-7"
                        aria-label="Choose quantity color"
                      >
                        <Palette className="h-4 w-4" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent
                      className="w-auto p-2"
                      side="top"
                      align="end"
                      data-ignore-selection="true"
                    >
                      <div className="grid grid-cols-3 gap-2">
                        {quantityColorFamilies.flatMap((family) =>
                          family.variants.map((variant) => {
                            const shortcut = `Shift + ${family.key} + ${variant.number}`;
                            return (
                              <Tooltip key={`${family.key}${variant.number}`}>
                                <TooltipTrigger asChild>
                                  <button
                                    type="button"
                                    className="h-9 w-9 rounded-full border border-black/15 outline-none ring-offset-background hover:ring-2 hover:ring-ring focus-visible:ring-2 focus-visible:ring-ring"
                                    style={{ backgroundColor: variant.color }}
                                    aria-label={`${family.label} ${variant.number}: ${shortcut}`}
                                    onClick={() => {
                                      onQuantityColorSelect(variant.color);
                                      setColorMenuOpen(false);
                                    }}
                                  />
                                </TooltipTrigger>
                                <TooltipContent>{shortcut}</TooltipContent>
                              </Tooltip>
                            );
                          }),
                        )}
                      </div>
                      <button
                        type="button"
                        className="mt-2 w-full rounded-sm border border-gray-300 px-2 py-1.5 text-xs font-medium hover:bg-gray-100"
                        onClick={() => {
                          onQuantityColorSelect(null);
                          setColorMenuOpen(false);
                        }}
                      >
                        Clear Color
                      </button>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </TooltipProvider>
              </div>
            )}
            <div className="shrink-0 whitespace-nowrap px-2 text-xs sm:px-3 sm:text-sm">
              <span className="block font-semibold">
                Total : {selectionSummary.rowValue}
              </span>
            </div>
            <div className="shrink-0 whitespace-nowrap px-2 text-xs sm:px-3 sm:text-sm">
              <span className="block font-semibold">
                Selected : {selectionSummary.selectedCount}
              </span>
            </div>
            <div className="shrink-0 pl-2 sm:pl-3">
              <Button
                className="h-7 gap-1.5 whitespace-nowrap bg-black px-2 text-xs text-white hover:bg-black"
                aria-label="Copy Print Data"
                onClick={() => copyPrintData()}
              >
                <ClipboardCopy className="h-3.5 w-3.5 shrink-0" />
                <span className="hidden min-[430px]:inline">Copy Print Data</span>
                <kbd className="hidden rounded bg-white/15 px-1 py-0.5 font-mono text-[10px] font-medium sm:inline">
                  ⌘ C / Ctrl C
                </kbd>
              </Button>
            </div>
          </div>
        </div>
      )}

      {categories.length > 3 && (
        <div className="mx-auto flex max-w-md items-center gap-2 p-2 lg:hidden">
          <Button
            size="icon"
            className="h-11 w-11"
            aria-label="Previous category"
            disabled={current <= 0}
            onClick={() => onCategoryClick(categories[current - 1])}
          >
            <ChevronLeft />
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                className={`min-h-11 flex-1 justify-between border-2 bg-gray-700 px-2 py-1 ${getBorderColor(categoryViewing.toLowerCase())}`}
              >
                <LayoutGrid />
                <span className="text-xs font-semibold">
                  <span className="block text-[10px] font-medium leading-3 text-gray-200">Categories</span>
                  {categoryLabel(categoryViewing)}
                </span>
                <ChevronUp />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent side="top" className="grid w-[min(28rem,96vw)] grid-cols-2 gap-1 p-2">
              {categories.map((category, index) => (
                <DropdownMenuItem
                  key={category}
                  aria-current={index === current ? "true" : undefined}
                  className={`min-h-11 rounded border-l-4 text-xs font-medium aria-[current=true]:bg-gray-200 ${getBorderColor(category.toLowerCase())}`}
                  onSelect={() => onCategoryClick(category)}
                >
                  {categoryLabel(category)}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
          <Button
            size="icon"
            className="h-11 w-11"
            aria-label="Next category"
            disabled={current < 0 || current === categories.length - 1}
            onClick={() => onCategoryClick(categories[current + 1])}
          >
            <ChevronRight />
          </Button>
        </div>
      )}
      <div className={`flex-wrap items-center justify-center gap-1 p-2 ${categories.length > 3
        ? "hidden grid-cols-8 lg:grid min-[1440px]:flex"
        : "mx-auto grid max-w-md auto-cols-fr grid-flow-col lg:flex lg:max-w-none"}`}>
        {categories.map((category, index) => (
          <Button
            key={category}
            aria-pressed={current === index}
            className={`h-11 border-2 px-1 text-xs aria-pressed:ring-2 aria-pressed:ring-inset aria-pressed:ring-white lg:h-auto lg:min-h-9 lg:whitespace-normal lg:py-1 2xl:px-2 min-[1700px]:text-sm
              ${category === "unassigned" ? "bg-red-600 aria-pressed:bg-red-800" : "bg-gray-500 aria-pressed:bg-gray-700"}
              ${getBorderColor(category.toLowerCase())}`}
            onClick={() => onCategoryClick(category)}
          >
            {categoryLabel(category)}
          </Button>
        ))}
      </div>
    </div>
  );
}
