import { openDB, type DBSchema, type IDBPDatabase } from "idb";
import { uploadCompressedBlobToCloudinary } from "./cloudinary";
import { formatSupabaseError } from "./supabase/client";
import type {
  CategorizedPhotos,
  CreateMultiOrderRpcParams,
  CreateOrderRpcParams,
  CustomerLanguage,
  DashboardBucket,
  DashboardOrder,
  MeasurementSpecs,
  Order,
  OrderKind,
  PhotoCategory,
  TargetGroup,
} from "./supabase/types";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./supabase/types";

export interface QueuedGarmentItem {
  client_request_id: string;
  order_kind: OrderKind;
  target_group: TargetGroup;
  garment_type: string;
  specs: MeasurementSpecs;
  fit_notes: string | null;
  save_measurements: boolean;
  quantity: number;
  unit_price: number;
  design_notes: string | null;
  lining_included: boolean;
  photoBlobs: {
    cloth: Blob[];
    design: Blob[];
    measurement_ref: Blob[];
  };
  uploadedCategorizedPhotos: CategorizedPhotos;
}

export interface QueuedOrderRecord {
  client_request_id: string;
  kind?: "single" | "multi";
  // Legacy single-item fields
  payload?: CreateOrderRpcParams;
  blobs?: Blob[];
  uploadedPublicIds?: string[];
  // Multi-garment group fields
  order_group_id?: string;
  customer_id?: string | null;
  customer_language?: CustomerLanguage;
  customer_avatar?: string | null;
  avatarBlob?: Blob | null;
  start_date?: string;
  delivery_date?: string;
  advance?: number;
  items?: QueuedGarmentItem[];
  // Shared metadata
  customerName: string;
  customerPhone: string;
  createdAt: string;
  lastError?: string;
}

interface KuttuQueueDB extends DBSchema {
  pending_orders: {
    key: string;
    value: QueuedOrderRecord;
    indexes: { "by-created": string };
  };
}

const DB_NAME = "kuttu-offline-db";
const DB_VERSION = 1;
const STORE_NAME = "pending_orders";

let dbPromise: Promise<IDBPDatabase<KuttuQueueDB>> | null = null;

function getDb(): Promise<IDBPDatabase<KuttuQueueDB>> {
  if (typeof window === "undefined") {
    return Promise.reject(new Error("IndexedDB is only available in the browser"));
  }
  if (!dbPromise) {
    dbPromise = openDB<KuttuQueueDB>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          const store = db.createObjectStore(STORE_NAME, {
            keyPath: "client_request_id",
          });
          store.createIndex("by-created", "createdAt");
        }
      },
    });
  }
  return dbPromise;
}

export async function enqueueOrder(record: QueuedOrderRecord): Promise<void> {
  const db = await getDb();
  await db.put(STORE_NAME, record);
}

export async function enqueueMultiOrder(
  record: Omit<QueuedOrderRecord, "kind">
): Promise<void> {
  const db = await getDb();
  await db.put(STORE_NAME, { ...record, kind: "multi" });
}

export async function listQueuedOrders(): Promise<QueuedOrderRecord[]> {
  if (typeof window === "undefined") return [];
  try {
    const db = await getDb();
    return await db.getAllFromIndex(STORE_NAME, "by-created");
  } catch {
    return [];
  }
}

export async function updateQueuedOrder(
  clientRequestId: string,
  updater: (existing: QueuedOrderRecord) => QueuedOrderRecord
): Promise<void> {
  const db = await getDb();
  const existing = await db.get(STORE_NAME, clientRequestId);
  if (!existing) return;
  await db.put(STORE_NAME, updater(existing));
}

export async function removeQueuedOrder(clientRequestId: string): Promise<void> {
  const db = await getDb();
  await db.delete(STORE_NAME, clientRequestId);
}

export async function getQueuedOrderCount(): Promise<number> {
  if (typeof window === "undefined") return 0;
  const db = await getDb();
  return db.count(STORE_NAME);
}

export interface SyncResult {
  syncedOrders: Order[];
  failedCount: number;
  lastError?: string;
}

let syncInFlight: Promise<SyncResult> | null = null;

export function processOfflineQueue(
  supabase: SupabaseClient<Database>
): Promise<SyncResult> {
  if (syncInFlight) return syncInFlight;
  syncInFlight = runSync(supabase).finally(() => {
    syncInFlight = null;
  });
  return syncInFlight;
}

const PHOTO_CATEGORIES: PhotoCategory[] = [
  "cloth",
  "design",
  "measurement_ref",
];

async function syncSingleRecord(
  supabase: SupabaseClient<Database>,
  item: QueuedOrderRecord
): Promise<Order[]> {
  if (!item.payload) return [];
  const blobs = item.blobs || [];
  const publicIds = [...(item.uploadedPublicIds || [])];

  for (let idx = publicIds.length; idx < blobs.length; idx++) {
    const publicId = await uploadCompressedBlobToCloudinary(blobs[idx]);
    publicIds.push(publicId);

    await updateQueuedOrder(item.client_request_id, (curr) => ({
      ...curr,
      uploadedPublicIds: [...publicIds],
      lastError: undefined,
    }));
  }

  const rpcPayload: CreateOrderRpcParams = {
    ...item.payload,
    p_photo_public_ids: [
      ...(item.payload.p_photo_public_ids || []),
      ...publicIds,
    ].filter((v, i, arr) => arr.indexOf(v) === i),
  };

  const { data, error } = await supabase.rpc("create_order", rpcPayload);
  if (error) throw new Error(error.message);
  return data ? [data] : [];
}

async function syncMultiRecord(
  supabase: SupabaseClient<Database>,
  record: QueuedOrderRecord
): Promise<Order[]> {
  let avatarId = record.customer_avatar || null;
  if (record.avatarBlob && !avatarId) {
    avatarId = await uploadCompressedBlobToCloudinary(record.avatarBlob);
    await updateQueuedOrder(record.client_request_id, (curr) => ({
      ...curr,
      customer_avatar: avatarId,
      avatarBlob: null,
      lastError: undefined,
    }));
  }

  const items = record.items || [];
  for (let itemIdx = 0; itemIdx < items.length; itemIdx++) {
    const garmentItem = items[itemIdx];
    const uploaded: CategorizedPhotos = {
      cloth: [...(garmentItem.uploadedCategorizedPhotos?.cloth || [])],
      design: [...(garmentItem.uploadedCategorizedPhotos?.design || [])],
      measurement_ref: [
        ...(garmentItem.uploadedCategorizedPhotos?.measurement_ref || []),
      ],
    };

    for (const cat of PHOTO_CATEGORIES) {
      const catBlobs = garmentItem.photoBlobs?.[cat] || [];
      for (let bIdx = uploaded[cat].length; bIdx < catBlobs.length; bIdx++) {
        const publicId = await uploadCompressedBlobToCloudinary(catBlobs[bIdx]);
        uploaded[cat].push(publicId);

        await updateQueuedOrder(record.client_request_id, (curr) => {
          const nextItems = [...(curr.items || [])];
          if (nextItems[itemIdx]) {
            nextItems[itemIdx] = {
              ...nextItems[itemIdx],
              uploadedCategorizedPhotos: {
                cloth: [...uploaded.cloth],
                design: [...uploaded.design],
                measurement_ref: [...uploaded.measurement_ref],
              },
            };
          }
          return {
            ...curr,
            items: nextItems,
            lastError: undefined,
          };
        });
      }
    }
    garmentItem.uploadedCategorizedPhotos = uploaded;
  }

  const rpcPayload: CreateMultiOrderRpcParams = {
    p_order_group_id: record.order_group_id || record.client_request_id,
    p_customer_id: record.customer_id ?? null,
    p_customer_name: record.customerName,
    p_customer_phone: record.customerPhone,
    p_customer_language: record.customer_language || "te",
    p_customer_avatar: avatarId,
    p_start_date: record.start_date || null,
    p_delivery_date:
      record.delivery_date || new Date().toISOString().slice(0, 10),
    p_advance: Number(record.advance || 0),
    p_items: items.map((it) => {
      const catPhotos: CategorizedPhotos = it.uploadedCategorizedPhotos || {
        cloth: [],
        design: [],
        measurement_ref: [],
      };
      const flatPhotos = [
        ...catPhotos.cloth,
        ...catPhotos.design,
        ...catPhotos.measurement_ref,
      ];
      return {
        client_request_id: it.client_request_id,
        order_kind: it.order_kind,
        target_group: it.target_group,
        garment_type: it.garment_type,
        specs: it.specs,
        fit_notes: it.fit_notes,
        save_measurements: it.save_measurements,
        quantity: it.quantity,
        unit_price: it.unit_price,
        design_notes: it.design_notes,
        photo_public_ids: flatPhotos,
        categorized_photos: catPhotos,
        lining_included: it.lining_included,
      };
    }),
  };

  const { data, error } = await supabase.rpc("create_multi_order", rpcPayload);
  if (error) throw new Error(error.message);
  return (data || []) as Order[];
}

async function runSync(
  supabase: SupabaseClient<Database>
): Promise<SyncResult> {
  if (typeof navigator !== "undefined" && !navigator.onLine) {
    const remaining = await getQueuedOrderCount();
    return { syncedOrders: [], failedCount: remaining };
  }

  const queued = await listQueuedOrders();
  const syncedOrders: Order[] = [];
  let failedCount = 0;
  let lastError: string | undefined;

  for (const record of queued) {
    try {
      const orders =
        record.kind === "multi"
          ? await syncMultiRecord(supabase, record)
          : await syncSingleRecord(supabase, record);
      syncedOrders.push(...orders);
      await removeQueuedOrder(record.client_request_id);
    } catch (err) {
      failedCount += 1;
      lastError = formatSupabaseError(err, "Sync failed");
      await updateQueuedOrder(record.client_request_id, (curr) => ({
        ...curr,
        lastError,
      }));
    }
  }

  return { syncedOrders, failedCount, lastError };
}

function computeIstBucket(deliveryDateStr: string): DashboardBucket {
  const istNow = new Date(
    new Date().toLocaleString("en-US", { timeZone: "Asia/Kolkata" })
  );
  const todayStr = [
    istNow.getFullYear(),
    String(istNow.getMonth() + 1).padStart(2, "0"),
    String(istNow.getDate()).padStart(2, "0"),
  ].join("-");

  if (deliveryDateStr < todayStr) return "overdue";
  if (deliveryDateStr === todayStr) return "today";

  const todayMs = Date.parse(`${todayStr}T00:00:00Z`);
  const delivMs = Date.parse(`${deliveryDateStr}T00:00:00Z`);
  const diffDays = Math.round((delivMs - todayMs) / 86400000);
  if (diffDays <= 7) return "upcoming";
  return "later";
}

export function queuedOrderToDashboardOrders(
  record: QueuedOrderRecord
): DashboardOrder[] {
  if (record.kind === "multi" && record.items && record.items.length > 0) {
    let remainingAdv = Number(record.advance || 0);
    const deliveryDate =
      record.delivery_date || new Date().toISOString().slice(0, 10);
    const startDate = record.start_date || deliveryDate;
    const bucket = computeIstBucket(deliveryDate);

    return record.items.map((it) => {
      const itemTotal = Number(it.unit_price || 0) * Math.max(1, it.quantity);
      const itemAdv = Math.min(remainingAdv, itemTotal);
      remainingAdv = Math.max(0, remainingAdv - itemAdv);

      const previewBlobs = [
        ...(it.photoBlobs?.cloth || []),
        ...(it.photoBlobs?.design || []),
        ...(it.photoBlobs?.measurement_ref || []),
      ];

      return {
        id: `local-${it.client_request_id}`,
        shop_id: "",
        order_number: 0,
        client_request_id: it.client_request_id,
        order_group_id: record.order_group_id || record.client_request_id,
        customer_id: record.customer_id || "",
        measurement_id: null,
        specs_snapshot: it.specs || {},
        garment_type: it.garment_type,
        order_kind: it.order_kind,
        target_group: it.target_group,
        quantity: it.quantity || 1,
        unit_price: it.unit_price || 0,
        photo_public_ids: [],
        categorized_photos: it.uploadedCategorizedPhotos || {
          cloth: [],
          design: [],
          measurement_ref: [],
        },
        design_notes: it.design_notes,
        lining_included: it.lining_included,
        start_date: startDate,
        delivery_date: deliveryDate,
        status: "pending",
        total_amount: itemTotal,
        ready_at: null,
        delivered_at: null,
        archived: false,
        created_at: record.createdAt,
        customer_name: record.customerName,
        customer_phone: record.customerPhone,
        customer_language: record.customer_language || "te",
        customer_avatar: record.customer_avatar || null,
        total_paid: itemAdv,
        balance_due: Math.max(0, itemTotal - itemAdv),
        bucket,
        is_pending_sync: true,
        local_preview_urls: previewBlobs.map((b) => URL.createObjectURL(b)),
      };
    });
  }

  if (!record.payload) return [];
  const total = Number(record.payload.p_total_amount || 0);
  const advance = Number(record.payload.p_advance || 0);
  return [
    {
      id: `local-${record.client_request_id}`,
      shop_id: "",
      order_number: 0,
      client_request_id: record.client_request_id,
      order_group_id: record.payload.p_order_group_id ?? null,
      customer_id: record.payload.p_customer_id || "",
      measurement_id: null,
      specs_snapshot: record.payload.p_specs || {},
      garment_type: record.payload.p_garment_type,
      order_kind: record.payload.p_order_kind || "new_cloth",
      target_group: record.payload.p_target_group || "women",
      quantity: record.payload.p_quantity || 1,
      unit_price: record.payload.p_unit_price || total,
      photo_public_ids: record.uploadedPublicIds || [],
      categorized_photos: record.payload.p_categorized_photos || {
        cloth: [],
        design: [],
        measurement_ref: [],
      },
      design_notes: record.payload.p_design_notes,
      lining_included: record.payload.p_lining_included,
      start_date:
        record.payload.p_start_date || record.payload.p_delivery_date,
      delivery_date: record.payload.p_delivery_date,
      status: "pending",
      total_amount: total,
      ready_at: null,
      delivered_at: null,
      archived: false,
      created_at: record.createdAt,
      customer_name: record.customerName || record.payload.p_customer_name,
      customer_phone: record.customerPhone || record.payload.p_customer_phone,
      customer_language: record.payload.p_customer_language || "te",
      customer_avatar: record.payload.p_customer_avatar || null,
      total_paid: advance,
      balance_due: Math.max(0, total - advance),
      bucket: computeIstBucket(record.payload.p_delivery_date),
      is_pending_sync: true,
      local_preview_urls: (record.blobs || []).map((b) =>
        URL.createObjectURL(b)
      ),
    },
  ];
}

export function queuedOrderToDashboardOrder(
  record: QueuedOrderRecord
): DashboardOrder {
  return queuedOrderToDashboardOrders(record)[0];
}
