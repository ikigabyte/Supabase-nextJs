"use client";

import React, { useState } from "react";
import { TableCell, TableBody, TableRow } from "./ui/table";
import { HistoryIcon } from "lucide-react";
import { convertToSpaces } from "@/lib/utils";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { capitalizeFirstLetter, formatDisplayQuantity, formatDisplayShape } from "@/utils/stringfunctions";
import { off } from "process";
import { order } from "tailwindcss/defaultTheme";

interface CompletedOrganizerProps {
  orders: any[] | null;
}

const convertInsertedDate = (dateString: string) => {
  const date = new Date(dateString);
  return date.toLocaleDateString() + " " + date.toLocaleTimeString();
};

const openUpZendeskTicket = (orderId: number) => {
  window.open(`https://stickerbeat.zendesk.com/agent/tickets/${orderId}`, "_blank");
};

const breakHistoryByComma = (history: unknown) => {
  if (!Array.isArray(history)) return "No history available.";
  return history
    .map((entry) => (typeof entry === "string" && entry.trim().length > 0 ? `• ${entry}` : ""))
    .filter((entry) => entry.length > 0)
    .join("\n");
};

export function CompletedOrganizer({ orders }: CompletedOrganizerProps) {
  const [openDialogIndex, setOpenDialogIndex] = useState<number | null>(null);

  return (
    <TableBody>
      {orders?.map((order, index) => (
        <TableRow
          key={order.name_id}
          className="order-card [&>td]:py-1 align-top border-none ring-inset ring-1 ring-gray-100 max-h-[14px] text-xs whitespace-normal break-all hover:bg-gray-50 cursor-pointer"
        >
          <TableCell className="order-title" onClick={() => openUpZendeskTicket(order.order_id)}>{convertToSpaces(order.name_id)}</TableCell>
          <TableCell data-label="Shape">{formatDisplayShape(order.shape)}</TableCell>
          <TableCell data-label="Lamination">{capitalizeFirstLetter(order.lamination)}</TableCell>
          <TableCell data-label="Material">{capitalizeFirstLetter(order.material)}</TableCell>
          <TableCell data-label="Quantity">{typeof order.quantity === "number" ? order.quantity : formatDisplayQuantity(order.quantity)}</TableCell>
          <TableCell data-label="Ink">{capitalizeFirstLetter(order.ink)}</TableCell>
          <TableCell data-label="Print method">{capitalizeFirstLetter(order.print_method)}</TableCell>
          <TableCell data-label="Ship date">{order.due_date}</TableCell>
          <TableCell data-label="IHD date">{order.ihd_date}</TableCell>
          <TableCell data-label="Shipping speed">{capitalizeFirstLetter(order.shipping_method)}</TableCell>
          <TableCell data-label="Notes">{capitalizeFirstLetter(order.notes)}</TableCell>
          <TableCell data-label="Completed at">{convertInsertedDate(order.inserted_date)}</TableCell>

          <TableCell data-label="History" className="order-action p-0">
            <Dialog open={openDialogIndex === index} onOpenChange={(open) => setOpenDialogIndex(open ? index : null)}>
              <button
                type="button"
                className="flex cursor-pointer items-center border-none bg-transparent max-lg:mx-auto max-lg:h-9 max-lg:w-9 max-lg:justify-center"
                aria-label="View History"
                onClick={() => setOpenDialogIndex(index)}
              >
                <HistoryIcon className="text-black lg:mr-3" />
              </button>
              <DialogContent className="max-h-[90dvh] overflow-y-auto [overflow-wrap:anywhere]">
                <DialogTitle className="sr-only">Order history</DialogTitle>
                <div className="text-sm whitespace-pre-wrap">{breakHistoryByComma(order.history)}</div>
              </DialogContent>
            </Dialog>
          </TableCell>
        </TableRow>
      ))}
    </TableBody>
  );
}
