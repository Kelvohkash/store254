export type SalonCategoryKey =
  | "kinyozi-barber"
  | "hair-styling"
  | "braiding-locs"
  | "hair-coloring"
  | "nails-pedicure"
  | "salon-treatments";

export type SalonBookingMode = "in-salon" | "walk-ins" | "home-service";

export interface SalonStaffMember {
  id: string;
  name: string;
  role: string;
  specialties: SalonCategoryKey[];
  experienceYears: number;
  rating: number;
  nextAvailable: string;
  bio: string;
  avatarUrl: string;
}

export interface SalonTemplateConfig {
  serviceCategories: SalonCategoryKey[];
  bookingModes: SalonBookingMode[];
  walkInsWelcome?: boolean;
  homeServiceAvailable?: boolean;
  homeServiceFeeKes?: number;
  leadTimeHours?: number;
  staff?: SalonStaffMember[];
  trustSignals?: {
    hygieneSterilized?: boolean;
    walkInsWelcome?: boolean;
    genuineProducts?: boolean;
    mpesaTillReady?: boolean;
  };
}

export interface SalonStoreConfig {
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
  timeSlots: string[];
  templateConfig: SalonTemplateConfig;
}

export interface SalonServiceItem {
  id: string;
  slug: string;
  sku?: string;
  title: string;
  description: string;
  category: SalonCategoryKey;
  categoryLabel: string;
  price: number;
  compareAtPrice?: number;
  currency: "KES";
  durationMins: number;
  durationLabel: string;
  stylistLevel: string;
  staffIds: string[];
  includesWash: boolean;
  homeServiceAvailable: boolean;
  aftercareNote?: string;
  badge?: string;
  available: boolean;
  media: {
    images: string[];
  };
  createdAt: string;
}

export interface SalonBookingLine {
  serviceId: string;
  title: string;
  price: number;
  durationMins: number;
  category: SalonCategoryKey;
  image: string;
}

export interface SalonBookingPayload {
  customerName: string;
  customerPhone: string;
  customerEmail: string;
  paymentMethod: "MPESA" | "CASH_ON_DELIVERY";
  staffId?: string;
  staffName?: string;
  bookingDetails: {
    bookingDate: string;
    timeSlot: string;
    serviceMode: "IN_PERSON_SHOP" | "ON_SITE_CLIENT";
    serviceLocation?: string;
    specialInstructions?: string;
  };
  items: Array<{
    itemId: string;
    quantity: number;
  }>;
  servicesSummary: SalonBookingLine[];
  totalDurationMins: number;
  totalKes: number;
}
