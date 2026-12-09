import type { InferResponseType } from "hono/client";
import type { client } from "@/lib/api";

export type TransportRequestList = InferResponseType<typeof client.transport.requests.$get>;
export type TransportRequestListItem = TransportRequestList["data"][number];
export type TransferType = TransportRequestListItem["transferType"];
