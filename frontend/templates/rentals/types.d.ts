export type PrimaryRentalType = "residential" | "commercial" | "mixed-use";

export type ResidentialUnitType =
  | "single-room-shared"
  | "single-room-ensuite"
  | "double-room"
  | "bedsitter"
  | "1br"
  | "2br"
  | "3br"
  | "4br-plus"
  | "maisonette"
  | "bungalow"
  | "townhouse"
  | "sq";

export type CommercialUnitType =
  | "shop-stall-kiosk"
  | "office-suite"
  | "warehouse-godown"
  | "workshop-industrial"
  | "eatery-hall-showroom";

export type RentalUnitType = ResidentialUnitType | CommercialUnitType;

export type RentalPricingMode = "monthly-ksh" | "per-sqft-ksh" | "negotiable";

export type RentalDepositType =
  | "1-month"
  | "2-months"
  | "no-deposit"
  | "water-electricity-deposit"
  | "custom";

export type RentalAvailabilityStatus =
  | "vacant-now"
  | "next-month"
  | "units-remaining"
  | "occupied";

export interface RentalPricingTerms {
  amount: number;
  currency: "KES";
  pricingMode: RentalPricingMode;
  pricePerSqft?: number;
  floorAreaSqft?: number;
  negotiable?: boolean;
  depositType: RentalDepositType;
  depositAmount?: number;
  utilityDeposit?: number;
  serviceCharge?: number;
  depositNote?: string;
}

export interface RentalListing {
  id: string;
  slug: string;
  title: string;
  description: string;
  primaryType: PrimaryRentalType;
  unitType: RentalUnitType;
  unitTypeLabel: string;
  facilityMode?: "shared" | "ensuite" | "self-contained";
  pricing: RentalPricingTerms;
  availability: {
    status: RentalAvailabilityStatus;
    unitsRemaining?: number;
    availableFrom?: string;
  };
  location: {
    county: string;
    town: string;
    estate?: string;
    landmarkDistance?: string;
  };
  utilities: string[];
  parkingSlots?: number;
  media: {
    images: string[];
    videoUrl?: string;
  };
  contact: {
    name: string;
    phone: string;
    whatsapp: string;
  };
  createdAt: string;
}
