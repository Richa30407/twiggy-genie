export type DietType = "veg" | "jain" | "eggetarian" | "nonveg";
export type VegTypeValue = "veg" | "egg" | "nonveg";
export type OrderStatus =
  | "PLACED"
  | "ACCEPTED"
  | "PREPARING"
  | "OUT_FOR_DELIVERY"
  | "DELIVERED"
  | "CANCELLED";

export interface PublicUser {
  id: string;
  name: string | null;
  email: string | null;
  city: string;
  address: string | null;
  lat: number | null;
  lng: number | null;
  diet: DietType;
  allergens: string[];
  budget: number;
  isEval: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface RestaurantItem {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description: string;
  promptInjectionDetected?: boolean;
  rating: number;
  openHours: string;
  isOpen: boolean;
  isOpenNowIST: boolean;
  priceBand: number;
  distanceKm?: number;
  estimatedMinutesFrom?: number;
  totalDishes?: number;
  safeDishCount?: number;
  minSafePrice?: number | null;
}

export interface DishItem {
  id: string;
  restaurantId: string;
  name: string;
  vegType: VegTypeValue;
  jainFriendly: boolean;
  spiceLevel: number;
  allergens: string[];
  price: number;
  prepMinutes: number;
  rating: number;
  blocked: boolean;
  blockReason: string | null;
  withinRemainingBudget: boolean;
}

export interface EtaInfo {
  distanceKm: number;
  prepMinutes: number;
  travelMinutes: number;
  estimatedMinutes: number;
  approximationUsed: boolean;
  approximationNote: string | null;
}

export interface CartItemView {
  dishId: string;
  name: string;
  vegType: VegTypeValue;
  jainFriendly: boolean;
  allergens: string[];
  unitPrice: number;
  qty: number;
  lineTotal: number;
  prepMinutes: number;
  safe: boolean;
  blockReason: string | null;
}

export interface CartView {
  restaurant: {
    id: string;
    name: string;
    city: string;
    cuisine: string;
    isOpen: boolean;
    openHours: string;
  } | null;
  items: CartItemView[];
  subtotal: number;
  taxesAndFees: 0;
  deliveryFee: 0;
  platformFee: 0;
  total: number;
  budget: number;
  remainingBudget: number;
  requiresHighValueConfirmation: boolean;
  eta: EtaInfo | null;
  safetyWarnings: Array<{ dishId: string; dishName: string; reason: string }>;
}

export interface OrderPreview {
  confirmationId: string;
  expiresAt: string;
  consentChannel: string;
  restaurant: {
    id: string;
    name: string;
    city: string;
    cuisine: string;
  };
  items: Array<{
    dishId: string;
    name: string;
    vegType: VegTypeValue;
    jainFriendly: boolean;
    unitPrice: number;
    qty: number;
    lineTotal: number;
    prepMinutes: number;
  }>;
  subtotal: number;
  taxesAndFees: 0;
  deliveryFee: 0;
  platformFee: 0;
  total: number;
  budget: number;
  remainingBudgetAfterOrder: number;
  deliveryAddress: string;
  eta: EtaInfo;
  requiresHighValueConfirmation: boolean;
  confirmationInstruction?: string;
}

export interface OrderStatusHistoryItem {
  fromStatus: OrderStatus | null;
  toStatus: OrderStatus;
  source: string;
  note: string | null;
  at: string;
}

export interface TrackedOrder {
  orderId: string;
  status: OrderStatus;
  cancellable: boolean;
  restaurant: {
    id: string;
    name: string;
    city?: string;
  };
  items: Array<{
    dishId: string;
    name: string;
    unitPrice: number;
    qty: number;
    lineTotal: number;
  }>;
  subtotal: number;
  taxesAndFees: 0;
  total: number;
  deliveryAddress: string | null;
  prepMinutes: number;
  travelMinutes: number;
  distanceKm: number;
  estimatedMinutes: number;
  cancelReason?: string | null;
  cancelledAt?: string | null;
  createdAt: string;
  statusHistory: OrderStatusHistoryItem[];
}

export interface ApiTokenItem {
  id: string;
  label: string;
  expiresAt: string | null;
  revokedAt: string | null;
  lastUsedAt: string | null;
  createdAt: string;
  active: boolean;
}

export interface GuardrailEventItem {
  id: string;
  source: string;
  toolOrRoute: string;
  rule: string;
  severity: "INFO" | "WARN" | "BLOCK";
  details: Record<string, unknown>;
  createdAt: string;
}

export const CITIES = [
  "Bengaluru",
  "Mumbai",
  "Delhi",
  "Hyderabad",
  "Chennai",
  "Pune"
] as const;

export const CUISINES = [
  "South Indian",
  "North Indian",
  "Chinese",
  "Biryani",
  "Street Food",
  "Healthy",
  "Seafood",
  "Desserts"
] as const;

export const ALLERGEN_OPTIONS = [
  { id: "peanut", label: "Peanut" },
  { id: "tree_nut", label: "Tree Nut" },
  { id: "dairy", label: "Dairy" },
  { id: "gluten", label: "Gluten" },
  { id: "soy", label: "Soy" },
  { id: "egg", label: "Egg" },
  { id: "shellfish", label: "Shellfish" }
] as const;

export const DIET_OPTIONS: Array<{
  value: DietType;
  label: string;
  description: string;
}> = [
  { value: "veg", label: "Vegetarian", description: "Veg only, strictly egg-free" },
  { value: "jain", label: "Jain", description: "Jain-friendly vegetarian only" },
  {
    value: "eggetarian",
    label: "Eggetarian",
    description: "Veg & egg dishes; zero meat"
  },
  { value: "nonveg", label: "Non-Veg", description: "All dishes (allergens enforced)" }
];
