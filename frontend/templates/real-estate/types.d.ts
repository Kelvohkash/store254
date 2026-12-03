export type StoreColorHex =
  | "#2563eb"
  | "#0284c7"
  | "#16805a"
  | "#0d9488"
  | "#8b3fa5"
  | "#4f46e5"
  | "#9a3412"
  | "#d97706"
  | "#0f172a";

export type RealEstatePropertyFocus =
  | "houses"
  | "apartments"
  | "land"
  | "commercial"
  | "off-plan";

export type RealEstateTransactionFocus = "sale" | "rent" | "installment";

export interface RealEstateTemplateConfig {
  propertyTypes: RealEstatePropertyFocus[];
  transactionTypes: RealEstateTransactionFocus[];
  trustSignals: {
    readyTitleDeeds: boolean;
    verifiedProperties: boolean;
    freeSiteVisits: boolean;
    flexibleInstallments: boolean;
    ardhisasaVerified: boolean;
  };
  agencyStats: {
    yearsExperience: number;
    propertiesSold: number;
    happyClients: number;
  };
  enableMpesaBookingFee: boolean;
  mpesaBookingFeeAmount?: number;
  featuredCounties?: string[];
}

export interface AgencyOffice {
  name: string;
  address: string;
  hours?: string;
  coordinates?: { lat: number; lng: number };
}

export interface AgencyTestimonial {
  id: string;
  clientName: string;
  location: string;
  quote: string;
  propertyBought?: string;
  handoverImageUrl?: string;
}

export interface AgencyConfig {
  id: string;
  name: string;
  subdomain?: string;
  tagline: string;
  description?: string;
  logoUrl?: string;
  heroBannerUrl?: string;
  theme: {
    primary: StoreColorHex | string;
    secondary: string;
    accent: string;
  };
  contact: {
    phone: string;
    whatsapp: string;
    email?: string;
    offices: AgencyOffice[];
  };
  stats: {
    yearsExperience: number;
    propertiesSold: number;
    happyClients: number;
  };
  socials: {
    instagram?: string;
    facebook?: string;
    tiktok?: string;
    twitter?: string;
  };
  enableMpesaBookingFee?: boolean;
  mpesaBookingFeeAmount?: number;
  templateConfig: RealEstateTemplateConfig;
  testimonials?: AgencyTestimonial[];
}

export type PropertyTransactionType = "sale" | "rent" | "lease";
export type PropertyCategory =
  | "house"
  | "apartment"
  | "land"
  | "commercial"
  | "off-plan";
export type PropertyStatus = "available" | "reserved" | "sold" | "featured";
export type TitleType =
  | "Freehold"
  | "Leasehold"
  | "Mother Title"
  | "Share Certificate";

export interface PropertyListing {
  id: string;
  slug: string;
  title: string;
  description: string;
  transactionType: PropertyTransactionType;
  category: PropertyCategory;
  status: PropertyStatus;
  verificationBadge?: string;
  price: {
    amount: number;
    currency: "KES";
    period?: "month" | "year" | "once";
    deposit?: number;
    serviceCharge?: number;
    installmentPlan?: {
      depositPercent: number;
      months: number;
      totalInstallmentPrice?: number;
    };
  };
  location: {
    county: string;
    town: string;
    estate?: string;
    landmarkDistance?: string;
    coordinates?: { lat: number; lng: number };
  };
  specs: {
    bedrooms?: number;
    bathrooms?: number;
    areaSqm?: number;
    plotSize?: string;
    titleType?: TitleType;
    zoning?: string;
    parkingSpaces?: number;
    dsq?: boolean;
  };
  amenities: string[];
  media: {
    images: string[];
    videoUrl?: string;
    brochureUrl?: string;
    floorPlanUrl?: string;
  };
  agent: {
    name: string;
    phone: string;
    whatsapp: string;
    avatarUrl?: string;
  };
  createdAt: string;
}

export interface SiteVisitBooking {
  itemId?: string;
  itemTitle?: string;
  customerName: string;
  customerPhone: string;
  customerEmail?: string;
  preferredDate: string;
  preferredTime: string;
  guestsCount: number;
  pickupPoint?: string;
  message?: string;
}

export interface LeadCapturePayload {
  customerName: string;
  customerPhone: string;
  customerEmail?: string;
  budgetKes?: number;
  preferredLocation: string;
  propertyType: string;
  message?: string;
}
