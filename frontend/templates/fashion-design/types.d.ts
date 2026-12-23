export type FashionCategoryKey =
  | "womenswear"
  | "menswear"
  | "footwear"
  | "streetwear"
  | "accessories"
  | "custom-tailoring";

export interface FashionColorOption {
  name: string;
  hex: string;
}

export interface FashionDeliveryZone {
  id: string;
  label: string;
  feeKes: number;
  eta: string;
}

export interface FashionTemplateConfig {
  categories: FashionCategoryKey[];
  sizeSystems: Array<"apparel-alpha" | "footwear-eu" | "waist-inches" | "free-size">;
  fabrics: string[];
  enableCustomTailoring?: boolean;
  exchangeWindowHours?: number;
}

export interface FashionStoreConfig {
  id: string;
  name: string;
  subdomain?: string;
  tagline: string;
  description?: string;
  logoUrl?: string;
  heroBannerUrl?: string;
  theme: {
    primary: string;
    secondary: string;
    accent: string;
  };
  contact: {
    phone: string;
    whatsapp: string;
    email?: string;
    address?: string;
    hours?: string;
  };
  deliveryZones: FashionDeliveryZone[];
  templateConfig: FashionTemplateConfig;
}

export interface FashionProduct {
  id: string;
  slug: string;
  sku?: string;
  title: string;
  description: string;
  category: FashionCategoryKey;
  categoryLabel: string;
  price: number;
  compareAtPrice?: number;
  currency: "KES";
  sizes: string[];
  colors: FashionColorOption[];
  fabric: string;
  style: string;
  fitNote?: string;
  careNote?: string;
  badge?: string;
  stockQuantity: number;
  media: {
    images: string[];
  };
  createdAt: string;
}

export interface FashionBagItem {
  key: string;
  productId: string;
  title: string;
  price: number;
  size: string;
  color: string;
  image: string;
  quantity: number;
}

export interface FashionOrderPayload {
  customerName: string;
  customerPhone: string;
  customerEmail: string;
  paymentMethod: "MPESA" | "CASH_ON_DELIVERY";
  deliveryAddress: string;
  shippingAddress: {
    zoneId: string;
    zoneLabel: string;
    deliveryFeeKes: number;
    address: string;
  };
  notes?: string;
  items: Array<{
    itemId: string;
    quantity: number;
  }>;
  bagSummary: FashionBagItem[];
  totalKes: number;
}
